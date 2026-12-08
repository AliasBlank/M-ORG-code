"""
Python implementation of the Google Calendar sync for Project.Event. It reads the calendar's iCal feed (the
"Secret address in iCal format" from Google Calendar settings), expands recurring events inside the sync window,
and upserts them as Project.Event records with origin Google Calendar.
"""

_log = c3.log()

_GOOGLE_HOST = "calendar.google.com"

# Largest calendar feed read, in bytes.
_MAX_FEED_BYTES = 20_000_000


def connectGoogleCalendar(cls, icalUrl):
    url = _checkedUrl(icalUrl)
    # Read the calendar before storing the address, so a wrong address is never saved.
    events, skipped = _readCalendar(url)
    c3.Project.Event.GoogleCalendarConfig.inst().setSecretValue("icalUrl", url)
    return _store(events, skipped)


def syncGoogleCalendar(cls):
    url = c3.Project.Event.GoogleCalendarConfig.inst().secretValue("icalUrl")
    if not url:
        raise ValueError("Google Calendar is not connected. Connect it from the home page calendar first.")
    events, skipped = _readCalendar(url)
    return _store(events, skipped)


def _checkedUrl(icalUrl):
    """Accepts only https iCal addresses on calendar.google.com, so the server never fetches other hosts."""
    from urllib.parse import urlparse

    url = icalUrl.strip()
    if url.lower().startswith("webcal://"):
        url = "https://" + url[len("webcal://"):]
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != _GOOGLE_HOST or "/ical/" not in parsed.path:
        raise ValueError(
            "Use the calendar's iCal address from Google Calendar: Settings › your calendar › Integrate calendar › "
            "Secret address in iCal format. It starts with https://calendar.google.com/calendar/ical/."
        )
    return url


def _readCalendar(url):
    import http.client
    from urllib.parse import urlparse

    parsed = urlparse(url)
    path = parsed.path + ("?" + parsed.query if parsed.query else "")
    # http.client never follows redirects, so the request cannot be sent to another host.
    connection = http.client.HTTPSConnection(_GOOGLE_HOST, timeout=30)
    try:
        connection.request("GET", path, headers={"User-Agent": "ProjectHub/1.0", "Accept": "text/calendar"})
        response = connection.getresponse()
        body = response.read(_MAX_FEED_BYTES)
        status = response.status
    finally:
        connection.close()
    if status != 200:
        raise RuntimeError(
            "Google Calendar answered with HTTP {}. Check the iCal address; resetting it in Google Calendar makes the "
            "old one stop working.".format(status)
        )
    text = body.decode("utf-8", "replace")
    if "BEGIN:VCALENDAR" not in text:
        raise RuntimeError("That address did not return a calendar. Copy the iCal address again from Google Calendar.")
    return _parseEvents(text)


def _unfold(text):
    """Joins iCal continuation lines (lines that start with a space or tab) onto the line before."""
    lines = []
    for raw in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if raw[:1] in (" ", "\t") and lines:
            lines[-1] += raw[1:]
        elif raw:
            lines.append(raw)
    return lines


def _property(line):
    """Splits `NAME;PARAM=x:value` into (NAME, {PARAM: x}, value), honoring quoted parameter values."""
    quoted = False
    split = len(line)
    for index, char in enumerate(line):
        if char == '"':
            quoted = not quoted
        elif char == ":" and not quoted:
            split = index
            break
    head, value = line[:split], line[split + 1:]
    parts = head.split(";")
    params = {}
    for part in parts[1:]:
        if "=" in part:
            key, _, paramValue = part.partition("=")
            params[key.upper()] = paramValue.strip('"')
    return parts[0].upper(), params, value


def _text(value):
    import re

    value = value.replace("\\n", "\n").replace("\\N", "\n").replace("\\,", ",").replace("\\;", ";").replace("\\\\", "\\")
    # Google sometimes stores descriptions as HTML.
    value = re.sub(r"<br\s*/?>", "\n", value, flags=re.I)
    value = re.sub(r"<[^>]+>", "", value)
    return value.strip()


def _zone(params):
    from datetime import timezone
    from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

    tzid = params.get("TZID")
    if not tzid:
        return timezone.utc
    try:
        return ZoneInfo(tzid)
    except (ZoneInfoNotFoundError, ValueError):
        _log.warn("Unknown calendar time zone {}; reading its times as UTC", tzid)
        return timezone.utc


