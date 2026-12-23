# Workspace Summary

> This is the **work-to-date** summary of this workspace. It starts from the template's initial
> state and **you (the agent) keep it updated** as you make meaningful changes (new/renamed
> types, new UI pages/routes, seed/data, key decisions). Read it first at the start of a chat to
> recall what has been done; update it as you go. Keep it concise — a map, not a transcript.

## Current state

**Project Hub** — a personal project organizer. **Home page** (V2, 2026-12-08): project strip (color picker
per card), a calendar across all projects (Month/Week/Day/Agenda, project + label filters, add/edit events,
Google Calendar sync), and a critical feed (upcoming deadlines + anything the user flags; pin/dismiss/resolve).
Each project page has an AI summary, a project-scoped agent (chat), highlighted emails (keyword/sender rules),
meeting docs tied to a Google account, Slack channel links, Google Drive links, and notes/uploaded text files.

See `src/TEMPLATE_SUMMARY.md` for the template's initial state (structure, how to add a route + nav item).

## Packages

- `pkg6e0eeddf` (main) — depends only on `mcpServer` 8.10 (which pulls in `genaiPlatform`, the source of
  `GenaiCore.Llm.Completion.Client`). Platform 8.12. App `liveapp`, env `gs32436d29`, mode dev.

## Backend types (`src/`)

- `Project` (entity; name in inherited `name`): description, status (`Project.Status`), startDate,
  targetDate, googleAccountEmail, emailKeywords [string], emailSenders [string], agentInstructions,
  aiSummary (Markdown), aiSummaryGeneratedAt; inverse collections slackChannels / meetingDocs / driveLinks /
  notes / chatMessages; calc counts slackChannelCount, meetingDocCount, driveLinkCount, noteCount;
  consts EMAIL_SCAN_PAGE_SIZE / EMAIL_SCAN_MAX_PAGES.
  - `matchingEmails(limit): [Project.EmailMatch]` js-server — DB `containsIgnoreCase` prefilter, then
    word-start keyword check ("venue" ≠ "revenue"); senders match substring of from address/name.
  - `generateSummary(): Project` py — LLM summary written only from this project's material.
  - `askAgent(question): Project.ChatMessage` py — project-scoped agent; saves Q+A; removes Q if LLM fails.
  - `clearChat(): int` js-server; `beforeRemove` js-server cascades delete of all owned child records.
  - `Project.py` `_projectMaterial()` builds the LLM context (details, meetings, notes, emails, Slack, Drive).
- Children (all `project: !Project`, title/name in `name`): `Project.SlackChannel` (channelUrl, purpose),
  `Project.MeetingDoc` (meetingDate, docUrl, attendees, notes), `Project.DriveLink` (url!, linkKind
  `Project.DriveLink.Kind`, description), `Project.Note` (content!, fileName), `Project.ChatMessage`
  (role `Project.ChatMessage.Role` User/Assistant, content!; ordered by meta.created).
- `InboxEmail` (entity, global inbox; `@db(index=['receivedAt'])`): fromAddress!, fromName, toAddresses,
  subject!, body, receivedAt!.
