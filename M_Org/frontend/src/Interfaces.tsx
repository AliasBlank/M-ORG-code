/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/** System fields the platform fills in on every C3 entity. */
export interface Meta {
  created?: string;
  updated?: string;
  createdBy?: string;
  updatedBy?: string;
}

/** A reference to another entity; fetches return only its `id` unless the include asks for more. */
export interface EntityRef {
  id: string;
}

/** Values of the C3 enum `Project.Status`. */
export type ProjectStatus = 'Planning' | 'Active' | 'On Hold' | 'Completed';

/** C3 entity `Project`. */
export interface Project {
  id: string;
  name?: string;
  description?: string;
  status?: ProjectStatus;
  startDate?: string;
  targetDate?: string;
  googleAccountEmail?: string;
  emailKeywords?: string[];
  emailSenders?: string[];
  color?: string;
  calendarKeywords?: string[];
  agentInstructions?: string;
  aiSummary?: string;
  aiSummaryGeneratedAt?: string;
  slackChannelCount?: number;
  meetingDocCount?: number;
  driveLinkCount?: number;
  noteCount?: number;
  /** Position in the side navigation (the user's drag order); unset for projects never reordered. */
  sidebarOrder?: number | null;
  /** Overview card keys in the user's order; empty = default order. */
  overviewCardOrder?: string[] | null;
  /** Overview card keys the user hid. */
  hiddenOverviewCards?: string[] | null;
  accessRole?: 'owner' | 'edit' | 'view';
  ownerId?: string | null;
  ownerUsername?: string | null;
  sharedCount?: number;
  meta?: Meta;
  version?: number;
}

export interface AuthUser {
  id: string;
  username: string;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  displayName: string;
  authProvider?: 'password' | 'google' | string;
  avatarUrl?: string | null;
  geminiApiKeySet?: boolean;
  createdAt?: string | null;
}

export interface ProjectMember {
  userId: string;
  username: string;
  displayName: string;
  role: 'owner' | 'edit' | 'view';
  createdAt?: string | null;
}

/** C3 entity `Project.SlackChannel`; `name` is the channel name without `#`. */
export interface SlackChannel {
  id: string;
  project?: EntityRef;
  name?: string;
  channelUrl?: string;
  purpose?: string;
  meta?: Meta;
}

/** C3 entity `Project.MeetingDoc`; `name` is the meeting title. */
export interface MeetingDoc {
  id: string;
  project?: EntityRef;
  name?: string;
  meetingDate?: string;
  docUrl?: string;
  attendees?: string;
  notes?: string;
  meta?: Meta;
}

/** Values of the C3 enum `Project.DriveLink.Kind`. */
export type DriveLinkKind = 'Folder' | 'Document' | 'Spreadsheet' | 'Presentation' | 'Form' | 'File';

/** C3 entity `Project.DriveLink`; `name` is the link title. */
export interface DriveLink {
  id: string;
  project?: EntityRef;
  name?: string;
  url: string;
  linkKind?: DriveLinkKind;
  description?: string;
  meta?: Meta;
}

/** C3 entity `Project.Note`; `name` is the note title. */
export interface ProjectNote {
  id: string;
  project?: EntityRef;
  name?: string;
  content: string;
  fileName?: string;
  meta?: Meta;
}

/** Values of the C3 enum `Project.ChatMessage.Role`. */
export type ChatRole = 'User' | 'Assistant';

/** C3 entity `Project.ChatMessage`. */
export interface ChatMessage {
  id: string;
  project?: EntityRef;
  role: ChatRole;
  content: string;
  meta?: Meta;
}

/** C3 entity `InboxEmail`. */
export interface InboxEmail {
  id: string;
  fromAddress: string;
  fromName?: string;
  toAddresses?: string[];
  subject: string;
  body?: string;
  receivedAt: string;
  meta?: Meta;
}

/** C3 value type `Project.EmailMatch`, returned by `Project#matchingEmails`. */
export interface EmailMatch {
  email: InboxEmail;
  matchedKeywords?: string[];
  matchedSenders?: string[];
}

/** C3 value type `AccountSummary`, returned by `AccountSummary.forCurrentUser`: the signed-in user's details. */
export interface AccountSummary {
  userId: string;
  username?: string;
  authProvider?: string;
  geminiApiKeySet?: boolean;
  displayName?: string;
  firstName?: string | null;
  lastName?: string | null;
  /** The name from the sign-in provider, to go back to. */
  signInName?: string;
  /** Whether the user chose their own name in M-ORG. */
  hasCustomName?: boolean;
  email?: string | null;
  roles?: string[];
  isAdmin?: boolean;
  environment?: string | null;
  application?: string | null;
  projectCount?: number;
  activeProjectCount?: number;
  projectsCreated?: number;
  openTodoCount?: number;
  reviewTodoCount?: number;
  completedTodoCount?: number;
  memberSince?: string | null;
  lastActivityAt?: string | null;
}

