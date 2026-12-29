"""Application configuration loaded from environment variables / .env."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if not raw:
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


class Settings:
    # Server
    HOST: str = os.getenv("HOST", "0.0.0.0")
    PORT: int = _env_int("PORT", 8000)

    # Database (local SQLite by default)
    DATABASE_PATH: Path = Path(os.getenv("DATABASE_PATH", str(BASE_DIR / "m_org.db"))).expanduser()
    SEED_DEMO_DATA: bool = _env_bool("SEED_DEMO_DATA", True)

    # Authentication & Google Sign-In
    AUTH_SECRET_KEY: str = os.getenv("AUTH_SECRET_KEY", "").strip()
    SESSION_COOKIE_NAME: str = os.getenv("SESSION_COOKIE_NAME", "morg_session")
    SESSION_TTL_DAYS: int = _env_int("SESSION_TTL_DAYS", 30)
    COOKIE_SECURE: bool = _env_bool("COOKIE_SECURE", False)
    GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "").strip()

    # App metadata
    APP_ENVIRONMENT: str = os.getenv("MORG_ENVIRONMENT", "local")
    APP_NAME: str = os.getenv("MORG_APP_NAME", "m-org-standalone")

    # Default local demo user fallback
    USER_ID: str = os.getenv("MORG_USER_ID", "user_alex")
    USER_FIRST_NAME: str = os.getenv("MORG_USER_FIRST_NAME", "Alex")
    USER_LAST_NAME: str = os.getenv("MORG_USER_LAST_NAME", "Rivera")
    USER_EMAIL: str = os.getenv("MORG_USER_EMAIL", "alex.rivera@example.com")

    # LLM configuration (defaults to Gemini)
    # Supported providers: gemini, openai, anthropic, ollama, openai_compatible, mock, auto
    LLM_PROVIDER: str = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    LLM_API_KEY: str = os.getenv("LLM_API_KEY", "").strip()
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "").strip()
    ANTHROPIC_API_KEY: str = os.getenv("ANTHROPIC_API_KEY", "").strip()
    LLM_MODEL: str = os.getenv("LLM_MODEL", "").strip()
    LLM_BASE_URL: str = os.getenv("LLM_BASE_URL", "").strip()
    LLM_MAX_CONTEXT_CHARS: int = _env_int("LLM_MAX_CONTEXT_CHARS", 60000)
    LLM_TIMEOUT_SECONDS: int = _env_int("LLM_TIMEOUT_SECONDS", 90)

    # Background to-do suggestion cron (seconds; 0 disables background loop)
    TODO_CRON_INTERVAL_SECONDS: int = _env_int("TODO_CRON_INTERVAL_SECONDS", 180)
    MATERIAL_SETTLE_MINUTES: int = _env_int("MATERIAL_SETTLE_MINUTES", 1)


settings = Settings()