- `Project.EmailMatch` (value type): email, matchedKeywords, matchedSenders.
- `Project.AgentConfig` (Config, Singleton): llmClientName = 'default-completions', maxContextChars = 60000.
- `Project` also has `color` (#rrggbb, user-chosen), `calendarKeywords`, inverse `events`, `criticalMessages`,
  const OVERDUE_DAYS = 14, and static `criticalItems(withinDays): [Project.CriticalItem]` js-server (Deadline
  events + targetDates of non-completed projects in window, plus marked messages; pinned first; dismissed hidden).
  `beforeRemove` also removes events and critical messages.
- `Project.Event` (entity, `@db(index=['startsAt'])`; title in `name`): project (optional — unassigned Google
  events), eventKind `Project.Event.Kind` (Meeting/Deadline/Milestone/Task/Reminder = the "label"), startsAt!,
  endsAt, allDay, location, description, origin `Project.Event.Origin` (Manual/Google Calendar), externalId.
  All-day = midnight UTC, endsAt exclusive. Methods: `calendar(rangeStart, rangeEnd): [Project.Event.CalendarItem]`
  js (events + meeting docs + project start/target dates); `connectGoogleCalendar(icalUrl)` / `syncGoogleCalendar()`
  py (Project.Event.py: http.client to calendar.google.com only, no redirects; own iCal parser + dateutil rrule;
  window SYNC_PAST_DAYS=60 / SYNC_FUTURE_DAYS=365; ids `gcal-<sha1>`; keeps user's project/kind on resync;
  project matched by name + calendarKeywords); `googleCalendarStatus()`, `disconnectGoogleCalendar()` js.
- `Project.Event.GoogleCalendarConfig` (Config, Singleton): `@value(secret=true) icalUrl`, lastSyncedAt.
- `Project.CriticalMessage` (entity; title in `name`): project!, sourceKind `Project.CriticalMessage.SourceKind`
  (Deadline, Project target, Email, Meeting doc, Note, Agent answer, Custom), sourceId, detail, sourceDate,
  state `Project.CriticalMessage.State` (Open/Pinned/Dismissed). Id for sourced items is
  `<projectId>|<sourceKind>|<sourceId>` (UI merges with that id to flag/pin/dismiss); custom ones get a uuid.
- Value types: `Project.CriticalItem`, `Project.Event.CalendarItem` (+ `.Source` enum),
  `Project.Event.GoogleCalendarStatus`, `Project.Event.SyncResult`.
- **To-dos (V3):** `Project.Task` (entity, `@db(index=['status'])`; title in `name`): project!, status
  `Project.Task.Status` (Suggested, To do (user), In progress (user), To do (agent), Ready for review, Blocked,
  Completed, Dismissed), suggestedStatus (column on accept), priority! 1–5 (1 = most urgent), dueDate, details,
  origin `Project.Task.Origin` (AI/User), sourceLabel, blockedReason, agentOutput (Markdown), agentRanAt,
  reviewFeedback, completedAt. `runWithAgent(): Project.Task` py (Project.Task.py; reply protocol
  `STATUS: DONE` / `STATUS: BLOCKED: …` → Ready for review or Blocked). AI tasks are dismissed, not deleted, so
  they are not re-suggested.
  - On `Project`: `generateTodos(): Project.TodoGenerationResult` py (JSON array from LLM, retry once, dedupe on
    normalized title vs all existing tasks, ≤ MAX_SUGGESTIONS_PER_RUN=8, stamps `todosGeneratedAt` first);
    `generatePendingTodos(): int` py (cron, projects with `materialUpdatedAt` > `todosGeneratedAt` or never
    generated, after MATERIAL_SETTLE_MINUTES=1); `markMaterialChanged(projectIds)` js; private
    `projectsForEmail`, `agentContext` (py), `completeChat` (py, shared LLM call). Project material now also
    includes upcoming calendar events and current to-dos.
  - `afterCreate` hooks (js-server, `@dependency(include='project')`) on SlackChannel, MeetingDoc (+afterUpdate),
    DriveLink, Note (+afterUpdate), Event, and InboxEmail (matched projects) call `markMaterialChanged`; the Google
    sync stamps projects that received new events.
  - Seed `seed/CronJob/projectTodoSuggestions.json`: every 3 min → `Project.generatePendingTodos`.
  - Filtered-collection calc counts (`count(tasks.(status == …))`) did NOT evaluate here; the UI counts instead.
- **Sidebar + settings (V5):** `Project.sidebarOrder` int (user drag order; null = never reordered → last, oldest
  first), `overviewCardOrder` [string] + `hiddenOverviewCards` [string] (null = default layout), static
  `reorderProjects(projectIds): int` js-server (mergeBatch sidebarOrder = index, ignores missing ids).
- **Account (V7):** `AccountSummary` (value type) + static `forCurrentUser(): AccountSummary` js-server — copies only
  display-safe `User.myUser()` fields (userId, displayName, first/last name, email, group ids as `roles`, isAdmin)
  plus env/app names and counts (projects, active, created by user, open/review/completed to-dos, memberSince =
  first project created, lastActivityAt). Never send the raw `User` to the UI (it has `samlSessionIndex`).
  Filter note: `Filter.eq(field, null)` throws; use a string filter with `!exists(field)`.
  - Name change (V8): `AccountProfile` entity (id = user id; firstName, lastName) overrides the sign-in name in
    `forCurrentUser` (adds `signInName`, `hasCustomName`). Static `AccountSummary.updateName(firstName, lastName)`
    js-server writes only the caller's profile (trim/collapse spaces, MAX_NAME_LENGTH 60, first name required;
    both empty → removes profile = back to sign-in name). The platform `User` is never modified. UI: pencil in the
    account panel header → `NameEditor` (inline form, "Use sign-in name", errors mapped to short messages);
    `useUpdateAccountName` writes the result into the `projectKeys.account` cache.
