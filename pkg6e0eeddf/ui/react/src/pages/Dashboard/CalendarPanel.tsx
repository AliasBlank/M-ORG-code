/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { EventKindIcon } from '@/components/project/EventKindIcon';
import { ProjectColorDot } from '@/components/project/ProjectColor';
import { LoadingBlock } from '@/components/project/ProjectDisplay';
import { SectionHeader } from '@/components/project/SectionHeader';
import { useStoredState } from '@/hooks/useStoredState';
import type { CalendarItem, EventKind, Project } from '@/Interfaces';
import {
  CalendarView,
  dayKey,
  fetchRange,
  formatLongDay,
  groupByDay,
  shiftFocus,
  startOfDay,
  timeLabel,
  viewTitle,
  visibleDays,
  WEEKDAY,
} from '@/lib/calendarDates';
import { EVENT_KIND_LIST } from '@/lib/eventKinds';
import { syncGoogleCalendar } from '@/lib/projectApi';
import { projectColor, projectColorStyle } from '@/lib/projectColors';
import { errorMessage, formatRelative } from '@/lib/projectFormat';
import { cn } from '@/lib/utils';
import { useCalendar, useGoogleCalendarStatus, useRefreshHome } from '@/pages/Project/projectQueries';
import CalendarItemModal from './CalendarItemModal';
import EventFormModal, { EventDraft } from './EventFormModal';
import GoogleCalendarModal from './GoogleCalendarModal';

/** Filter key for imported events that have no project yet. */
const UNASSIGNED = '__unassigned';

/** A stale Google Calendar is re-synced once per browser session when the home page opens. */
const AUTO_SYNC_AFTER_MS = 30 * 60 * 1000;
let autoSyncStarted = false;

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
  { value: 'agenda', label: 'Agenda' },
];

function itemColor(item: CalendarItem): string {
  return item.project ? projectColor(item.project) : '#94a3b8';
}

/** A compact, colored entry used in the month and week views. */
function ItemChip({
  item,
  onOpen,
  showTime,
}: {
  item: CalendarItem;
  onOpen: (item: CalendarItem) => void;
  showTime: boolean;
}) {
  return (
    <button
      type="button"
      title={`${item.title} · ${timeLabel(item)}${item.project?.name ? ` · ${item.project.name}` : ''}`}
      style={projectColorStyle(itemColor(item))}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(item);
      }}
      className={cn(
        'flex w-full min-w-0 items-center gap-1 rounded-xs border-l-[3px] border-[var(--project-color)] px-1.5 py-0.5 text-left outline-none',
        'bg-[color-mix(in_srgb,var(--project-color)_14%,transparent)] hover:bg-[color-mix(in_srgb,var(--project-color)_24%,transparent)]',
        'text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-primary)] focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]',
      )}
    >
      <EventKindIcon kind={item.eventKind} className="size-3 shrink-0 text-[var(--project-color)]" />
      {showTime && !item.allDay ? (
        <span className="shrink-0 text-[var(--c3-style-basic-fg-secondary)]">{timeLabel(item).split(' – ')[0]}</span>
      ) : null}
      <span className="truncate">{item.title}</span>
    </button>
  );
}

