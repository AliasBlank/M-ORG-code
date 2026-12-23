/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import { c3Call } from '@/c3Action';
import type {
  AccountSummary,
  CalendarItem,
  CalendarSyncResult,
  ChatMessage,
  CriticalItem,
  CriticalMessage,
  DriveLink,
  EmailMatch,
  FetchResult,
  GoogleCalendarStatus,
  MeetingDoc,
  Project,
  ProjectNote,
  ProjectTask,
  SlackChannel,
  TodoGenerationResult,
} from '@/Interfaces';

/** C3 type names used by the app. */
export const C3_TYPES = {
  project: 'Project',
  slackChannel: 'Project.SlackChannel',
  meetingDoc: 'Project.MeetingDoc',
  driveLink: 'Project.DriveLink',
  note: 'Project.Note',
  chatMessage: 'Project.ChatMessage',
  inboxEmail: 'InboxEmail',
  event: 'Project.Event',
  criticalMessage: 'Project.CriticalMessage',
  task: 'Project.Task',
} as const;

/** Most projects the dashboard loads in one page. */
export const PROJECT_PAGE_SIZE = 200;

/** Most records of one kind (channels, docs, links, notes) a project page loads. */
const OWNED_PAGE_SIZE = 200;

const PROJECT_LIST_INCLUDE =
  'id, name, description, status, startDate, targetDate, aiSummaryGeneratedAt, emailKeywords, emailSenders, ' +
  'color, aiSummary, slackChannelCount, meetingDocCount, driveLinkCount, noteCount, sidebarOrder, meta.created';

const PROJECT_DETAIL_INCLUDE = 'this, slackChannelCount, meetingDocCount, driveLinkCount, noteCount';

/** A C3 filter that matches the records owned by one project. JSON quoting keeps the id a single literal. */
function ownedBy(projectId: string): string {
  return `project.id == ${JSON.stringify(projectId)}`;
}

async function fetchOwned<T>(typeName: string, projectId: string, order: string, limit = OWNED_PAGE_SIZE) {
  const res: FetchResult<T> | null = await c3Call(typeName, 'fetch', null, [
    { filter: ownedBy(projectId), order, limit, offset: 0 },
  ]);
  return res?.objs ?? [];
}

export async function fetchProjects(): Promise<FetchResult<Project>> {
  const res: FetchResult<Project> | null = await c3Call(C3_TYPES.project, 'fetch', null, [
    { include: PROJECT_LIST_INCLUDE, order: 'descending(meta.updated)', limit: PROJECT_PAGE_SIZE, offset: 0 },
  ]);
  return res ?? { objs: [] };
}

/** The signed-in user's account details and M-ORG activity. */
export function fetchAccountSummary(): Promise<AccountSummary> {
  return c3Call('AccountSummary', 'forCurrentUser', null);
}

/** Longest first or last name the server accepts (`AccountSummary.MAX_NAME_LENGTH`). */
export const MAX_NAME_LENGTH = 60;

/** Sets the name the signed-in user is shown by in M-ORG; two empty names go back to the sign-in name. */
export function updateAccountName(firstName: string, lastName: string): Promise<AccountSummary> {
  return c3Call('AccountSummary', 'updateName', null, [firstName, lastName]);
}

export async function fetchProject(projectId: string): Promise<Project | null> {
  return c3Call(C3_TYPES.project, 'get', { id: projectId }, [PROJECT_DETAIL_INCLUDE]);
}

/** Saves the user's sidebar order: every project id, first to last. */
export function reorderProjects(projectIds: string[]): Promise<number> {
  return c3Call(C3_TYPES.project, 'reorderProjects', null, [projectIds]);
}

export function fetchSlackChannels(projectId: string): Promise<SlackChannel[]> {
  return fetchOwned<SlackChannel>(C3_TYPES.slackChannel, projectId, 'name');
}

export function fetchMeetingDocs(projectId: string): Promise<MeetingDoc[]> {
  return fetchOwned<MeetingDoc>(C3_TYPES.meetingDoc, projectId, 'descending(meetingDate), name');
}

export function fetchDriveLinks(projectId: string): Promise<DriveLink[]> {
  return fetchOwned<DriveLink>(C3_TYPES.driveLink, projectId, 'name');
}

export function fetchNotes(projectId: string): Promise<ProjectNote[]> {
  return fetchOwned<ProjectNote>(C3_TYPES.note, projectId, 'descending(meta.updated)');
}

/** The newest 100 agent messages, oldest first. */
export async function fetchChatMessages(projectId: string): Promise<ChatMessage[]> {
  const newestFirst = await fetchOwned<ChatMessage>(
    C3_TYPES.chatMessage,
    projectId,
    'descending(meta.created), descending(id)',
    100
  );
  return [...newestFirst].reverse();
}

export async function fetchMatchingEmails(projectId: string, limit = 50): Promise<EmailMatch[]> {
  const res: EmailMatch[] | null = await c3Call(C3_TYPES.project, 'matchingEmails', { id: projectId }, [limit]);
  return res ?? [];
}

export async function countInboxEmails(): Promise<number> {
  const count: number | null = await c3Call(C3_TYPES.inboxEmail, 'fetchCount', null, [{}]);
  return count ?? 0;
}

export function generateSummary(projectId: string): Promise<Project> {
  return c3Call(C3_TYPES.project, 'generateSummary', { id: projectId });
}