- **Slack paste (unfinished, UI skipped at user's request):** backend only — `Project.SlackMessage` (project!,
  channel, author!, text!, postedAt, threadId; id `slack-<hash>` dedupes; afterCreate marks material),
  `Project.SlackImportResult`, `Project#importSlackMessages(messages, channelId)` js-server (tested: dedupe,
  stamping, agent context "## Slack messages…"), `slackMessageCount`, SourceKind `SLACK_MESSAGE`. No UI yet
  (planned: paste → preview → save on the Slack tab, parser in `lib/slackPaste.ts`).

## UI pages / routes (`ui/react/src/`)

- `/` → `pages/Dashboard/Dashboard.tsx` (Home, V9 "project brain"; V11 calendar moved out): left column = brain Card
  (`BrainMap.tsx`) with the full `CalendarPanel` section below it; right column (xl) = `CriticalFeed` + `MyTodosPanel`.
  The calendar is no longer part of the brain (cerebellum is decoration) and there is no calendar modal.
  The project card strip (`ProjectStrip.tsx`) was removed; recolor projects in project Settings.
  - **3D brain (V12):** `BrainSection.tsx` = the brain Card with a remembered 3D/2D `Tabs` switch
    (`useStoredState('m-org.brain.view', '3d')`), WebGL check, and an error boundary that falls back to 2D.
    `Brain3D.tsx` is `React.lazy`-loaded (three.js chunk ≈ 228 KB gzip, only when 3D is shown). Deps:
    `three@0.170`, `@react-three/fiber@8.18` (React 18), `@types/three@0.170` (no drei).
    - `lib/brain3d/noise.ts` (seeded simplex 3D + mulberry32). `lib/brain3d/brainModel.ts`: right hemisphere =
      Icosahedron(1, 72) + `mergeVertices`, shaped (flat medial wall, MIDLINE_GAP 0.045, drooping occipital,
      temporal bulge), folded by domain-warped noise zero-crossings (+ minor sulci) and deeper central/lateral
      sulci; per-vertex `lobe` (frontal/parietal/occipital/temporal, boundaries wobbled by noise), `ink` (blurred
      over vertex neighbors). Left = mirror (z negated, triangle winding swapped). Cerebellum (striped folia) +
      brain stem. `brainShapes()` is built once and cached. `regionLayout(n)`: n≤1 whole brain; 2 = frontal+temporal
      | parietal+occipital; 3 = frontal | parietal+occipital | temporal; ≥4 = every lobe ≥1 region, extras by
      lobe area (largest remainder), lobes split by quantiles along x (occipital along y). Same regions on both
      hemispheres. `boundary` (blurred) draws region edges as ink; `anchors` per region per hemisphere.
    - Rendering (R3F, `frameloop="demand"`): `meshToonMaterial` with vertex colors (paper tinted by project
      color; active 0.92, others 0.28) + 3-step ramp. Dark mode (V13): white ink/outlines, paper #2c4b6e, and
      `softProjectColor` (saturation ×0.62, lightness lifted to 0.56–0.74) so colors are soft pastels; inverted-hull ink outline (`ShaderMaterial`, BackSide).
      Idle spin 0.16 rad/s (off for reduced motion / off-screen / while hovering, resumes 2.5 s after drag);
      drag = yaw free, tilt ±0.32. Labels are HTML divs positioned every frame on the hemisphere copy that faces
      the camera, faded by facing, and de-overlapped (most visible first). Hover/click via raycast face → region
      (`event.delta > 6` = drag, ignored); touch = first tap previews. Preview card opens at the side away from
      the region. sr-only button list gives keyboard/screen-reader access. Shared logic in `brainData.ts`
      (`useBrainRegions`, `useBrainStats`, `useRegionPreview`, `regionName`), used by both 2D and 3D.
    - Lint: three.js JSX props need `/* eslint-disable react/no-unknown-property */` around the scene JSX.
  - `lib/brainGeometry.ts` (V10, line-art redraw after the reference image): our own anatomical ink drawing,
    viewBox 40 22 920 760. Smooth base shapes (`chain` cubics) → `lumpyOutline` (scalloped gyri bumps on the outer
    surface only; the lateral sulcus edge stays smooth) → `smoothPath` (Catmull-Rom). `UPPER_POLYGON` (lumpy) is
    also used for point-in-polygon. Line work = `CEREBRUM_SKELETONS` (+ `_MINOR_`), `TEMPORAL_SKELETONS` (+ minor)
    run through `meander` (seeded two-wave wiggle) plus hooked side `branches`; `CEREBELLUM_FOLIA` (11 parallel
    arcs); `BRAIN_STEM_LINES`. All randomness via seeded mulberry32 `random(seed)` → identical every load.
    `brainRegions(n)`: fan from (480,640) over 188°→-8°, boundaries at **equal area** (lazy polar area table);
    inner boundaries are winding `seamLine`s (drawn as ink seams); outer edge an arc; label on the centerline,
    rotated along it when n > 5. Exports `BrainStroke {d,width}`, `BrainRegion {path, seam, label, labelAngle,
    labelWidth, labelThickness}`.
  - `BrainMap.tsx`: open projects in sidebar order (`splitProjects`), max 10 regions (9 + "+N more"), 0 projects →
    one "Add your first project" region (opens wizard). Regions are `<g role="button" tabIndex=0>`: mouse hover
    previews / click opens; touch/pen first tap previews, second opens; focus previews, Enter opens, Esc closes.
    Preview card (sm+: absolute, centered on the region's x, just below the lateral sulcus `SULCUS_Y`; calendar
    card above the cerebellum; mobile: below the drawing) stays open while the pointer moves into it
    (HIDE_DELAY_MS 260). Data: `useProjects` (list include now has `aiSummary`), `useMyTodos` (open/review counts
    per project), `useCriticalItems(30)` (earliest Deadline/Project target per project), `useCalendar(today,+30d)`.
    Labels wrap to 2 lines (horizontal) and pick dark/white text via `isLightColor` (lib/projectColors).
  - `BrainPreviews.tsx`: `ProjectPreview` (status, target, next deadline (red if overdue), to-dos, AI summary excerpt,
    Open project / To-dos), `MoreProjectsPreview`.
  - SVG layers (bottom → top): stem, cerebellum paper + folia + outline, temporal paper + sulci +
    outline, project region fills (`<g role=button>`), cerebrum sulci + seams (clipped) + outline, then ALL labels
    (pointer-events none, so hover hits the fills).
  - Colors: `styles/brain.css` — ink on paper: light = navy ink #0b1f36 on white; dark (V13) = white ink on navy,
    project colors first mixed 55% with #c9d6e6 (softened), tint 40% / active 68%, white glow.
    Region fill = `color-mix(project color 30%, paper)`, active 64% + glow, others fade to .55. Labels `.brain-map__label` = ink fill with a 9px paper halo (`paint-order: stroke`).
  `pages/NewProject/NewProjectWizard.tsx` (5 steps; step 1 has ColorField, step 4 adds calendar keywords).
  Date helpers: `lib/calendarDates.ts`; colors: `lib/projectColors.ts` (`projectColorStyle` sets
  `--project-color`, the only inline style — user data); `lib/eventKinds.ts`; `components/project/ProjectColor.tsx`
  (ColorField, ColorDotPicker, ProjectColorDot), `EventKindIcon.tsx`, `CriticalFlagButton.tsx` (used on email
  rows, meeting docs, notes, agent answers via `useCriticalMarks(projectId)`).