def _datetime(params, value):
    """Returns (UTC datetime, all-day, zone) for an iCal DATE or DATE-TIME value."""
    from datetime import datetime, timezone

    value = value.strip()
    if params.get("VALUE") == "DATE" or (len(value) == 8 and value.isdigit()):
        return datetime.strptime(value[:8], "%Y%m%d").replace(tzinfo=timezone.utc), True, timezone.utc
    if value.endswith("Z"):
        return datetime.strptime(value[:15], "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc), False, timezone.utc
    zone = _zone(params)
    local = datetime.strptime(value[:15], "%Y%m%dT%H%M%S").replace(tzinfo=zone)
    return local.astimezone(timezone.utc), False, zone


def _duration(value):
    import re
    from datetime import timedelta

    match = re.match(r"^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$", value.strip())
    if not match:
        return None
    sign, weeks, days, hours, minutes, seconds = match.groups()
    delta = timedelta(
        weeks=int(weeks or 0), days=int(days or 0), hours=int(hours or 0), minutes=int(minutes or 0),
        seconds=int(seconds or 0),
    )
    return -delta if sign == "-" else delta


def _localUntil(rule, zone):
    """Rewrites UNTIL in the event's local time so dateutil can expand the rule from a local start."""
    import re
    from datetime import datetime, timezone

    def replace(match):
        value = match.group(1)
        if len(value) == 8:
            return "UNTIL=" + value + "T235959"
        if value.endswith("Z"):
            utc = datetime.strptime(value[:15], "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc)
            return "UNTIL=" + utc.astimezone(zone).strftime("%Y%m%dT%H%M%S")
        return "UNTIL=" + value

    return re.sub(r"UNTIL=(\d{8}(?:T\d{6}Z?)?)", replace, rule)


def _parseEvents(text):
    """Returns ([event dicts], skipped) for the VEVENTs that fall inside the sync window."""
    from datetime import datetime, timedelta, timezone
    from dateutil.rrule import rrulestr

    now = datetime.now(timezone.utc)
    windowStart = now - timedelta(days=c3.Project.Event.SYNC_PAST_DAYS)
    windowEnd = now + timedelta(days=c3.Project.Event.SYNC_FUTURE_DAYS)

    blocks, current, depth = [], None, 0
    for line in _unfold(text):
        if line == "BEGIN:VEVENT":
            current, depth = [], 0
        elif line == "END:VEVENT" and current is not None:
            blocks.append(current)
            current = None
        elif current is not None:
            # Skip nested components such as VALARM.
            if line.startswith("BEGIN:"):
                depth += 1
            elif line.startswith("END:"):
                depth -= 1
            elif depth == 0:
                current.append(_property(line))

    parsed, overrides, skipped = [], set(), 0
    for block in blocks:
        props = {}
        for name, params, value in block:
            props.setdefault(name, []).append((params, value))
        first = lambda name: props[name][0] if name in props else (None, None)  # noqa: E731
        try:
            if (first("STATUS")[1] or "").upper() == "CANCELLED":
                continue
            uid = first("UID")[1]
            startParams, startValue = first("DTSTART")
            if not uid or startValue is None:
                skipped += 1
                continue
            start, allDay, zone = _datetime(startParams, startValue)
            endParams, endValue = first("DTEND")
            if endValue is not None:
                end = _datetime(endParams, endValue)[0]
            elif first("DURATION")[1]:
                end = start + (_duration(first("DURATION")[1]) or timedelta(0))
            else:
                end = start + timedelta(days=1) if allDay else start
            recurrenceId = first("RECURRENCE-ID")
            event = {
                "uid": uid,
                "title": _text(first("SUMMARY")[1] or "") or "(No title)",
                "description": _text(first("DESCRIPTION")[1] or "")[:4000],
                "location": _text(first("LOCATION")[1] or "")[:500],
                "start": start,
                "duration": end - start,
                "allDay": allDay,
                "zone": zone,
                "rrule": first("RRULE")[1],
                "exdates": [],
                "recurrenceId": _datetime(*recurrenceId)[0] if recurrenceId[1] else None,
            }
            for params, value in props.get("EXDATE", []):
                for part in value.split(","):
                    event["exdates"].append(_datetime(params, part)[0])
            if event["recurrenceId"] is not None:
                overrides.add((uid, event["recurrenceId"]))
            parsed.append(event)
        except (ValueError, TypeError) as error:
            # One unreadable entry should not stop the rest of the calendar from syncing.
            skipped += 1
            _log.warn("Skipped an unreadable calendar entry: {}", str(error))

    events = []
    for event in parsed:
        try:
            if event["recurrenceId"] is not None or not event["rrule"]:
                starts = [event["start"]]
                instanceIds = [event["uid"] + ("/" + event["recurrenceId"].isoformat() if event["recurrenceId"] else "")]
            else:
                zone = event["zone"]
                localStart = event["start"].astimezone(zone).replace(tzinfo=None)
                rules = rrulestr(_localUntil(event["rrule"], zone), dtstart=localStart, forceset=True)
                for exdate in event["exdates"]:
                    rules.exdate(exdate.astimezone(zone).replace(tzinfo=None))
                low = (windowStart - event["duration"]).astimezone(zone).replace(tzinfo=None)
                high = windowEnd.astimezone(zone).replace(tzinfo=None)
                starts, instanceIds = [], []
                for occurrence in rules.between(low, high, inc=True):
                    utcStart = occurrence.replace(tzinfo=zone).astimezone(timezone.utc)
                    if (event["uid"], utcStart) in overrides:
                        continue
                    starts.append(utcStart)
                    instanceIds.append(event["uid"] + "/" + utcStart.isoformat())
        except (ValueError, TypeError) as error:
            skipped += 1
            _log.warn("Skipped a recurring calendar entry that could not be expanded: {}", str(error))
            continue
        for start, instanceId in zip(starts, instanceIds):
            end = start + event["duration"]
            if end < windowStart or start > windowEnd:
                continue
            events.append(dict(event, start=start, end=end, externalId=instanceId))

    events.sort(key=lambda item: item["start"])
    limit = c3.Project.Event.MAX_CALENDAR_ITEMS
    if len(events) > limit:
        skipped += len(events) - limit
        events = events[:limit]
    return events, skipped


def _startsWord(text, term):
    import re

    return re.search(r"(^|[^a-z0-9_])" + re.escape(term), text) is not None


def _matchProject(matchers, event):
    """The project whose name or calendar keywords appear most often in the event's title and description."""
    text = (event["title"] + "\n" + event["description"]).lower()
    best, bestHits = None, 0
    for projectId, terms in matchers:
        hits = sum(1 for term in terms if _startsWord(text, term))
        if hits > bestHits:
            best, bestHits = projectId, hits
    return best


def _guessKind(event):
    Kind = c3.Project.Event.Kind
    title = event["title"].lower()
    if any(word in title for word in ("deadline", "due ", "due:", "submit")):
        return Kind.DEADLINE
    if any(word in title for word in ("launch", "milestone", "kickoff", "kick-off", "go live", "go-live")):
        return Kind.MILESTONE
    return Kind.REMINDER if event["allDay"] else Kind.MEETING


def _iso(value):
    return value.strftime("%Y-%m-%dT%H:%M:%SZ")


def _store(events, skipped):
    import hashlib
    from datetime import datetime, timedelta, timezone

    google = c3.Project.Event.Origin.GOOGLE_CALENDAR
    matchers = []
    for project in c3.Project.fetch({"include": "id, name, calendarKeywords", "limit": 1000}).objs:
        terms = [term.strip().lower() for term in (project.calendarKeywords or []) if term and term.strip()]
        if project.name and len(project.name.strip()) >= 3:
            terms.append(project.name.strip().lower())
        matchers.append((project.id, terms))

    existing = {}
    for stored in c3.Project.Event.fetchObjStream(
        {"filter": c3.Filter.eq("origin", google), "include": "id, eventKind, startsAt, project.id"}
    ):
        existing[stored.id] = stored

    records, imported, updated, unassigned = [], 0, 0, 0
    newMaterial = set()
    for event in events:
        recordId = "gcal-" + hashlib.sha1(event["externalId"].encode("utf-8")).hexdigest()[:24]
        prior = existing.pop(recordId, None)
        # The user's project and label choices survive every sync.
        projectId = prior.project.id if prior is not None and prior.project else _matchProject(matchers, event)
        record = {
            "id": recordId,
            "name": event["title"][:500],
            "eventKind": prior.eventKind if prior is not None else _guessKind(event),
            "startsAt": _iso(event["start"]),
            "endsAt": _iso(event["end"]) if event["end"] > event["start"] else None,
            "allDay": event["allDay"],
            "location": event["location"] or None,
            "description": event["description"] or None,
            "origin": google,
            "externalId": event["externalId"][:500],
        }
        if projectId:
            record["project"] = {"id": projectId}
        else:
            unassigned += 1
        records.append(c3.Project.Event.make(record))
        if prior is None:
            imported += 1
            if projectId:
                newMaterial.add(projectId)
        else:
            updated += 1

    for chunk in range(0, len(records), 500):
        c3.Project.Event.upsertBatch(records[chunk:chunk + 500])
    if newMaterial:
        c3.Project.markMaterialChanged(sorted(newMaterial))

    # Events gone from the calendar are removed, but only inside the window this sync read.
    now = datetime.now(timezone.utc)
    windowStart = now - timedelta(days=c3.Project.Event.SYNC_PAST_DAYS)
    gone = [
        c3.Project.Event.make({"id": stored.id})
        for stored in existing.values()
        if stored.startsAt is None or str(stored.startsAt)[:19] >= _iso(windowStart)[:19]
    ]
    if gone:
        c3.Project.Event.removeBatch(gone)

    syncedAt = c3.DateTime.now()
    c3.Project.Event.GoogleCalendarConfig.inst().setConfigValue("lastSyncedAt", syncedAt)
    _log.info("Google Calendar sync: {} imported, {} updated, {} removed", imported, updated, len(gone))
    return c3.Project.Event.SyncResult.make(
        {
            "imported": imported,
            "updated": updated,
            "removed": len(gone),
            "unassigned": unassigned,
            "skipped": skipped,
            "syncedAt": syncedAt,
        }
    )
