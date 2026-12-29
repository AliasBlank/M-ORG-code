"""SQLite database layer with C3-compatible entity serialization, filters, and CRUD."""

from __future__ import annotations

import json
import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from .config import settings

# Entity metadata mapping: C3 type name -> table name, column spec
# Each column spec entry: (c3_field, db_col, kind)
# kind in: "str", "int", "bool", "json", "ref" (ref stores id in db_col and serializes as {"id": val})
ENTITY_SPECS: dict[str, dict[str, Any]] = {
    "Project": {
        "table": "projects",
        "fields": [
            ("id", "id", "str"),
            ("name", "name", "str"),
            ("description", "description", "str"),
            ("status", "status", "str"),
            ("startDate", "start_date", "str"),
            ("targetDate", "target_date", "str"),
            ("googleAccountEmail", "google_account_email", "str"),
            ("emailKeywords", "email_keywords", "json"),
            ("emailSenders", "email_senders", "json"),
            ("color", "color", "str"),
            ("calendarKeywords", "calendar_keywords", "json"),
            ("sidebarOrder", "sidebar_order", "int"),
            ("overviewCardOrder", "overview_card_order", "json"),
            ("hiddenOverviewCards", "hidden_overview_cards", "json"),
            ("agentInstructions", "agent_instructions", "str"),
            ("aiSummary", "ai_summary", "str"),
            ("aiSummaryGeneratedAt", "ai_summary_generated_at", "str"),
            ("todosGeneratedAt", "todos_generated_at", "str"),
            ("materialUpdatedAt", "material_updated_at", "str"),
            ("ownerId", "owner_id", "str"),
        ],
    },
    "Project.SlackChannel": {
        "table": "slack_channels",
        "fields": [
            ("id", "id", "str"),
            ("project", "project_id", "ref"),
            ("name", "name", "str"),
            ("channelUrl", "channel_url", "str"),
            ("purpose", "purpose", "str"),
        ],
    },
    "Project.SlackMessage": {
        "table": "slack_messages",
        "fields": [
            ("id", "id", "str"),
            ("project", "project_id", "ref"),
            ("channel", "channel_id", "ref"),
            ("author", "author", "str"),
            ("text", "text", "str"),
            ("postedAt", "posted_at", "str"),
            ("threadId", "thread_id", "str"),
        ],
    },
    "Project.MeetingDoc": {
        "table": "meeting_docs",
        "fields": [
            ("id", "id", "str"),
            ("project", "project_id", "ref"),
            ("name", "name", "str"),
            ("meetingDate", "meeting_date", "str"),
            ("docUrl", "doc_url", "str"),
            ("attendees", "attendees", "str"),
            ("notes", "notes", "str"),
        ],
    },
    "Project.DriveLink": {
        "table": "drive_links",
        "fields": [
            ("id", "id", "str"),
            ("project", "project_id", "ref"),
            ("name", "name", "str"),
            ("url", "url", "str"),
            ("linkKind", "link_kind", "str"),
            ("description", "description", "str"),
        ],
    },
    "Project.Note": {
        "table": "notes",
        "fields": [
            ("id", "id", "str"),
            ("project", "project_id", "ref"),
            ("name", "name", "str"),
            ("content", "content", "str"),
            ("fileName", "file_name", "str"),
        ],
    },
    "Project.ChatMessage": {
        "table": "chat_messages",
        "fields": [
            ("id", "id", "str"),
            ("project", "project_id", "ref"),
            ("role", "role", "str"),
            ("content", "content", "str"),
        ],
    },
    "InboxEmail": {
        "table": "inbox_emails",
        "fields": [
            ("id", "id", "str"),
            ("fromAddress", "from_address", "str"),
            ("fromName", "from_name", "str"),
            ("toAddresses", "to_addresses", "json"),
            ("subject", "subject", "str"),
            ("body", "body", "str"),
            ("receivedAt", "received_at", "str"),
        ],
    },
    "Project.Event": {
        "table": "events",
        "fields": [
            ("id", "id", "str"),
            ("project", "project_id", "ref"),
            ("name", "name", "str"),
            ("eventKind", "event_kind", "str"),
            ("startsAt", "starts_at", "str"),
            ("endsAt", "ends_at", "str"),
            ("allDay", "all_day", "bool"),
            ("location", "location", "str"),
            ("description", "description", "str"),
            ("origin", "origin", "str"),
            ("externalId", "external_id", "str"),
        ],
    },
    "Project.CriticalMessage": {
        "table": "critical_messages",
        "fields": [
            ("id", "id", "str"),
            ("project", "project_id", "ref"),
            ("sourceKind", "source_kind", "str"),
            ("sourceId", "source_id", "str"),
            ("name", "name", "str"),
            ("detail", "detail", "str"),
            ("sourceDate", "source_date", "str"),
            ("state", "state", "str"),
        ],
    },
    "Project.Task": {
        "table": "tasks",
        "fields": [
            ("id", "id", "str"),
            ("project", "project_id", "ref"),
            ("name", "name", "str"),
            ("status", "status", "str"),
            ("suggestedStatus", "suggested_status", "str"),
            ("priority", "priority", "int"),
            ("dueDate", "due_date", "str"),
            ("details", "details", "str"),
            ("origin", "origin", "str"),
            ("sourceLabel", "source_label", "str"),
            ("blockedReason", "blocked_reason", "str"),
            ("agentOutput", "agent_output", "str"),
            ("agentRanAt", "agent_ran_at", "str"),
            ("reviewFeedback", "review_feedback", "str"),
            ("completedAt", "completed_at", "str"),
        ],
    },
}

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT,
    description TEXT,
    status TEXT,
    start_date TEXT,
    target_date TEXT,
    google_account_email TEXT,
    email_keywords TEXT,
    email_senders TEXT,
    color TEXT,
    calendar_keywords TEXT,
    sidebar_order INTEGER,
    overview_card_order TEXT,
    hidden_overview_cards TEXT,
    agent_instructions TEXT,
    ai_summary TEXT,
    ai_summary_generated_at TEXT,
    todos_generated_at TEXT,
    material_updated_at TEXT,
    owner_id TEXT,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);

