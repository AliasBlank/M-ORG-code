"""Core business logic ported from Project.js, Project.Event.js, and AccountSummary.js."""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any

from .config import settings
from .db import (
    accessible_project_ids,
    create_entity,
    get_config,
    get_entity,
    now_iso,
    set_config,
)

OVERDUE_DAYS = 14
MAX_CALENDAR_ITEMS = 1500
MAX_NAME_LENGTH = 60
OPEN_TODO_STATUSES = ("To do (user)", "In progress (user)", "Ready for review", "Blocked")


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        try:
            dt = datetime.strptime(text[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
            return dt
        except ValueError:
            return None


def _distinct_rules(values: list[str] | None) -> list[str]:
    if not values:
        return []
    seen: set[str] = set()
    out: list[str] = []
    for raw in values:
        rule = str(raw).strip()
        key = rule.lower()
        if rule and key not in seen:
            seen.add(key)
            out.append(rule)
    return out


def _word_start_pattern(keyword: str) -> re.Pattern[str]:
    return re.compile(r"(^|[^A-Za-z0-9_])" + re.escape(keyword), re.IGNORECASE)


def mark_material_changed(conn: sqlite3.Connection, project_ids: list[str]) -> None:
    unique = [pid for pid in dict.fromkeys(project_ids) if pid]
    if not unique:
        return
    now = now_iso()
    placeholders = ",".join("?" for _ in unique)
    conn.execute(
        f"UPDATE projects SET material_updated_at = ?, updated_at = ? WHERE id IN ({placeholders})",
        (now, now, *unique),
    )


def projects_for_email(conn: sqlite3.Connection, email: dict[str, Any]) -> list[str]:
    text = f"{email.get('subject') or ''}\n{email.get('body') or ''}"
    sender_blob = f"{email.get('fromAddress') or ''} {email.get('fromName') or ''}".lower()
    rows = conn.execute("SELECT id, email_keywords, email_senders FROM projects").fetchall()
    matched_ids: list[str] = []
    for row in rows:
        keywords = _distinct_rules(json.loads(row["email_keywords"]) if row["email_keywords"] else [])
        senders = _distinct_rules(json.loads(row["email_senders"]) if row["email_senders"] else [])
        by_sender = any(s.lower() in sender_blob for s in senders)
        by_keyword = by_sender or any(_word_start_pattern(k).search(text) for k in keywords)
        if by_sender or by_keyword:
            matched_ids.append(row["id"])
    return matched_ids


def matching_emails(conn: sqlite3.Connection, project_id: str, limit: int = 50) -> list[dict[str, Any]]:
    project = get_entity(conn, "Project", project_id)
    if not project:
        return []
    keywords = _distinct_rules(project.get("emailKeywords"))
    senders = _distinct_rules(project.get("emailSenders"))
    if not keywords and not senders:
        return []

    patterns = {k: _word_start_pattern(k) for k in keywords}
    rows = conn.execute(
        "SELECT * FROM inbox_emails ORDER BY received_at DESC, id ASC LIMIT 1000"
    ).fetchall()

    matches: list[dict[str, Any]] = []
    wanted = int(limit or 50)
    for row in rows:
        if len(matches) >= wanted:
            break
        text = f"{row['subject'] or ''}\n{row['body'] or ''}"
        sender_blob = f"{row['from_address'] or ''} {row['from_name'] or ''}".lower()
        matched_kw = [k for k in keywords if patterns[k].search(text)]
        matched_sd = [s for s in senders if s.lower() in sender_blob]
        if matched_kw or matched_sd:
            email_obj = {
                "id": row["id"],
                "fromAddress": row["from_address"],
                "fromName": row["from_name"],
                "toAddresses": json.loads(row["to_addresses"]) if row["to_addresses"] else [],
                "subject": row["subject"],
                "body": row["body"],
                "receivedAt": row["received_at"],
                "meta": {
                    "created": row["created_at"],
                    "updated": row["updated_at"],
                    "createdBy": row["created_by"],
                    "updatedBy": row["updated_by"],
                },
            }
            matches.append(
                {
                    "email": email_obj,
                    "matchedKeywords": matched_kw,
                    "matchedSenders": matched_sd,
                }
            )
    return matches


def clear_chat(conn: sqlite3.Connection, project_id: str) -> int:
    cur = conn.execute("DELETE FROM chat_messages WHERE project_id = ?", (project_id,))
    return cur.rowcount


def reorder_projects(conn: sqlite3.Connection, project_ids: list[str]) -> int:
    seen: set[str] = set()
    position = 0
    now = now_iso()
    for pid in project_ids:
        if pid and pid not in seen:
            seen.add(pid)
            conn.execute(
                "UPDATE projects SET sidebar_order = ?, updated_at = ? WHERE id = ?",
                (position, now, pid),
            )
            position += 1
    return position


def remove_project_cascade(conn: sqlite3.Connection, project_id: str) -> bool:
    for table in (
        "project_members",
        "slack_channels",
        "slack_messages",
        "meeting_docs",
        "drive_links",
        "notes",
        "chat_messages",
        "events",
        "critical_messages",
        "tasks",
    ):
        conn.execute(f"DELETE FROM {table} WHERE project_id = ?", (project_id,))
    cur = conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
    return cur.rowcount > 0


def import_slack_messages(
    conn: sqlite3.Connection, project_id: str, messages: list[dict[str, Any]], channel_id: str | None = None
) -> dict[str, int]:
    thread_id = "paste-" + hashlib.sha1(f"{project_id}|{now_iso()}".encode("utf-8")).hexdigest()[:12]
    seen: set[str] = set()
    skipped = 0
    candidates: list[dict[str, Any]] = []

    for msg in messages or []:
        text = str(msg.get("text") or "").strip()
        author = str(msg.get("author") or "").strip() or "Unknown"
        if not text:
            skipped += 1
            continue
        posted_at = msg.get("postedAt")
        minute = str(posted_at)[:16] if posted_at else ""
        key_str = "|".join([project_id, author.lower(), minute, re.sub(r"\s+", " ", text)])
        msg_id = "slack-" + hashlib.sha1(key_str.encode("utf-8")).hexdigest()[:16]
        if msg_id in seen:
            skipped += 1
            continue
        seen.add(msg_id)
        candidates.append({"id": msg_id, "author": author[:200], "text": text, "postedAt": posted_at})

    added = 0
    for c in candidates:
        exists = conn.execute("SELECT 1 FROM slack_messages WHERE id = ?", (c["id"],)).fetchone()
        if exists:
            skipped += 1
            continue
        rec: dict[str, Any] = {
            "id": c["id"],
            "project": {"id": project_id},
            "author": c["author"],
            "text": c["text"],
            "threadId": thread_id,
        }
        if c["postedAt"]:
            rec["postedAt"] = c["postedAt"]
        if channel_id:
            rec["channel"] = {"id": channel_id}
        create_entity(conn, "Project.SlackMessage", rec)
        added += 1

    if added > 0:
        mark_material_changed(conn, [project_id])
    return {"added": added, "skipped": skipped}


def critical_items(conn: sqlite3.Connection, within_days: int = 14, user_id: str | None = None) -> list[dict[str, Any]]:
    now = datetime.now(timezone.utc)
    window_start = now - timedelta(days=OVERDUE_DAYS)
    window_end = now + timedelta(days=int(within_days or 14))

    allowed = set(accessible_project_ids(conn, user_id)) if user_id else None
    projects: dict[str, sqlite3.Row] = {
        r["id"]: r
        for r in conn.execute("SELECT id, name, color, status, target_date FROM projects").fetchall()
        if allowed is None or r["id"] in allowed
    }
    decisions: dict[str, sqlite3.Row] = {}
    marked: list[sqlite3.Row] = []
    for row in conn.execute("SELECT * FROM critical_messages").fetchall():
        decisions[row["id"]] = row
        if row["source_kind"] not in ("Deadline", "Project target"):
            marked.append(row)

    entries: list[dict[str, Any]] = []

    def add_deadline(
        proj: sqlite3.Row, kind: str, source_id: str, title: str, detail: str | None, due_iso: str
    ) -> None:
        key = f"{proj['id']}|{kind}|{source_id}"
        decision = decisions.get(key)
        if decision and decision["state"] == "Dismissed":
            return
        entries.append(
            {
                "key": key,
                "project": {"id": proj["id"], "name": proj["name"], "color": proj["color"]},
                "sourceKind": kind,
                "sourceId": source_id,
                "title": title,
                "detail": detail,
                "occursAt": due_iso,
                "state": decision["state"] if decision else "Open",
                "messageId": decision["id"] if decision else None,
                "_deadline": True,
            }
        )

    for ev in conn.execute(
        "SELECT id, name, starts_at, description, project_id FROM events "
        "WHERE event_kind = 'Deadline' AND project_id IS NOT NULL"
    ).fetchall():
        dt = _parse_iso(ev["starts_at"])
        if dt and window_start <= dt <= window_end and ev["project_id"] in projects:
            add_deadline(
                projects[ev["project_id"]],
                "Deadline",
                ev["id"],
                ev["name"] or "Deadline",
                ev["description"],
                ev["starts_at"],
            )

    for pid, proj in projects.items():
        if proj["status"] == "Completed" or not proj["target_date"]:
            continue
        dt = _parse_iso(proj["target_date"])
        if dt and window_start <= dt <= window_end:
            add_deadline(
                proj,
                "Project target",
                pid,
                f"{proj['name'] or 'Project'} target date",
                None,
                proj["target_date"],
            )

    for m in marked:
        if m["state"] == "Dismissed":
            continue
        proj = projects.get(m["project_id"])
        if not proj:
            continue
        entries.append(
            {
                "key": m["id"],
                "project": {"id": proj["id"], "name": proj["name"], "color": proj["color"]},
                "sourceKind": m["source_kind"],
                "sourceId": m["source_id"],
                "title": m["name"] or "Critical message",
                "detail": m["detail"],
                "occursAt": m["source_date"] or m["created_at"],
                "state": m["state"],
                "messageId": m["id"],
                "_deadline": False,
            }
        )

    def sort_key(e: dict[str, Any]) -> tuple[int, int, float]:
        pinned = 0 if e["state"] == "Pinned" else 1
        is_deadline = 0 if e["_deadline"] else 1
        dt = _parse_iso(e.get("occursAt"))
        ts = dt.timestamp() if dt else 0.0
        return (pinned, is_deadline, ts if e["_deadline"] else -ts)

    entries.sort(key=sort_key)
    for e in entries:
        e.pop("_deadline", None)
    return entries


def calendar_items(conn: sqlite3.Connection, range_start: str, range_end: str, user_id: str | None = None) -> list[dict[str, Any]]:
    start_dt = _parse_iso(range_start)
    end_dt = _parse_iso(range_end)
    if not start_dt or not end_dt:
        return []

    allowed = set(accessible_project_ids(conn, user_id)) if user_id else None
    projects = {
        r["id"]: r
        for r in conn.execute("SELECT id, name, color, start_date, target_date FROM projects").fetchall()
        if allowed is None or r["id"] in allowed
    }

    def proj_ref(pid: str | None) -> dict[str, Any] | None:
        p = projects.get(pid) if pid else None
        return {"id": p["id"], "name": p["name"], "color": p["color"]} if p else None

    entries: list[dict[str, Any]] = []

    for ev in conn.execute("SELECT * FROM events ORDER BY starts_at ASC, id ASC").fetchall():
        if allowed is not None:
            if ev["project_id"]:
                if ev["project_id"] not in allowed:
                    continue
            elif ev["created_by"] != user_id:
                continue
        ev_start = _parse_iso(ev["starts_at"])
        ev_end = _parse_iso(ev["ends_at"]) or ev_start
        if not ev_start:
            continue
        if ev_start <= end_dt and (ev_end >= start_dt):
            entries.append(
                {
                    "key": f"event:{ev['id']}",
                    "source": "Event",
                    "title": ev["name"] or "Untitled event",
                    "eventKind": ev["event_kind"],
                    "startsAt": ev["starts_at"],
                    "endsAt": ev["ends_at"],
                    "allDay": bool(ev["all_day"]),
                    "project": proj_ref(ev["project_id"]),
                    "eventId": ev["id"],
                    "origin": ev["origin"],
                    "location": ev["location"],
                    "description": ev["description"],
                }
            )

    for doc in conn.execute(
        "SELECT id, name, meeting_date, attendees, project_id FROM meeting_docs WHERE meeting_date IS NOT NULL"
    ).fetchall():
        if allowed is not None and doc["project_id"] not in allowed:
            continue
        dt = _parse_iso(doc["meeting_date"])
        if dt and start_dt <= dt <= end_dt:
            entries.append(
                {
                    "key": f"meeting:{doc['id']}",
                    "source": "Meeting doc",
                    "title": doc["name"] or "Meeting",
                    "eventKind": "Meeting",
                    "startsAt": doc["meeting_date"],
                    "allDay": "T00:00:00" in str(doc["meeting_date"]),
                    "project": proj_ref(doc["project_id"]),
                    "meetingDocId": doc["id"],
                    "description": f"Attendees: {doc['attendees']}" if doc["attendees"] else None,
                }
            )

    for pid, p in projects.items():
        s_dt = _parse_iso(p["start_date"])
        if s_dt and start_dt <= s_dt <= end_dt:
            entries.append(
                {
                    "key": f"start:{pid}",
                    "source": "Project start",
                    "title": f"{p['name'] or 'Project'} starts",
                    "eventKind": "Milestone",
                    "startsAt": p["start_date"],
                    "allDay": True,
                    "project": proj_ref(pid),
                }
            )
        t_dt = _parse_iso(p["target_date"])
        if t_dt and start_dt <= t_dt <= end_dt:
            entries.append(
                {
                    "key": f"target:{pid}",
                    "source": "Project target",
                    "title": f"{p['name'] or 'Project'} target date",
                    "eventKind": "Deadline",
                    "startsAt": p["target_date"],
                    "allDay": True,
                    "project": proj_ref(pid),
                }
            )

    entries.sort(key=lambda item: (_parse_iso(item["startsAt"]) or datetime.min.replace(tzinfo=timezone.utc)).timestamp())
    return entries[:MAX_CALENDAR_ITEMS]


def google_calendar_status(conn: sqlite3.Connection) -> dict[str, Any]:
    url = get_config(conn, "gcal_ical_url")
    last_synced = get_config(conn, "gcal_last_synced_at")
    row = conn.execute("SELECT COUNT(*) AS cnt FROM events WHERE origin = 'Google Calendar'").fetchone()
    return {
        "connected": bool(url),
        "lastSyncedAt": last_synced,
        "eventCount": int(row["cnt"]) if row else 0,
    }


def disconnect_google_calendar(conn: sqlite3.Connection) -> int:
    set_config(conn, "gcal_ical_url", None)
    set_config(conn, "gcal_last_synced_at", None)
    cur = conn.execute("DELETE FROM events WHERE origin = 'Google Calendar'")
    return cur.rowcount


def account_summary_for_current_user(conn: sqlite3.Connection, user: dict[str, Any] | None = None) -> dict[str, Any]:
    if user:
        user_id = user["id"]
        username = user.get("username") or user_id
        first = (user.get("first_name") or "").strip()
        last = (user.get("last_name") or "").strip()
        email = user.get("email")
        member_since_user = user.get("created_at")
        auth_provider = user.get("auth_provider") or "password"
        gemini_key_set = bool((user.get("gemini_api_key") or "").strip())
    else:
        user_id = settings.USER_ID
        username = user_id
        first = settings.USER_FIRST_NAME
        last = settings.USER_LAST_NAME
        email = settings.USER_EMAIL
        member_since_user = None
        auth_provider = "password"
        gemini_key_set = False

    full_name = f"{first} {last}".strip() or username
    pids = accessible_project_ids(conn, user_id)

    if pids:
        ph = ",".join("?" for _ in pids)
        first_proj = conn.execute(f"SELECT created_at FROM projects WHERE id IN ({ph}) ORDER BY created_at ASC LIMIT 1", tuple(pids)).fetchone()
        latest_proj = conn.execute(f"SELECT updated_at FROM projects WHERE id IN ({ph}) ORDER BY updated_at DESC LIMIT 1", tuple(pids)).fetchone()
        project_count = len(pids)
        active_count = conn.execute(
            f"SELECT COUNT(*) AS c FROM projects WHERE id IN ({ph}) AND (status IS NULL OR status != 'Completed')", tuple(pids)
        ).fetchone()["c"]
        created_count = conn.execute(
            f"SELECT COUNT(*) AS c FROM projects WHERE COALESCE(owner_id, created_by) = ?", (user_id,)
        ).fetchone()["c"]
        s_ph = ",".join("?" for _ in OPEN_TODO_STATUSES)
        open_todos = conn.execute(
            f"SELECT COUNT(*) AS c FROM tasks WHERE project_id IN ({ph}) AND status IN ({s_ph})", (*pids, *OPEN_TODO_STATUSES)
        ).fetchone()["c"]
        review_todos = conn.execute(
            f"SELECT COUNT(*) AS c FROM tasks WHERE project_id IN ({ph}) AND status = 'Ready for review'", tuple(pids)
        ).fetchone()["c"]
        completed_todos = conn.execute(
            f"SELECT COUNT(*) AS c FROM tasks WHERE project_id IN ({ph}) AND status = 'Completed'", tuple(pids)
        ).fetchone()["c"]
    else:
        first_proj = None
        latest_proj = None
        project_count = 0
        active_count = 0
        created_count = 0
        open_todos = 0
        review_todos = 0
        completed_todos = 0

    return {
        "userId": user_id,
        "username": username,
        "displayName": full_name,
        "firstName": first or None,
        "lastName": last or None,
        "signInName": f"@{username}",
        "hasCustomName": False,
        "email": email,
        "authProvider": auth_provider,
        "geminiApiKeySet": gemini_key_set,
        "roles": ["Member"],
        "isAdmin": False,
        "environment": settings.APP_ENVIRONMENT,
        "application": settings.APP_NAME,
        "projectCount": int(project_count),
        "activeProjectCount": int(active_count),
        "projectsCreated": int(created_count),
        "openTodoCount": int(open_todos),
        "reviewTodoCount": int(review_todos),
        "completedTodoCount": int(completed_todos),
        "memberSince": member_since_user or (first_proj["created_at"] if first_proj else None),
        "lastActivityAt": latest_proj["updated_at"] if latest_proj else None,
    }


def _clean_name(value: Any, label: str) -> str:
    name = re.sub(r"\s+", " ", "" if value is None else str(value)).strip()
    if len(name) > MAX_NAME_LENGTH:
        raise ValueError(f"{label} can be at most {MAX_NAME_LENGTH} characters.")
    return name


def update_account_name(conn: sqlite3.Connection, first_name: Any, last_name: Any, user: dict[str, Any] | None = None) -> dict[str, Any]:
    user_id = user["id"] if user else settings.USER_ID
    first = _clean_name(first_name, "First name")
    last = _clean_name(last_name, "Last name")
    if not first:
        raise ValueError("Enter a first name.")
    conn.execute(
        "UPDATE users SET first_name = ?, last_name = ?, updated_at = ? WHERE id = ?",
        (first, last or None, now_iso(), user_id),
    )
    refreshed = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return account_summary_for_current_user(conn, dict(refreshed) if refreshed else user)