export function askAgent(projectId: string, question: string): Promise<ChatMessage> {
  return c3Call(C3_TYPES.project, 'askAgent', { id: projectId }, [question]);
}

export function clearChat(projectId: string): Promise<number> {
  return c3Call(C3_TYPES.project, 'clearChat', { id: projectId });
}

/** Creates a record of the given C3 type and returns its id. */
export function createRecord(typeName: string, record: object): Promise<{ id: string }> {
  return c3Call(typeName, 'create', record);
}

/**
 * Writes exactly the listed fields of a record, including the ones set to `null`, so a cleared form field
 * clears the stored value.
 */
export function updateRecord<T extends { id: string }>(
  typeName: string,
  record: T,
  fields: string[]
): Promise<{ id: string }> {
  return c3Call(typeName, 'merge', record, [{ include: fields.join(', ') }]);
}

export function removeRecord(typeName: string, id: string): Promise<boolean> {
  return c3Call(typeName, 'remove', { id });
}

/** Everything on the calendar between two ISO times: events, meeting docs, and project dates. */
export async function fetchCalendar(rangeStart: string, rangeEnd: string): Promise<CalendarItem[]> {
  const res: CalendarItem[] | null = await c3Call(C3_TYPES.event, 'calendar', null, [rangeStart, rangeEnd]);
  return res ?? [];
}

/** The critical feed across all projects: deadlines within `withinDays` days plus messages marked critical. */
export async function fetchCriticalItems(withinDays: number): Promise<CriticalItem[]> {
  const res: CriticalItem[] | null = await c3Call(C3_TYPES.project, 'criticalItems', null, [withinDays]);
  return res ?? [];
}

/** The critical-message records of one project, used to show which of its items are marked critical. */
export function fetchCriticalMessages(projectId: string): Promise<CriticalMessage[]> {
  return fetchOwned<CriticalMessage>(C3_TYPES.criticalMessage, projectId, 'id', 500);
}

/** The id that ties a critical-message record to the item it refers to. */
export function criticalMessageId(projectId: string, sourceKind: string, sourceId: string): string {
  return `${projectId}|${sourceKind}|${sourceId}`;
}

const CRITICAL_FIELDS = ['project', 'sourceKind', 'sourceId', 'name', 'detail', 'sourceDate', 'state'];

/** Creates or replaces a critical-message record (marking, pinning, or dismissing an item). */
export function saveCriticalMessage(message: CriticalMessage): Promise<{ id: string }> {
  return updateRecord(C3_TYPES.criticalMessage, message, CRITICAL_FIELDS);
}

export function fetchGoogleCalendarStatus(): Promise<GoogleCalendarStatus> {
  return c3Call(C3_TYPES.event, 'googleCalendarStatus', null);
}

/** Stores the calendar's iCal address as a secret on the server and imports its events. */
export function connectGoogleCalendar(icalUrl: string): Promise<CalendarSyncResult> {
  return c3Call(C3_TYPES.event, 'connectGoogleCalendar', null, [icalUrl]);
}

export function syncGoogleCalendar(): Promise<CalendarSyncResult> {
  return c3Call(C3_TYPES.event, 'syncGoogleCalendar', null);
}

export function disconnectGoogleCalendar(): Promise<number> {
  return c3Call(C3_TYPES.event, 'disconnectGoogleCalendar', null);
}

/** Every task of a project that is on its board or suggested (dismissed suggestions are left out). */
export function fetchTasks(projectId: string): Promise<ProjectTask[]> {
  return fetchOwned<ProjectTask>(C3_TYPES.task, projectId, 'ascending(priority), id', 500).then((tasks) =>
    tasks.filter((task) => task.status !== 'Dismissed')
  );
}

/** Statuses the cross-project "My to-dos" panel shows. */
export const MY_TODO_STATUSES = ['Ready for review', 'In progress (user)', 'To do (user)', 'Blocked'];

/** The user's open tasks across all projects, with each task's project name and color. */
export async function fetchMyTodos(): Promise<ProjectTask[]> {
  const res: FetchResult<ProjectTask> | null = await c3Call(C3_TYPES.task, 'fetch', null, [
    {
      filter: `intersects(status, ${JSON.stringify(MY_TODO_STATUSES)})`,
      include: 'this, project.id, project.name, project.color',
      order: 'ascending(priority), ascending(dueDate), id',
      limit: 200,
      offset: 0,
    },
  ]);
  return res?.objs ?? [];
}

export function generateTodos(projectId: string): Promise<TodoGenerationResult> {
  return c3Call(C3_TYPES.project, 'generateTodos', { id: projectId });
}

/** Has the project's agent do the task; it comes back Ready for review or Blocked. */
export function runTaskWithAgent(taskId: string): Promise<ProjectTask> {
  return c3Call(C3_TYPES.task, 'runWithAgent', { id: taskId });
}

const TASK_FIELDS = [
  'name',
  'details',
  'status',
  'priority',
  'dueDate',
  'blockedReason',
  'reviewFeedback',
  'completedAt',
];

/** Writes a task's editable fields (nulls included, so cleared fields are cleared). */
export function saveTask(task: Partial<ProjectTask> & { id: string }, fields: string[] = TASK_FIELDS) {
  return updateRecord(C3_TYPES.task, task, fields);
}
