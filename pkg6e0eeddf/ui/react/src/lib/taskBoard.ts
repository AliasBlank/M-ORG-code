/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import type { ProjectTask, TaskStatus } from '@/Interfaces';

/**
 * The board's columns, left to right. Labels are what the UI shows everywhere (board, task form, home panel); the
 * stored status values stay as they are.
 */
export const BOARD_COLUMNS: { status: TaskStatus; label: string; hint: string }[] = [
  { status: 'To do (user)', label: 'My to-dos', hint: 'Yours, not started' },
  { status: 'In progress (user)', label: 'In progress', hint: 'You’re working on it' },
  { status: 'To do (agent)', label: 'Agent to-dos', hint: 'The agent can draft, summarize, or plan these' },
  { status: 'Ready for review', label: 'Ready for review', hint: 'The agent finished; check its work' },
  { status: 'Blocked', label: 'Blocked', hint: 'Waiting on something' },
  { status: 'Completed', label: 'Completed', hint: 'Done' },
];

/** The display name of a status. */
export function statusLabel(status: TaskStatus): string {
  return BOARD_COLUMNS.find((column) => column.status === status)?.label ?? status;
}

export const BOARD_STATUSES = BOARD_COLUMNS.map((column) => column.status);

export type TaskSort = 'priority' | 'alphabetical' | 'due';

export const TASK_SORTS: { value: TaskSort; label: string }[] = [
  { value: 'priority', label: 'Priority' },
  { value: 'alphabetical', label: 'A–Z' },
  { value: 'due', label: 'Due date' },
];

export const PRIORITY_LABELS: Record<number, string> = {
  1: 'Critical',
  2: 'High',
  3: 'Medium',
  4: 'Low',
  5: 'Someday',
};

function dueTime(task: ProjectTask): number {
  return task.dueDate ? new Date(task.dueDate).getTime() : Number.POSITIVE_INFINITY;
}

function title(task: ProjectTask): string {
  return (task.name ?? '').toLocaleLowerCase();
}

/** A new sorted copy of the tasks. Ties fall back to the other keys so the order is stable. */
export function sortTasks(tasks: ProjectTask[], sort: TaskSort): ProjectTask[] {
  const byPriority = (a: ProjectTask, b: ProjectTask) => a.priority - b.priority;
  const byDue = (a: ProjectTask, b: ProjectTask) => dueTime(a) - dueTime(b);
  const byTitle = (a: ProjectTask, b: ProjectTask) => title(a).localeCompare(title(b));
  const order =
    sort === 'alphabetical' ? [byTitle, byPriority] : sort === 'due' ? [byDue, byPriority, byTitle] : [byPriority, byDue, byTitle];
  return [...tasks].sort((a, b) => {
    for (const compare of order) {
      const result = compare(a, b);
      if (result !== 0) return result;
    }
    return 0;
  });
}

/** The fields to write when a task moves to another column. */
export function moveFields(task: ProjectTask, status: TaskStatus): Partial<ProjectTask> & { id: string } {
  return {
    id: task.id,
    status,
    completedAt: status === 'Completed' ? new Date().toISOString() : null,
    blockedReason: status === 'Blocked' ? (task.blockedReason ?? null) : null,
  };
}
