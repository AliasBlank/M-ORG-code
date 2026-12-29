/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useIsMutating } from '@tanstack/react-query';
import {
  ArrowRight,
  Bot,
  CalendarDays,
  Circle,
  CircleCheck,
  FileText,
  LayoutList,
  ListTodo,
  Mail,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { DetailRow } from '@/components/project/FieldInputs';
import { EmptyBlock, LoadingBlock, Markdown, StatusBadge } from '@/components/project/ProjectDisplay';
import { EventKindIcon } from '@/components/project/EventKindIcon';
import { SectionHeader } from '@/components/project/SectionHeader';
import { PriorityBadge, TaskDue } from '@/components/project/TaskBadges';
import type { CalendarItem, Project } from '@/Interfaces';
import { addDays, formatLongDay, fromDayKey, itemDayKeys, startOfDay, timeLabel } from '@/lib/calendarDates';
import { OverviewCardKey, overviewCardLabel, overviewLayout } from '@/lib/overviewLayout';
import {
  driveHomeUrl,
  errorMessage,
  formatDate,
  formatDateTime,
  formatRelative,
  withGoogleAccount,
  isHttpUrl,
} from '@/lib/projectFormat';
import { BOARD_COLUMNS, sortTasks, statusLabel } from '@/lib/taskBoard';
import { cn } from '@/lib/utils';
import { AGENT_SUGGESTIONS } from './agentSuggestions';
import {
  projectKeys,
  useCalendar,
  useGenerateSummary,
  useMatchingEmails,
  useMeetingDocs,
  useTasks,
} from './projectQueries';
import type { ProjectTab } from './projectTabs';

// Projects whose summary was started automatically, so a re-mount (React StrictMode, tab switches) does not start
// a second LLM call.
const autoSummarized = new Set<string>();

function hasMaterial(project: Project): boolean {
  return (
    !!project.description?.trim() ||
    (project.slackChannelCount ?? 0) +
      (project.meetingDocCount ?? 0) +
      (project.driveLinkCount ?? 0) +
      (project.noteCount ?? 0) +
      (project.emailKeywords?.length ?? 0) +
      (project.emailSenders?.length ?? 0) >
      0
  );
}

function SummaryCard({ project, autoGenerate }: { project: Project; autoGenerate: boolean }) {
  const { reportError } = useErrorBoundary();
  const { mutate, isError, error } = useGenerateSummary(project.id);
  const generating = useIsMutating({ mutationKey: projectKeys.summaryMutation(project.id) }) > 0;

  const run = useCallback(() => {
    mutate(undefined, { onError: (failure) => reportError(failure) });
  }, [mutate, reportError]);

  useEffect(() => {
    if (autoGenerate && !project.aiSummary && hasMaterial(project) && !autoSummarized.has(project.id)) {
      autoSummarized.add(project.id);
      run();
    }
    // Only a newly created project (or its first load) should start a summary on its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenerate, project.id]);

  let body: React.ReactNode;
  if (generating && !project.aiSummary) {
    body = <LoadingBlock label="Reading this project's notes, meeting docs, emails, and links…" />;
  } else if (project.aiSummary) {
    body = <Markdown className={cn(generating && 'opacity-50')}>{project.aiSummary}</Markdown>;
  } else {
    body = (
      <EmptyBlock
        icon={Sparkles}
        title="No summary yet"
        description={
          hasMaterial(project)
            ? 'Generate a summary from everything connected to this project.'
            : 'Add a description, meeting notes, notes, or email rules first; the summary is written only from them.'
        }
        action={
          <Button leadingIcon={<Sparkles />} onClick={run}>
            Generate summary
          </Button>
        }
      />
    );
  }

  return (
    <Card size="lg" className="gap-5 p-4 sm:p-6">
      <SectionHeader
        icon={Sparkles}
        title="AI summary"
        description={
          generating
            ? 'Writing a fresh summary…'
            : project.aiSummaryGeneratedAt
              ? `Generated ${formatDateTime(project.aiSummaryGeneratedAt)} from this project's information only`
              : "Written only from this project's information"
        }
        actions={
          project.aiSummary ? (
            <Button variant="outline" appearance="secondary" size="sm" leadingIcon={<RefreshCw />} loading={generating} onClick={run}>
              Regenerate
            </Button>
          ) : null
        }
      />
      {body}
      {isError && !generating ? (
        <Alert variant="soft" appearance="destructive">
          <AlertAppearanceIcon appearance="destructive" />
          <AlertContent>
            <AlertTitle>The summary could not be generated</AlertTitle>
            <AlertDescription>{errorMessage(error)}</AlertDescription>
          </AlertContent>
        </Alert>
      ) : null}
    </Card>
  );
}

function AskAgentCard({ onAsk }: { onAsk: (question: string) => void }) {
  const [question, setQuestion] = useState('');
  return (
    <Card className="gap-4 p-4 sm:p-6">
      <SectionHeader
        icon={Bot}
        title="Ask the project agent"
        description="It answers only from this project's details, notes, meeting docs, links, and emails."
      />
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (question.trim()) {
            onAsk(question.trim());
            setQuestion('');
          }
        }}
      >
        <Input
          aria-label="Question for the project agent"
          placeholder="Ask about status, decisions, owners, deadlines…"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <Button type="submit" leadingIcon={<Send />} disabled={!question.trim()}>
          Ask
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {AGENT_SUGGESTIONS.map((suggestion) => (
          <Button
            key={suggestion}
            type="button"
            variant="soft"
            appearance="secondary"
            size="sm"
            onClick={() => onAsk(suggestion)}
          >
            {suggestion}
          </Button>
        ))}
      </div>
    </Card>
  );
}

function ViewAllButton({ label = 'View all', onClick }: { label?: string; onClick: () => void }) {
  return (
    <Button variant="ghost" appearance="accent" size="sm" trailingIcon={<ArrowRight />} onClick={onClick}>
      {label}
    </Button>
  );
}

function QuietText({ children, danger = false }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <span
      className={cn(
        'text-c3-regular-body-p3',
        danger ? 'text-[var(--c3-style-basic-fg-danger)]' : 'text-[var(--c3-style-basic-fg-secondary)]'
      )}
    >
      {children}
    </span>
  );
}