/** The shape of a C3 `fetch` response. */
export interface FetchResult<T> {
  objs?: T[];
  count?: number;
  hasMore?: boolean;
}

/** Values of the C3 enum `Project.Task.Status`. */
export type TaskStatus =
  | 'Suggested'
  | 'To do (user)'
  | 'In progress (user)'
  | 'To do (agent)'
  | 'Ready for review'
  | 'Blocked'
  | 'Completed'
  | 'Dismissed';

/** C3 entity `Project.Task`; `name` is the task title. */
export interface ProjectTask {
  id: string;
  project?: Pick<Project, 'id' | 'name' | 'color'>;
  name?: string;
  status: TaskStatus;
  suggestedStatus?: TaskStatus | null;
  priority: number;
  dueDate?: string | null;
  details?: string | null;
  origin: 'AI' | 'User';
  sourceLabel?: string | null;
  blockedReason?: string | null;
  agentOutput?: string | null;
  agentRanAt?: string | null;
  reviewFeedback?: string | null;
  completedAt?: string | null;
  meta?: Meta;
}

/** C3 value type `Project.TodoGenerationResult`. */
export interface TodoGenerationResult {
  suggested?: number;
  skipped?: number;
  generatedAt?: string;
}

/** Values of the C3 enum `Project.Event.Kind` — the event's label. */
export type EventKind = 'Meeting' | 'Deadline' | 'Milestone' | 'Task' | 'Reminder';

/** Values of the C3 enum `Project.Event.Origin`. */
export type EventOrigin = 'Manual' | 'Google Calendar';

/** C3 entity `Project.Event`; `name` is the event title. */
export interface ProjectEvent {
  id: string;
  project?: EntityRef | null;
  name?: string;
  eventKind: EventKind;
  startsAt: string;
  endsAt?: string | null;
  allDay?: boolean;
  location?: string | null;
  description?: string | null;
  origin: EventOrigin;
  externalId?: string;
}

/** Values of the C3 enum `Project.Event.CalendarItem.Source`. */
export type CalendarItemSource = 'Event' | 'Meeting doc' | 'Project start' | 'Project target';

/** C3 value type `Project.Event.CalendarItem`, returned by `Project.Event#calendar`. */
export interface CalendarItem {
  key: string;
  source: CalendarItemSource;
  title: string;
  eventKind: EventKind;
  startsAt: string;
  endsAt?: string;
  allDay?: boolean;
  project?: Pick<Project, 'id' | 'name' | 'color'>;
  eventId?: string;
  origin?: EventOrigin;
  meetingDocId?: string;
  location?: string;
  description?: string;
}

/** C3 value type `Project.Event.GoogleCalendarStatus`. */
export interface GoogleCalendarStatus {
  connected?: boolean;
  lastSyncedAt?: string;
  eventCount?: number;
}

/** C3 value type `Project.Event.SyncResult`. */
export interface CalendarSyncResult {
  imported?: number;
  updated?: number;
  removed?: number;
  unassigned?: number;
  skipped?: number;
  syncedAt?: string;
}

/** Values of the C3 enum `Project.CriticalMessage.SourceKind`. */
export type CriticalSourceKind =
  | 'Deadline'
  | 'Project target'
  | 'Email'
  | 'Meeting doc'
  | 'Note'
  | 'Agent answer'
  | 'Custom';

/** Values of the C3 enum `Project.CriticalMessage.State`. */
export type CriticalState = 'Open' | 'Pinned' | 'Dismissed';

/** C3 entity `Project.CriticalMessage`; `name` is the title. */
export interface CriticalMessage {
  id: string;
  project: EntityRef;
  sourceKind: CriticalSourceKind;
  sourceId?: string | null;
  name?: string;
  detail?: string | null;
  sourceDate?: string | null;
  state: CriticalState;
}

/** C3 value type `Project.CriticalItem`, returned by `Project#criticalItems`. */
export interface CriticalItem {
  key: string;
  project?: Pick<Project, 'id' | 'name' | 'color'>;
  sourceKind: CriticalSourceKind;
  sourceId?: string;
  title: string;
  detail?: string;
  occursAt?: string;
  state: CriticalState;
  messageId?: string;
}
