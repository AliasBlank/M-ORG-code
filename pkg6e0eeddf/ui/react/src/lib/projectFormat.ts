/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import type { BadgeAppearance } from '@/components/ui/badge';
import type { DriveLinkKind, ProjectStatus } from '@/Interfaces';

export const PROJECT_STATUSES: ProjectStatus[] = ['Planning', 'Active', 'On Hold', 'Completed'];

export const STATUS_APPEARANCE: Record<ProjectStatus, BadgeAppearance> = {
  Planning: 'info',
  Active: 'success',
  'On Hold': 'warning',
  Completed: 'secondary',
};

// Project, meeting, and email-received dates are calendar dates stored at UTC midnight, so they are shown in UTC to
// avoid a one-day shift for people west of Greenwich.
const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const DATE_TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const RELATIVE_FORMAT = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

function parseDate(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** A calendar date such as "Oct 1, 2026", or '' when unset. */
export function formatDate(value?: string | null): string {
  const date = parseDate(value);
  return date ? DATE_FORMAT.format(date) : '';
}

/** A local date and time such as "Dec 4, 2026, 2:30 PM", or '' when unset. */
export function formatDateTime(value?: string | null): string {
  const date = parseDate(value);
  return date ? DATE_TIME_FORMAT.format(date) : '';
}

/** "3 days ago", "yesterday", "in 2 weeks", or '' when unset. */
export function formatRelative(value?: string | null): string {
  const date = parseDate(value);
  if (!date) return '';
  const seconds = (date.getTime() - Date.now()) / 1000;
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return RELATIVE_FORMAT.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

/** The `YYYY-MM-DD` value a date input shows for a stored datetime. */
export function toDateInput(value?: string | null): string {
  const date = parseDate(value);
  return date ? date.toISOString().slice(0, 10) : '';
}

/** The stored datetime (UTC midnight) for a date input value, or null when the input is empty. */
export function fromDateInput(value: string): string | null {
  return value ? `${value}T00:00:00Z` : null;
}

/** Today's date as a date-input value. */
export function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

/** True for absolute http(s) links, the only links the app renders as anchors. */
export function isHttpUrl(value?: string | null): value is string {
  return !!value && /^https?:\/\/\S+$/i.test(value.trim());
}

/** Adds `authuser` to Google links so they open in the project's Google account. */
export function withGoogleAccount(url: string, email?: string | null): string {
  if (!email || !isHttpUrl(url)) return url;
  try {
    const parsed = new URL(url);
    if (!/(^|\.)google\.com$/i.test(parsed.hostname)) return url;
    parsed.searchParams.set('authuser', email);
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Google Drive in the given account. */
export function driveHomeUrl(email?: string | null): string {
  return withGoogleAccount('https://drive.google.com/drive/my-drive', email);
}

/** What a Google Drive / Docs URL points to. */
export function detectDriveKind(url: string): DriveLinkKind {
  const value = url.toLowerCase();
  if (value.includes('/folders/') || value.includes('/drive/u/') || value.includes('/drive/my-drive')) return 'Folder';
  if (value.includes('docs.google.com/document')) return 'Document';
  if (value.includes('docs.google.com/spreadsheets')) return 'Spreadsheet';
  if (value.includes('docs.google.com/presentation')) return 'Presentation';
  if (value.includes('docs.google.com/forms') || value.includes('forms.gle')) return 'Form';
  return 'File';
}

/** Slack channel names are stored without the leading '#'. */
export function cleanChannelName(value: string): string {
  return value.trim().replace(/^#+/, '').trim();
}

export function initialsOf(name?: string | null, fallback = '?'): string {
  const words = (name ?? '').trim().split(/[\s@._-]+/).filter(Boolean);
  if (words.length === 0) return fallback;
  return (words[0][0] + (words.length > 1 ? words[1][0] : '')).toUpperCase();
}

/** Upload types read as plain text and saved as project notes. */
export const TEXT_FILE_ACCEPT = '.txt,.md,.markdown,.csv,.tsv,.json,.html,.htm,.xml,.eml,.log,.yaml,.yml';

/** Largest text file accepted for a note (1 MB). */
export const MAX_TEXT_FILE_BYTES = 1_000_000;

export function isTextFile(file: File): boolean {
  return (
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    /\.(txt|md|markdown|csv|tsv|json|html?|xml|eml|log|ya?ml)$/i.test(file.name)
  );
}

/** A note title from a file name: "launch-plan_v2.md" → "launch plan v2". */
export function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || fileName;
}

/** Text to empty → null, for fields written with an explicit merge include. */
export function blankToNull(value?: string | null): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed : null;
}

/** Text to empty → undefined, for fields left out of a create call. */
export function blankToUndefined(value?: string | null): string | undefined {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed : undefined;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return typeof error === 'string' && error ? error : 'Something went wrong. Please try again.';
}
