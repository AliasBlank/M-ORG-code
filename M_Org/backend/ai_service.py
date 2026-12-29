"""AI features ported directly from Project.py and Project.Task.py."""

from __future__ import annotations

import json
import logging
import re
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any

from .config import settings
from .db import create_entity, get_entity, merge_entity, now_iso, remove_entity
from .llm import complete_chat
from .services import matching_emails

log = logging.getLogger("morg.ai")

_HISTORY_LIMIT = 16
MAX_SUGGESTIONS_PER_RUN = 8
_BOARD_STATUSES = ("To do (user)", "In progress (user)", "To do (agent)", "Ready for review", "Blocked")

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

_TASK_PROMPT = """Complete this to-do for the project now.

Task: {title}
Details: {details}
Priority: {priority} (1 = most urgent){due}
{feedback}
You can only produce written deliverables from the project information above: drafts (emails, messages, \
announcements), summaries, status updates, agendas, plans, checklists, and comparisons. You cannot send, post, \
schedule, or change anything outside this app, so write the deliverable ready for the user to use.

Reply in exactly this format:
Line 1: "STATUS: DONE" when you completed the deliverable, or "STATUS: BLOCKED: <one sentence saying what \
information or decision is missing>" when the project information is not enough.
Then a blank line, then the deliverable in Markdown. When blocked, add anything useful you could prepare."""


def _day(value: str | None) -> str:
    return str(value)[:10] if value else "not set"


def _clip(text: str | None, limit: int) -> str:
    text = (text or "").strip()
    return text if len(text) <= limit else text[:limit].rstrip() + " ...[truncated]"


def _normalized_title(title: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (title or "").lower()).strip()


def _json_array(text: str) -> list[Any]:
    start, end = text.find("["), text.rfind("]")
    if start < 0 or end <= start:
        raise RuntimeError("The AI did not return a to-do list. Try generating again.")
    value = json.loads(text[start:end + 1])
    if not isinstance(value, list):
        raise RuntimeError("The AI did not return a to-do list. Try generating again.")
    return value


