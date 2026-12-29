"""FastAPI application serving the M-ORG REST API, Auth, Project Sharing, and built React frontend."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .ai_service import (
    ask_agent,
    generate_pending_todos,
    generate_summary,
    generate_todos,
    run_task_with_agent,
)
from .auth import (
    authenticate_user,
    clear_session_cookie,
    create_session,
    get_session_user,
    normalize_username,
    register_user,
    require_user,
    serialize_user,
    set_session_cookie,
    validate_username,
    verify_and_login_google,
)
from .calendar_sync import connect_google_calendar, sync_google_calendar
from .config import BASE_DIR, settings
from .db import (
    ENTITY_SPECS,
    create_entity,
    db_session,
    fetch_count,
    fetch_entities,
    get_entity,
    get_project_access,
    init_db,
    merge_entity,
    now_iso,
    remove_entity,
)
from .llm import llm_status
from .seed import seed_if_empty
from .services import (
    account_summary_for_current_user,
    calendar_items,
    clear_chat,
    critical_items,
    disconnect_google_calendar,
    google_calendar_status,
    import_slack_messages,
    mark_material_changed,
    matching_emails,
    projects_for_email,
    remove_project_cascade,
    reorder_projects,
    update_account_name,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
log = logging.getLogger("morg.main")

MATERIAL_CREATE_TYPES = {
    "Project.SlackChannel",
    "Project.SlackMessage",
    "Project.MeetingDoc",
    "Project.DriveLink",
    "Project.Note",
    "Project.Event",
}
MATERIAL_UPDATE_TYPES = {"Project.MeetingDoc", "Project.Note"}


async def _todo_cron_loop() -> None:
    interval = settings.TODO_CRON_INTERVAL_SECONDS
    if interval <= 0:
        return
    while True:
        await asyncio.sleep(interval)
        if not llm_status()["configured"]:
            continue
        try:
            with db_session() as conn:
                processed = generate_pending_todos(conn)
            if processed:
                log.info("Background cron generated to-do suggestions for %d project(s).", processed)
        except Exception as exc:
            log.warning("Background to-do cron error: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    if settings.SEED_DEMO_DATA:
        with db_session() as conn:
            if seed_if_empty(conn):
                log.info("Seeded demo users, projects, and shares into %s", settings.DATABASE_PATH)
    cron_task = asyncio.create_task(_todo_cron_loop())
    try:
        yield
    finally:
        cron_task.cancel()


app = FastAPI(title="M-ORG Standalone API", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "database": str(settings.DATABASE_PATH),
        "llm": llm_status(),
        "googleAuthEnabled": bool(settings.GOOGLE_CLIENT_ID),
    }


@app.get("/api/llm-status")
def get_llm_status(request: Request) -> dict[str, Any]:
    with db_session() as conn:
        user = get_session_user(conn, request)
    override = user.get("gemini_api_key") if user else None
    return llm_status(api_key_override=override)


# ================= AUTHENTICATION ENDPOINTS =================


@app.get("/api/auth/config")
def auth_config() -> dict[str, Any]:
    status = llm_status()
    return {
        "googleEnabled": bool(settings.GOOGLE_CLIENT_ID),
        "googleClientId": settings.GOOGLE_CLIENT_ID or None,
        "llmProvider": status["provider"],
        "llmConfigured": status["configured"],
        "seedDemoData": settings.SEED_DEMO_DATA,
    }


@app.get("/api/auth/me")
def auth_me(request: Request) -> dict[str, Any]:
    with db_session() as conn:
        user = require_user(conn, request)
        return {"user": serialize_user(user)}


@app.post("/api/auth/register")
async def auth_register(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        body = {}
    try:
        with db_session() as conn:
            user = register_user(
                conn,
                username=body.get("username", ""),
                email=body.get("email", ""),
                password=body.get("password", ""),
                first_name=body.get("firstName", ""),
                last_name=body.get("lastName", ""),
            )
            token = create_session(conn, user["id"])
        resp = JSONResponse(content={"user": serialize_user(user)})
        set_session_cookie(resp, token)
        return resp
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.post("/api/auth/login")
async def auth_login(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        body = {}
    try:
        with db_session() as conn:
            user = authenticate_user(conn, body.get("identifier", ""), body.get("password", ""))
            token = create_session(conn, user["id"])
        resp = JSONResponse(content={"user": serialize_user(user)})
        set_session_cookie(resp, token)
        return resp
    except ValueError as exc:
        return JSONResponse(status_code=401, content={"message": str(exc)})


@app.post("/api/auth/google")
async def auth_google(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        body = {}
    try:
        with db_session() as conn:
            user = verify_and_login_google(
                conn,
                id_token=body.get("credential", ""),
                preferred_username=body.get("username"),
            )
            token = create_session(conn, user["id"])
        resp = JSONResponse(content={"user": serialize_user(user)})
        set_session_cookie(resp, token)
        return resp
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.post("/api/auth/logout")
def auth_logout(request: Request) -> JSONResponse:
    token = request.cookies.get(settings.SESSION_COOKIE_NAME)
    if token:
        with db_session() as conn:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
    resp = JSONResponse(content={"ok": True})
    clear_session_cookie(resp)
    return resp


@app.patch("/api/auth/settings")
async def auth_update_settings(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        body = {}
    try:
        with db_session() as conn:
            user = require_user(conn, request)
            updates: list[str] = ["updated_at = ?"]
            vals: list[Any] = [now_iso()]

            if "username" in body and body["username"] is not None:
                uname = validate_username(body["username"])
                conflict = conn.execute(
                    "SELECT id FROM users WHERE username = ? AND id != ?", (uname, user["id"])
                ).fetchone()
                if conflict:
                    raise ValueError(f"Username '@{uname}' is already taken.")
                updates.append("username = ?")
                vals.append(uname)

            if "firstName" in body:
                first = str(body["firstName"] or "").strip()[:60]
                if not first:
                    raise ValueError("First name cannot be empty.")
                updates.append("first_name = ?")
                vals.append(first)

            if "lastName" in body:
                last = str(body["lastName"] or "").strip()[:60] or None
                updates.append("last_name = ?")
                vals.append(last)

            if "geminiApiKey" in body:
                key_val = str(body["geminiApiKey"] or "").strip() or None
                updates.append("gemini_api_key = ?")
                vals.append(key_val)

            vals.append(user["id"])
            conn.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = ?", tuple(vals))
            refreshed = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
            return JSONResponse(content={"user": serialize_user(refreshed)})
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


# ================= USER SEARCH & PROJECT SHARING =================


@app.get("/api/users/search")
def search_users(request: Request, q: str = "") -> dict[str, Any]:
    with db_session() as conn:
        user = require_user(conn, request)
        query = normalize_username(q)
        if not query:
            rows = conn.execute(
                "SELECT id, username, first_name, last_name FROM users WHERE id != ? ORDER BY username ASC LIMIT 12",
                (user["id"],),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id, username, first_name, last_name FROM users "
                "WHERE id != ? AND (username LIKE ? OR LOWER(COALESCE(first_name,'') || ' ' || COALESCE(last_name,'')) LIKE ?) "
                "ORDER BY username ASC LIMIT 12",
                (user["id"], f"%{query}%", f"%{query}%"),
            ).fetchall()
        return {
            "users": [
                {
                    "id": r["id"],
                    "username": r["username"],
                    "displayName": f"{r['first_name'] or ''} {r['last_name'] or ''}".strip() or r["username"],
                }
                for r in rows
            ]
        }


@app.get("/api/projects/{project_id}/members")
def list_project_members(project_id: str, request: Request) -> dict[str, Any]:
    with db_session() as conn:
        user = require_user(conn, request)
        access = get_project_access(conn, user["id"], project_id)
        if not access:
            raise HTTPException(status_code=404, detail="Project not found or access denied.")

        proj = conn.execute("SELECT owner_id, created_by FROM projects WHERE id = ?", (project_id,)).fetchone()
        owner_id = proj["owner_id"] or proj["created_by"]
        owner_row = conn.execute(
            "SELECT id, username, first_name, last_name FROM users WHERE id = ?", (owner_id,)
        ).fetchone()
        owner = (
            {
                "userId": owner_row["id"],
                "username": owner_row["username"],
                "displayName": f"{owner_row['first_name'] or ''} {owner_row['last_name'] or ''}".strip()
                or owner_row["username"],
                "role": "owner",
            }
            if owner_row
            else None
        )

        rows = conn.execute(
            """
            SELECT pm.user_id, pm.role, pm.created_at, u.username, u.first_name, u.last_name
            FROM project_members pm
            JOIN users u ON u.id = pm.user_id
            WHERE pm.project_id = ?
            ORDER BY pm.created_at ASC
            """,
            (project_id,),
        ).fetchall()
        members = [
            {
                "userId": r["user_id"],
                "username": r["username"],
                "displayName": f"{r['first_name'] or ''} {r['last_name'] or ''}".strip() or r["username"],
                "role": r["role"],
                "createdAt": r["created_at"],
            }
            for r in rows
        ]
        return {"owner": owner, "members": members, "myAccess": access}


@app.post("/api/projects/{project_id}/members")
async def add_project_member(project_id: str, request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        body = {}

    username = normalize_username(body.get("username", ""))
    role = str(body.get("role") or "view").strip().lower()
    if role not in ("view", "edit"):
        return JSONResponse(status_code=400, content={"message": "Permission must be 'view' or 'edit'."})
    if not username:
        return JSONResponse(status_code=400, content={"message": "Enter a teammate's username."})

    with db_session() as conn:
        user = require_user(conn, request)
        access = get_project_access(conn, user["id"], project_id)
        if access != "owner":
            raise HTTPException(status_code=403, detail="Only the project owner can share this project.")

        target = conn.execute("SELECT id, username, first_name, last_name FROM users WHERE username = ?", (username,)).fetchone()
        if not target:
            return JSONResponse(status_code=404, content={"message": f"No user found with username '@{username}'."})
        if target["id"] == user["id"]:
            return JSONResponse(status_code=400, content={"message": "You already own this project."})

        conn.execute(
            """
            INSERT INTO project_members (project_id, user_id, role, invited_by, created_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role
            """,
            (project_id, target["id"], role, user["id"], now_iso()),
        )
        return JSONResponse(
            content={
                "member": {
                    "userId": target["id"],
                    "username": target["username"],
                    "displayName": f"{target['first_name'] or ''} {target['last_name'] or ''}".strip() or target["username"],
                    "role": role,
                }
            }
        )


@app.patch("/api/projects/{project_id}/members/{member_user_id}")
async def update_project_member_role(project_id: str, member_user_id: str, request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        body = {}
    role = str(body.get("role") or "").strip().lower()
    if role not in ("view", "edit"):
        return JSONResponse(status_code=400, content={"message": "Permission must be 'view' or 'edit'."})

    with db_session() as conn:
        user = require_user(conn, request)
        if get_project_access(conn, user["id"], project_id) != "owner":
            raise HTTPException(status_code=403, detail="Only the project owner can change sharing permissions.")
        cur = conn.execute(
            "UPDATE project_members SET role = ? WHERE project_id = ? AND user_id = ?",
            (role, project_id, member_user_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Collaborator not found.")
        return JSONResponse(content={"ok": True, "role": role})


@app.delete("/api/projects/{project_id}/members/{member_user_id}")
def remove_project_member(project_id: str, member_user_id: str, request: Request) -> dict[str, Any]:
    with db_session() as conn:
        user = require_user(conn, request)
        access = get_project_access(conn, user["id"], project_id)
        if access != "owner" and member_user_id != user["id"]:
            raise HTTPException(status_code=403, detail="Only the project owner can remove collaborators.")
        conn.execute(
            "DELETE FROM project_members WHERE project_id = ? AND user_id = ?",
            (project_id, member_user_id),
        )
        return {"ok": True}


# ================= C3-COMPATIBLE API ENVELOPE WITH ACCESS CONTROL =================


def _parse_include_fields(args: list[Any]) -> list[str] | None:
    if not args or not isinstance(args[0], dict):
        return None
    raw = args[0].get("include")
    if not raw or raw == "this":
        return None
    return [f.strip() for f in str(raw).split(",") if f.strip()]


def _extract_project_id(conn: Any, type_name: str, data: dict[str, Any] | None, entity_id: str | None = None) -> str | None:
    if type_name == "Project":
        return entity_id or (data.get("id") if isinstance(data, dict) else None)
    if isinstance(data, dict):
        proj = data.get("project")
        if isinstance(proj, dict) and proj.get("id"):
            return str(proj["id"])
        if isinstance(proj, str) and proj:
            return proj
    if entity_id and type_name in ENTITY_SPECS and type_name != "InboxEmail":
        table = ENTITY_SPECS[type_name]["table"]
        row = conn.execute(f"SELECT project_id FROM {table} WHERE id = ?", (entity_id,)).fetchone()
        if row:
            return row["project_id"]
    return None


def _require_project_access(conn: Any, user_id: str, project_id: str | None, min_role: str = "view") -> str:
    if not project_id:
        return "owner"
    access = get_project_access(conn, user_id, project_id)
    if not access:
        raise HTTPException(status_code=404, detail="Project not found or you do not have access.")
    if min_role == "owner" and access != "owner":
        raise HTTPException(status_code=403, detail="Only the project owner can perform this action.")
    if min_role == "edit" and access not in ("owner", "edit"):
        raise HTTPException(status_code=403, detail="You have view-only access to this project.")
    return access


@app.post("/api/8/{type_name}/{action_name}")
async def c3_envelope_dispatch(type_name: str, action_name: str, request: Request) -> Any:
    """Implements the /api/8/<Type>/<action> envelope contract with user auth & sharing enforcement."""
    try:
        body = await request.json()
    except Exception:
        body = {}

    this_arg = body.get("thisArg")
    args = body.get("args") or []
    if not isinstance(args, list):
        args = [args]

    try:
        with db_session() as conn:
            user = require_user(conn, request)
            result = _dispatch(conn, user, type_name, action_name, this_arg, args)
        return JSONResponse(content=result)
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})
    except RuntimeError as exc:
        return JSONResponse(status_code=500, content={"message": str(exc)})
    except HTTPException as exc:
        return JSONResponse(status_code=exc.status_code, content={"message": exc.detail})
    except Exception as exc:
        log.exception("Unhandled error in %s.%s", type_name, action_name)
        return JSONResponse(status_code=500, content={"message": str(exc)})


def _dispatch(
    conn: Any, user: dict[str, Any], type_name: str, action_name: str, this_arg: Any, args: list[Any]
) -> Any:
    uid = user["id"]
    api_key_override = user.get("gemini_api_key")

    # AccountSummary actions
    if type_name == "AccountSummary":
        if action_name == "forCurrentUser":
            return account_summary_for_current_user(conn, user=user)
        if action_name == "updateName":
            first = args[0] if len(args) > 0 else ""
            last = args[1] if len(args) > 1 else ""
            return update_account_name(conn, first, last, user=user)

    # Project custom actions
    if type_name == "Project":
        if action_name == "reorderProjects":
            return reorder_projects(conn, args[0] if args else [])
        if action_name == "criticalItems":
            within_days = int(args[0]) if args and args[0] is not None else 14
            return critical_items(conn, within_days, user_id=uid)
        if action_name == "matchingEmails":
            pid = this_arg["id"] if isinstance(this_arg, dict) else None
            _require_project_access(conn, uid, pid, "view")
            limit = int(args[0]) if args and args[0] is not None else 50
            return matching_emails(conn, pid, limit)
        if action_name == "generateSummary":
            pid = this_arg["id"]
            _require_project_access(conn, uid, pid, "edit")
            return generate_summary(conn, pid, api_key_override=api_key_override)
        if action_name == "askAgent":
            pid = this_arg["id"]
            _require_project_access(conn, uid, pid, "edit")
            return ask_agent(conn, pid, args[0] if args else "", api_key_override=api_key_override)
        if action_name == "clearChat":
            pid = this_arg["id"]
            _require_project_access(conn, uid, pid, "edit")
            return clear_chat(conn, pid)
        if action_name == "generateTodos":
            pid = this_arg["id"]
            _require_project_access(conn, uid, pid, "edit")
            return generate_todos(conn, pid, api_key_override=api_key_override)
        if action_name == "generatePendingTodos":
            return generate_pending_todos(conn)
        if action_name == "importSlackMessages":
            pid = this_arg["id"]
            _require_project_access(conn, uid, pid, "edit")
            msgs = args[0] if len(args) > 0 else []
            channel_id = args[1] if len(args) > 1 else None
            return import_slack_messages(conn, pid, msgs, channel_id)
        if action_name == "remove":
            pid = this_arg["id"]
            _require_project_access(conn, uid, pid, "owner")
            return remove_project_cascade(conn, pid)

    # Project.Event custom actions
    if type_name == "Project.Event":
        if action_name == "calendar":
            return calendar_items(conn, args[0], args[1], user_id=uid)
        if action_name == "googleCalendarStatus":
            return google_calendar_status(conn)
        if action_name == "connectGoogleCalendar":
            return connect_google_calendar(conn, args[0] if args else "")
        if action_name == "syncGoogleCalendar":
            return sync_google_calendar(conn)
        if action_name == "disconnectGoogleCalendar":
            return disconnect_google_calendar(conn)

    # Project.Task custom actions
    if type_name == "Project.Task":
        if action_name == "runWithAgent":
            tid = this_arg["id"]
            pid = _extract_project_id(conn, "Project.Task", None, entity_id=tid)
            _require_project_access(conn, uid, pid, "edit")
            return run_task_with_agent(conn, tid, api_key_override=api_key_override)

    # Generic entity CRUD
    if type_name in ENTITY_SPECS:
        if action_name == "fetch":
            spec = args[0] if args and isinstance(args[0], dict) else {}
            return fetch_entities(conn, type_name, spec, user_id=uid)
        if action_name == "fetchCount":
            spec = args[0] if args and isinstance(args[0], dict) else {}
            return fetch_count(conn, type_name, spec, user_id=uid)
        if action_name == "get":
            entity_id = this_arg["id"] if isinstance(this_arg, dict) else (args[0] if args else None)
            pid = _extract_project_id(conn, type_name, None, entity_id=entity_id)
            if pid:
                _require_project_access(conn, uid, pid, "view")
            return get_entity(conn, type_name, entity_id, user_id=uid)
        if action_name == "create":
            data = this_arg if isinstance(this_arg, dict) else {}
            if type_name != "Project" and type_name != "InboxEmail":
                pid = _extract_project_id(conn, type_name, data)
                if pid:
                    _require_project_access(conn, uid, pid, "edit")
            created = create_entity(conn, type_name, data, actor_id=uid)
            if type_name in MATERIAL_CREATE_TYPES:
                proj = created.get("project")
                if isinstance(proj, dict) and proj.get("id"):
                    mark_material_changed(conn, [proj["id"]])
            elif type_name == "InboxEmail":
                matched = projects_for_email(conn, created)
                if matched:
                    mark_material_changed(conn, matched)
            return created
        if action_name == "merge":
            data = this_arg if isinstance(this_arg, dict) else {}
            pid = _extract_project_id(conn, type_name, data, entity_id=data.get("id"))
            if pid:
                _require_project_access(conn, uid, pid, "edit")
            include_fields = _parse_include_fields(args)
            updated = merge_entity(conn, type_name, data, include_fields, actor_id=uid)
            if type_name in MATERIAL_UPDATE_TYPES:
                proj = updated.get("project")
                if isinstance(proj, dict) and proj.get("id"):
                    mark_material_changed(conn, [proj["id"]])
            return updated
        if action_name == "remove":
            entity_id = this_arg["id"] if isinstance(this_arg, dict) else None
            pid = _extract_project_id(conn, type_name, None, entity_id=entity_id)
            if pid:
                _require_project_access(conn, uid, pid, "owner" if type_name == "Project" else "edit")
            return remove_entity(conn, type_name, entity_id)

    raise HTTPException(status_code=404, detail=f"Unknown action {type_name}.{action_name}")


# Serve built React SPA if present
DIST_DIR = BASE_DIR / "frontend" / "dist"
if DIST_DIR.exists():
    assets_dir = DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        candidate = (DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(DIST_DIR.resolve())):
            return FileResponse(str(candidate))
        return FileResponse(str(DIST_DIR / "index.html"))
