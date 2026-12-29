"""Authentication, password hashing, session cookies, and Google Sign-In verification."""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from fastapi import HTTPException, Request, Response

from .config import settings
from .db import new_id, now_iso

USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{2,29}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def normalize_username(raw: str) -> str:
    return (raw or "").strip().lower().lstrip("@")


def validate_username(raw: str) -> str:
    username = normalize_username(raw)
    if not USERNAME_RE.fullmatch(username):
        raise ValueError(
            "Username must be 3–30 characters and use only lowercase letters, numbers, underscores, or hyphens."
        )
    return username


def normalize_email(raw: str) -> str:
    email = (raw or "").strip().lower()
    if not EMAIL_RE.fullmatch(email):
        raise ValueError("Please enter a valid email address.")
    return email


def hash_password(password: str) -> str:
    if not password or len(password) < 6:
        raise ValueError("Password must be at least 6 characters.")
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return f"scrypt${base64.b64encode(salt).decode('ascii')}${base64.b64encode(dk).decode('ascii')}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not password or not stored_hash or not stored_hash.startswith("scrypt$"):
        return False
    try:
        _, salt_b64, dk_b64 = stored_hash.split("$", 2)
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(dk_b64)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def serialize_user(row: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
    r = dict(row)
    first = (r.get("first_name") or "").strip()
    last = (r.get("last_name") or "").strip()
    display = f"{first} {last}".strip() or r.get("username") or r.get("email") or r["id"]
    return {
        "id": r["id"],
        "username": r["username"],
        "email": r.get("email"),
        "firstName": first or None,
        "lastName": last or None,
        "displayName": display,
        "authProvider": r.get("auth_provider") or "password",
        "avatarUrl": r.get("avatar_url"),
        "geminiApiKeySet": bool((r.get("gemini_api_key") or "").strip()),
        "createdAt": r.get("created_at"),
    }


def create_session(conn: sqlite3.Connection, user_id: str) -> str:
    token = secrets.token_urlsafe(36)
    expires = (datetime.now(timezone.utc) + timedelta(days=settings.SESSION_TTL_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    conn.execute(
        "INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
        (token, user_id, expires, now_iso()),
    )
    return token


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=settings.COOKIE_SECURE,
        max_age=settings.SESSION_TTL_DAYS * 86400,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=settings.SESSION_COOKIE_NAME, path="/")


def get_session_user(conn: sqlite3.Connection, request: Request) -> dict[str, Any] | None:
    token = request.cookies.get(settings.SESSION_COOKIE_NAME)
    if not token:
        auth_header = request.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()
    if not token:
        return None

    row = conn.execute(
        "SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?",
        (token,),
    ).fetchone()
    if not row:
        return None
    if row["expires_at"] < now_iso():
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
        return None
    return dict(row)


def require_user(conn: sqlite3.Connection, request: Request) -> dict[str, Any]:
    user = get_session_user(conn, request)
    if not user:
        raise HTTPException(status_code=401, detail="Please sign in to continue.")
    return user


def register_user(
    conn: sqlite3.Connection,
    username: str,
    email: str,
    password: str,
    first_name: str = "",
    last_name: str = "",
) -> dict[str, Any]:
    clean_username = validate_username(username)
    clean_email = normalize_email(email)
    pw_hash = hash_password(password)

    existing_u = conn.execute("SELECT id FROM users WHERE username = ?", (clean_username,)).fetchone()
    if existing_u:
        raise ValueError(f"Username '@{clean_username}' is already taken.")
    existing_e = conn.execute("SELECT id FROM users WHERE email = ?", (clean_email,)).fetchone()
    if existing_e:
        raise ValueError("An account with this email already exists.")

    now = now_iso()
    user_id = f"user_{new_id()[:12]}"
    first = (first_name or "").strip()[:60] or clean_username.capitalize()
    last = (last_name or "").strip()[:60]
    conn.execute(
        """
        INSERT INTO users (id, username, email, first_name, last_name, password_hash, auth_provider, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'password', ?, ?)
        """,
        (user_id, clean_username, clean_email, first, last or None, pw_hash, now, now),
    )
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return dict(row)


def authenticate_user(conn: sqlite3.Connection, identifier: str, password: str) -> dict[str, Any]:
    ident = (identifier or "").strip().lower().lstrip("@")
    if not ident or not password:
        raise ValueError("Enter your username or email and password.")

    row = conn.execute(
        "SELECT * FROM users WHERE username = ? OR email = ?",
        (ident, ident),
    ).fetchone()
    if not row:
        raise ValueError("Invalid username/email or password.")
    if not row["password_hash"]:
        raise ValueError("This account uses Google Sign-In. Click 'Continue with Google' instead.")
    if not verify_password(password, row["password_hash"]):
        raise ValueError("Invalid username/email or password.")
    return dict(row)


def _generate_unique_username(conn: sqlite3.Connection, seed_text: str) -> str:
    base = re.sub(r"[^a-z0-9_-]", "", (seed_text or "user").lower())[:20]
    if len(base) < 3 or not base[0].isalnum():
        base = f"user{base}"
    candidate = base
    suffix = 1
    while conn.execute("SELECT 1 FROM users WHERE username = ?", (candidate,)).fetchone():
        candidate = f"{base[:24]}{suffix}"
        suffix += 1
    return candidate


def verify_and_login_google(conn: sqlite3.Connection, id_token: str, preferred_username: str | None = None) -> dict[str, Any]:
    if not settings.GOOGLE_CLIENT_ID:
        raise ValueError("Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID to your .env file.")
    if not id_token:
        raise ValueError("Missing Google credential token.")

    try:
        with httpx.Client(timeout=15) as client:
            resp = client.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": id_token})
    except Exception as exc:
        raise ValueError(f"Could not reach Google to verify sign-in: {exc}") from exc

    if resp.status_code != 200:
        raise ValueError("Google sign-in token is invalid or expired.")

    info = resp.json()
    if info.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise ValueError("Google sign-in token does not match this app's GOOGLE_CLIENT_ID.")

    sub = info.get("sub")
    email = (info.get("email") or "").strip().lower()
    if not sub or not email:
        raise ValueError("Google profile did not return a valid email.")

    first = (info.get("given_name") or "").strip()[:60]
    last = (info.get("family_name") or "").strip()[:60]
    picture = (info.get("picture") or "").strip() or None

    row = conn.execute("SELECT * FROM users WHERE google_sub = ? OR email = ?", (sub, email)).fetchone()
    now = now_iso()
    if row:
        conn.execute(
            "UPDATE users SET google_sub = ?, avatar_url = COALESCE(?, avatar_url), updated_at = ? WHERE id = ?",
            (sub, picture, now, row["id"]),
        )
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
        return dict(updated)

    if preferred_username:
        username = validate_username(preferred_username)
        if conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
            username = _generate_unique_username(conn, username)
    else:
        username = _generate_unique_username(conn, email.split("@", 1)[0])

    user_id = f"user_{new_id()[:12]}"
    conn.execute(
        """
        INSERT INTO users (id, username, email, first_name, last_name, google_sub, auth_provider, avatar_url, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'google', ?, ?, ?)
        """,
        (user_id, username, email, first or username.capitalize(), last or None, sub, picture, now, now),
    )
    created = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return dict(created)