def _project_material(conn: sqlite3.Connection, project: dict[str, Any]) -> str:
    pid = project["id"]
    channels = conn.execute(
        "SELECT name, channel_url, purpose FROM slack_channels WHERE project_id = ? ORDER BY name ASC LIMIT 50", (pid,)
    ).fetchall()
    slack_msgs = conn.execute(
        """
        SELECT sm.author, sm.text, sm.posted_at, sc.name AS channel_name
        FROM slack_messages sm
        LEFT JOIN slack_channels sc ON sc.id = sm.channel_id
        WHERE sm.project_id = ?
        ORDER BY sm.posted_at DESC, sm.created_at DESC
        LIMIT 120
        """,
        (pid,),
    ).fetchall()
    docs = conn.execute(
        "SELECT name, meeting_date, attendees, doc_url, notes FROM meeting_docs WHERE project_id = ? "
        "ORDER BY meeting_date DESC, name ASC LIMIT 25",
        (pid,),
    ).fetchall()
    links = conn.execute(
        "SELECT name, url, link_kind, description FROM drive_links WHERE project_id = ? ORDER BY name ASC LIMIT 100",
        (pid,),
    ).fetchall()
    notes = conn.execute(
        "SELECT name, content, file_name FROM notes WHERE project_id = ? ORDER BY updated_at DESC LIMIT 25", (pid,)
    ).fetchall()
    emails = matching_emails(conn, pid, 20)
    two_weeks_ago = (datetime.now(timezone.utc) - timedelta(days=14)).strftime("%Y-%m-%dT%H:%M:%SZ")
    events = conn.execute(
        "SELECT name, event_kind, starts_at, description FROM events WHERE project_id = ? AND starts_at >= ? "
        "ORDER BY starts_at ASC LIMIT 40",
        (pid, two_weeks_ago),
    ).fetchall()
    placeholders = ",".join("?" for _ in _BOARD_STATUSES)
    tasks = conn.execute(
        f"SELECT name, status, priority, due_date FROM tasks WHERE project_id = ? AND status IN ({placeholders}) "
        "ORDER BY priority ASC, due_date ASC LIMIT 60",
        (pid, *_BOARD_STATUSES),
    ).fetchall()

    # Details
    details_lines = [
        f"# Project: {project.get('name') or 'Untitled project'}",
        f"Status: {project.get('status') or 'not set'}",
        f"Start date: {_day(project.get('startDate'))} | Target date: {_day(project.get('targetDate'))}",
        f"Google account: {project.get('googleAccountEmail') or 'not set'}",
        "",
        "## Description and goals",
        _clip(project.get("description"), 6000) or "(none provided)",
    ]

    # Events
    if not events:
        event_sec = "## Calendar\n(no upcoming events)"
    else:
        el = ["## Calendar (from two weeks ago onward)"]
        for ev in events:
            line = f"- {_day(ev['starts_at'])} {ev['event_kind']}: {ev['name'] or 'Untitled event'}"
            if ev["description"]:
                line += " - " + _clip(ev["description"], 300)
            el.append(line)
        event_sec = "\n".join(el)

    # Tasks
    if not tasks:
        task_sec = "## Current to-dos\n(none)"
    else:
        tl = ["## Current to-dos"]
        for t in tasks:
            due = f" due {_day(t['due_date'])}" if t["due_date"] else ""
            tl.append(f"- [{t['status']}] P{t['priority']}{due}: {t['name']}")
        task_sec = "\n".join(tl)

    # Meetings
    if not docs:
        meeting_sec = "## Meeting docs\n(none added)"
    else:
        ml = [f"## Meeting docs ({len(docs)}, newest first)"]
        for d in docs:
            ml.append(f"### Meeting: {d['name'] or 'Untitled meeting'} ({_day(d['meeting_date'])})")
            if d["attendees"]:
                ml.append("Attendees: " + _clip(d["attendees"], 400))
            if d["doc_url"]:
                ml.append("Doc link: " + d["doc_url"])
            ml.append("Notes:\n" + (_clip(d["notes"], 5000) or "(no notes captured, only the link)"))
        meeting_sec = "\n".join(ml)

    # Notes
    if not notes:
        note_sec = "## Notes and files\n(none added)"
    else:
        nl = [f"## Notes and files ({len(notes)})"]
        for n in notes:
            src = f" (uploaded file {n['file_name']})" if n["file_name"] else ""
            nl.append(f"### Note: {n['name'] or 'Untitled note'}{src}")
            nl.append(_clip(n["content"], 6000))
        note_sec = "\n".join(nl)

    # Emails
    rules = (
        f"keywords: {', '.join(project.get('emailKeywords') or []) or 'none'}; "
        f"senders: {', '.join(project.get('emailSenders') or []) or 'none'}"
    )
    if not emails:
        email_sec = f"## Related emails\nEmail rules ({rules}).\n(no matching emails in the inbox)"
    else:
        eml = [f"## Related emails ({len(emails)} newest matches)", f"Email rules ({rules})."]
        for m in emails:
            e = m["email"]
            eml.append(f"### Email: {e['subject']}")
            eml.append(f"From: {e.get('fromName') or e['fromAddress']} <{e['fromAddress']}> on {_day(e['receivedAt'])}")
            eml.append(_clip(e.get("body"), 1200))
        email_sec = "\n".join(eml)

    # Slack
    sl = [f"## Slack channels ({len(channels)})"] if channels else ["## Slack channels\n(none connected)"]
    for ch in channels:
        line = f"- #{ch['name'] or 'unnamed'}"
        if ch["purpose"]:
            line += ": " + _clip(ch["purpose"], 400)
        if ch["channel_url"]:
            line += f" ({ch['channel_url']})"
        sl.append(line)
    if slack_msgs:
        sl.append(f"\n## Slack messages the user pasted ({len(slack_msgs)} most recent, oldest first)")
        for sm in reversed(slack_msgs):
            when = str(sm["posted_at"])[:16].replace("T", " ") if sm["posted_at"] else "time unknown"
            where = f" #{sm['channel_name']}" if sm["channel_name"] else ""
            sl.append(f"- {when}{where} {sm['author']}: {_clip(sm['text'], 800)}")
    else:
        sl.append("(No Slack messages have been pasted into the project yet.)")
    slack_sec = "\n".join(sl)

    # Drive
    if not links:
        drive_sec = "## Google Drive links\n(none added)"
    else:
        dl = [
            f"## Google Drive links ({len(links)})",
            "(File contents are not available, only titles and descriptions.)",
        ]
        for lk in links:
            line = f"- {lk['name'] or 'Untitled'} [{lk['link_kind'] or 'File'}]: {lk['url']}"
            if lk["description"]:
                line += " - " + _clip(lk["description"], 400)
            dl.append(line)
        drive_sec = "\n".join(dl)

    material = "\n\n".join(
        ["\n".join(details_lines), event_sec, task_sec, meeting_sec, note_sec, email_sec, slack_sec, drive_sec]
    )
    budget = settings.LLM_MAX_CONTEXT_CHARS
    if len(material) > budget:
        material = material[:budget] + "\n\n[Project information truncated to fit the model's context.]"
    return material


