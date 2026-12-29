"""Google Calendar iCal sync ported directly from Project.Event.py."""

from __future__ import annotations

import hashlib
import http.client
import json
import logging
import re
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlparse
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from dateutil.rrule import rrulestr

from .db import get_config, now_iso, set_config
from .services import mark_material_changed

log = logging.getLogger("morg.calendar")

_GOOGLE_HOST = "calendar.google.com"
_MAX_FEED_BYTES = 20_000_000
SYNC_PAST_DAYS = 60
SYNC_FUTURE_DAYS = 365
MAX_CALENDAR_ITEMS = 1500


def connect_google_calendar(conn: sqlite3.Connection, ical_url: str) -> dict[str, Any]:
    url = _checked_url(ical_url)
    events, skipped = _read_calendar(url)
    set_config(conn, "gcal_ical_url", url)
    return _store(conn, events, skipped)


def sync_google_calendar(conn: sqlite3.Connection) -> dict[str, Any]:
    url = get_config(conn, "gcal_ical_url")
    if not url:
        raise ValueError("Google Calendar is not connected. Connect it from the home page calendar first.")
    events, skipped = _read_calendar(url)
    return _store(conn, events, skipped)


def _checked_url(ical_url: str) -> str:
    url = (ical_url or "").strip()
    if url.lower().startswith("webcal://"):
        url = "https://" + url[len("webcal://"):]
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != _GOOGLE_HOST or "/ical/" not in parsed.path:
        raise ValueError(
            "Use the calendar's iCal address from Google Calendar: Settings > your calendar > Integrate calendar > "
            "Secret address in iCal format. It starts with https://calendar.google.com/calendar/ical/."
        )
    return url


def _read_calendar(url: str) -> tuple[list[dict[str, Any]], int]:
    parsed = urlparse(url)
    path = parsed.path + ("?" + parsed.query if parsed.query else "")
    connection = http.client.HTTPSConnection(_GOOGLE_HOST, timeout=30)
    try:
        connection.request("GET", path, headers={"User-Agent": "M-ORG/1.0", "Accept": "text/calendar"})
        response = connection.getresponse()
        body = response.read(_MAX_FEED_BYTES)
        status = response.status
    finally:
        connection.close()
    if status != 200:
        raise RuntimeError(
            f"Google Calendar answered with HTTP {status}. Check the iCal address; resetting it in Google Calendar "
            "makes the old one stop working."
        )
    text = body.decode("utf-8", "replace")
    if "BEGIN:VCALENDAR" not in text:
        raise RuntimeError("That address did not return a calendar. Copy the iCal address again from Google Calendar.")
    return _parse_events(text)


def _unfold(text: str) -> list[str]:
    lines: list[str] = []
    for raw in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if raw[:1] in (" ", "\t") and lines:
            lines[-1] += raw[1:]
        elif raw:
            lines.append(raw)
    return lines


def _property(line: str) -> tuple[str, dict[str, str], str]:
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
    params: dict[str, str] = {}
    for part in parts[1:]:
        if "=" in part:
            key, _, param_val = part.partition("=")
            params[key.upper()] = param_val.strip('"')
    return parts[0].upper(), params, value


def _text(value: str) -> str:
    value = value.replace("\\n", "\n").replace("\\N", "\n").replace("\\,", ",").replace("\\;", ";").replace("\\\\", "\\")
    value = re.sub(r"<br\s*/?>", "\n", value, flags=re.I)
    value = re.sub(r"<[^>]+>", "", value)
    return value.strip()


def _zone(params: dict[str, str]) -> Any:
    tzid = params.get("TZID")
    if not tzid:
        return timezone.utc
    try:
        return ZoneInfo(tzid)
    except (ZoneInfoNotFoundError, ValueError):
        log.warning("Unknown calendar time zone %s; reading its times as UTC", tzid)
        return timezone.utc


