/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import type { CalendarItem } from '@/Interfaces';

/*
 * Calendar date rules: timed events are shown in the browser's local time. All-day items (all-day events, project
 * dates, date-only meeting docs) are stored at midnight UTC and are placed on that UTC calendar date, so they land on
 * the same day for everyone.
 */

export type CalendarView = 'month' | 'week' | 'day' | 'agenda';

/** Days the agenda view lists, starting from the focused day. */
export const AGENDA_DAYS = 30;

const DAY_MS = 86_400_000;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** "YYYY-MM-DD" for a local date. */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The local Date (midnight) for a "YYYY-MM-DD" key. */
export function fromDayKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Sunday of the week containing the date. */
export function startOfWeek(date: Date): Date {
  const day = startOfDay(date);
  return addDays(day, -day.getDay());
}

/** The local days the view shows. Month views always show six full weeks. */
export function visibleDays(view: CalendarView, focus: Date): Date[] {
  let first: Date;
  let count: number;
  if (view === 'month') {
    first = startOfWeek(new Date(focus.getFullYear(), focus.getMonth(), 1));
    count = 42;
  } else if (view === 'week') {
    first = startOfWeek(focus);
    count = 7;
  } else if (view === 'day') {
    first = startOfDay(focus);
    count = 1;
  } else {
    first = startOfDay(focus);
    count = AGENDA_DAYS;
  }
  return Array.from({ length: count }, (_, index) => addDays(first, index));
}

/** The focused date moved one view-length forward (1) or back (-1). */
export function shiftFocus(view: CalendarView, focus: Date, direction: 1 | -1): Date {
  if (view === 'month') return new Date(focus.getFullYear(), focus.getMonth() + direction, 1);
  if (view === 'week') return addDays(focus, 7 * direction);
  if (view === 'day') return addDays(focus, direction);
  return addDays(focus, AGENDA_DAYS * direction);
}

const MONTH_TITLE = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const SHORT_DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const LONG_DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
export const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

export function viewTitle(view: CalendarView, focus: Date): string {
  const days = visibleDays(view, focus);
  if (view === 'month') return MONTH_TITLE.format(focus);
  if (view === 'day') return LONG_DAY.format(focus);
  return `${SHORT_DAY.format(days[0])} – ${SHORT_DAY.format(days[days.length - 1])}, ${days[days.length - 1].getFullYear()}`;
}

export function formatLongDay(date: Date): string {
  return LONG_DAY.format(date);
}

export function formatTime(iso: string): string {
  return TIME.format(new Date(iso));
}

/** The ISO range to ask the server for, padded a day each side so time-zone edges are covered. */
export function fetchRange(days: Date[]): { start: string; end: string } {
  return {
    start: new Date(addDays(days[0], -1).getTime()).toISOString(),
    end: new Date(addDays(days[days.length - 1], 2).getTime()).toISOString(),
  };
}

function utcDayKey(iso: string): string {
  return iso.slice(0, 10);
}

/** The day keys an item covers. */
export function itemDayKeys(item: Pick<CalendarItem, 'startsAt' | 'endsAt' | 'allDay'>): string[] {
  if (item.allDay) {
    const first = utcDayKey(new Date(item.startsAt).toISOString());
    // All-day ends are exclusive (the day after the last day).
    const lastExclusive = item.endsAt ? utcDayKey(new Date(item.endsAt).toISOString()) : null;
    const keys = [first];
    if (lastExclusive) {
      let cursor = fromDayKey(first);
      for (let guard = 0; guard < 366; guard += 1) {
        cursor = addDays(cursor, 1);
        const key = dayKey(cursor);
        if (key >= lastExclusive) break;
        keys.push(key);
      }
    }
    return keys;
  }
  const start = new Date(item.startsAt);
  const end = item.endsAt ? new Date(new Date(item.endsAt).getTime() - 1) : start;
  const keys = [dayKey(start)];
  let cursor = startOfDay(start);
  for (let guard = 0; guard < 366 && dayKey(cursor) < dayKey(end); guard += 1) {
    cursor = addDays(cursor, 1);
    keys.push(dayKey(cursor));
  }
  return keys;
}

/** Items grouped by the day keys they cover, all-day items first, then by start time. */
export function groupByDay(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const groups = new Map<string, CalendarItem[]>();
  items.forEach((item) => {
    itemDayKeys(item).forEach((key) => {
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    });
  });
  groups.forEach((list) =>
    list.sort((a, b) => {
      if (!!a.allDay !== !!b.allDay) return a.allDay ? -1 : 1;
      return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    })
  );
  return groups;
}

/** "All day", "2:00 PM", or "2:00 PM – 3:00 PM". */
export function timeLabel(item: Pick<CalendarItem, 'startsAt' | 'endsAt' | 'allDay'>): string {
  if (item.allDay) return 'All day';
  const start = formatTime(item.startsAt);
  return item.endsAt && item.endsAt !== item.startsAt ? `${start} – ${formatTime(item.endsAt)}` : start;
}

/**
 * Whole days from today (local) until an all-day date stored at UTC midnight, or until a timed moment's local day.
 * Negative when the date has passed.
 */
export function daysUntil(iso: string): number {
  const date = new Date(iso);
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const isMidnightUtc = date.getUTCHours() === 0 && date.getUTCMinutes() === 0;
  const target = isMidnightUtc
    ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    : Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((target - todayUtc) / DAY_MS);
}

/** "Today", "Tomorrow", "In 5 days", "Overdue by 2 days". */
export function dueLabel(iso: string): string {
  const days = daysUntil(iso);
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days > 1) return `Due in ${days} days`;
  if (days === -1) return 'Overdue by 1 day';
  return `Overdue by ${-days} days`;
}

/** Form values for an item's dates: all-day dates in UTC, timed values in local time. */
export function toFormDates(item: Pick<CalendarItem, 'startsAt' | 'endsAt' | 'allDay'>) {
  if (item.allDay) {
    const keys = itemDayKeys(item);
    return { date: keys[0], endDate: keys[keys.length - 1], startTime: '', endTime: '' };
  }
  const start = new Date(item.startsAt);
  const end = item.endsAt ? new Date(item.endsAt) : null;
  const time = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return { date: dayKey(start), endDate: end ? dayKey(end) : dayKey(start), startTime: time(start), endTime: end ? time(end) : '' };
}

/** Stored `startsAt` / `endsAt` for form values. */
export function fromFormDates(values: {
  allDay: boolean;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
}): { startsAt: string; endsAt: string | null } {
  if (values.allDay) {
    const last = values.endDate && values.endDate > values.date ? values.endDate : null;
    return {
      startsAt: `${values.date}T00:00:00Z`,
      endsAt: last ? `${dayKey(addDays(fromDayKey(last), 1))}T00:00:00Z` : null,
    };
  }
  const start = new Date(`${values.date}T${values.startTime || '09:00'}`);
  let end = values.endTime ? new Date(`${values.date}T${values.endTime}`) : null;
  if (end && end <= start) end = new Date(end.getTime() + DAY_MS);
  return { startsAt: start.toISOString(), endsAt: end ? end.toISOString() : null };
}

/** The local day an item starts on (all-day dates are stored at UTC midnight). */
export function itemStartDay(item: Pick<CalendarItem, 'startsAt' | 'endsAt' | 'allDay'>): Date {
  return fromDayKey(itemDayKeys(item)[0]);
}
