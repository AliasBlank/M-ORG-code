/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/* The body of each Documentation slide. The deck's order, timing, and speaker notes are in `slides.ts`. */

import React from 'react';
import {
  ArrowRight,
  BellRing,
  Bot,
  CalendarDays,
  CalendarSync,
  Clock,
  Database,
  Filter,
  FileText,
  Flag,
  FolderPlus,
  HardDrive,
  Hash,
  KeyRound,
  Layers,
  LayoutDashboard,
  Link2,
  ListChecks,
  Lock,
  Mail,
  Palette,
  Puzzle,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  Workflow,
} from 'lucide-react';

import { MichiganLogo } from '@/components/TopNav/MichiganLogo';
import { cn } from '@/lib/utils';
import { useCriticalItems, useMyTodos, useProjects } from '@/pages/Project/projectQueries';
import { deckText } from './deckStyles';
import {
  Chip,
  DeckCard,
  FeatureCard,
  IconTile,
  Maize,
  MockBoard,
  MockChat,
  MockHome,
  MockProjectPage,
  MockWizard,
  SlideShell,
} from './slideParts';

export function TitleSlide() {
  return (
    <div className="flex h-full items-center gap-[4cqw] px-[6cqw]">
      <div className="flex min-w-0 flex-1 flex-col gap-[2cqw]">
        <span className={deckText.kicker}>A C3 AI application · Project organizer</span>
        <h1 className={deckText.hero}>
          Every project.
          <br />
          <Maize>One hub.</Maize>
        </h1>
        <p className={cn(deckText.lead, 'max-w-[46cqw]')}>
          M-ORG pulls each project&apos;s Slack channels, meeting docs, emails, Drive links, deadlines, and to-dos into
          one place, with an AI agent that knows only that project.
        </p>
        <div className="flex flex-wrap gap-[0.8cqw]">
          {['AI summaries', 'Project-scoped agent', 'Smart to-dos', 'Shared calendar'].map((label, index) => (
            <Chip
              key={label}
              tone={index === 0 ? 'maize' : 'muted'}
              className="px-[1cqw] py-[0.4cqw] text-[length:1.15cqw]"
            >
              {label}
            </Chip>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-center gap-[1.2cqw]">
        <span className="h-[17cqw] w-[24cqw] text-[var(--deck-maize)] drop-shadow-[0_1cqw_2cqw_rgb(0_0_0/0.4)] [&_svg]:h-full [&_svg]:w-full">
          <MichiganLogo />
        </span>
        <span className="text-[length:3.2cqw] font-black tracking-[0.12em] text-[var(--deck-ink)]">M-ORG</span>
      </div>
    </div>
  );
}

const SCATTERED: { icon: typeof Hash; label: string; detail: string }[] = [
  { icon: Hash, label: 'Slack', detail: 'Decisions buried in channels' },
  {
    icon: Mail,
    label: 'Email',
    detail: 'Vendor threads mixed with everything else',
  },
  {
    icon: FileText,
    label: 'Meeting docs',
    detail: 'Notes split across Google accounts',
  },
  { icon: HardDrive, label: 'Drive', detail: 'Folders nobody can find' },
  { icon: CalendarDays, label: 'Calendar', detail: 'Deadlines that sneak up' },
  {
    icon: ListChecks,
    label: 'To-dos',
    detail: 'Action items that never get written down',
  },
];

export function ProblemSlide() {
  return (
    <SlideShell
      kicker="The problem"
      title={
        <>
          A project lives in <Maize>six different apps</Maize>.
        </>
      }
      lead="Students, researchers, and managers juggle several projects at once. The context for each one is scattered, so catching up means searching everywhere, and things slip."
    >
      <div className="flex h-full flex-col gap-[1.8cqw]">
        <div className="grid flex-1 grid-cols-3 gap-[1.2cqw]">
          {SCATTERED.map((item, index) => (
            <DeckCard
              key={item.label}
              className={cn('justify-center', index % 2 === 0 ? 'rotate-[-1.2deg]' : 'rotate-[1.2deg]')}
            >
              <span className="flex items-center gap-[1.2cqw]">
                <IconTile
                  icon={item.icon}
                  className="size-[4.2cqw] bg-[var(--deck-surface-strong)] text-[var(--deck-maize)]"
                />
                <span className="flex flex-col gap-[0.2cqw]">
                  <span className="text-[length:1.9cqw] font-semibold leading-tight text-[var(--deck-ink)]">
                    {item.label}
                  </span>
                  <span className={deckText.body}>{item.detail}</span>
                </span>
              </span>
            </DeckCard>
          ))}
        </div>
        <div className="flex items-center gap-[1.2cqw] rounded-[0.8cqw] bg-[var(--deck-maize)] px-[2cqw] py-[1.1cqw] text-[var(--deck-navy)]">
          <Search aria-hidden="true" className="size-[2cqw] shrink-0" />
          <span className="text-[length:1.6cqw] font-semibold leading-snug">
            The result: you check six apps before every meeting, and still miss the deadline hiding in one of them.
          </span>
        </div>
      </div>
    </SlideShell>
  );
}

export function SolutionSlide() {
  return (
    <SlideShell
      kicker="Meet M-ORG"
      title={
        <>
          One place to <Maize>see, ask, and act</Maize>.
        </>
      }
    >
      <div className="grid h-full grid-cols-[1fr_1.35fr] gap-[3cqw]">
        <div className="flex flex-col justify-center gap-[1.4cqw]">
          {[
            {
              icon: LayoutDashboard,
              title: 'See',
              text: 'Home shows every deadline, critical message, to-do, and event across projects, each in its own color.',
            },
            {
              icon: Bot,
              title: 'Ask',
              text: "Each project's agent answers from that project's notes, docs, emails, and links, and nothing else.",
            },
            {
              icon: Workflow,
              title: 'Act',
              text: 'AI suggests to-dos with priorities. You assign them, or hand them to the agent to draft.',
            },
          ].map((pillar) => (
            <div key={pillar.title} className="flex items-start gap-[1.2cqw]">
              <IconTile icon={pillar.icon} />
              <div className="flex flex-col gap-[0.3cqw]">
                <span className={deckText.strong}>{pillar.title}</span>
                <span className={deckText.body}>{pillar.text}</span>
              </div>
            </div>
          ))}
        </div>
        <MockHome className="h-full" />
      </div>
    </SlideShell>
  );
}

const STEPS: { icon: typeof Hash; title: string; text: string }[] = [
  {
    icon: FolderPlus,
    title: 'Create',
    text: 'Click New project (Home or sidebar). Name it, set dates, and pick a color.',
  },
  {
    icon: Link2,
    title: 'Connect',
    text: 'The wizard asks for Slack channels, meeting docs, Drive links, email rules, and notes.',
  },
  {
    icon: Sparkles,
    title: 'Let AI work',
    text: 'A summary and suggested to-dos appear right away, then refresh as new material arrives.',
  },
  {
    icon: ListChecks,
    title: 'Act & review',
    text: 'Accept to-dos, drag them across the board, and send drafting work to the agent.',
  },
];

export function HowToSlide() {
  return (
    <SlideShell
      kicker="How to use it"
      title={
        <>
          From idea to organized <Maize>in four steps</Maize>.
        </>
      }
    >
      <div className="grid h-full grid-cols-[1.7fr_1fr] gap-[3cqw]">
        <ol className="grid grid-cols-2 gap-[1.2cqw]">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <DeckCard className="h-full">
                <span className="flex items-center gap-[1cqw]">
                  <span className="text-[length:3cqw] font-black leading-none text-[var(--deck-maize)]">
                    {index + 1}
                  </span>
                  <IconTile icon={step.icon} className="bg-[var(--deck-surface-strong)] text-[var(--deck-maize)]" />
                </span>
                <span className={deckText.strong}>{step.title}</span>
                <span className={deckText.body}>{step.text}</span>
              </DeckCard>
            </li>
          ))}
        </ol>
        <div className="flex flex-col justify-center gap-[1cqw]">
          <span className={deckText.small}>The new-project wizard: only the name is required.</span>
          <MockWizard />
        </div>
      </div>
    </SlideShell>
  );
}