- `/projects/:projectId?tab=` → `pages/Project/ProjectPage.tsx`, tabs (`projectTabs.ts`): overview
  (`OverviewTab`: summary card, ask-agent card, recent emails/meetings, setup checklist, details), todos
  (`TodosTab`: AI suggestions strip with accept/dismiss, 6 drag-and-drop columns, sort Priority/A–Z/Due,
  Generate to-dos, `TaskModal` for add/edit/review incl. "Send back to agent" with feedback; helpers in
  `lib/taskBoard.ts`, badges in `components/project/TaskBadges.tsx`; a new project auto-generates on arrival),
  agent
  (`AgentTab`), emails (`EmailsTab`: chip rule editor auto-saves, add-email modal), meetings
  (`MeetingDocsTab`), slack (`SlackTab`), drive (`DriveTab`), notes (`NotesTab`: notes + text-file upload).
  **Settings** (gear button in the header, V5) → `ProjectSettingsModal.tsx` (replaced EditProjectModal) with
  boxed tabs Details (old edit form) / Overview layout (drag rows or ↑/↓, Switch show/hide, Reset to default);
  one Save writes both. Overview (`OverviewTab`) renders a single column (max-w-5xl) from
  `lib/overviewLayout.ts` (`OVERVIEW_CARDS` keys summary, askAgent, todos, upcoming, emails, meetings, setup,
  details; `overviewLayout(project)` / `layoutFields(layout)`), plus a "Customize overview" button. New cards:
  To-do snapshot (open counts per column + 3 most urgent) and Upcoming events (`Project.Event.calendar`, next
  30 days, filtered to the project). Delete via ConfirmModal.
