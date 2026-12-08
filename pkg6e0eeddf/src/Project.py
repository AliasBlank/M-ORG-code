"""
Python implementations for the AI features of Project: the AI-generated summary (generateSummary) and the
project-scoped agent (askAgent). Both send the LLM only this project's own information, gathered by
_projectMaterial, so neither can see another project's data.
"""

_log = c3.log()

# Fields of Project that the summary and the agent read.
_PROJECT_FIELDS = (
    "name, description, status, startDate, targetDate, googleAccountEmail, emailKeywords, emailSenders, "
    "agentInstructions"
)

# Number of earlier chat messages the agent sees, newest first.
_HISTORY_LIMIT = 16

_SUMMARY_PROMPT = """You are the project analyst for a single project. You receive everything the user has \
connected to this project: its details, notes and files, meeting docs, Slack channels, Google Drive links, and \
related emails.

Write a concise, scannable summary in Markdown with exactly these sections:

### Overview
Two or three sentences on what the project is and what it is trying to achieve.

### Current status
Where things stand right now, in one to three sentences.

### Recent highlights
Three to five bullets with the most important recent updates and decisions. End each bullet with its source in \
parentheses, for example (Meeting: Kickoff, 2026-11-03) or (Email from Dana Wu).

### Next steps
Bullets with upcoming work and open action items, including owners and dates when the material gives them.

### Risks & blockers
Bullets, or "None noted in the project information."

Rules: use only the material provided. Never invent facts, names, numbers, or dates. When the material is thin, \
say what is missing (for example "No meeting notes yet"). Keep the summary under 300 words."""

_AGENT_PROMPT = """You are the dedicated AI agent for the project "{name}". You help the user stay on top of this \
one project.

Ground rules:
- Use ONLY the project information below and this conversation. Do not use outside knowledge for facts about the \
project, its people, dates, numbers, or decisions.
- If the information does not contain the answer, say so plainly (for example "I don't see that in this \
project's information") and suggest what the user could add: a note, a meeting doc, or an email rule.
- Cite where facts come from in parentheses, for example (Meeting: Design review, 2026-11-20), \
(Email from Priya Shah), or (Note: Project brief).
- You may draft content such as status updates, emails, agendas, and checklists from this information.
- You cannot open links, read Slack, or browse Drive. You only see what is included below.
- Keep answers concise and use Markdown for structure.
{custom}
=== PROJECT INFORMATION ===
{material}"""


def generateSummary(this):
    project = this.getMissing(include=_PROJECT_FIELDS)
    summary = _complete(
        [
            {"role": "system", "content": _SUMMARY_PROMPT},
            {"role": "user", "content": "Everything connected to the project:\n\n" + _projectMaterial(project)},
        ],
        1200,
    )
    c3.Project.make({"id": project.id, "aiSummary": summary, "aiSummaryGeneratedAt": c3.DateTime.now()}).merge()
    _log.info("Generated the AI summary for project {}", project.id)
    return c3.Project.make({"id": project.id}).get("this")


def askAgent(this, question):
    text = question.strip()
    if not text:
        raise ValueError("Type a question for the project agent first.")
    project = this.getMissing(include=_PROJECT_FIELDS)
    history = c3.Project.ChatMessage.fetch(
        {
            "filter": c3.Filter.eq("project.id", project.id),
            "order": "descending(meta.created), descending(id)",
            "limit": _HISTORY_LIMIT,
            "include": "role, content",
        }
    ).objs
    messages = [{"role": "system", "content": _agentPrompt(project)}] + _conversation(history, text)

    owner = {"id": project.id}
    asked = c3.Project.ChatMessage.make(
        {"project": owner, "role": c3.Project.ChatMessage.Role.USER, "content": text}
    ).create()
    try:
        answer = _complete(messages, 1500)
    except Exception:
        # Keep the conversation consistent: a question without an answer is not saved.
        asked.remove()
        raise
    reply = c3.Project.ChatMessage.make(
        {"project": owner, "role": c3.Project.ChatMessage.Role.ASSISTANT, "content": answer}
    ).create()
    return reply.get("this")


def _complete(messages, maxTokens):
    """Sends the messages to the configured completion client and returns the answer text."""
    clientName = c3.Project.AgentConfig.inst().llmClientName
    client = c3.GenaiCore.Llm.Completion.Client.forName(clientName)
    if client is None:
        raise RuntimeError(
            "The LLM client '{}' is not configured in this environment. Set Project.AgentConfig.llmClientName "
            "to a configured GenaiCore.Llm.Completion.Client.".format(clientName)
        )
    response = client.completion(messages, {"returnJson": True, "max_tokens": maxTokens})
    content = (response["choices"][0]["message"]["content"] or "").strip()
    if not content:
        raise RuntimeError("The LLM client '{}' returned an empty answer.".format(clientName))
    return content