def _agent_prompt(conn: sqlite3.Connection, project: dict[str, Any]) -> str:
    instructions = (project.get("agentInstructions") or "").strip()
    custom = f"- Additional instructions from the user for this project:\n{instructions}\n" if instructions else ""
    return _AGENT_PROMPT.format(
        name=project.get("name") or "this project",
        custom=custom,
        material=_project_material(conn, project),
    )


def generate_summary(conn: sqlite3.Connection, project_id: str, api_key_override: str | None = None) -> dict[str, Any]:
    project = get_entity(conn, "Project", project_id)
    if not project:
        raise ValueError("Project not found.")
    summary = complete_chat(
        [
            {"role": "system", "content": _SUMMARY_PROMPT},
            {"role": "user", "content": "Everything connected to the project:\n\n" + _project_material(conn, project)},
        ],
        1200,
    )
    return merge_entity(
        conn,
        "Project",
        {"id": project_id, "aiSummary": summary, "aiSummaryGeneratedAt": now_iso()},
        ["aiSummary", "aiSummaryGeneratedAt"],
    )


def _conversation(history: list[sqlite3.Row], question: str) -> list[dict[str, str]]:
    turns: list[dict[str, str]] = []
    for msg in reversed(history):
        role = "assistant" if msg["role"] == "Assistant" else "user"
        if not turns and role == "assistant":
            continue
        if turns and turns[-1]["role"] == role:
            turns[-1]["content"] += "\n\n" + msg["content"]
        else:
            turns.append({"role": role, "content": msg["content"]})
    if turns and turns[-1]["role"] == "user":
        turns[-1]["content"] += "\n\n" + question
    else:
        turns.append({"role": "user", "content": question})
    return turns


def ask_agent(conn: sqlite3.Connection, project_id: str, question: str, api_key_override: str | None = None) -> dict[str, Any]:
    text = (question or "").strip()
    if not text:
        raise ValueError("Type a question for the project agent first.")
    project = get_entity(conn, "Project", project_id)
    if not project:
        raise ValueError("Project not found.")

    history = conn.execute(
        "SELECT role, content FROM chat_messages WHERE project_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
        (project_id, _HISTORY_LIMIT),
    ).fetchall()
    messages = [{"role": "system", "content": _agent_prompt(conn, project)}] + _conversation(history, text)

    asked = create_entity(
        conn, "Project.ChatMessage", {"project": {"id": project_id}, "role": "User", "content": text}
    )
    try:
        answer = complete_chat(messages, 1500, api_key_override=api_key_override)
    except Exception:
        remove_entity(conn, "Project.ChatMessage", asked["id"])
        raise
    return create_entity(
        conn, "Project.ChatMessage", {"project": {"id": project_id}, "role": "Assistant", "content": answer}
    )


def generate_todos(conn: sqlite3.Connection, project_id: str) -> dict[str, Any]:
    project = get_entity(conn, "Project", project_id)
    if not project:
        raise ValueError("Project not found.")

    started_at = now_iso()
    merge_entity(conn, "Project", {"id": project_id, "todosGeneratedAt": started_at}, ["todosGeneratedAt"])

    existing_rows = conn.execute(
        "SELECT name, status FROM tasks WHERE project_id = ? ORDER BY created_at DESC LIMIT 300", (project_id,)
    ).fetchall()
    existing_list = "\n".join(f"- {r['name']} [{r['status']}]" for r in existing_rows) or "(none)"

    prompt = _TODO_PROMPT.format(
        name=project.get("name") or "this project",
        today=datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        limit=MAX_SUGGESTIONS_PER_RUN,
    )
    messages = [
        {"role": "system", "content": prompt},
        {
            "role": "user",
            "content": _project_material(conn, project) + "\n\n## Existing to-dos (do not repeat)\n" + existing_list,
        },
    ]
    answer = complete_chat(messages, 4000, api_key_override=api_key_override)
    try:
        proposals = _json_array(answer)
    except (RuntimeError, ValueError):
        log.warning("To-do generation for %s returned no JSON array; retrying.", project_id)
        answer = complete_chat(
            messages
            + [
                {"role": "assistant", "content": answer[:2000]},
                {"role": "user", "content": "Reply again with ONLY the JSON array described above, nothing else."},
            ],
            4000,
        )
        proposals = _json_array(answer)

    taken = {
        _normalized_title(r["name"])
        for r in conn.execute("SELECT name FROM tasks WHERE project_id = ?", (project_id,)).fetchall()
    }
    suggested, skipped = 0, 0
    for proposal in proposals[:MAX_SUGGESTIONS_PER_RUN]:
        if not isinstance(proposal, dict):
            skipped += 1
            continue
        title = str(proposal.get("title") or "").strip()[:200]
        key = _normalized_title(title)
        if not key or key in taken:
            skipped += 1
            continue
        taken.add(key)
        try:
            priority = min(5, max(1, int(proposal.get("priority") or 3)))
        except (TypeError, ValueError):
            priority = 3
        due = str(proposal.get("dueDate") or "")[:10]
        record: dict[str, Any] = {
            "project": {"id": project_id},
            "name": title,
            "details": str(proposal.get("details") or "").strip()[:4000] or None,
            "status": "Suggested",
            "suggestedStatus": "To do (agent)" if proposal.get("assignee") == "agent" else "To do (user)",
            "priority": priority,
            "origin": "AI",
            "sourceLabel": str(proposal.get("source") or "").strip()[:300] or None,
        }
        if len(due) == 10 and due[4] == "-" and due[7] == "-":
            record["dueDate"] = due + "T00:00:00Z"
        create_entity(conn, "Project.Task", record)
        suggested += 1

    return {"suggested": suggested, "skipped": skipped, "generatedAt": started_at}


