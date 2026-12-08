/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React from 'react';
import { Bell, CircleAlert, ListTodo, LucideIcon, Milestone, Users } from 'lucide-react';

import type { EventKind } from '@/Interfaces';

const ICONS: Record<EventKind, LucideIcon> = {
  Meeting: Users,
  Deadline: CircleAlert,
  Milestone: Milestone,
  Task: ListTodo,
  Reminder: Bell,
};

/** The icon for an event label. */
export function EventKindIcon({ kind, className }: { kind: EventKind; className?: string }) {
  const Icon = ICONS[kind] ?? Users;
  return <Icon aria-hidden="true" className={className ?? 'size-3.5 shrink-0'} />;
}