def completeChat(cls, messages, maxTokens):
    return _complete(list(messages), maxTokens or 1500)


def agentContext(this):
    return _agentPrompt(this.getMissing(include=_PROJECT_FIELDS))


_TODO_PROMPT = """You are the planning assistant for the project "{name}". Today is {today}.

From the project information, list the concrete next actions that would move the project forward. Return ONLY a \
JSON array (no other text) of at most {limit} objects with these keys:
- "title": a short imperative task title, at most 80 characters.
- "details": one to three sentences with the specifics from the material (who, what, by when, why).
- "assignee": "agent" when the project's AI agent can finish the task entirely by writing something from the \
project information (a draft email or message, a status update, a summary, a meeting agenda, a plan, a checklist, \
or a comparison); otherwise "user".
- "priority": an integer from 1 (most urgent: overdue, due within two days, or blocking other work) to 5 (nice to \
have).
- "dueDate": "YYYY-MM-DD" only when the material states or clearly implies a date; otherwise null.
- "source": a short citation of the material the task comes from, such as "Meeting: Weekly sync (2026-12-02)" or \
"Email from Dana Wu".

Rules: every task must be grounded in the material; do not invent work. Skip anything already done, and anything \
that matches a task under "Existing to-dos" (in any status, including dismissed). Prefer fewer, high-value tasks. \
Return [] when nothing new is needed."""


def _normalizedTitle(title):
    import re

    return re.sub(r"[^a-z0-9]+", " ", (title or "").lower()).strip()


def _jsonArray(text):
    """The first JSON array in an LLM answer, tolerating code fences and surrounding prose."""
    import json

    start, end = text.find("["), text.rfind("]")
    if start < 0 or end <= start:
        raise RuntimeError("The AI did not return a to-do list. Try generating again.")
    value = json.loads(text[start:end + 1])
    if not isinstance(value, list):
        raise RuntimeError("The AI did not return a to-do list. Try generating again.")
    return value


def _existingTasks(projectId):
    return list(
        c3.Project.Task.fetch(
            {
                "filter": c3.Filter.eq("project.id", projectId),
                "include": "name, status",
                "order": "descending(meta.created)",
                "limit": 300,
            }
        ).objs
    )


def generateTodos(this):
    from datetime import datetime, timezone

    Status = c3.Project.Task.Status
    project = this.getMissing(include=_PROJECT_FIELDS)
    startedAt = c3.DateTime.now()
    # Stamp first, so material that arrives during the LLM call triggers another run later.
    c3.Project.make({"id": project.id, "todosGeneratedAt": startedAt}).merge()

    existing = _existingTasks(project.id)
    existingList = "\n".join("- {} [{}]".format(task.name, task.status) for task in existing) or "(none)"
    limit = c3.Project.MAX_SUGGESTIONS_PER_RUN
    prompt = _TODO_PROMPT.format(
        name=project.name or "this project", today=datetime.now(timezone.utc).strftime("%Y-%m-%d"), limit=limit
    )
    messages = [
        {"role": "system", "content": prompt},
        {
            "role": "user",
            "content": _projectMaterial(project) + "\n\n## Existing to-dos (do not repeat)\n" + existingList,
        },
    ]
    answer = _complete(messages, 4000)
    try:
        proposals = _jsonArray(answer)
    except (RuntimeError, ValueError):
        # One retry with the answer echoed back: models occasionally add prose or stop mid-list.
        _log.warn("To-do generation for {} returned no JSON array; retrying. Start of answer: {}", project.id, answer[:200])
        answer = _complete(
            messages
            + [
                {"role": "assistant", "content": answer[:2000]},
                {"role": "user", "content": "Reply again with ONLY the JSON array described above, nothing else."},
            ],
            4000,
        )
        proposals = _jsonArray(answer)

    # Read again right before writing, so a run that overlapped this one cannot add the same task twice.
    taken = {_normalizedTitle(task.name) for task in _existingTasks(project.id)}
    records, skipped = [], 0
    for proposal in proposals[:limit]:
        if not isinstance(proposal, dict):
            skipped += 1
            continue
        title = str(proposal.get("title") or "").strip()[:200]
        key = _normalizedTitle(title)
        if not key or key in taken:
            skipped += 1
            continue
        taken.add(key)
        try:
            priority = min(5, max(1, int(proposal.get("priority") or 3)))
        except (TypeError, ValueError):
            priority = 3
        due = str(proposal.get("dueDate") or "")[:10]
        record = {
            "project": {"id": project.id},
            "name": title,
            "details": str(proposal.get("details") or "").strip()[:4000] or None,
            "status": Status.SUGGESTED,
            "suggestedStatus": Status.AGENT_TODO if proposal.get("assignee") == "agent" else Status.USER_TODO,
            "priority": priority,
            "origin": c3.Project.Task.Origin.AI,
            "sourceLabel": str(proposal.get("source") or "").strip()[:300] or None,
        }
        if len(due) == 10 and due[4] == "-" and due[7] == "-":
            record["dueDate"] = due + "T00:00:00Z"
        records.append(c3.Project.Task.make(record))
    if records:
        c3.Project.Task.createBatch(records)
    _log.info("Suggested {} to-dos for project {} ({} skipped)", len(records), project.id, skipped)
    return c3.Project.TodoGenerationResult.make(
        {"suggested": len(records), "skipped": skipped, "generatedAt": startedAt}
    )