def _datetime(params: dict[str, str], value: str) -> tuple[datetime, bool, Any]:
    value = value.strip()
    if params.get("VALUE") == "DATE" or (len(value) == 8 and value.isdigit()):
        return datetime.strptime(value[:8], "%Y%m%d").replace(tzinfo=timezone.utc), True, timezone.utc
    if value.endswith("Z"):
        return datetime.strptime(value[:15], "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc), False, timezone.utc
    zone = _zone(params)
    local = datetime.strptime(value[:15], "%Y%m%dT%H%M%S").replace(tzinfo=zone)
    return local.astimezone(timezone.utc), False, zone


def _duration(value: str) -> timedelta | None:
    match = re.match(r"^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$", value.strip())
    if not match:
        return None
    sign, weeks, days, hours, minutes, seconds = match.groups()
    delta = timedelta(
        weeks=int(weeks or 0),
        days=int(days or 0),
        hours=int(hours or 0),
        minutes=int(minutes or 0),
        seconds=int(seconds or 0),
    )
    return -delta if sign == "-" else delta


def _local_until(rule: str, zone: Any) -> str:
    def replace(match: re.Match[str]) -> str:
        value = match.group(1)
        if len(value) == 8:
            return "UNTIL=" + value + "T235959"
        if value.endswith("Z"):
            utc = datetime.strptime(value[:15], "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc)
            return "UNTIL=" + utc.astimezone(zone).strftime("%Y%m%dT%H%M%S")
        return "UNTIL=" + value

    return re.sub(r"UNTIL=(\d{8}(?:T\d{6}Z?)?)", replace, rule)


def _parse_events(text: str) -> tuple[list[dict[str, Any]], int]:
    now = datetime.now(timezone.utc)
    window_start = now - timedelta(days=SYNC_PAST_DAYS)
    window_end = now + timedelta(days=SYNC_FUTURE_DAYS)

    blocks, current, depth = [], None, 0
    for line in _unfold(text):
        if line == "BEGIN:VEVENT":
            current, depth = [], 0
        elif line == "END:VEVENT" and current is not None:
            blocks.append(current)
            current = None
        elif current is not None:
            if line.startswith("BEGIN:"):
                depth += 1
            elif line.startswith("END:"):
                depth -= 1
            elif depth == 0:
                current.append(_property(line))

    parsed, overrides, skipped = [], set(), 0
    for block in blocks:
        props: dict[str, list[tuple[dict[str, str], str]]] = {}
        for name, params, value in block:
            props.setdefault(name, []).append((params, value))

        def first(name: str) -> tuple[dict[str, str], str | None]:
            return props[name][0] if name in props else ({}, None)

        try:
            if (first("STATUS")[1] or "").upper() == "CANCELLED":
                continue
            uid = first("UID")[1]
            start_params, start_value = first("DTSTART")
            if not uid or start_value is None:
                skipped += 1
                continue
            start, all_day, zone = _datetime(start_params, start_value)
            end_params, end_value = first("DTEND")
            if end_value is not None:
                end = _datetime(end_params, end_value)[0]
            elif first("DURATION")[1]:
                end = start + (_duration(first("DURATION")[1] or "") or timedelta(0))
            else:
                end = start + timedelta(days=1) if all_day else start
            rec_params, rec_val = first("RECURRENCE-ID")
            event = {
                "uid": uid,
                "title": _text(first("SUMMARY")[1] or "") or "(No title)",
                "description": _text(first("DESCRIPTION")[1] or "")[:4000],
                "location": _text(first("LOCATION")[1] or "")[:500],
                "start": start,
                "duration": end - start,
                "allDay": all_day,
                "zone": zone,
                "rrule": first("RRULE")[1],
                "exdates": [],
                "recurrenceId": _datetime(rec_params, rec_val)[0] if rec_val else None,
            }
            for params, value in props.get("EXDATE", []):
                for part in value.split(","):
                    event["exdates"].append(_datetime(params, part)[0])
            if event["recurrenceId"] is not None:
                overrides.add((uid, event["recurrenceId"]))
            parsed.append(event)
        except (ValueError, TypeError) as error:
            skipped += 1
            log.warning("Skipped unreadable calendar entry: %s", error)

    events: list[dict[str, Any]] = []
    for event in parsed:
        try:
            if event["recurrenceId"] is not None or not event["rrule"]:
                starts = [event["start"]]
                instance_ids = [
                    event["uid"] + ("/" + event["recurrenceId"].isoformat() if event["recurrenceId"] else "")
                ]
            else:
                zone = event["zone"]
                local_start = event["start"].astimezone(zone).replace(tzinfo=None)
                rules = rrulestr(_local_until(event["rrule"], zone), dtstart=local_start, forceset=True)
                for exdate in event["exdates"]:
                    rules.exdate(exdate.astimezone(zone).replace(tzinfo=None))
                low = (window_start - event["duration"]).astimezone(zone).replace(tzinfo=None)
                high = window_end.astimezone(zone).replace(tzinfo=None)
                starts, instance_ids = [], []
                for occurrence in rules.between(low, high, inc=True):
                    utc_start = occurrence.replace(tzinfo=zone).astimezone(timezone.utc)
                    if (event["uid"], utc_start) in overrides:
                        continue
                    starts.append(utc_start)
                    instance_ids.append(event["uid"] + "/" + utc_start.isoformat())
        except (ValueError, TypeError) as error:
            skipped += 1
            log.warning("Skipped recurring calendar entry: %s", error)
            continue
        for start, instance_id in zip(starts, instance_ids):
            end = start + event["duration"]
            if end < window_start or start > window_end:
                continue
            events.append(dict(event, start=start, end=end, externalId=instance_id))

    events.sort(key=lambda item: item["start"])
    if len(events) > MAX_CALENDAR_ITEMS:
        skipped += len(events) - MAX_CALENDAR_ITEMS
        events = events[:MAX_CALENDAR_ITEMS]
    return events, skipped


def _starts_word(text: str, term: str) -> bool:
    return re.search(r"(^|[^a-z0-9_])" + re.escape(term), text) is not None


def _match_project(matchers: list[tuple[str, list[str]]], event: dict[str, Any]) -> str | None:
    text = (event["title"] + "\n" + event["description"]).lower()
    best, best_hits = None, 0
    for project_id, terms in matchers:
        hits = sum(1 for term in terms if _starts_word(text, term))
        if hits > best_hits:
            best, best_hits = project_id, hits
    return best


def _guess_kind(event: dict[str, Any]) -> str:
    title = event["title"].lower()
    if any(word in title for word in ("deadline", "due ", "due:", "submit")):
        return "Deadline"
    if any(word in title for word in ("launch", "milestone", "kickoff", "kick-off", "go live", "go-live")):
        return "Milestone"
    return "Reminder" if event["allDay"] else "Meeting"


def _iso(value: datetime) -> str:
    return value.strftime("%Y-%m-%dT%H:%M:%SZ")


def _store(conn: sqlite3.Connection, events: list[dict[str, Any]], skipped: int) -> dict[str, Any]:
    matchers: list[tuple[str, list[str]]] = []
    for row in conn.execute("SELECT id, name, calendar_keywords FROM projects").fetchall():
        kws = json.loads(row["calendar_keywords"]) if row["calendar_keywords"] else []
        terms = [str(t).strip().lower() for t in kws if t and str(t).strip()]
        if row["name"] and len(row["name"].strip()) >= 3:
            terms.append(row["name"].strip().lower())
        matchers.append((row["id"], terms))

    existing = {
        row["id"]: row
        for row in conn.execute(
            "SELECT id, event_kind, starts_at, project_id FROM events WHERE origin = 'Google Calendar'"
        ).fetchall()
    }

    now = now_iso()
    imported, updated, unassigned = 0, 0, 0
    new_material: set[str] = set()

    for event in events:
        record_id = "gcal-" + hashlib.sha1(event["externalId"].encode("utf-8")).hexdigest()[:24]
        prior = existing.pop(record_id, None)
        project_id = prior["project_id"] if (prior is not None and prior["project_id"]) else _match_project(matchers, event)
        event_kind = prior["event_kind"] if prior is not None else _guess_kind(event)
        starts_at = _iso(event["start"])
        ends_at = _iso(event["end"]) if event["end"] > event["start"] else None

        if not project_id:
            unassigned += 1

        conn.execute(
            """
            INSERT INTO events (
                id, project_id, name, event_kind, starts_at, ends_at, all_day,
                location, description, origin, external_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Google Calendar', ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                project_id = excluded.project_id,
                name = excluded.name,
                event_kind = excluded.event_kind,
                starts_at = excluded.starts_at,
                ends_at = excluded.ends_at,
                all_day = excluded.all_day,
                location = excluded.location,
                description = excluded.description,
                external_id = excluded.external_id,
                updated_at = excluded.updated_at
            """,
            (
                record_id,
                project_id,
                event["title"][:500],
                event_kind,
                starts_at,
                ends_at,
                1 if event["allDay"] else 0,
                event["location"] or None,
                event["description"] or None,
                event["externalId"][:500],
                now,
                now,
            ),
        )
        if prior is None:
            imported += 1
            if project_id:
                new_material.add(project_id)
        else:
            updated += 1

    if new_material:
        mark_material_changed(conn, sorted(new_material))

    window_start_iso = _iso(datetime.now(timezone.utc) - timedelta(days=SYNC_PAST_DAYS))[:19]
    gone_ids = [
        stored["id"]
        for stored in existing.values()
        if stored["starts_at"] is None or str(stored["starts_at"])[:19] >= window_start_iso
    ]
    if gone_ids:
        placeholders = ",".join("?" for _ in gone_ids)
        conn.execute(f"DELETE FROM events WHERE id IN ({placeholders})", tuple(gone_ids))

    synced_at = now_iso()
    set_config(conn, "gcal_last_synced_at", synced_at)
    return {
        "imported": imported,
        "updated": updated,
        "removed": len(gone_ids),
        "unassigned": unassigned,
        "skipped": skipped,
        "syncedAt": synced_at,
    }