def _stamp(value: str | None) -> str:
    return str(value)[:19].replace(" ", "T") if value else ""


def generate_pending_todos(conn: sqlite3.Connection) -> int:
    settled = (datetime.now(timezone.utc) - timedelta(minutes=settings.MATERIAL_SETTLE_MINUTES)).strftime(
        "%Y-%m-%dT%H:%M:%S"
    )
    rows = conn.execute(
        "SELECT id, status, todos_generated_at, material_updated_at, created_at FROM projects"
    ).fetchall()
    processed = 0
    for row in rows:
        if row["status"] == "Completed":
            continue
        generated = _stamp(row["todos_generated_at"])
        material = _stamp(row["material_updated_at"])
        created = _stamp(row["created_at"])
        if generated:
            pending = bool(material) and material > generated and material <= settled
        else:
            pending = bool(created) and created <= settled
        if not pending:
            continue
        try:
            generate_todos(conn, row["id"])
            processed += 1
        except Exception as exc:
            log.warning("Skipping background to-do generation for %s: %s", row["id"], exc)
    return processed


def _parse_task_reply(answer: str) -> tuple[bool, str | None, str]:
    first, _, rest = answer.strip().partition("\n")
    marker = first.strip().strip("*").strip()
    upper = marker.upper()
    if upper.startswith("STATUS: BLOCKED") or upper.startswith("STATUS:BLOCKED"):
        reason = marker.split(":", 2)[2].strip() if marker.count(":") >= 2 else ""
        return False, reason or "The project information was not enough to finish this task.", rest.strip()
    if upper.startswith("STATUS: DONE") or upper.startswith("STATUS:DONE"):
        return True, None, rest.strip()
    return True, None, answer.strip()


def run_task_with_agent(conn: sqlite3.Connection, task_id: str, api_key_override: str | None = None) -> dict[str, Any]:
    task = get_entity(conn, "Project.Task", task_id)
    if not task:
        raise ValueError("That task no longer exists.")
    if task.get("status") not in ("To do (agent)", "Blocked", "Ready for review"):
        raise ValueError("Move the task to To do (agent) before sending it to the agent.")

    project_id = (task.get("project") or {}).get("id")
    project = get_entity(conn, "Project", project_id) if project_id else None
    if not project:
        raise ValueError("Parent project not found.")

    feedback = ""
    if task.get("reviewFeedback"):
        feedback = f"\nThe user reviewed your previous attempt and asked for these changes: {task['reviewFeedback']}\n"
        if task.get("agentOutput"):
            feedback += "\nYour previous attempt:\n" + str(task["agentOutput"])[:6000] + "\n"

    prompt = _TASK_PROMPT.format(
        title=task.get("name") or "Untitled task",
        details=task.get("details") or "(no details)",
        priority=task.get("priority", 3),
        due=f", due {str(task['dueDate'])[:10]}" if task.get("dueDate") else "",
        feedback=feedback,
    )
    answer = complete_chat(
        [{"role": "system", "content": _agent_prompt(conn, project)}, {"role": "user", "content": prompt}],
        3000,
    )
    done, reason, output = _parse_task_reply(answer)
    return merge_entity(
        conn,
        "Project.Task",
        {
            "id": task_id,
            "status": "Ready for review" if done else "Blocked",
            "agentOutput": output or None,
            "agentRanAt": now_iso(),
            "blockedReason": None if done else reason,
        },
        ["status", "agentOutput", "agentRanAt", "blockedReason"],
    )