def _stamp(value):
    """A sortable 'YYYY-MM-DDTHH:MM:SS' string for a datetime value, or '' when unset."""
    return str(value)[:19].replace(" ", "T") if value else ""


def generatePendingTodos(cls):
    from datetime import datetime, timedelta, timezone

    settled = (datetime.now(timezone.utc) - timedelta(minutes=c3.Project.MATERIAL_SETTLE_MINUTES)).strftime(
        "%Y-%m-%dT%H:%M:%S"
    )
    projects = c3.Project.fetch(
        {"include": "id, status, todosGeneratedAt, materialUpdatedAt, meta.created", "limit": 1000}
    ).objs
    processed = 0
    for project in projects:
        if project.status == c3.Project.Status.COMPLETED:
            continue
        generated = _stamp(project.todosGeneratedAt)
        material = _stamp(project.materialUpdatedAt)
        created = _stamp(project.meta.created if project.meta else None)
        if generated:
            pending = bool(material) and material > generated and material <= settled
        else:
            pending = bool(created) and created <= settled
        if not pending:
            continue
        try:
            c3.Project.make({"id": project.id}).generateTodos()
            processed += 1
        except Exception as error:  # noqa: BLE001 - one project's failure must not stop the others
            _log.error("To-do generation failed for project {}: {}", project.id, str(error))
    return processed


def _conversation(history, question):
    """Turns the newest-first history plus the new question into alternating user/assistant turns."""
    turns = []
    for message in reversed(list(history)):
        role = "assistant" if message.role == c3.Project.ChatMessage.Role.ASSISTANT else "user"
        if not turns and role == "assistant":
            continue
        if turns and turns[-1]["role"] == role:
            turns[-1]["content"] += "\n\n" + message.content
        else:
            turns.append({"role": role, "content": message.content})
    if turns and turns[-1]["role"] == "user":
        turns[-1]["content"] += "\n\n" + question
    else:
        turns.append({"role": "user", "content": question})
    return turns


def _agentPrompt(project):
    instructions = (project.agentInstructions or "").strip()
    custom = "- Additional instructions from the user for this project:\n" + instructions + "\n" if instructions else ""
    return _AGENT_PROMPT.format(name=project.name or "this project", custom=custom, material=_projectMaterial(project))


def _projectMaterial(project):
    """Collects this project's own information as text for the LLM, within Project.AgentConfig.maxContextChars."""
    owned = c3.Filter.eq("project.id", project.id)
    channels = c3.Project.SlackChannel.fetch({"filter": owned, "order": "name", "limit": 50}).objs
    slackMessages = c3.Project.SlackMessage.fetch(
        {
            "filter": owned,
            "order": "descending(postedAt), descending(meta.created)",
            "include": "author, text, postedAt, channel.name",
            "limit": 120,
        }
    ).objs
    docs = c3.Project.MeetingDoc.fetch({"filter": owned, "order": "descending(meetingDate), name", "limit": 25}).objs
    links = c3.Project.DriveLink.fetch({"filter": owned, "order": "name", "limit": 100}).objs
    notes = c3.Project.Note.fetch({"filter": owned, "order": "descending(meta.updated)", "limit": 25}).objs
    emails = project.matchingEmails(20)
    events = c3.Project.Event.fetch(
        {
            "filter": owned.and_(c3.Filter.ge("startsAt", c3.DateTime.now().plusDays(-14))),
            "order": "ascending(startsAt)",
            "limit": 40,
        }
    ).objs
    tasks = c3.Project.Task.fetch(
        {
            "filter": owned.and_(c3.Filter.intersects("status", _BOARD_STATUSES)),
            "order": "ascending(priority), ascending(dueDate)",
            "limit": 60,
        }
    ).objs

    material = "\n\n".join(
        [
            _detailsSection(project),
            _eventSection(events),
            _taskSection(tasks),
            _meetingSection(docs),
            _notesSection(notes),
            _emailSection(project, emails),
            _slackSection(channels, slackMessages),
            _driveSection(links),
        ]
    )
    budget = c3.Project.AgentConfig.inst().maxContextChars
    if len(material) > budget:
        material = material[:budget] + "\n\n[Project information truncated to fit the model's context.]"
    return material


