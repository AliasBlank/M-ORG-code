"""Multi-provider LLM completion client for M-ORG AI features.

Supports:
- OpenAI (`LLM_PROVIDER=openai` or `OPENAI_API_KEY`)
- Anthropic (`LLM_PROVIDER=anthropic` or `ANTHROPIC_API_KEY`)
- Google Gemini (`LLM_PROVIDER=gemini` or `GEMINI_API_KEY`)
- Ollama / any OpenAI-compatible local or remote server (`LLM_PROVIDER=ollama` or `openai_compatible`)
- Built-in offline demo fallback (`LLM_PROVIDER=mock`) so UI flows can be tested without an API key
"""

from __future__ import annotations

import json
import re
from typing import Any
import httpx

from .config import settings


def resolve_provider(api_key_override: str | None = None) -> tuple[str, str, str, str]:
    """Return (provider, api_key, model, base_url)."""
    override = (api_key_override or "").strip()
    provider = settings.LLM_PROVIDER
    if override and provider in ("gemini", "auto", "unconfigured", "mock"):
        model = settings.LLM_MODEL or "gemini-2.5-flash"
        base_url = (settings.LLM_BASE_URL or "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
        return "gemini", override, model, base_url

    if provider == "auto":
        if settings.GEMINI_API_KEY:
            provider = "gemini"
        elif settings.OPENAI_API_KEY:
            provider = "openai"
        elif settings.ANTHROPIC_API_KEY:
            provider = "anthropic"
        elif settings.LLM_API_KEY and settings.LLM_BASE_URL:
            provider = "openai_compatible"
        else:
            provider = "unconfigured"

    if provider == "gemini":
        api_key = override or settings.LLM_API_KEY or settings.GEMINI_API_KEY
        model = settings.LLM_MODEL or "gemini-2.5-flash"
        base_url = (settings.LLM_BASE_URL or "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
        return provider, api_key, model, base_url

    if provider == "openai":
        api_key = settings.LLM_API_KEY or settings.OPENAI_API_KEY
        model = settings.LLM_MODEL or "gpt-4o-mini"
        base_url = (settings.LLM_BASE_URL or "https://api.openai.com/v1").rstrip("/")
        return provider, api_key, model, base_url

    if provider == "anthropic":
        api_key = settings.LLM_API_KEY or settings.ANTHROPIC_API_KEY
        model = settings.LLM_MODEL or "claude-3-5-sonnet-latest"
        base_url = (settings.LLM_BASE_URL or "https://api.anthropic.com/v1").rstrip("/")
        return provider, api_key, model, base_url

    if provider == "ollama":
        api_key = settings.LLM_API_KEY or "ollama"
        model = settings.LLM_MODEL or "llama3.1"
        base_url = (settings.LLM_BASE_URL or "http://localhost:11434/v1").rstrip("/")
        return "openai_compatible", api_key, model, base_url

    if provider == "openai_compatible":
        api_key = settings.LLM_API_KEY or settings.OPENAI_API_KEY or "not-needed"
        model = settings.LLM_MODEL or "gpt-4o-mini"
        base_url = (settings.LLM_BASE_URL or "http://localhost:11434/v1").rstrip("/")
        return provider, api_key, model, base_url

    if provider == "mock":
        return "mock", "", "mock-local", ""

    return "unconfigured", "", "", ""


def llm_status(api_key_override: str | None = None) -> dict[str, Any]:
    provider, api_key, model, base_url = resolve_provider(api_key_override=api_key_override)
    configured = provider == "mock" or (
        provider != "unconfigured" and (bool(api_key) or provider == "openai_compatible")
    )
    return {
        "configured": configured,
        "provider": provider,
        "model": model or None,
        "baseUrl": base_url or None,
    }


def complete_chat(messages: list[dict[str, str]], max_tokens: int = 1500, api_key_override: str | None = None) -> str:
    provider, api_key, model, base_url = resolve_provider(api_key_override=api_key_override)

    if provider == "unconfigured":
        raise RuntimeError(
            "No LLM API key is configured. Add OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY, "
            "or set LLM_PROVIDER=ollama (or mock) in your .env file and restart the server."
        )

    if provider == "mock":
        return _mock_complete(messages)

    if provider in ("openai", "openai_compatible"):
        if provider == "openai" and not api_key:
            raise RuntimeError("OPENAI_API_KEY (or LLM_API_KEY) is not set in .env.")
        return _call_openai_compatible(base_url, api_key, model, messages, max_tokens)

    if provider == "anthropic":
        if not api_key:
            raise RuntimeError("ANTHROPIC_API_KEY (or LLM_API_KEY) is not set in .env.")
        return _call_anthropic(base_url, api_key, model, messages, max_tokens)

    if provider == "gemini":
        if not api_key:
            raise RuntimeError("No Gemini API key configured. Add GEMINI_API_KEY in .env or save your personal Gemini key in the Account menu.")
        return _call_gemini(base_url, api_key, model, messages, max_tokens)

    raise RuntimeError(f"Unsupported LLM_PROVIDER '{provider}'.")


def _call_openai_compatible(
    base_url: str, api_key: str, model: str, messages: list[dict[str, str]], max_tokens: int
) -> str:
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
    }
    with httpx.Client(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
        resp = client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"LLM API error ({resp.status_code}): {resp.text[:300]}")
        data = resp.json()
    content = (data.get("choices", [{}])[0].get("message", {}).get("content") or "").strip()
    if not content:
        raise RuntimeError(f"The LLM ({model}) returned an empty answer.")
    return content


def _call_anthropic(
    base_url: str, api_key: str, model: str, messages: list[dict[str, str]], max_tokens: int
) -> str:
    system_parts = [m["content"] for m in messages if m.get("role") == "system"]
    chat_messages = [
        {"role": "assistant" if m.get("role") == "assistant" else "user", "content": m["content"]}
        for m in messages
        if m.get("role") != "system"
    ]
    payload: dict[str, Any] = {
        "model": model,
        "max_tokens": max_tokens,
        "messages": chat_messages,
    }
    if system_parts:
        payload["system"] = "\n\n".join(system_parts)

    headers = {
        "Content-Type": "application/json",
        "x-api-key": api_key,
        "anthropic-version": "2023-06-01",
    }
    with httpx.Client(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
        resp = client.post(f"{base_url}/messages", headers=headers, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"Anthropic API error ({resp.status_code}): {resp.text[:300]}")
        data = resp.json()

    parts = [block.get("text", "") for block in data.get("content", []) if block.get("type") == "text"]
    content = "\n".join(parts).strip()
    if not content:
        raise RuntimeError(f"Anthropic ({model}) returned an empty answer.")
    return content


def _call_gemini(
    base_url: str, api_key: str, model: str, messages: list[dict[str, str]], max_tokens: int
) -> str:
    system_parts = [m["content"] for m in messages if m.get("role") == "system"]
    contents = []
    for m in messages:
        if m.get("role") == "system":
            continue
        role = "model" if m.get("role") == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": m["content"]}]})

    payload: dict[str, Any] = {
        "contents": contents,
        "generationConfig": {"maxOutputTokens": max_tokens},
    }
    if system_parts:
        payload["systemInstruction"] = {"parts": [{"text": "\n\n".join(system_parts)}]}

    url = f"{base_url}/models/{model}:generateContent?key={api_key}"
    with httpx.Client(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
        resp = client.post(url, headers={"Content-Type": "application/json"}, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"Gemini API error ({resp.status_code}): {resp.text[:300]}")
        data = resp.json()

    candidates = data.get("candidates") or []
    parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
    content = "\n".join(p.get("text", "") for p in parts if "text" in p).strip()
    if not content:
        raise RuntimeError(f"Gemini ({model}) returned an empty answer.")
    return content


def _mock_complete(messages: list[dict[str, str]]) -> str:
    """Deterministic offline response when LLM_PROVIDER=mock is explicitly enabled."""
    sys_text = " ".join(m.get("content", "") for m in messages if m.get("role") == "system")
    user_text = messages[-1].get("content", "") if messages else ""

    if "Return ONLY a JSON array" in sys_text:
        return json.dumps(
            [
                {
                    "title": "Draft weekly stakeholder status update",
                    "details": "Summarize current milestones, open risks, and next week's priorities from the project notes.",
                    "assignee": "agent",
                    "priority": 2,
                    "dueDate": None,
                    "source": "Project material (mock LLM)",
                },
                {
                    "title": "Confirm upcoming milestone owners",
                    "details": "Review the next two deadlines on the calendar and verify each has a single owner.",
                    "assignee": "user",
                    "priority": 2,
                    "dueDate": None,
                    "source": "Project calendar (mock LLM)",
                },
            ]
        )

    if 'Line 1: "STATUS: DONE"' in user_text:
        title_match = re.search(r"Task:\s*(.+)", user_text)
        task_title = title_match.group(1).strip() if title_match else "Requested deliverable"
        return (
            "STATUS: DONE\n\n"
            f"### {task_title}\n\n"
            "*Generated in `LLM_PROVIDER=mock` mode. Configure an OpenAI, Anthropic, Gemini, or Ollama key in `.env` for live AI output.*\n\n"
            "- Reviewed current project notes, meeting docs, and open deadlines.\n"
            "- Prepared a clean starting draft ready for your review and edits."
        )

    if "### Overview" in sys_text and "### Risks & blockers" in sys_text:
        return (
            "### Overview\n"
            "Summary generated in `LLM_PROVIDER=mock` mode. Configure an API key in `.env` for full AI synthesis.\n\n"
            "### Current status\n"
            "Active with connected notes, calendar events, and to-dos tracked in M-ORG.\n\n"
            "### Recent highlights\n"
            "- Project materials are indexed and ready for live LLM analysis (Mock mode).\n\n"
            "### Next steps\n"
            "- Add an OpenAI, Anthropic, Gemini, or local Ollama configuration in `.env`.\n\n"
            "### Risks & blockers\n"
            "None noted in the project information."
        )

    return (
        "*(Mock LLM mode)* I received your question: "
        f"> {user_text[:200]}\n\n"
        "Set `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or `LLM_PROVIDER=ollama` in `.env` "
        "to get live answers grounded in this project's notes, emails, meetings, and calendar."
    )
