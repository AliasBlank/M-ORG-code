/*
 * JavaScript implementations for {@link Project}: email matching, clearing the agent chat, and removing the records
 * a project owns when it is deleted.
 */

var log = Logger.for('Project');

function matchingEmails(limit) {
  var project = this.getMissing({ include: 'emailKeywords, emailSenders' });
  var keywords = _distinctRules(project.emailKeywords);
  var senders = _distinctRules(project.emailSenders);
  var matches = Project.EmailMatch.arrayBuilder();
  if (keywords.isEmpty() && senders.isEmpty()) {
    return matches.build();
  }

  // The database narrows the inbox with substring matches; the word-start check below drops false positives
  // such as "venue" inside "revenue".
  var filter = null;
  keywords.each(function (keyword) {
    var byKeyword = Filter.containsIgnoreCase('subject', keyword).or().containsIgnoreCase('body', keyword);
    filter = filter == null ? byKeyword : filter.or(byKeyword);
  });
  senders.each(function (sender) {
    var bySender = Filter.containsIgnoreCase('fromAddress', sender).or().containsIgnoreCase('fromName', sender);
    filter = filter == null ? bySender : filter.or(bySender);
  });
  var patterns = {};
  keywords.each(function (keyword) {
    patterns[keyword] = _wordStartPattern(keyword);
  });

  var wanted = limit || 50;
  var found = 0;
  for (var page = 0; page < Project.EMAIL_SCAN_MAX_PAGES && found < wanted; page++) {
    var result = InboxEmail.fetch({
      filter: filter,
      order: 'descending(receivedAt), id',
      limit: Project.EMAIL_SCAN_PAGE_SIZE,
      offset: page * Project.EMAIL_SCAN_PAGE_SIZE,
    });
    result.objs.each(function (email) {
      if (found >= wanted) {
        return;
      }
      var text = (email.subject || '') + '\n' + (email.body || '');
      var from = ((email.fromAddress || '') + ' ' + (email.fromName || '')).toLowerCase();
      var matchedKeywords = keywords.filter(function (keyword) {
        return patterns[keyword].test(text);
      });
      var matchedSenders = senders.filter(function (sender) {
        return from.indexOf(sender.toLowerCase()) >= 0;
      });
      if (!matchedKeywords.isEmpty() || !matchedSenders.isEmpty()) {
        found++;
        matches.add(
          Project.EmailMatch.make({ email: email, matchedKeywords: matchedKeywords, matchedSenders: matchedSenders })
        );
      }
    });
    if (!result.hasMore) {
      break;
    }
  }
  return matches.build();
}

function clearChat() {
  return Project.ChatMessage.removeAll({ filter: Filter.eq('project.id', this.id).toString() }, true);
}