export function ProjectPageSlide() {
  return (
    <SlideShell
      kicker="Inside a project"
      title={
        <>
          Every project gets <Maize>its own page</Maize>, your way.
        </>
      }
    >
      <div className="grid h-full grid-cols-[1fr_1.45fr] gap-[3cqw]">
        <ul className="flex flex-col justify-center gap-[1.1cqw]">
          {[
            {
              icon: Sparkles,
              text: 'AI summary written only from what you connected.',
            },
            {
              icon: Mail,
              text: 'Emails highlighted by keyword or sender. "venue" never matches "revenue".',
            },
            {
              icon: FileText,
              text: 'Meeting docs and Drive links open in the right Google account.',
            },
            {
              icon: Flag,
              text: 'Flag any email, doc, note, or agent answer as critical.',
            },
            {
              icon: Palette,
              text: 'Settings: drag Overview cards into any order, hide the rest.',
            },
          ].map((item) => (
            <li key={item.text} className="flex items-start gap-[1cqw]">
              <item.icon aria-hidden="true" className="mt-[0.2cqw] size-[1.7cqw] shrink-0 text-[var(--deck-maize)]" />
              <span className={deckText.body}>{item.text}</span>
            </li>
          ))}
        </ul>
        <MockProjectPage className="h-full" />
      </div>
    </SlideShell>
  );
}

