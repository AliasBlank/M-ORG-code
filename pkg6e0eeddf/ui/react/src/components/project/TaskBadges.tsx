/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React from 'react';
import { CalendarClock } from 'lucide-react';

import { Badge, BadgeAppearance } from '@/components/ui/badge';
import type { ProjectTask } from '@/Interfaces';
import { daysUntil, dueLabel } from '@/lib/calendarDates';
import { formatDate } from '@/lib/projectFormat';
import { PRIORITY_LABELS } from '@/lib/taskBoard';
import { cn } from '@/lib/utils';

const PRIORITY_APPEARANCE: Record<number, BadgeAppearance> = {
  1: 'danger',
  2: 'warning',
  3: 'accent',
  4: 'info',
  5: 'secondary',
};

/** "P1" … "P5", colored by urgency (1 is the most urgent). */
export function PriorityBadge({ priority }: { priority: number }) {
  return (
    <Badge
      variant="soft"
      appearance={PRIORITY_APPEARANCE[priority] ?? 'secondary'}
      size="sm"
      shape="rounded"
      title={`Priority ${priority}: ${PRIORITY_LABELS[priority] ?? ''}`}
    >
      P{priority}
    </Badge>
  );
}

/** The due date, in red when overdue and amber when due within two days. */
export function TaskDue({ task, className }: { task: ProjectTask; className?: string }) {
  if (!task.dueDate) return null;
  const done = task.status === 'Completed';
  const days = daysUntil(task.dueDate);
  return (
    <span
      title={formatDate(task.dueDate)}
      className={cn(
        'inline-flex items-center gap-1 text-c3-regular-body-p3',
        !done && days < 0
          ? 'text-[var(--c3-style-basic-fg-danger)]'
          : !done && days <= 2
            ? 'text-[var(--c3-style-basic-fg-warning)]'
            : 'text-[var(--c3-style-basic-fg-secondary)]',
        className
      )}
    >
      <CalendarClock aria-hidden="true" className="size-3" />
      {done ? formatDate(task.dueDate) : dueLabel(task.dueDate)}
    </span>
  );
}