- `/documentation?slide=N` → `pages/Documentation/DocumentationPage.tsx` (V6): 10-slide, 5-minute deck about M-ORG.
  `slides.ts` (order, `seconds` per slide summing to 300, speaker `notes`, `Body`), `slideBodies.tsx` (slide
  content; Benefits slide shows live counts via useProjects/useMyTodos/useCriticalItems), `slideParts.tsx` (SlideShell,
  DeckCard, Chip, CSS mock-ups MockHome/MockProjectPage/MockBoard/MockChat/MockWizard), `deckStyles.ts` (class
  constants). Everything sized in `cqw` inside an `@container` stage, so thumbnails and full screen scale alike.
  Colors: `styles/slides.css` (`.slide-deck` vars `--deck-*`, always navy/maize regardless of theme). Presenter:
  ←/→/Space/Home/End, F full screen (falls back to a fixed overlay if refused), click to advance, N notes, T timer
  with pace vs. each slide's finish time, progress segments sized by `grow-[seconds]` classes, live thumbnails.
- Data layer: `lib/projectApi.ts` (all `c3Call`s), `pages/Project/projectQueries.ts` (React Query hooks
  and keys; `['project', id, ...]` prefix invalidates one project), `lib/projectFormat.ts` (dates in UTC,
  Google `authuser` links, Drive kind detection, text-file helpers).
- Shared components: `components/project/` — `FieldInputs` + `fieldUtils` (field defs, validation),
  `recordFields.ts` (field defs per record type), `RecordFormModal`/`ConfirmModal`, `ChipsInput`,
  `ProjectDisplay` (StatusBadge, Markdown, HighlightedText, EmptyBlock, LoadingBlock, ExpandableText,
  RowActions, ExternalAnchor, DriveKindIcon).
- Top bar: `components/TopNav/AccountMenu.tsx` (V7) passed as `TopNav actions` in `App.tsx`: maize initials circle +
  first name (sm+) → Popover (align end, 360px) with name/email/Administrator badge, 4 activity stats, user id with
  copy, roles, "Using M-ORG since", workspace, links to My to-dos (Home) and Documentation. `useAccountSummary`
  (`projectKeys.account`) is invalidated each time the panel opens. No sign-out (no verified logout URL); no theme
  toggle there (`useTheme` keeps per-instance state, so a second toggle would desync the sidebar label).
- Nav: "Home" item (`/`), "Documentation" item (`/documentation`, Presentation icon, `placement: 'bottom'` → rendered in the panel footer above the theme toggle) + `components/SideNav/SideNavProjects.tsx` (V5): "Projects" section listing open
  projects in `lib/projectOrder.ts` order (color dot icon, native HTML5 drag with before/after line, Alt+↑/↓),
  a collapsed `SideNavPanelV2Group` "Completed (n)", and a "New project" action item that opens the wizard.
  Selected value = `projectNavValue(id)` (`/projects/<encoded id>`, via `matchPath`). `useReorderProjects`
  updates the list cache optimistically. Home strip uses the same order (completed last).
  `NavigationItem.activePathPrefixes` still supported but unused.
  `QueryClientProvider` lives in `App.tsx`. TopNav title "M-ORG" with a drawn Block M (`components/TopNav/MichiganLogo.tsx`, currentColor, 28×20 via michigan-theme.css); browser tab title "M-ORG" (`index.html`).

## Seed / data