export function AiSlide() {
  return (
    <SlideShell
      kicker="AI that stays in its lane"
      title={
        <>
          Suggests the work. <Maize>Does the drafting.</Maize> You approve.
        </>
      }
    >
      <div className="flex h-full flex-col gap-[1.6cqw]">
        <MockBoard />
        <div className="grid flex-1 grid-cols-[1.2fr_1fr] gap-[2cqw]">
          <DeckCard className="justify-center">
            <MockChat />
          </DeckCard>
          <div className="flex flex-col justify-center gap-[0.8cqw]">
            {[
              'Priorities run from 1 (most urgent) to 5. The AI sets them and you can change them.',
              'Sort by priority, A–Z, or due date. Drag cards between columns.',
              'The agent writes drafts, agendas, summaries, and plans, then moves the card to Ready for review.',
            ].map((text) => (
              <span key={text} className="flex items-start gap-[0.7cqw]">
                <ArrowRight
                  aria-hidden="true"
                  className="mt-[0.25cqw] size-[1.3cqw] shrink-0 text-[var(--deck-maize)]"
                />
                <span className={deckText.small}>{text}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </SlideShell>
  );
}

export function HomeSlide() {
  return (
    <SlideShell
      kicker="The home page"
      title={
        <>
          Nothing important <Maize>slips through</Maize>.
        </>
      }
    >
      <div className="grid h-full grid-cols-3 gap-[1.4cqw]">
        <FeatureCard icon={BellRing} title="Critical feed">
          Upcoming deadlines and project target dates, plus anything you flagged. Pin, dismiss, or resolve items, and
          look 7, 14, or 30 days ahead.
        </FeatureCard>
        <FeatureCard icon={CalendarSync} title="One calendar, every project">
          Month, week, day, and agenda views. Filter by project or label, add events, and sync Google Calendar.
        </FeatureCard>
        <FeatureCard icon={ListChecks} title="My to-dos">
          Your open work from every project: needs review, in progress, to do, and blocked.
        </FeatureCard>
        <FeatureCard icon={Palette} title="Your colors" className="col-span-1">
          A full color picker for each project, used on the calendar, the feed, the sidebar, and the cards.
        </FeatureCard>
        <FeatureCard icon={Layers} title="Your order" className="col-span-2">
          Projects sit in the sidebar in the order you drag them into, with completed ones tucked into a collapsed
          group. New project is always one click away.
        </FeatureCard>
      </div>
    </SlideShell>
  );
}

const STACK: { layer: string; items: string[] }[] = [
  {
    layer: 'Experience',
    items: ['React + TypeScript', 'C3 Design System', 'React Query', 'Michigan theme, light & dark'],
  },
  {
    layer: 'Logic',
    items: ['16 server methods (Python + JavaScript)', 'LLM via C3 GenAI client', 'Scheduled to-do job (every 3 min)'],
  },
  {
    layer: 'Data',
    items: ['11 C3 entity types', '30 C3 types in all', 'Secrets stored server-side'],
  },
];

const PIPELINE: { icon: typeof Hash; title: string; text: string }[] = [
  {
    icon: FolderPlus,
    title: 'You add material',
    text: 'Wizard, tabs, uploads',
  },
  { icon: Database, title: 'C3 entities', text: 'Saved and change-tracked' },
  {
    icon: Filter,
    title: 'One project only',
    text: 'Context built per project',
  },
  { icon: Sparkles, title: 'LLM', text: 'C3 GenAI completion client' },
  { icon: ListChecks, title: 'Results', text: 'Summary, to-dos, answers' },
];

/** How a project's information flows to the AI and back. */
function PipelineRow() {
  return (
    <div className="flex flex-col gap-[0.8cqw]">
      <span className={deckText.kicker}>How the AI gets its context</span>
      <ol className="flex items-stretch gap-[0.6cqw]">
        {PIPELINE.map((step, index) => (
          <li key={step.title} className="flex flex-1 items-center gap-[0.6cqw]">
            <div
              className={cn(
                'flex flex-1 items-center gap-[0.8cqw] rounded-[0.6cqw] border p-[0.9cqw]',
                index === 2
                  ? 'border-[var(--deck-maize)] bg-[var(--deck-surface-strong)]'
                  : 'border-[var(--deck-line)] bg-[var(--deck-surface)]',
              )}
            >
              <step.icon aria-hidden="true" className="size-[1.8cqw] shrink-0 text-[var(--deck-maize)]" />
              <span className="flex min-w-0 flex-col">
                <span className="text-[length:1.15cqw] font-semibold leading-tight text-[var(--deck-ink)]">
                  {step.title}
                </span>
                <span className={deckText.tiny}>{step.text}</span>
              </span>
            </div>
            {index < PIPELINE.length - 1 ? (
              <ArrowRight aria-hidden="true" className="size-[1.4cqw] shrink-0 text-[var(--deck-maize)]" />
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ArchitectureSlide() {
  return (
    <SlideShell
      kicker="Implementation & feasibility"
      title={
        <>
          Built on the <Maize>C3 AI platform</Maize>. Running today.
        </>
      }
    >
      <div className="flex h-full flex-col gap-[2.2cqw]">
        <div className="grid grid-cols-[1.4fr_1fr] gap-[3cqw]">
          <div className="flex flex-col gap-[1cqw]">
            {STACK.map((row) => (
              <div key={row.layer} className="flex items-stretch gap-[1cqw]">
                <span className="flex w-[11cqw] shrink-0 items-center justify-center rounded-[0.6cqw] bg-[var(--deck-maize)] text-[length:1.3cqw] font-bold text-[var(--deck-navy)]">
                  {row.layer}
                </span>
                <div className="flex flex-1 flex-wrap items-center gap-[0.6cqw] rounded-[0.6cqw] border border-[var(--deck-line)] bg-[var(--deck-surface)] p-[1cqw]">
                  {row.items.map((item) => (
                    <Chip key={item} className="text-[length:1cqw]">
                      {item}
                    </Chip>
                  ))}
                </div>
              </div>
            ))}
            <p className={cn(deckText.small, 'mt-[0.4cqw]')}>
              Projects, to-dos, events, critical messages, meeting docs, notes, and links are real C3 entities, so every
              screen reads live data and every change is saved.
            </p>
          </div>
          <div className="flex flex-col gap-[1cqw]">
            {[
              {
                icon: ShieldCheck,
                title: 'Grounded',
                text: "Each agent call gets only one project's information.",
              },
              {
                icon: Lock,
                title: 'Safe by design',
                text: 'Read-only links; no bot added to your Slack workspace.',
              },
              {
                icon: KeyRound,
                title: 'Private keys',
                text: 'The Google Calendar address is kept as a server secret.',
              },
              {
                icon: Timer,
                title: 'Low cost',
                text: 'The AI runs on demand or when new material arrives.',
              },
            ].map((item) => (
              <span key={item.title} className="flex items-start gap-[0.9cqw]">
                <item.icon aria-hidden="true" className="mt-[0.2cqw] size-[1.7cqw] shrink-0 text-[var(--deck-maize)]" />
                <span className="flex flex-col">
                  <span className={deckText.strong}>{item.title}</span>
                  <span className={deckText.small}>{item.text}</span>
                </span>
              </span>
            ))}
          </div>
        </div>
        <PipelineRow />
      </div>
    </SlideShell>
  );
}

function LiveNumber({
  label,
  value,
  loading,
  failed,
}: {
  label: string;
  value: number;
  loading: boolean;
  failed: boolean;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-[0.6cqw] rounded-[0.8cqw] border border-[var(--deck-line)] bg-[var(--deck-surface)] px-[1.5cqw] py-[1.2cqw]">
      <span className="text-[length:6cqw] font-black leading-none text-[var(--deck-maize)]">
        {loading ? '…' : failed ? '–' : value}
      </span>
      <span className={cn(deckText.body, 'text-center')}>{label}</span>
    </div>
  );
}

export function BenefitsSlide() {
  const projects = useProjects();
  const todos = useMyTodos();
  const critical = useCriticalItems(14);
  const projectList = projects.data?.objs ?? [];
  const activeCount = projectList.filter((project) => project.status !== 'Completed').length;

  return (
    <SlideShell
      kicker="Why it matters"
      title={
        <>
          Less searching. <Maize>More finishing.</Maize>
        </>
      }
    >
      <div className="flex h-full flex-col gap-[1.8cqw]">
        <div className="grid grid-cols-4 gap-[1.2cqw]">
          <FeatureCard icon={Clock} title="Catch up in seconds">
            The summary and agent replace digging through apps.
          </FeatureCard>
          <FeatureCard icon={BellRing} title="No surprises">
            Deadlines and flagged items surface before they&apos;re due.
          </FeatureCard>
          <FeatureCard icon={ShieldCheck} title="AI you can trust">
            Answers grounded in one project; you review the agent&apos;s work.
          </FeatureCard>
          <FeatureCard icon={Puzzle} title="Fits how you work">
            Colors, order, and layout are yours to arrange.
          </FeatureCard>
        </div>
        <div className="flex flex-1 flex-col gap-[0.8cqw]">
          <span className={cn(deckText.kicker, 'flex items-center gap-[0.6cqw]')}>
            <Database aria-hidden="true" className="size-[1.3cqw]" /> Live from this app, right now
          </span>
          <div className="grid flex-1 grid-cols-3 gap-[1.2cqw]">
            <LiveNumber
              label="active projects"
              value={activeCount}
              loading={projects.isLoading}
              failed={projects.isError}
            />
            <LiveNumber
              label="open to-dos across projects"
              value={todos.data?.length ?? 0}
              loading={todos.isLoading}
              failed={todos.isError}
            />
            <LiveNumber
              label="critical items in the next 14 days"
              value={critical.data?.length ?? 0}
              loading={critical.isLoading}
              failed={critical.isError}
            />
          </div>
        </div>
      </div>
    </SlideShell>
  );
}

export function RoadmapSlide() {
  return (
    <SlideShell
      kicker="What's next"
      title={
        <>
          From hub to <Maize>autopilot</Maize>.
        </>
      }
    >
      <div className="grid h-full grid-cols-[1.5fr_1fr] gap-[3cqw]">
        <ol className="relative flex flex-col gap-[2.2cqw] self-center border-l-[0.25cqw] border-[var(--deck-maize)] py-[0.6cqw] pl-[2.4cqw]">
          {[
            {
              tag: 'Next',
              title: 'Paste from Slack',
              text: 'Paste a thread, preview it, and save it. The backend is already built.',
            },
            {
              tag: 'Soon',
              title: 'Gmail & Drive sync',
              text: 'Sign in once to bring in emails and file contents automatically.',
            },
            {
              tag: 'Later',
              title: 'Daily digest',
              text: "A morning email with each project's critical items and agent drafts.",
            },
          ].map((step) => (
            <li key={step.title} className="relative flex flex-col gap-[0.3cqw]">
              <span className="absolute -left-[3.35cqw] top-[0.35cqw] size-[1.6cqw] rounded-full border-[0.3cqw] border-[var(--deck-navy)] bg-[var(--deck-maize)]" />
              <span className="flex items-center gap-[0.8cqw]">
                <Chip tone="maize">{step.tag}</Chip>
                <span className={deckText.strong}>{step.title}</span>
              </span>
              <span className={deckText.body}>{step.text}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-col items-center justify-center gap-[1.4cqw] rounded-[1cqw] border border-[var(--deck-maize)] bg-[var(--deck-surface)] p-[2cqw] text-center">
          <Rocket aria-hidden="true" className="size-[4.5cqw] text-[var(--deck-maize)]" />
          <span className="text-[length:2.6cqw] font-black leading-tight text-[var(--deck-ink)]">Try it now</span>
          <span className={deckText.body}>
            Click <span className="font-semibold text-[var(--deck-maize)]">New project</span> in the sidebar, add one
            link, and watch the summary and to-dos appear.
          </span>
          <span className="text-[length:1.8cqw] font-bold tracking-[0.12em] text-[var(--deck-maize)]">Go Blue!</span>
        </div>
      </div>
    </SlideShell>
  );
}