/** A short, stable hash (53 bits, as base 36) of a string; used for duplicate-proof Slack message ids. */
function _hash(value) {
  var h1 = 0xdeadbeef;
  var h2 = 0x41c6ce57;
  for (var i = 0; i < value.length; i++) {
    var code = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function importSlackMessages(messages, channelId) {
  var projectId = this.id;
  var threadId = 'paste-' + _hash(projectId + '|' + DateTime.now().toString());
  var seen = {};
  var skipped = 0;
  var candidates = [];
  messages.each(function (message) {
    var text = (message.text || '').trim();
    var author = (message.author || '').trim() || 'Unknown';
    if (!text) {
      skipped++;
      return;
    }
    var minute = message.postedAt ? String(message.postedAt).substring(0, 16) : '';
    var id = 'slack-' + _hash([projectId, author.toLowerCase(), minute, text.replace(/\s+/g, ' ')].join('|'));
    if (seen[id]) {
      skipped++;
      return;
    }
    seen[id] = true;
    candidates.push({ id: id, author: author.substring(0, 200), text: text, postedAt: message.postedAt });
  });

  var existing = {};
  if (candidates.length > 0) {
    var ids = ArrayType.ofStr().makeBuilder();
    candidates.forEach(function (c) {
      ids.add(c.id);
    });
    Project.SlackMessage.fetch({ filter: Filter.intersects('id', ids.build()), include: 'id', limit: 1000 }).objs.each(
      function (m) {
        existing[m.id] = true;
      }
    );
  }

  var records = Project.SlackMessage.arrayBuilder();
  candidates.forEach(function (c) {
    if (existing[c.id]) {
      skipped++;
      return;
    }
    var record = {
      id: c.id,
      project: { id: projectId },
      author: c.author,
      text: c.text,
      threadId: threadId,
    };
    if (c.postedAt) record.postedAt = c.postedAt;
    if (channelId) record.channel = { id: channelId };
    records.add(Project.SlackMessage.make(record));
  });
  var batch = records.build();
  if (!batch.isEmpty()) {
    Project.SlackMessage.createBatch(batch);
  }
  var added = batch.length;
  log.info('Saved {} pasted Slack messages for project {} ({} skipped)', added, projectId, skipped);
  return Project.SlackImportResult.make({ added: added, skipped: skipped });
}

function reorderProjects(projectIds) {
  var seen = {};
  var position = 0;
  var updates = Project.arrayBuilder();
  projectIds.each(function (id) {
    if (id && !seen[id]) {
      seen[id] = true;
      updates.add(Project.make({ id: id, sidebarOrder: position }));
      position++;
    }
  });
  if (position > 0) {
    Project.mergeBatch(updates.build(), { ignoreNonExisting: true });
  }
  return position;
}

function markMaterialChanged(projectIds) {
  if (projectIds == null || projectIds.isEmpty()) {
    return;
  }
  var now = DateTime.now();
  var seen = {};
  var updates = Project.arrayBuilder();
  projectIds.each(function (id) {
    if (id && !seen[id]) {
      seen[id] = true;
      updates.add(Project.make({ id: id, materialUpdatedAt: now }));
    }
  });
  Project.mergeBatch(updates.build(), { ignoreNonExisting: true });
}

function projectsForEmail(email) {
  var text = (email.subject || '') + '\n' + (email.body || '');
  var from = ((email.fromAddress || '') + ' ' + (email.fromName || '')).toLowerCase();
  var ids = ArrayType.ofStr().makeBuilder();
  Project.fetch({ include: 'id, emailKeywords, emailSenders', limit: 1000 }).objs.each(function (project) {
    var bySender = !_distinctRules(project.emailSenders)
      .filter(function (sender) {
        return from.indexOf(sender.toLowerCase()) >= 0;
      })
      .isEmpty();
    var byKeyword =
      bySender ||
      !_distinctRules(project.emailKeywords)
        .filter(function (keyword) {
          return _wordStartPattern(keyword).test(text);
        })
        .isEmpty();
    if (bySender || byKeyword) {
      ids.add(project.id);
    }
  });
  return ids.build();
}

function criticalItems(withinDays) {
  var SourceKind = Project.CriticalMessage.SourceKind;
  var State = Project.CriticalMessage.State;
  var now = DateTime.now();
  var windowStart = now.plusDays(-Project.OVERDUE_DAYS);
  var windowEnd = now.plusDays(withinDays || 14);

  var projects = {};
  Project.fetch({ include: 'id, name, color, status, targetDate', limit: 1000 }).objs.each(function (p) {
    projects[p.id] = p;
  });
  var decisions = {};
  var marked = [];
  Project.CriticalMessage.fetch({ include: 'this, project.name, project.color', limit: 2000 }).objs.each(function (m) {
    decisions[m.id] = m;
    if (m.sourceKind !== SourceKind.DEADLINE && m.sourceKind !== SourceKind.PROJECT_TARGET) marked.push(m);
  });

  var entries = [];
  var addDeadline = function (project, kind, sourceId, title, detail, dueAt) {
    var key = project.id + '|' + kind + '|' + sourceId;
    var decision = decisions[key];
    if (decision && decision.state === State.DISMISSED) return;
    entries.push({
      key: key,
      project: Project.make({ id: project.id, name: project.name, color: project.color }),
      sourceKind: kind,
      sourceId: sourceId,
      title: title,
      detail: detail,
      occursAt: dueAt,
      state: decision ? decision.state : State.OPEN,
      messageId: decision ? decision.id : null,
      deadline: true,
    });
  };

  Project.Event.fetch({
    filter: Filter.eq('eventKind', Project.Event.Kind.DEADLINE)
      .and()
      .ge('startsAt', windowStart)
      .and()
      .le('startsAt', windowEnd)
      .and()
      .exists('project.id'),
    include: 'id, name, startsAt, description, project.id',
    limit: 1000,
  }).objs.each(function (event) {
    var project = projects[event.project.id];
    if (project) {
      addDeadline(project, SourceKind.DEADLINE, event.id, event.name || 'Deadline', event.description, event.startsAt);
    }
  });

  Object.keys(projects).forEach(function (id) {
    var project = projects[id];
    var target = project.targetDate;
    if (
      target &&
      project.status !== Project.Status.COMPLETED &&
      !target.isBefore(windowStart) &&
      !target.isAfter(windowEnd)
    ) {
      addDeadline(project, SourceKind.PROJECT_TARGET, project.id, (project.name || 'Project') + ' target date', null, target);
    }
  });

  marked.forEach(function (m) {
    if (m.state === State.DISMISSED) return;
    entries.push({
      key: m.id,
      project: Project.make({ id: m.project.id, name: m.project.name, color: m.project.color }),
      sourceKind: m.sourceKind,
      sourceId: m.sourceId,
      title: m.name || 'Critical message',
      detail: m.detail,
      occursAt: m.sourceDate || m.meta.created,
      state: m.state,
      messageId: m.id,
      deadline: false,
    });
  });

  entries.sort(function (a, b) {
    var pinnedA = a.state === State.PINNED ? 0 : 1;
    var pinnedB = b.state === State.PINNED ? 0 : 1;
    if (pinnedA !== pinnedB) return pinnedA - pinnedB;
    if (a.deadline !== b.deadline) return a.deadline ? -1 : 1;
    var timeA = a.occursAt ? a.occursAt.millis : 0;
    var timeB = b.occursAt ? b.occursAt.millis : 0;
    return a.deadline ? timeA - timeB : timeB - timeA;
  });

  var items = Project.CriticalItem.arrayBuilder();
  entries.forEach(function (entry) {
    items.add(
      Project.CriticalItem.make({
        key: entry.key,
        project: entry.project,
        sourceKind: entry.sourceKind,
        sourceId: entry.sourceId,
        title: entry.title,
        detail: entry.detail,
        occursAt: entry.occursAt,
        state: entry.state,
        messageId: entry.messageId,
      })
    );
  });
  return items.build();
}

function beforeRemove(objs) {
  var ids = objs.mapToStr(function (p) {
    return p.id;
  });
  if (!ids.isEmpty()) {
    var spec = { filter: Filter.intersects('project.id', ids).toString() };
    var removed =
      Project.SlackChannel.removeAll(spec, true) +
      Project.MeetingDoc.removeAll(spec, true) +
      Project.DriveLink.removeAll(spec, true) +
      Project.Note.removeAll(spec, true) +
      Project.ChatMessage.removeAll(spec, true) +
      Project.Event.removeAll(spec, true) +
      Project.CriticalMessage.removeAll(spec, true) +
      Project.Task.removeAll(spec, true) +
      Project.SlackMessage.removeAll(spec, true);
    log.info('Removed {} records owned by projects {}', removed, ids.toString(', '));
  }
  return ObjList.make({ objs: objs, errors: ObjError.arrayBuilder().build() });
}

/**
 * Trims the rules, drops blanks, and removes case-insensitive duplicates, keeping the first spelling.
 */
function _distinctRules(values) {
  var distinct = ArrayType.ofStr().makeBuilder();
  if (values == null) {
    return distinct.build();
  }
  var seen = {};
  values.each(function (value) {
    var rule = String(value).trim();
    var key = rule.toLowerCase();
    if (rule && !seen[key]) {
      seen[key] = true;
      distinct.add(rule);
    }
  });
  return distinct.build();
}

/**
 * Case-insensitive pattern that finds the keyword at the start of a word, so "venue" does not match "revenue".
 */
function _wordStartPattern(keyword) {
  var escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^A-Za-z0-9_])' + escaped, 'i');
}