CREATE TABLE IF NOT EXISTS slack_channels (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    name TEXT,
    channel_url TEXT,
    purpose TEXT,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_slack_channels_project ON slack_channels(project_id);

CREATE TABLE IF NOT EXISTS slack_messages (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    channel_id TEXT,
    author TEXT NOT NULL,
    text TEXT NOT NULL,
    posted_at TEXT,
    thread_id TEXT,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_slack_messages_project ON slack_messages(project_id);

CREATE TABLE IF NOT EXISTS meeting_docs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    name TEXT,
    meeting_date TEXT,
    doc_url TEXT,
    attendees TEXT,
    notes TEXT,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_meeting_docs_project ON meeting_docs(project_id);

CREATE TABLE IF NOT EXISTS drive_links (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    name TEXT,
    url TEXT NOT NULL,
    link_kind TEXT,
    description TEXT,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_drive_links_project ON drive_links(project_id);

CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    name TEXT,
    content TEXT NOT NULL,
    file_name TEXT,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_notes_project ON notes(project_id);

CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_project ON chat_messages(project_id);

CREATE TABLE IF NOT EXISTS inbox_emails (
    id TEXT PRIMARY KEY,
    from_address TEXT NOT NULL,
    from_name TEXT,
    to_addresses TEXT,
    subject TEXT NOT NULL,
    body TEXT,
    received_at TEXT NOT NULL,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_inbox_emails_received ON inbox_emails(received_at);

CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    project_id TEXT,
    name TEXT,
    event_kind TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    ends_at TEXT,
    all_day INTEGER DEFAULT 0,
    location TEXT,
    description TEXT,
    origin TEXT NOT NULL DEFAULT 'Manual',
    external_id TEXT,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_starts_at ON events(starts_at);
CREATE INDEX IF NOT EXISTS idx_events_project ON events(project_id);

CREATE TABLE IF NOT EXISTS critical_messages (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    source_kind TEXT NOT NULL,
    source_id TEXT,
    name TEXT,
    detail TEXT,
    source_date TEXT,
    state TEXT NOT NULL,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_critical_messages_project ON critical_messages(project_id);

CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    name TEXT,
    status TEXT NOT NULL DEFAULT 'To do (user)',
    suggested_status TEXT,
    priority INTEGER NOT NULL DEFAULT 3,
    due_date TEXT,
    details TEXT,
    origin TEXT NOT NULL DEFAULT 'User',
    source_label TEXT,
    blocked_reason TEXT,
    agent_output TEXT,
    agent_ran_at TEXT,
    review_feedback TEXT,
    completed_at TEXT,
    created_at TEXT,
    updated_at TEXT,
    created_by TEXT,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

CREATE TABLE IF NOT EXISTS account_profiles (
    id TEXT PRIMARY KEY,
    first_name TEXT,
    last_name TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT UNIQUE,
    first_name TEXT,
    last_name TEXT,
    password_hash TEXT,
    google_sub TEXT UNIQUE,
    auth_provider TEXT NOT NULL DEFAULT 'password',
    avatar_url TEXT,
    gemini_api_key TEXT,
    created_at TEXT,
    updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS project_members (
    project_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('view', 'edit')),
    invited_by TEXT,
    created_at TEXT,
    PRIMARY KEY (project_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_project_members_user ON project_members(user_id);
CREATE INDEX IF NOT EXISTS idx_project_members_project ON project_members(project_id);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def new_id() -> str:
    return str(uuid.uuid4())


def get_connection() -> sqlite3.Connection:
    settings.DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(settings.DATABASE_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(SCHEMA_SQL)
        # Safe migration for existing SQLite databases created before owner_id existed
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(projects)").fetchall()}
        if "owner_id" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN owner_id TEXT")
            conn.execute("UPDATE projects SET owner_id = COALESCE(created_by, ?) WHERE owner_id IS NULL", (settings.USER_ID,))


def get_config(conn: sqlite3.Connection, key: str) -> str | None:
    row = conn.execute("SELECT value FROM app_config WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else None


def set_config(conn: sqlite3.Connection, key: str, value: str | None) -> None:
    if value is None:
        conn.execute("DELETE FROM app_config WHERE key = ?", (key,))
    else:
        conn.execute(
            "INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            (key, value, now_iso()),
        )


def _encode_value(value: Any, kind: str) -> Any:
    if value is None:
        return None
    if kind == "json":
        return json.dumps(value)
    if kind == "bool":
        return 1 if value else 0
    if kind == "int":
        return int(value)
    if kind == "ref":
        if isinstance(value, dict):
            return value.get("id")
        return str(value)
    return str(value)


def _decode_row(type_name: str, row: sqlite3.Row) -> dict[str, Any]:
    spec = ENTITY_SPECS[type_name]
    obj: dict[str, Any] = {}
    for c3_field, db_col, kind in spec["fields"]:
        val = row[db_col]
        if val is None:
            if kind == "bool":
                obj[c3_field] = False
            continue
        if kind == "json":
            try:
                obj[c3_field] = json.loads(val)
            except Exception:
                obj[c3_field] = []
        elif kind == "bool":
            obj[c3_field] = bool(val)
        elif kind == "int":
            obj[c3_field] = int(val)
        elif kind == "ref":
            obj[c3_field] = {"id": val}
        else:
            obj[c3_field] = val

    obj["meta"] = {
        "created": row["created_at"],
        "updated": row["updated_at"],
        "createdBy": row["created_by"],
        "updatedBy": row["updated_by"],
    }
    return obj


def _attach_project_counts(conn: sqlite3.Connection, projects: list[dict[str, Any]]) -> None:
    if not projects:
        return
    count_queries = [
        ("slackChannelCount", "slack_channels"),
        ("slackMessageCount", "slack_messages"),
        ("meetingDocCount", "meeting_docs"),
        ("driveLinkCount", "drive_links"),
        ("noteCount", "notes"),
    ]
    counts_by_field: dict[str, dict[str, int]] = {}
    for field, table in count_queries:
        rows = conn.execute(f"SELECT project_id, COUNT(*) AS cnt FROM {table} GROUP BY project_id").fetchall()
        counts_by_field[field] = {r["project_id"]: int(r["cnt"]) for r in rows}

    for p in projects:
        pid = p["id"]
        for field, _ in count_queries:
            p[field] = counts_by_field[field].get(pid, 0)


def _attach_project_summary(conn: sqlite3.Connection, items: list[dict[str, Any]]) -> None:
    project_ids = {item["project"]["id"] for item in items if isinstance(item.get("project"), dict) and item["project"].get("id")}
    if not project_ids:
        return
    placeholders = ",".join("?" for _ in project_ids)
    rows = conn.execute(
        f"SELECT id, name, color FROM projects WHERE id IN ({placeholders})",
        tuple(project_ids),
    ).fetchall()
    by_id = {r["id"]: {"id": r["id"], "name": r["name"], "color": r["color"]} for r in rows}
    for item in items:
        ref = item.get("project")
        if isinstance(ref, dict) and ref.get("id") in by_id:
            item["project"] = by_id[ref["id"]]




def get_project_access(conn: sqlite3.Connection, user_id: str, project_id: str) -> str | None:
    """Return 'owner', 'edit', 'view', or None if user cannot access project."""
    proj = conn.execute("SELECT owner_id, created_by FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj:
        return None
    owner = proj["owner_id"] or proj["created_by"]
    if owner == user_id:
        return "owner"
    member = conn.execute(
        "SELECT role FROM project_members WHERE project_id = ? AND user_id = ?",
        (project_id, user_id),
    ).fetchone()
    if member and member["role"] in ("view", "edit"):
        return member["role"]
    return None


def accessible_project_ids(conn: sqlite3.Connection, user_id: str) -> list[str]:
    rows = conn.execute(
        """
        SELECT id FROM projects WHERE COALESCE(owner_id, created_by) = ?
        UNION
        SELECT project_id AS id FROM project_members WHERE user_id = ?
        """,
        (user_id, user_id),
    ).fetchall()
    return [r["id"] for r in rows]


def _attach_project_sharing_meta(conn: sqlite3.Connection, projects: list[dict[str, Any]], user_id: str | None) -> None:
    if not projects:
        return
    pids = [p["id"] for p in projects]
    placeholders = ",".join("?" for _ in pids)

    # Member counts per project
    count_rows = conn.execute(
        f"SELECT project_id, COUNT(*) AS cnt FROM project_members WHERE project_id IN ({placeholders}) GROUP BY project_id",
        tuple(pids),
    ).fetchall()
    shared_counts = {r["project_id"]: int(r["cnt"]) for r in count_rows}

    # Owner usernames
    owner_ids = {p.get("ownerId") or (p.get("meta") or {}).get("createdBy") for p in projects}
    owner_ids.discard(None)
    owners_by_id: dict[str, str] = {}
    if owner_ids:
        o_ph = ",".join("?" for _ in owner_ids)
        for r in conn.execute(f"SELECT id, username FROM users WHERE id IN ({o_ph})", tuple(owner_ids)).fetchall():
            owners_by_id[r["id"]] = r["username"]

    # Current user's role per project
    member_roles: dict[str, str] = {}
    if user_id:
        for r in conn.execute(
            f"SELECT project_id, role FROM project_members WHERE user_id = ? AND project_id IN ({placeholders})",
            (user_id, *pids),
        ).fetchall():
            member_roles[r["project_id"]] = r["role"]

    for p in projects:
        pid = p["id"]
        owner = p.get("ownerId") or (p.get("meta") or {}).get("createdBy")
        if user_id:
            if owner == user_id:
                p["accessRole"] = "owner"
            else:
                p["accessRole"] = member_roles.get(pid, "view")
        p["ownerUsername"] = owners_by_id.get(owner or "", None)
        p["sharedCount"] = shared_counts.get(pid, 0)


def _c3_field_to_col(type_name: str, field_path: str) -> str:
    field_path = field_path.strip()
    if field_path == "meta.created":
        return "created_at"
    if field_path == "meta.updated":
        return "updated_at"
    if field_path == "meta.createdBy":
        return "created_by"
    if field_path == "project.id":
        return "project_id"
    for c3_field, db_col, _ in ENTITY_SPECS[type_name]["fields"]:
        if c3_field == field_path:
            return db_col
    raise ValueError(f"Unknown field '{field_path}' on {type_name}")


def _parse_filter(type_name: str, filter_str: str | None) -> tuple[str, list[Any]]:
    """Supports the C3 filter expressions used by the frontend."""
    if not filter_str or not str(filter_str).strip():
        return "", []
    expr = str(filter_str).strip()

    # Pattern 1: project.id == "..."
    m = re.fullmatch(r'([A-Za-z0-9_.]+)\s*==\s*(".*?"|\'.*?\')', expr)
    if m:
        col = _c3_field_to_col(type_name, m.group(1))
        raw_val = m.group(2)
        val = json.loads(raw_val) if raw_val.startswith('"') else raw_val[1:-1]
        return f"WHERE {col} = ?", [val]

    # Pattern 2: intersects(status, ["..."])
    m = re.fullmatch(r"intersects\(\s*([A-Za-z0-9_.]+)\s*,\s*(\[.*\])\s*\)", expr)
    if m:
        col = _c3_field_to_col(type_name, m.group(1))
        values = json.loads(m.group(2))
        if not values:
            return "WHERE 1 = 0", []
        placeholders = ",".join("?" for _ in values)
        return f"WHERE {col} IN ({placeholders})", list(values)

    raise ValueError(f"Unsupported filter expression: {expr}")


def _parse_order(type_name: str, order_str: str | None) -> str:
    if not order_str or not str(order_str).strip():
        return ""
    clauses = []
    for part in str(order_str).split(","):
        token = part.strip()
        if not token:
            continue
        direction = "ASC"
        m = re.fullmatch(r"(ascending|descending)\(([^)]+)\)", token)
        if m:
            direction = "DESC" if m.group(1) == "descending" else "ASC"
            field = m.group(2).strip()
        else:
            field = token
        col = _c3_field_to_col(type_name, field)
        if direction == "ASC":
            clauses.append(f"CASE WHEN {col} IS NULL THEN 1 ELSE 0 END ASC, {col} ASC")
        else:
            clauses.append(f"{col} DESC")
    return "ORDER BY " + ", ".join(clauses) if clauses else ""


def _apply_user_scope(
    conn: sqlite3.Connection, type_name: str, where_sql: str, params: list[Any], user_id: str | None
) -> tuple[str, list[Any]]:
    if not user_id:
        return where_sql, params
    if type_name == "InboxEmail":
        return where_sql, params

    pids = accessible_project_ids(conn, user_id)
    if type_name == "Project":
        if not pids:
            scope_clause, scope_params = "1 = 0", []
        else:
            ph = ",".join("?" for _ in pids)
            scope_clause, scope_params = f"id IN ({ph})", pids
    elif type_name == "Project.Event":
        if not pids:
            scope_clause, scope_params = "(project_id IS NULL AND created_by = ?)", [user_id]
        else:
            ph = ",".join("?" for _ in pids)
            scope_clause, scope_params = f"(project_id IN ({ph}) OR (project_id IS NULL AND created_by = ?))", [*pids, user_id]
    else:
        if not pids:
            scope_clause, scope_params = "1 = 0", []
        else:
            ph = ",".join("?" for _ in pids)
            scope_clause, scope_params = f"project_id IN ({ph})", pids

    if where_sql:
        inner = where_sql[len("WHERE "):]
        return f"WHERE ({inner}) AND ({scope_clause})", [*params, *scope_params]
    return f"WHERE {scope_clause}", scope_params


def fetch_entities(
    conn: sqlite3.Connection, type_name: str, spec: dict[str, Any] | None = None, user_id: str | None = None
) -> dict[str, Any]:
    spec = spec or {}
    table = ENTITY_SPECS[type_name]["table"]
    where_sql, params = _parse_filter(type_name, spec.get("filter"))
    where_sql, params = _apply_user_scope(conn, type_name, where_sql, params, user_id)
    order_sql = _parse_order(type_name, spec.get("order"))
    limit = int(spec.get("limit") or 200)
    offset = int(spec.get("offset") or 0)

    sql = f"SELECT * FROM {table} {where_sql} {order_sql} LIMIT ? OFFSET ?"
    rows = conn.execute(sql, (*params, limit + 1, offset)).fetchall()
    has_more = len(rows) > limit
    rows = rows[:limit]
    objs = [_decode_row(type_name, r) for r in rows]

    if type_name == "Project":
        _attach_project_counts(conn, objs)
        _attach_project_sharing_meta(conn, objs, user_id)

    include = str(spec.get("include") or "")
    if "project.name" in include or "project.color" in include:
        _attach_project_summary(conn, objs)

    return {"objs": objs, "count": len(objs), "hasMore": has_more}


def fetch_count(
    conn: sqlite3.Connection, type_name: str, spec: dict[str, Any] | None = None, user_id: str | None = None
) -> int:
    spec = spec or {}
    table = ENTITY_SPECS[type_name]["table"]
    where_sql, params = _parse_filter(type_name, spec.get("filter"))
    where_sql, params = _apply_user_scope(conn, type_name, where_sql, params, user_id)
    row = conn.execute(f"SELECT COUNT(*) AS cnt FROM {table} {where_sql}", tuple(params)).fetchone()
    return int(row["cnt"]) if row else 0


def get_entity(
    conn: sqlite3.Connection, type_name: str, entity_id: str, user_id: str | None = None
) -> dict[str, Any] | None:
    table = ENTITY_SPECS[type_name]["table"]
    row = conn.execute(f"SELECT * FROM {table} WHERE id = ?", (entity_id,)).fetchone()
    if not row:
        return None
    obj = _decode_row(type_name, row)
    if type_name == "Project":
        _attach_project_counts(conn, [obj])
        _attach_project_sharing_meta(conn, [obj], user_id)
    return obj


def create_entity(
    conn: sqlite3.Connection, type_name: str, data: dict[str, Any], actor_id: str | None = None
) -> dict[str, Any]:
    spec = ENTITY_SPECS[type_name]
    table = spec["table"]
    now = now_iso()
    record_id = data.get("id") or new_id()
    actor = actor_id or settings.USER_ID

    cols = ["id", "created_at", "updated_at", "created_by", "updated_by"]
    vals: list[Any] = [record_id, now, now, actor, actor]

    if type_name == "Project" and "ownerId" not in data:
        cols.append("owner_id")
        vals.append(actor)

    for c3_field, db_col, kind in spec["fields"]:
        if c3_field == "id":
            continue
        if c3_field in data:
            cols.append(db_col)
            vals.append(_encode_value(data[c3_field], kind))

    # Defaults for required columns when omitted by UI
    if type_name == "Project.Event" and "origin" not in data:
        cols.append("origin")
        vals.append("Manual")
    if type_name == "Project.Task":
        if "origin" not in data:
            cols.append("origin")
            vals.append("User")
        if "priority" not in data:
            cols.append("priority")
            vals.append(3)

    placeholders = ",".join("?" for _ in cols)
    conn.execute(f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({placeholders})", tuple(vals))
    return get_entity(conn, type_name, record_id, user_id=actor) or {"id": record_id}


def merge_entity(
    conn: sqlite3.Connection,
    type_name: str,
    data: dict[str, Any],
    include_fields: list[str] | None = None,
    actor_id: str | None = None,
) -> dict[str, Any]:
    """Updates an existing record (writing explicit nulls for listed include_fields), or inserts if missing."""
    spec = ENTITY_SPECS[type_name]
    table = spec["table"]
    record_id = data.get("id")
    if not record_id:
        raise ValueError(f"merge on {type_name} requires an id.")

    actor = actor_id or settings.USER_ID
    existing = conn.execute(f"SELECT id FROM {table} WHERE id = ?", (record_id,)).fetchone()
    if not existing:
        return create_entity(conn, type_name, data, actor_id=actor)

    field_map = {c3_field: (db_col, kind) for c3_field, db_col, kind in spec["fields"] if c3_field != "id"}
    fields_to_write = include_fields if include_fields is not None else [k for k in data.keys() if k in field_map]

    set_clauses = ["updated_at = ?", "updated_by = ?"]
    vals: list[Any] = [now_iso(), actor]

    for c3_field in fields_to_write:
        if c3_field not in field_map or c3_field == "ownerId":
            continue
        db_col, kind = field_map[c3_field]
        set_clauses.append(f"{db_col} = ?")
        vals.append(_encode_value(data.get(c3_field), kind))

    vals.append(record_id)
    conn.execute(f"UPDATE {table} SET {', '.join(set_clauses)} WHERE id = ?", tuple(vals))
    return get_entity(conn, type_name, record_id, user_id=actor) or {"id": record_id}


def remove_entity(conn: sqlite3.Connection, type_name: str, entity_id: str) -> bool:
    table = ENTITY_SPECS[type_name]["table"]
    cur = conn.execute(f"DELETE FROM {table} WHERE id = ?", (entity_id,))
    return cur.rowcount > 0
