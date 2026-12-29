"""Seeds realistic demo projects, emails, calendar events, tasks, and critical items on first run."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta, timezone

from .auth import hash_password
from .db import create_entity, now_iso


def _days(offset: int, hour: int = 15, minute: int = 0) -> str:
    dt = datetime.now(timezone.utc) + timedelta(days=offset)
    return dt.replace(hour=hour, minute=minute, second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def _day_midnight(offset: int) -> str:
    dt = datetime.now(timezone.utc) + timedelta(days=offset)
    return dt.replace(hour=0, minute=0, second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def _seed_demo_users(conn: sqlite3.Connection) -> None:
    user_count = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
    if user_count > 0:
        return
    now = now_iso()
    demo_pw = hash_password("demo1234")
    demo_users = [
        ("user_alex", "alex", "alex.rivera@example.com", "Alex", "Rivera"),
        ("user_sarah", "sarah", "sarah.patel@example.com", "Sarah", "Patel"),
        ("user_marcus", "marcus", "marcus.chen@example.com", "Marcus", "Chen"),
    ]
    for uid, uname, email, first, last in demo_users:
        conn.execute(
            """
            INSERT OR IGNORE INTO users (id, username, email, first_name, last_name, password_hash, auth_provider, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'password', ?, ?)
            """,
            (uid, uname, email, first, last, demo_pw, now, now),
        )


def seed_if_empty(conn: sqlite3.Connection) -> bool:
    _seed_demo_users(conn)
    count = conn.execute("SELECT COUNT(*) AS c FROM projects").fetchone()["c"]
    if count > 0:
        # Ensure legacy seeded projects have an owner
        conn.execute("UPDATE projects SET owner_id = 'user_alex' WHERE owner_id IS NULL OR owner_id = 'local-user'")
        return False

    # 1. Projects
    create_entity(
        conn,
        "Project",
        {
            "id": "demo_project_website",
            "name": "Website Redesign",
            "description": (
                "Refresh the public marketing site with a faster navigation system, updated Michigan-inspired visual "
                "hierarchy, accessible product pages, and a streamlined self-serve demo flow."
            ),
            "status": "Active",
            "startDate": _day_midnight(-21),
            "targetDate": _day_midnight(12),
            "googleAccountEmail": "alex.rivera@example.com",
            "emailKeywords": ["redesign", "homepage", "navigation", "hero copy"],
            "emailSenders": ["dana.wu@example.com", "design-ops@example.com"],
            "color": "#00274c",
            "calendarKeywords": ["website", "redesign", "design review"],
            "sidebarOrder": 0,
            "agentInstructions": "Be crisp and action-oriented. Flag accessibility or launch-blocking risks early.",
            "aiSummary": (
                "### Overview\n"
                "The Website Redesign project updates the public site navigation, visual design system, and demo "
                "conversion flow ahead of the upcoming launch window.\n\n"
                "### Current status\n"
                "Core homepage and pricing layouts are approved; engineering is finalizing responsive QA and "
                "accessibility sign-off.\n\n"
                "### Recent highlights\n"
                "- Approved the final hero copy and maize/navy contrast tokens (Meeting: Design Review).\n"
                "- Locked the redirect map for legacy `/solutions` URLs (Email from Dana Wu).\n"
                "- Confirmed analytics event schema for the new demo request form (Note: Launch Checklist).\n\n"
                "### Next steps\n"
                "- Finish WCAG AA contrast verification on mobile cards (Owner: Priya Shah).\n"
                "- Send stakeholder launch preview email before the staging freeze.\n\n"
                "### Risks & blockers\n"
                "- Final legal footer copy is still pending sign-off before production cutover."
            ),
            "aiSummaryGeneratedAt": _days(-1, 16, 30),
            "todosGeneratedAt": _days(-1, 16, 30),
        },
    )

    create_entity(
        conn,
        "Project",
        {
            "id": "demo_project_conference",
            "name": "Acme Connect 2027",
            "description": (
                "Plan and run the annual customer summit: keynote programming, breakout tracks, venue AV, "
                "sponsor booths, and post-event follow-up."
            ),
            "status": "Active",
            "startDate": _day_midnight(-14),
            "targetDate": _day_midnight(28),
            "googleAccountEmail": "alex.rivera@example.com",
            "emailKeywords": ["acme connect", "keynote", "venue", "catering"],
            "emailSenders": ["events@acmecorp.example", "marcus.chen@example.com"],
            "color": "#ffcb05",
            "calendarKeywords": ["acme connect", "summit", "venue", "keynote"],
            "sidebarOrder": 1,
            "agentInstructions": "Track budgets, vendor deadlines, and speaker confirmations clearly.",
            "aiSummary": (
                "### Overview\n"
                "Acme Connect 2027 is the flagship annual customer conference covering keynote sessions, partner "
                "booths, and hands-on workshops.\n\n"
                "### Current status\n"
                "Main hall venue contract is signed and 4 of 6 keynote speakers have confirmed abstracts.\n\n"
                "### Recent highlights\n"
                "- Venue AV quote came in $3,200 under ceiling with dual-projector backup (Email from Marcus Chen).\n"
                "- Confirmed opening keynote theme and 25-minute Q&A format (Meeting: Program Committee).\n\n"
                "### Next steps\n"
                "- Lock catering headcount and dietary breakdown by next Friday.\n"
                "- Publish sponsor booth setup guide.\n\n"
                "### Risks & blockers\n"
                "- Two customer panel speakers have not submitted slide decks yet."
            ),
            "aiSummaryGeneratedAt": _days(-2, 14, 0),
            "todosGeneratedAt": _days(-2, 14, 0),
        },
    )

    create_entity(
        conn,
        "Project",
        {
            "id": "demo_project_onboarding",
            "name": "Q1 Mobile Onboarding",
            "description": (
                "Reduce first-session drop-off on iOS and Android by cutting onboarding from 7 screens to 3 "
                "and adding interactive checklist guidance."
            ),
            "status": "Planning",
            "startDate": _day_midnight(-5),
            "targetDate": _day_midnight(45),
            "googleAccountEmail": "alex.rivera@example.com",
            "emailKeywords": ["onboarding", "mobile", "activation"],
            "emailSenders": ["priya.shah@example.com"],
            "color": "#2f65a7",
            "calendarKeywords": ["onboarding", "mobile"],
            "sidebarOrder": 2,
            "aiSummary": (
                "### Overview\n"
                "Streamlines mobile first-run onboarding to improve day-1 activation.\n\n"
                "### Current status\n"
                "Discovery complete; interactive wireframes are ready for usability testing.\n\n"
                "### Recent highlights\n"
                "- Funnel analysis showed 41% drop-off at the workspace-import step (Note: Funnel Audit).\n\n"
                "### Next steps\n"
                "- Run 5 moderated user tests on the 3-step prototype.\n\n"
                "### Risks & blockers\n"
                "None noted in the project information."
            ),
            "aiSummaryGeneratedAt": _days(-1, 11, 0),
            "todosGeneratedAt": _days(-1, 11, 0),
        },
    )

    # 2. Slack Channels
    for ch in [
        ("demo_ch_web_1", "demo_project_website", "web-redesign-core", "https://slack.com/app_redirect?channel=web-redesign-core", "Daily design + engineering coordination"),
        ("demo_ch_web_2", "demo_project_website", "launch-qa", "https://slack.com/app_redirect?channel=launch-qa", "Bug triage and accessibility sign-off"),
        ("demo_ch_conf_1", "demo_project_conference", "acme-connect-ops", "https://slack.com/app_redirect?channel=acme-connect-ops", "Venue, catering, and AV logistics"),
        ("demo_ch_mob_1", "demo_project_onboarding", "mobile-activation", "https://slack.com/app_redirect?channel=mobile-activation", "iOS/Android onboarding experiments"),
    ]:
        create_entity(
            conn,
            "Project.SlackChannel",
            {"id": ch[0], "project": {"id": ch[1]}, "name": ch[2], "channelUrl": ch[3], "purpose": ch[4]},
        )

    # 3. Meeting Docs
    for doc in [
        (
            "demo_meet_web_1",
            "demo_project_website",
            "Design Review & Accessibility Sign-Off",
            _days(-3, 16, 0),
            "https://docs.google.com/document/d/demo-web-design-review",
            "Alex Rivera, Dana Wu, Priya Shah",
            "Approved final hero copy and navigation bar. Priya will complete WCAG AA contrast check on mobile cards by Thursday. Legal footer wording still pending from Sarah.",
        ),
        (
            "demo_meet_web_2",
            "demo_project_website",
            "Staging Freeze Go/No-Go",
            _days(3, 15, 0),
            "https://docs.google.com/document/d/demo-web-go-nogo",
            "Alex Rivera, Dana Wu, Engineering Leads",
            "Review final QA checklist, 301 redirect verification, and analytics tracking before production push.",
        ),
        (
            "demo_meet_conf_1",
            "demo_project_conference",
            "Program Committee Sync",
            _days(-4, 18, 0),
            "https://docs.google.com/document/d/demo-conf-program",
            "Alex Rivera, Marcus Chen, Elena Gomez",
            "4 of 6 keynote abstracts approved. Need slide decks from two customer panelists next week. Confirmed dual-projector AV setup.",
        ),
        (
            "demo_meet_mob_1",
            "demo_project_onboarding",
            "Prototype Usability Kickoff",
            _days(4, 17, 0),
            "https://docs.google.com/document/d/demo-mob-usability",
            "Alex Rivera, Priya Shah",
            "Walk through the 3-step onboarding flow and finalize participant script for 5 user interviews.",
        ),
    ]:
        create_entity(
            conn,
            "Project.MeetingDoc",
            {
                "id": doc[0],
                "project": {"id": doc[1]},
                "name": doc[2],
                "meetingDate": doc[3],
                "docUrl": doc[4],
                "attendees": doc[5],
                "notes": doc[6],
            },
        )

    # 4. Drive Links
    for lk in [
        ("demo_drv_1", "demo_project_website", "Redesign Figma & Spec Folder", "https://drive.google.com/drive/folders/demo-web-redesign", "Folder", "All approved page mocks and component specs"),
        ("demo_drv_2", "demo_project_website", "301 Redirect Mapping Sheet", "https://docs.google.com/spreadsheets/d/demo-redirects", "Spreadsheet", "Legacy URL to new URL redirect table"),
        ("demo_drv_3", "demo_project_conference", "Acme Connect 2027 Budget Tracker", "https://docs.google.com/spreadsheets/d/demo-conf-budget", "Spreadsheet", "Venue, catering, AV, and sponsor revenue ledger"),
        ("demo_drv_4", "demo_project_onboarding", "Mobile Funnel Analysis Deck", "https://docs.google.com/presentation/d/demo-mob-funnel", "Presentation", "Drop-off metrics across steps 1-7"),
    ]:
        create_entity(
            conn,
            "Project.DriveLink",
            {
                "id": lk[0],
                "project": {"id": lk[1]},
                "name": lk[2],
                "url": lk[3],
                "linkKind": lk[4],
                "description": lk[5],
            },
        )

    # 5. Notes
    for note in [
        (
            "demo_note_web_1",
            "demo_project_website",
            "Launch Checklist",
            "1. Verify 301 redirects for /solutions and /pricing.\n2. Confirm GA4 demo_request_submit event fires in staging.\n3. Get final legal footer approval from Sarah.\n4. Run Lighthouse mobile audit (target >= 90 performance & accessibility).",
            None,
        ),
        (
            "demo_note_conf_1",
            "demo_project_conference",
            "Venue & AV Notes",
            "Main ballroom seats 450 theater-style. AV vendor includes 2 confidence monitors, 4 wireless lav mics, and live captioning feed. Catering cutoff is 10 days before event.",
            "venue-notes.txt",
        ),
        (
            "demo_note_mob_1",
            "demo_project_onboarding",
            "Funnel Audit Summary",
            "41% of new mobile users abandon at step 4 (workspace import). Making import optional and moving it to post-signup checklist projected to lift day-1 activation by +12-15%.",
            None,
        ),
    ]:
        create_entity(
            conn,
            "Project.Note",
            {
                "id": note[0],
                "project": {"id": note[1]},
                "name": note[2],
                "content": note[3],
                "fileName": note[4],
            },
        )

    # 6. Global Inbox Emails (matched + noise)
    emails = [
        ("demo_email_01", "dana.wu@example.com", "Dana Wu", "Homepage hero copy & redirect map locked", "Hi Alex — we locked the final hero copy and verified all 42 legacy /solutions redirects. Ready for staging QA tomorrow.", _days(-2, 14, 15)),
        ("demo_email_02", "design-ops@example.com", "Design Ops", "Navigation component contrast check", "Updated the secondary nav pill contrast ratios to pass WCAG AA in both light and dark modes for the redesign.", _days(-1, 16, 40)),
        ("demo_email_03", "sarah.legal@example.com", "Sarah Patel", "Re: Website Redesign legal footer wording", "I am reviewing the updated privacy link wording for the homepage footer and will send final redlines by tomorrow noon.", _days(-1, 18, 5)),
        ("demo_email_04", "marcus.chen@example.com", "Marcus Chen", "Acme Connect venue AV quote approved", "Good news — the venue AV package came in $3,200 under budget and includes dual-projector redundancy for the keynote hall.", _days(-3, 13, 20)),
        ("demo_email_05", "events@acmecorp.example", "Acme Events Team", "Catering headcount deadline for Acme Connect", "Reminder: we need final vegetarian/vegan and allergen counts submitted by next Friday at 5pm ET.", _days(-1, 11, 10)),
        ("demo_email_06", "priya.shah@example.com", "Priya Shah", "Mobile onboarding 3-step prototype ready", "The Figma prototype for the simplified onboarding flow is live. Recruiting 5 users for Thursday/Friday sessions.", _days(-2, 19, 0)),
        ("demo_email_07", "newsletter@saasweekly.example", "SaaS Weekly", "This week in B2B design systems", "Top articles on typography scales, design tokens, and component libraries.", _days(-4, 9, 0)),
        ("demo_email_08", "facilities@example.com", "Office Facilities", "Building HVAC maintenance Saturday", "Routine maintenance on the 4th floor air handlers this Saturday from 8am to 11am.", _days(-2, 10, 0)),
        ("demo_email_09", "hr-benefits@example.com", "People Ops", "Open enrollment reminder", "Please review your annual benefits elections before the end of the month.", _days(-5, 15, 0)),
    ]
    for e in emails:
        create_entity(
            conn,
            "InboxEmail",
            {
                "id": e[0],
                "fromAddress": e[1],
                "fromName": e[2],
                "toAddresses": ["alex.rivera@example.com"],
                "subject": e[3],
                "body": e[4],
                "receivedAt": e[5],
            },
        )

    # 7. Calendar Events
    events = [
        ("demo_event_01", "demo_project_website", "Legal footer copy sign-off", "Deadline", _days(2, 17, 0), None, False, None, "Needed before staging freeze."),
        ("demo_event_02", "demo_project_website", "Staging freeze & QA sign-off", "Milestone", _days(4, 16, 0), _days(4, 17, 0), False, "Zoom", "Final walkthrough before production cutover."),
        ("demo_event_03", "demo_project_website", "Public website launch", "Deadline", _day_midnight(10), None, True, None, "DNS cutover and announcement."),
        ("demo_event_04", "demo_project_conference", "Catering headcount & dietary cutoff", "Deadline", _days(6, 17, 0), None, False, None, "Submit final counts to venue coordinator."),
        ("demo_event_05", "demo_project_conference", "Keynote speaker rehearsal", "Meeting", _days(9, 14, 0), _days(9, 15, 30), False, "Main Hall / Zoom", "Tech check + slide timing."),
        ("demo_event_06", "demo_project_onboarding", "Usability testing sessions (5 users)", "Meeting", _days(5, 15, 0), _days(5, 18, 0), False, "UserTesting", "Moderated 3-step onboarding prototype tests."),
    ]
    for ev in events:
        create_entity(
            conn,
            "Project.Event",
            {
                "id": ev[0],
                "project": {"id": ev[1]},
                "name": ev[2],
                "eventKind": ev[3],
                "startsAt": ev[4],
                "endsAt": ev[5],
                "allDay": ev[6],
                "location": ev[7],
                "description": ev[8],
                "origin": "Manual",
            },
        )

    # 8. Critical Messages
    create_entity(
        conn,
        "Project.CriticalMessage",
        {
            "id": "demo_project_website|Deadline|demo_event_01",
            "project": {"id": "demo_project_website"},
            "sourceKind": "Deadline",
            "sourceId": "demo_event_01",
            "name": "Legal footer copy sign-off",
            "detail": "Blocking staging freeze if not approved by Sarah.",
            "sourceDate": _days(2, 17, 0),
            "state": "Pinned",
        },
    )
    create_entity(
        conn,
        "Project.CriticalMessage",
        {
            "id": "demo_project_website|Email|demo_email_03",
            "project": {"id": "demo_project_website"},
            "sourceKind": "Email",
            "sourceId": "demo_email_03",
            "name": "Re: Website Redesign legal footer wording",
            "detail": "Sarah Patel sending final redlines tomorrow noon.",
            "sourceDate": _days(-1, 18, 5),
            "state": "Open",
        },
    )
    create_entity(
        conn,
        "Project.CriticalMessage",
        {
            "id": "demo_project_conference|Email|demo_email_05",
            "project": {"id": "demo_project_conference"},
            "sourceKind": "Email",
            "sourceId": "demo_email_05",
            "name": "Catering headcount deadline for Acme Connect",
            "detail": "Need allergen and dietary breakdown by next Friday.",
            "sourceDate": _days(-1, 11, 10),
            "state": "Open",
        },
    )

    # 9. Tasks (Kanban board + AI suggestions)
    tasks = [
        (
            "demo_task_web_1",
            "demo_project_website",
            "Follow up with Sarah on legal footer wording",
            "To do (user)",
            None,
            1,
            _day_midnight(2),
            "Confirm final privacy link text so engineering can merge before staging freeze.",
            "User",
            "Email from Sarah Patel",
            None,
            None,
        ),
        (
            "demo_task_web_2",
            "demo_project_website",
            "Verify WCAG AA contrast on mobile cards",
            "In progress (user)",
            None,
            2,
            _day_midnight(3),
            "Check dark and light mode tokens across iPhone SE and Pixel viewports.",
            "User",
            "Meeting: Design Review",
            None,
            None,
        ),
        (
            "demo_task_web_3",
            "demo_project_website",
            "Draft staging freeze go/no-go agenda",
            "Ready for review",
            "To do (agent)",
            2,
            _day_midnight(3),
            "Prepare a 30-minute go/no-go checklist agenda covering QA, redirects, analytics, and legal sign-off.",
            "AI",
            "Note: Launch Checklist",
            None,
            "### Staging Freeze Go/No-Go Agenda (30 min)\n\n"
            "1. **Redirect Verification (5 min)** — Confirm all 42 `/solutions` and `/pricing` 301 rules pass automated checks.\n"
            "2. **Accessibility & Mobile QA (10 min)** — Review Priya's WCAG AA contrast sign-off and Lighthouse mobile scores (>= 90).\n"
            "3. **Analytics & Demo Flow (5 min)** — Verify `demo_request_submit` fires cleanly in GA4 staging.\n"
            "4. **Legal Footer Blocker Check (5 min)** — Confirm Sarah's final footer copy is merged.\n"
            "5. **Go / No-Go Decision & Launch Comms (5 min)** — Lock DNS cutover window and assign launch-day monitor.",
        ),
        (
            "demo_task_web_4",
            "demo_project_website",
            "Write stakeholder launch preview email",
            "To do (agent)",
            "To do (agent)",
            3,
            _day_midnight(5),
            "Draft a concise internal announcement highlighting the new navigation, speed improvements, and staging preview link.",
            "AI",
            "Meeting: Design Review",
            None,
            None,
        ),
        (
            "demo_task_web_5",
            "demo_project_website",
            "Lock 301 redirect map for legacy URLs",
            "Completed",
            None,
            2,
            _day_midnight(-2),
            "Completed and verified with Dana Wu.",
            "User",
            "Email from Dana Wu",
            None,
            None,
        ),
        (
            "demo_task_conf_1",
            "demo_project_conference",
            "Compile final catering & dietary counts",
            "Suggested",
            "To do (user)",
            1,
            _day_midnight(6),
            "Export attendee dietary preferences and send final counts to Acme Events Team before Friday 5pm ET.",
            "AI",
            "Email from Acme Events Team",
            None,
            None,
        ),
        (
            "demo_task_conf_2",
            "demo_project_conference",
            "Draft reminder email for remaining keynote panelists",
            "Suggested",
            "To do (agent)",
            2,
            _day_midnight(5),
            "Write a friendly follow-up requesting slide decks from the two remaining customer panel speakers.",
            "AI",
            "Meeting: Program Committee Sync",
            None,
            None,
        ),
        (
            "demo_task_mob_1",
            "demo_project_onboarding",
            "Prepare 5-user usability test script",
            "To do (agent)",
            "To do (agent)",
            2,
            _day_midnight(4),
            "Draft task prompts and success criteria for testing the new 3-step mobile onboarding prototype.",
            "AI",
            "Meeting: Prototype Usability Kickoff",
            None,
            None,
        ),
    ]
    for t in tasks:
        rec = {
            "id": t[0],
            "project": {"id": t[1]},
            "name": t[2],
            "status": t[3],
            "suggestedStatus": t[4],
            "priority": t[5],
            "dueDate": t[6],
            "details": t[7],
            "origin": t[8],
            "sourceLabel": t[9],
            "blockedReason": t[10],
            "agentOutput": t[11],
        }
        if t[11]:
            rec["agentRanAt"] = _days(-1, 17, 0)
        if t[3] == "Completed":
            rec["completedAt"] = _days(-2, 16, 0)
        create_entity(conn, "Project.Task", rec)

    # 10. Demo Team Sharing (view-only & edit roles by username)
    now = now_iso()
    conn.execute("UPDATE projects SET owner_id = 'user_alex', created_by = 'user_alex' WHERE id LIKE 'demo_project_%'")
    demo_shares = [
        ("demo_project_website", "user_sarah", "edit", "user_alex"),
        ("demo_project_website", "user_marcus", "view", "user_alex"),
        ("demo_project_conference", "user_marcus", "edit", "user_alex"),
        ("demo_project_conference", "user_sarah", "view", "user_alex"),
    ]
    for pid, uid, role, inviter in demo_shares:
        conn.execute(
            "INSERT OR IGNORE INTO project_members (project_id, user_id, role, invited_by, created_at) VALUES (?, ?, ?, ?, ?)",
            (pid, uid, role, inviter, now),
        )

    return True