function RecentEmailsCard({ project, onOpenTab }: { project: Project; onOpenTab: (tab: ProjectTab) => void }) {
  const emails = useMatchingEmails(project.id);
  const latest = (emails.data ?? []).slice(0, 3);
  return (
    <Card className="gap-4 p-4 sm:p-6">
      <SectionHeader level="h3" icon={Mail} title="Recent emails" actions={<ViewAllButton onClick={() => onOpenTab('emails')} />} />
      {emails.isLoading ? (
        <LoadingBlock label="Loading emails…" />
      ) : emails.isError ? (
        <QuietText danger>{errorMessage(emails.error)}</QuietText>
      ) : latest.length === 0 ? (
        <QuietText>No matching emails yet. Add email rules on the Emails tab.</QuietText>
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--c3-style-basic-border-border)]">
          {latest.map(({ email }) => (
            <li key={email.id} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
              <span className="truncate text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
                {email.subject}
              </span>
              <span className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                {email.fromName || email.fromAddress} · {formatRelative(email.receivedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RecentMeetingsCard({ project, onOpenTab }: { project: Project; onOpenTab: (tab: ProjectTab) => void }) {
  const meetings = useMeetingDocs(project.id);
  const latest = (meetings.data ?? []).slice(0, 3);
  return (
    <Card className="gap-4 p-4 sm:p-6">
      <SectionHeader
        level="h3"
        icon={FileText}
        title="Recent meeting docs"
        actions={<ViewAllButton onClick={() => onOpenTab('meetings')} />}
      />
      {meetings.isLoading ? (
        <LoadingBlock label="Loading meetings…" />
      ) : meetings.isError ? (
        <QuietText danger>{errorMessage(meetings.error)}</QuietText>
      ) : latest.length === 0 ? (
        <QuietText>No meeting docs yet. Add them on the Meeting docs tab.</QuietText>
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--c3-style-basic-border-border)]">
          {latest.map((meeting) => (
            <li key={meeting.id} className="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
                  {meeting.name || 'Untitled meeting'}
                </span>
                <span className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                  {formatDate(meeting.meetingDate) || 'No date'}
                </span>
              </span>
              {isHttpUrl(meeting.docUrl) ? (
                <a
                  href={withGoogleAccount(meeting.docUrl, project.googleAccountEmail)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-accent)] hover:underline"
                >
                  Open doc
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Board columns the snapshot counts: everything still open. */
const SNAPSHOT_COLUMNS = BOARD_COLUMNS.filter((column) => column.status !== 'Completed');

function TodoSnapshotCard({ project, onOpenTab }: { project: Project; onOpenTab: (tab: ProjectTab) => void }) {
  const tasks = useTasks(project.id);
  const { counts, urgent, suggestions, completed } = useMemo(() => {
    const all = tasks.data ?? [];
    const open = all.filter((task) => task.status !== 'Completed' && task.status !== 'Suggested');
    return {
      counts: new Map(SNAPSHOT_COLUMNS.map((column) => [column.status, all.filter((task) => task.status === column.status).length])),
      urgent: sortTasks(open, 'priority').slice(0, 3),
      suggestions: all.filter((task) => task.status === 'Suggested').length,
      completed: all.filter((task) => task.status === 'Completed').length,
    };
  }, [tasks.data]);

  return (
    <Card className="gap-4 p-4 sm:p-6">
      <SectionHeader
        level="h3"
        icon={ListTodo}
        title="To-do snapshot"
        description={
          tasks.data
            ? `${completed} completed${suggestions ? ` · ${suggestions} AI suggestion${suggestions === 1 ? '' : 's'} waiting` : ''}`
            : undefined
        }
        actions={<ViewAllButton label="Open board" onClick={() => onOpenTab('todos')} />}
      />
      {tasks.isLoading ? (
        <LoadingBlock label="Loading to-dos…" />
      ) : tasks.isError ? (
        <QuietText danger>{errorMessage(tasks.error)}</QuietText>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {SNAPSHOT_COLUMNS.map((column) => (
              <div
                key={column.status}
                className="flex flex-col gap-1 rounded-sm border border-[var(--c3-style-basic-border-border)] px-3 py-2"
              >
                <dt className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">{column.label}</dt>
                <dd className="text-c3-bold-heading-h4 text-[var(--c3-style-basic-fg-primary)]">
                  {counts.get(column.status) ?? 0}
                </dd>
              </div>
            ))}
          </dl>
          {urgent.length === 0 ? (
            <QuietText>No open to-dos. Add one or accept an AI suggestion on the To-dos tab.</QuietText>
          ) : (
            <ul className="flex flex-col divide-y divide-[var(--c3-style-basic-border-border)]">
              {urgent.map((task) => (
                <li key={task.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <PriorityBadge priority={task.priority} />
                  <span className="min-w-0 flex-1 truncate text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
                    {task.name || 'Untitled to-do'}
                  </span>
                  <span className="hidden shrink-0 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)] sm:inline">
                    {statusLabel(task.status)}
                  </span>
                  <TaskDue task={task} className="shrink-0" />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}

/** Days ahead the "Upcoming events" card looks. */
const UPCOMING_DAYS = 30;

/** The local day an item starts on (all-day dates are stored at UTC midnight). */
function itemStartDay(item: CalendarItem): Date {
  return fromDayKey(itemDayKeys(item)[0]);
}

function UpcomingEventsCard({ project }: { project: Project }) {
  const navigate = useNavigate();
  // Computed once per mount, so the query key stays stable.
  const range = useMemo(() => {
    const today = startOfDay(new Date());
    return { start: today.toISOString(), end: addDays(today, UPCOMING_DAYS).toISOString(), today };
  }, []);
  const calendar = useCalendar(range.start, range.end);
  const upcoming = useMemo(
    () =>
      (calendar.data ?? [])
        .filter((item) => item.project?.id === project.id && itemStartDay(item) >= range.today)
        .sort((a, b) => itemStartDay(a).getTime() - itemStartDay(b).getTime() || a.startsAt.localeCompare(b.startsAt))
        .slice(0, 5),
    [calendar.data, project.id, range.today]
  );

  return (
    <Card className="gap-4 p-4 sm:p-6">
      <SectionHeader
        level="h3"
        icon={CalendarDays}
        title="Upcoming events"
        description={`Next ${UPCOMING_DAYS} days`}
        actions={<ViewAllButton label="Open calendar" onClick={() => navigate('/')} />}
      />
      {calendar.isLoading ? (
        <LoadingBlock label="Loading events…" />
      ) : calendar.isError ? (
        <QuietText danger>{errorMessage(calendar.error)}</QuietText>
      ) : upcoming.length === 0 ? (
        <QuietText>Nothing in the next {UPCOMING_DAYS} days. Add events from the calendar on Home.</QuietText>
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--c3-style-basic-border-border)]">
          {upcoming.map((item) => (
            <li key={item.key} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <EventKindIcon kind={item.eventKind} className="size-4 shrink-0" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">{item.title}</span>
                <span className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                  {formatLongDay(itemStartDay(item))} · {timeLabel(item)}
                </span>
              </span>
              <span className="hidden shrink-0 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)] sm:inline">
                {item.eventKind}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function DetailsCard({ project, onEdit }: { project: Project; onEdit: () => void }) {
  const start = formatDate(project.startDate);
  const target = formatDate(project.targetDate);
  return (
    <Card className="gap-4 p-4 sm:p-6">
      <SectionHeader
        level="h3"
        title="Project details"
        actions={
          <Button variant="ghost" appearance="secondary" size="sm" leadingIcon={<Pencil />} onClick={onEdit}>
            Edit details
          </Button>
        }
      />
      <DetailRow label="Status">
        <StatusBadge status={project.status} />
      </DetailRow>
      <DetailRow label="Timeline">{start || target ? `${start || 'Not set'} → ${target || 'Not set'}` : 'Not set'}</DetailRow>
      <DetailRow label="Google account">
        {project.googleAccountEmail ? (
          <a
            href={driveHomeUrl(project.googleAccountEmail)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--c3-style-basic-fg-accent)] hover:underline"
          >
            {project.googleAccountEmail}
          </a>
        ) : (
          'Not connected'
        )}
      </DetailRow>
      <DetailRow label="Description">
        <span className="whitespace-pre-wrap">{project.description || 'No description yet.'}</span>
      </DetailRow>
      <DetailRow label="Agent instructions">
        <span className="whitespace-pre-wrap">{project.agentInstructions || 'Default: concise answers with sources.'}</span>
      </DetailRow>
      {project.meta?.updated ? <DetailRow label="Last updated">{formatRelative(project.meta.updated)}</DetailRow> : null}
    </Card>
  );
}

function SetupCard({
  project,
  onOpenTab,
  onEdit,
}: {
  project: Project;
  onOpenTab: (tab: ProjectTab) => void;
  onEdit: () => void;
}) {
  const ruleCount = (project.emailKeywords?.length ?? 0) + (project.emailSenders?.length ?? 0);
  const items: { key: string; label: string; detail: string; done: boolean; open: () => void }[] = [
    {
      key: 'slack',
      label: 'Add Slack channels',
      detail: `${project.slackChannelCount ?? 0} added`,
      done: (project.slackChannelCount ?? 0) > 0,
      open: () => onOpenTab('slack'),
    },
    {
      key: 'google',
      label: 'Add a Google account',
      detail: project.googleAccountEmail || 'Not set',
      done: !!project.googleAccountEmail,
      open: onEdit,
    },
    {
      key: 'meetings',
      label: 'Add meeting docs',
      detail: `${project.meetingDocCount ?? 0} added`,
      done: (project.meetingDocCount ?? 0) > 0,
      open: () => onOpenTab('meetings'),
    },
    {
      key: 'drive',
      label: 'Add Drive links',
      detail: `${project.driveLinkCount ?? 0} added`,
      done: (project.driveLinkCount ?? 0) > 0,
      open: () => onOpenTab('drive'),
    },
    {
      key: 'emails',
      label: 'Add email rules',
      detail: `${ruleCount} rule${ruleCount === 1 ? '' : 's'}`,
      done: ruleCount > 0,
      open: () => onOpenTab('emails'),
    },
    {
      key: 'notes',
      label: 'Add notes & files',
      detail: `${project.noteCount ?? 0} added`,
      done: (project.noteCount ?? 0) > 0,
      open: () => onOpenTab('notes'),
    },
  ];
  const done = items.filter((item) => item.done).length;

  return (
    <Card className="gap-4 p-4 sm:p-6">
      <SectionHeader level="h3" title="Project setup" description={`${done} of ${items.length} done`} />
      <Progress value={(done / items.length) * 100} size="sm" aria-label="Project setup progress" />
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              onClick={item.open}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left outline-none hover:bg-[var(--c3-style-basic-bg-hover)] focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
            >
              {item.done ? (
                <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-[var(--c3-style-basic-fg-success)]" />
              ) : (
                <Circle aria-hidden="true" className="size-4 shrink-0 text-[var(--c3-style-basic-fg-secondary)]" />
              )}
              <span className="min-w-0 flex-1 truncate text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-primary)]">
                {item.label}
              </span>
              <span className="shrink-0 truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                {item.detail}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

interface OverviewTabProps {
  project: Project;
  autoSummarize: boolean;
  onOpenTab: (tab: ProjectTab) => void;
  onAsk: (question: string) => void;
  /** Opens the project settings on the details. */
  onEdit: () => void;
  /** Opens the project settings on the Overview layout. */
  onCustomize: () => void;
}

/**
 * The project at a glance, one card per row in the order the user chose in the project settings (see
 * {@link overviewLayout}); hidden cards are left out.
 */
export default function OverviewTab({ project, autoSummarize, onOpenTab, onAsk, onEdit, onCustomize }: OverviewTabProps) {
  const layout = overviewLayout(project);
  const visible = layout.filter((entry) => entry.visible);

  const renderCard = (key: OverviewCardKey): React.ReactNode => {
    switch (key) {
      case 'summary':
        return <SummaryCard project={project} autoGenerate={autoSummarize} />;
      case 'askAgent':
        return <AskAgentCard onAsk={onAsk} />;
      case 'todos':
        return <TodoSnapshotCard project={project} onOpenTab={onOpenTab} />;
      case 'upcoming':
        return <UpcomingEventsCard project={project} />;
      case 'emails':
        return <RecentEmailsCard project={project} onOpenTab={onOpenTab} />;
      case 'meetings':
        return <RecentMeetingsCard project={project} onOpenTab={onOpenTab} />;
      case 'setup':
        return <SetupCard project={project} onOpenTab={onOpenTab} onEdit={onEdit} />;
      case 'details':
        return <DetailsCard project={project} onEdit={onEdit} />;
      default:
        return null;
    }
  };

  const customizeButton = (
    <Button variant="ghost" appearance="secondary" size="sm" leadingIcon={<LayoutList />} onClick={onCustomize}>
      Customize overview
    </Button>
  );

  if (visible.length === 0) {
    return (
      <EmptyBlock
        icon={LayoutList}
        title="Every overview card is hidden"
        description="Choose the cards to show, and their order, in the project settings."
        action={customizeButton}
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-6 lg:gap-8">
      {visible.map((entry) => (
        <section key={entry.key} aria-label={overviewCardLabel(entry.key)} className="min-w-0">
          {renderCard(entry.key)}
        </section>
      ))}
      <div className="flex justify-center">{customizeButton}</div>
    </div>
  );
}
