/*
 * JavaScript implementations for {@link Project.Event}: the calendar feed and the Google Calendar connection status.
 * The sync itself is in Project.Event.py.
 */

var log = Logger.for('Project.Event');

function calendar(rangeStart, rangeEnd) {
  var Source = Project.Event.CalendarItem.Source;
  var Kind = Project.Event.Kind;
  var projects = {};
  Project.fetch({ include: 'id, name, color, startDate, targetDate', limit: 1000 }).objs.each(function (p) {
    projects[p.id] = p;
  });
  var projectRef = function (id) {
    var p = id ? projects[id] : null;
    return p ? Project.make({ id: p.id, name: p.name, color: p.color }) : null;
  };

  var entries = [];
  var overlaps = Filter.le('startsAt', rangeEnd).and(Filter.ge('startsAt', rangeStart).or().ge('endsAt', rangeStart));
  Project.Event.fetch({
    filter: overlaps,
    include: 'this',
    order: 'ascending(startsAt), id',
    limit: Project.Event.MAX_CALENDAR_ITEMS,
  }).objs.each(function (event) {
    entries.push(
      Project.Event.CalendarItem.make({
        key: 'event:' + event.id,
        source: Source.EVENT,
        title: event.name || 'Untitled event',
        eventKind: event.eventKind,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        allDay: event.allDay,
        project: projectRef(event.project ? event.project.id : null),
        eventId: event.id,
        origin: event.origin,
        location: event.location,
        description: event.description,
      })
    );
  });

  Project.MeetingDoc.fetch({
    filter: Filter.ge('meetingDate', rangeStart).and().le('meetingDate', rangeEnd),
    include: 'id, name, meetingDate, attendees, project.id',
    limit: 1000,
  }).objs.each(function (doc) {
    entries.push(
      Project.Event.CalendarItem.make({
        key: 'meeting:' + doc.id,
        source: Source.MEETING_DOC,
        title: doc.name || 'Meeting',
        eventKind: Kind.MEETING,
        startsAt: doc.meetingDate,
        // Meeting docs saved with a date only sit at midnight UTC; show those as all-day.
        allDay: String(doc.meetingDate).indexOf('T00:00:00') >= 0,
        project: projectRef(doc.project.id),
        meetingDocId: doc.id,
        description: doc.attendees ? 'Attendees: ' + doc.attendees : null,
      })
    );
  });

  var inRange = function (date) {
    return date && !date.isBefore(rangeStart) && !date.isAfter(rangeEnd);
  };
  Object.keys(projects).forEach(function (id) {
    var p = projects[id];
    if (inRange(p.startDate)) {
      entries.push(
        Project.Event.CalendarItem.make({
          key: 'start:' + p.id,
          source: Source.PROJECT_START,
          title: (p.name || 'Project') + ' starts',
          eventKind: Kind.MILESTONE,
          startsAt: p.startDate,
          allDay: true,
          project: projectRef(p.id),
        })
      );
    }
    if (inRange(p.targetDate)) {
      entries.push(
        Project.Event.CalendarItem.make({
          key: 'target:' + p.id,
          source: Source.PROJECT_TARGET,
          title: (p.name || 'Project') + ' target date',
          eventKind: Kind.DEADLINE,
          startsAt: p.targetDate,
          allDay: true,
          project: projectRef(p.id),
        })
      );
    }
  });

  entries.sort(function (a, b) {
    return a.startsAt.millis - b.startsAt.millis;
  });
  var items = Project.Event.CalendarItem.arrayBuilder();
  entries.forEach(function (entry) {
    items.add(entry);
  });
  return items.build();
}

function googleCalendarStatus() {
  var config = Project.Event.GoogleCalendarConfig.inst();
  return Project.Event.GoogleCalendarStatus.make({
    connected: !!config.secretValue('icalUrl'),
    lastSyncedAt: config.lastSyncedAt,
    eventCount: Project.Event.fetchCount({ filter: Filter.eq('origin', Project.Event.Origin.GOOGLE_CALENDAR) }),
  });
}

function disconnectGoogleCalendar() {
  var config = Project.Event.GoogleCalendarConfig.inst();
  config.clearSecretValue('icalUrl');
  config.clearConfigValue('lastSyncedAt');
  var removed = Project.Event.removeAll(
    { filter: Filter.eq('origin', Project.Event.Origin.GOOGLE_CALENDAR).toString() },
    true
  );
  log.info('Disconnected Google Calendar and removed {} imported events', removed);
  return removed;
}

function afterCreate(objs) {
  Project.markMaterialChanged(
    objs.mapToStr(function (obj) {
      return obj.project ? obj.project.id : null;
    })
  );
  return ObjError.arrayBuilder().build();
}