def _day(value):
    return str(value)[:10] if value else "not set"


# Task statuses that are on the board (not suggestions, dismissals, or done work).
_BOARD_STATUSES = ["To do (user)", "In progress (user)", "To do (agent)", "Ready for review", "Blocked"]


def _eventSection(events):
    if not events:
        return "## Calendar\n(no upcoming events)"
    lines = ["## Calendar (from two weeks ago onward)"]
    for event in events:
        line = "- {} {}: {}".format(_day(event.startsAt), event.eventKind, event.name or "Untitled event")
        if event.description:
            line += " - " + _clip(event.description, 300)
        lines.append(line)
    return "\n".join(lines)


def _taskSection(tasks):
    if not tasks:
        return "## Current to-dos\n(none)"
    lines = ["## Current to-dos"]
    for task in tasks:
        due = " due {}".format(_day(task.dueDate)) if task.dueDate else ""
        lines.append("- [{}] P{}{}: {}".format(task.status, task.priority, due, task.name))
    return "\n".join(lines)


def _clip(text, limit):
    text = (text or "").strip()
    return text if len(text) <= limit else text[:limit].rstrip() + " ...[truncated]"


def _detailsSection(project):
    return "\n".join(
        [
            "# Project: {}".format(project.name or "Untitled project"),
            "Status: {}".format(project.status or "not set"),
            "Start date: {} | Target date: {}".format(_day(project.startDate), _day(project.targetDate)),
            "Google account: {}".format(project.googleAccountEmail or "not set"),
            "",
            "## Description and goals",
            _clip(project.description, 6000) or "(none provided)",
        ]
    )


def _meetingSection(docs):
    if not docs:
        return "## Meeting docs\n(none added)"
    lines = ["## Meeting docs ({}, newest first)".format(len(docs))]
    for doc in docs:
        lines.append("### Meeting: {} ({})".format(doc.name or "Untitled meeting", _day(doc.meetingDate)))
        if doc.attendees:
            lines.append("Attendees: " + _clip(doc.attendees, 400))
        if doc.docUrl:
            lines.append("Doc link: " + doc.docUrl)
        lines.append("Notes:\n" + (_clip(doc.notes, 5000) or "(no notes captured, only the link)"))
    return "\n".join(lines)


def _notesSection(notes):
    if not notes:
        return "## Notes and files\n(none added)"
    lines = ["## Notes and files ({})".format(len(notes))]
    for note in notes:
        source = " (uploaded file {})".format(note.fileName) if note.fileName else ""
        lines.append("### Note: {}{}".format(note.name or "Untitled note", source))
        lines.append(_clip(note.content, 6000))
    return "\n".join(lines)


def _emailSection(project, matches):
    rules = "keywords: {}; senders: {}".format(
        ", ".join(project.emailKeywords or []) or "none", ", ".join(project.emailSenders or []) or "none"
    )
    if not matches:
        return "## Related emails\nEmail rules ({}).\n(no matching emails in the inbox)".format(rules)
    lines = ["## Related emails ({} newest matches)".format(len(matches)), "Email rules ({}).".format(rules)]
    for match in matches:
        email = match.email
        lines.append("### Email: {}".format(email.subject))
        lines.append(
            "From: {} <{}> on {}".format(email.fromName or email.fromAddress, email.fromAddress, _day(email.receivedAt))
        )
        lines.append(_clip(email.body, 1200))
    return "\n".join(lines)


def _slackSection(channels, messages):
    lines = ["## Slack channels ({})".format(len(channels))] if channels else ["## Slack channels\n(none connected)"]
    for channel in channels:
        line = "- #{}".format(channel.name or "unnamed")
        if channel.purpose:
            line += ": " + _clip(channel.purpose, 400)
        if channel.channelUrl:
            line += " ({})".format(channel.channelUrl)
        lines.append(line)
    if messages:
        lines.append("\n## Slack messages the user pasted ({} most recent, oldest first)".format(len(messages)))
        for message in reversed(list(messages)):
            when = str(message.postedAt)[:16].replace("T", " ") if message.postedAt else "time unknown"
            where = " #{}".format(message.channel.name) if message.channel and message.channel.name else ""
            lines.append("- {}{} {}: {}".format(when, where, message.author, _clip(message.text, 800)))
    else:
        lines.append("(No Slack messages have been pasted into the project yet.)")
    return "\n".join(lines)


def _driveSection(links):
    if not links:
        return "## Google Drive links\n(none added)"
    lines = [
        "## Google Drive links ({})".format(len(links)),
        "(File contents are not available, only titles and descriptions.)",
    ]
    for link in links:
        line = "- {} [{}]: {}".format(link.name or "Untitled", link.linkKind or "File", link.url)
        if link.description:
            line += " - " + _clip(link.description, 400)
        lines.append(line)
    return "\n".join(lines)