/** A fuller entry used in the day and agenda views. */
function ItemRow({ item, onOpen }: { item: CalendarItem; onOpen: (item: CalendarItem) => void }) {
  return (
    <button
      type="button"
      style={projectColorStyle(itemColor(item))}
      onClick={() => onOpen(item)}
      className="flex w-full min-w-0 items-start gap-3 rounded-sm border border-[var(--c3-style-basic-border-border)] border-l-4 border-l-[var(--project-color)] px-3 py-2 text-left outline-none hover:bg-[var(--c3-style-basic-bg-hover)] focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
    >
      <span className="w-28 shrink-0 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
        {timeLabel(item)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">{item.title}</span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
          <span className="inline-flex items-center gap-1">
            <EventKindIcon kind={item.eventKind} className="size-3 text-[var(--project-color)]" />
            {item.eventKind}
          </span>
          <span className="inline-flex items-center gap-1">
            <ProjectColorDot color={itemColor(item)} className="size-2" />
            {item.project?.name ?? 'No project'}
          </span>
          {item.location ? <span className="truncate">{item.location}</span> : null}
        </span>
      </span>
    </button>
  );
}

function FilterChip({
  active,
  onClick,
  children,
  color,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  color?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      style={color ? projectColorStyle(color) : undefined}
      className={cn(
        'inline-flex max-w-56 items-center gap-1.5 rounded-full border px-2.5 py-1 text-c3-regular-label-l3 outline-none transition-opacity',
        'focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]',
        active
          ? 'border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] text-[var(--c3-style-basic-fg-primary)]'
          : 'border-dashed border-[var(--c3-style-basic-border-border)] bg-transparent text-[var(--c3-style-basic-fg-secondary)] line-through opacity-70',
      )}
    >
      {children}
    </button>
  );
}

/** The home calendar: every project's events, meeting docs, and dates, with project and label filters. */
export default function CalendarPanel({ projects }: { projects: Project[] }) {
  const { reportError } = useErrorBoundary();
  const refreshHome = useRefreshHome();
  const [view, setView] = useStoredState<CalendarView>('projectHub.calendar.view', 'month');
  const [hiddenProjects, setHiddenProjects] = useStoredState<string[]>('projectHub.calendar.hiddenProjects', []);
  const [hiddenKinds, setHiddenKinds] = useStoredState<EventKind[]>('projectHub.calendar.hiddenKinds', []);
  const [focus, setFocus] = useState(() => startOfDay(new Date()));
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [selected, setSelected] = useState<CalendarItem | null>(null);
  const [googleOpen, setGoogleOpen] = useState(false);
  const [autoSyncError, setAutoSyncError] = useState<string | null>(null);

  const days = useMemo(() => visibleDays(view, focus), [view, focus]);
  const range = useMemo(() => fetchRange(days), [days]);
  const calendar = useCalendar(range.start, range.end);
  const google = useGoogleCalendarStatus();

  // Keep a connected Google Calendar fresh without the user having to press Sync.
  useEffect(() => {
    const status = google.data;
    if (!status?.connected || autoSyncStarted) return;
    const last = status.lastSyncedAt ? new Date(status.lastSyncedAt).getTime() : 0;
    if (Date.now() - last < AUTO_SYNC_AFTER_MS) return;
    autoSyncStarted = true;
    syncGoogleCalendar()
      .then(() => refreshHome())
      .catch((error) => {
        setAutoSyncError(errorMessage(error));
        reportError(error);
      });
  }, [google.data, refreshHome, reportError]);

  const items = useMemo(() => calendar.data ?? [], [calendar.data]);
  const hasUnassigned = items.some((item) => !item.project);
  const visible = useMemo(
    () =>
      items.filter(
        (item) => !hiddenProjects.includes(item.project?.id ?? UNASSIGNED) && !hiddenKinds.includes(item.eventKind),
      ),
    [items, hiddenProjects, hiddenKinds],
  );
  const byDay = useMemo(() => groupByDay(visible), [visible]);

  const toggle = <T,>(list: T[], value: T, set: (next: T[]) => void) =>
    set(list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]);
  const todayKey = dayKey(new Date());
  const focusMonth = focus.getMonth();
  const addOn = (date: Date) => setDraft({ mode: 'new', date: dayKey(date) });
  const openDay = (date: Date) => {
    setFocus(date);
    setView('day');
  };

  let body: React.ReactNode;
  if (calendar.isLoading) {
    body = <LoadingBlock label="Loading the calendar…" />;
  } else if (calendar.isError) {
    body = (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>The calendar could not be loaded</AlertTitle>
          <AlertDescription>{errorMessage(calendar.error)}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  } else if (view === 'month') {
    body = (
      <div className="min-w-0 overflow-x-auto">
        <div className="grid grid-cols-7 overflow-hidden rounded-sm border border-[var(--c3-style-basic-border-border)] md:min-w-[640px]">
          {days.slice(0, 7).map((day) => (
            <div
              key={`head-${dayKey(day)}`}
              className="border-b border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-secondary)] px-1 py-2 text-center text-c3-bold-label-l3 text-[var(--c3-style-basic-fg-secondary)] sm:px-2 sm:text-left"
            >
              {WEEKDAY.format(day)}
            </div>
          ))}
          {days.map((day, index) => {
            const key = dayKey(day);
            const dayItems = byDay.get(key) ?? [];
            const outside = day.getMonth() !== focusMonth;
            return (
              <div
                key={key}
                className={cn(
                  'group relative flex min-h-16 min-w-0 flex-col gap-1 border-[var(--c3-style-basic-border-border)] p-1 sm:min-h-28 sm:p-1.5',
                  index % 7 !== 6 && 'border-r',
                  index < 35 && 'border-b',
                  outside && 'bg-[var(--c3-style-basic-bg-secondary)]',
                )}
              >
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => openDay(day)}
                    aria-label={`Open ${formatLongDay(day)}`}
                    className={cn(
                      'inline-flex size-6 items-center justify-center rounded-full text-c3-regular-label-l3 outline-none hover:bg-[var(--c3-style-basic-bg-hover)] focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]',
                      key === todayKey
                        ? 'bg-[var(--c3-style-basic-bg-accent-inverse)] text-[var(--c3-style-basic-fg-inverse)] hover:bg-[var(--c3-style-basic-bg-accent-inverse)]'
                        : outside
                          ? 'text-[var(--c3-style-basic-fg-secondary)]'
                          : 'text-[var(--c3-style-basic-fg-primary)]',
                    )}
                  >
                    {day.getDate()}
                  </button>
                  <button
                    type="button"
                    aria-label={`Add an event on ${formatLongDay(day)}`}
                    onClick={() => addOn(day)}
                    className="hidden size-5 items-center justify-center rounded-xs text-[var(--c3-style-basic-fg-secondary)] opacity-0 outline-none hover:bg-[var(--c3-style-basic-bg-hover)] focus-visible:opacity-100 group-hover:opacity-100 sm:inline-flex"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
                {dayItems.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => openDay(day)}
                    aria-label={`${dayItems.length} item${dayItems.length === 1 ? '' : 's'} on ${formatLongDay(day)}`}
                    className="flex flex-wrap justify-center gap-1 rounded-xs py-0.5 outline-none focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)] sm:hidden"
                  >
                    {dayItems.slice(0, 4).map((item) => (
                      <span
                        key={`${key}-dot-${item.key}`}
                        style={projectColorStyle(itemColor(item))}
                        className="size-1.5 rounded-full bg-[var(--project-color)]"
                      />
                    ))}
                  </button>
                ) : null}
                <div className="hidden min-w-0 flex-col gap-1 sm:flex">
                  {dayItems.slice(0, 3).map((item) => (
                    <ItemChip key={`${key}-${item.key}`} item={item} onOpen={setSelected} showTime />
                  ))}
                  {dayItems.length > 3 ? (
                    <button
                      type="button"
                      onClick={() => openDay(day)}
                      className="rounded-xs px-1.5 text-left text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-accent)] outline-none hover:underline"
                    >
                      +{dayItems.length - 3} more
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  } else if (view === 'week') {
    body = (
      <div className="min-w-0 overflow-x-auto">
        <div className="grid grid-cols-1 gap-2 md:min-w-[760px] md:grid-cols-7">
          {days.map((day) => {
            const key = dayKey(day);
            const dayItems = byDay.get(key) ?? [];
            return (
              <div
                key={key}
                className="flex min-w-0 flex-col gap-1.5 rounded-sm border border-[var(--c3-style-basic-border-border)] p-2 md:min-h-72"
              >
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => openDay(day)}
                    className="flex flex-col items-start rounded-xs text-left outline-none focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
                  >
                    <span className="text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-secondary)]">
                      {WEEKDAY.format(day)}
                    </span>
                    <span
                      className={cn(
                        'text-c3-bold-heading-h5',
                        key === todayKey
                          ? 'text-[var(--c3-style-basic-fg-accent)]'
                          : 'text-[var(--c3-style-basic-fg-primary)]',
                      )}
                    >
                      {day.getDate()}
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    appearance="secondary"
                    size="icon-sm"
                    aria-label={`Add an event on ${formatLongDay(day)}`}
                    onClick={() => addOn(day)}
                  >
                    <Plus />
                  </Button>
                </div>
                {dayItems.map((item) => (
                  <ItemChip key={`${key}-${item.key}`} item={item} onOpen={setSelected} showTime />
                ))}
              </div>
            );
          })}
        </div>
      </div>
    );
  } else {
    const listDays = view === 'day' ? days : days.filter((day) => (byDay.get(dayKey(day)) ?? []).length > 0);
    body =
      listDays.length === 0 ? (
        <p className="py-10 text-center text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">
          Nothing scheduled in the next 30 days for the selected projects and labels.
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          {listDays.map((day) => {
            const key = dayKey(day);
            const dayItems = byDay.get(key) ?? [];
            return (
              <section key={key} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className={cn(
                      'text-c3-bold-heading-h6',
                      key === todayKey
                        ? 'text-[var(--c3-style-basic-fg-accent)]'
                        : 'text-[var(--c3-style-basic-fg-primary)]',
                    )}
                  >
                    {formatLongDay(day)}
                    {key === todayKey ? ' · Today' : ''}
                  </h3>
                  <Button
                    variant="ghost"
                    appearance="secondary"
                    size="sm"
                    leadingIcon={<Plus />}
                    onClick={() => addOn(day)}
                  >
                    Add
                  </Button>
                </div>
                {dayItems.length === 0 ? (
                  <p className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">
                    Nothing scheduled.
                  </p>
                ) : (
                  dayItems.map((item) => <ItemRow key={`${key}-${item.key}`} item={item} onOpen={setSelected} />)
                )}
              </section>
            );
          })}
        </div>
      );
  }

  return (
    <Card className="min-w-0 gap-5 p-4 sm:p-6">
      <SectionHeader
        title="Calendar"
        description="Events, meeting docs, and project dates from every project."
        actions={
          <>
            <Button
              variant="ghost"
              appearance="secondary"
              size="sm"
              leadingIcon={<RefreshCw />}
              title={google.data?.connected ? `Last synced ${formatRelative(google.data.lastSyncedAt)}` : undefined}
              onClick={() => setGoogleOpen(true)}
            >
              {google.data?.connected ? 'Google Calendar' : 'Connect Google Calendar'}
            </Button>
            <Button
              variant="outline"
              appearance="secondary"
              size="sm"
              leadingIcon={<CalendarPlus />}
              onClick={() => addOn(view === 'month' ? startOfDay(new Date()) : focus)}
            >
              Add event
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <Button variant="outline" appearance="secondary" size="sm" onClick={() => setFocus(startOfDay(new Date()))}>
            Today
          </Button>
          <Button
            variant="ghost"
            appearance="secondary"
            size="icon-sm"
            aria-label="Previous"
            onClick={() => setFocus(shiftFocus(view, focus, -1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            appearance="secondary"
            size="icon-sm"
            aria-label="Next"
            onClick={() => setFocus(shiftFocus(view, focus, 1))}
          >
            <ChevronRight />
          </Button>
          <h3 className="ml-1 text-c3-bold-heading-h4 text-[var(--c3-style-basic-fg-primary)]">
            {viewTitle(view, focus)}
          </h3>
        </div>
        <Tabs value={view} onValueChange={(value) => setView(value as CalendarView)} size="sm">
          <TabsList aria-label="Calendar view">
            {VIEWS.map((option) => (
              <TabsTrigger key={option.value} value={option.value} className="px-2.5">
                {option.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="group" aria-label="Calendar filters">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-c3-bold-label-l3 text-[var(--c3-style-basic-fg-secondary)]">Projects</span>
          {projects.map((project) => (
            <FilterChip
              key={project.id}
              color={projectColor(project)}
              active={!hiddenProjects.includes(project.id)}
              onClick={() => toggle(hiddenProjects, project.id, setHiddenProjects)}
            >
              <ProjectColorDot color={projectColor(project)} />
              <span className="truncate">{project.name || 'Untitled project'}</span>
            </FilterChip>
          ))}
          {hasUnassigned ? (
            <FilterChip
              active={!hiddenProjects.includes(UNASSIGNED)}
              onClick={() => toggle(hiddenProjects, UNASSIGNED, setHiddenProjects)}
            >
              <ProjectColorDot color="#94a3b8" />
              No project
            </FilterChip>
          ) : null}
        </div>
        <span aria-hidden="true" className="hidden h-5 w-px bg-[var(--c3-style-basic-border-border)] sm:block" />
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-c3-bold-label-l3 text-[var(--c3-style-basic-fg-secondary)]">Labels</span>
          {EVENT_KIND_LIST.map((kind) => (
            <FilterChip
              key={kind}
              active={!hiddenKinds.includes(kind)}
              onClick={() => toggle(hiddenKinds, kind, setHiddenKinds)}
            >
              <EventKindIcon kind={kind} className="size-3" />
              {kind}
            </FilterChip>
          ))}
        </div>
        {hiddenProjects.length > 0 || hiddenKinds.length > 0 ? (
          <button
            type="button"
            className="rounded-xs text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-accent)] outline-none hover:underline focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
            onClick={() => {
              setHiddenProjects([]);
              setHiddenKinds([]);
            }}
          >
            Show all
          </button>
        ) : null}
      </div>

      {autoSyncError ? (
        <Alert variant="soft" appearance="warning">
          <AlertAppearanceIcon appearance="warning" />
          <AlertContent>
            <AlertTitle>Google Calendar did not sync</AlertTitle>
            <AlertDescription>{autoSyncError}</AlertDescription>
          </AlertContent>
        </Alert>
      ) : null}

      {body}

      <CalendarItemModal
        item={selected}
        onClose={() => setSelected(null)}
        onEdit={(item) => setDraft({ mode: 'edit', item })}
      />
      <EventFormModal draft={draft} projects={projects} onClose={() => setDraft(null)} onSaved={refreshHome} />
      <GoogleCalendarModal open={googleOpen} onOpenChange={setGoogleOpen} />
    </Card>
  );
}