- **Workspace-only demo data** (upserted once via `runJsOnLiveApp`, no package files, so deleting it
  sticks): projects `demo_project_website` (Website Redesign) and `demo_project_conference` (Acme Connect
  2027) with channels/meetings/drive links/notes (`demo_*` ids), 13 `InboxEmail`s `demo_email_01..13`
  (8 match a project, 5 are noise). Demo Google/Slack links are placeholders. V2 added project colors
  (#2563eb website, #db2777 conference), 11 `demo_event_*` events (deadlines Dec 9–18 2026), and 3 critical
  messages (2 flagged emails, 1 pinned deadline). Google Calendar is not connected (tested with Google's public
  US-holiday calendar, then disconnected). V3: AI-generated tasks for both projects (website board arranged
  across all columns incl. one Ready-for-review agenda the agent wrote; conference left as suggestions), plus
  `demo_task_web_*` user tasks.

## Key decisions

- **Michigan theme (V3, polished V4):** `ui/react/src/styles/michigan-theme.css` (imported after manual-tokens in
  `globals.css`, unlayered so it beats Tailwind utilities) overrides Layer-1 `--theme-*` tokens: light = page
  #f3f6fa, white cards, navy fills/accent text, maize selection, **blue focus ring** (maize is invisible on white);
  dark = **navy surfaces** (page #00142a, card #00203f, secondary #062b52, border #173c64), maize fills/text/ring,
  `--c3-style-basic-bg-selected` #123f6e (maize tints turn olive on navy). Info tokens = UM secondary blue. Also
  sets page title 28px (22px < 640px), Container titles 20px, wrapping subtitles, 16px mobile gutters,
  `.michigan-topbar`, and a maize edge on the selected side-nav row. Never edit tokens.css.
  Project color suggestions start with #00274c / #ffcb05 then UM secondary colors; demo projects use those two.
- **Design system (V4):** `components/project/SectionHeader.tsx` (`SectionHeader` 20px title + optional icon /
  one-line description / right actions that wrap; `GroupLabel` for "Pinned 2"-style group labels) is used by every
  card. One solid primary button per screen (Home: "New project" lg; To-dos: "Add to-do"); other actions are
  outline/ghost. Page bodies use `px-4 py-6 sm:px-6 lg:px-8 lg:py-8`, sections `gap-8`, cards `p-4 sm:p-6`.
  Mobile: SideNav starts collapsed < 768px (not persisted); Home puts Critical + My to-dos above the calendar;
  month view shows colored dots < 640px; week view stacks; board columns and project strip snap-scroll.
- **Vocabulary (V4):** items are "to-dos" (never "task") — Add/Edit/Delete/Dismiss to-do, "Suggest to-dos" (AI),
  "Mark complete". Column labels (display only; stored status values unchanged) live in `lib/taskBoard.ts`
  `BOARD_COLUMNS` / `statusLabel()`: My to-dos, In progress, Agent to-dos, Ready for review, Blocked, Completed.
  Tabs: Overview, To-dos, Agent, Emails, Meeting docs, Slack channels, Drive links, Notes & files. Setup checklist
  uses "Add …" for every item. Critical feed groups: Pinned, Deadlines, Marked critical; "Add message".

- LLM: `GenaiCore.Llm.Completion.Client.forName('default-completions')` (Bedrock Claude). Call
  `completion(messages, {returnJson: True, max_tokens})` — **do not pass `temperature`** (model rejects it).
- Integrations are link-level in V1: no live Slack/Gmail/Drive sync (needs tokens/OAuth). Inbox emails are
  added by hand (Add email) or demo data. Platform `Slack` REST type exists (`channelConversationHistory`)
  for a future sync; its `SlackMessage` lacks `ts`.
- Plain `string` fields store long text fine (tested 77k chars) — no length annotation needed.
- `merge` with `[{ include: 'f1, f2' }]` writes exactly those fields incl. nulls (used for edits/clears).

## Notes (looked up once)

- `c3Action.ts` and `vite.config.mts` now match the c3-frontend references verbatim (`c3Call` only).
- `npm run build` in the agent shell needs `VITE_C3_PKG=pkg6e0eeddf` inline (UI service sets it).
- React 18.3: vendored UI components assume React 19 refs — avoid `asChild` with `Button` inside Radix
  triggers that need a DOM ref (Tooltip/Popover). Modal overlay logs a harmless ref warning.
- `InputFrame` defaults to `w-72`; pass `className="w-full"`. `Header`/`Container` subtitles truncate to one line.
- Playwright browser is not signed in: `/api/8/...` returns 401. For visual checks, fetch real data with
  `runJsOnLiveApp` (`.toJson()`; Java lists come back as {"0":…} objects — normalize to arrays) and serve it with
  `page.route('**/api/8/**')` (match `url.split('?')[0].endsWith('/api/8/<Type>/<action>')`).
- Vite gotcha: writing a file non-atomically (python open/write, then prettier) can make the dev server cache an
  EMPTY module ("does not provide an export named …"). Fix: `touch` the file again.
