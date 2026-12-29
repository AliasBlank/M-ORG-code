/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import type { Project } from '@/Interfaces';

/** The cards a project's Overview tab can show. The keys are stored on the project (`overviewCardOrder`). */
export type OverviewCardKey =
  | 'summary'
  | 'askAgent'
  | 'todos'
  | 'upcoming'
  | 'emails'
  | 'meetings'
  | 'setup'
  | 'details';

/** Every Overview card in its default order, with the name and description the settings window shows. */
export const OVERVIEW_CARDS: { key: OverviewCardKey; label: string; description: string }[] = [
  { key: 'summary', label: 'AI summary', description: "The AI's summary of the project." },
  { key: 'askAgent', label: 'Ask the agent', description: 'A box for questions to the project agent.' },
  { key: 'todos', label: 'To-do snapshot', description: 'Open to-dos by column and the most urgent ones.' },
  { key: 'upcoming', label: 'Upcoming events', description: 'Meetings, deadlines, and dates in the next 30 days.' },
  { key: 'emails', label: 'Recent emails', description: 'The newest emails that match the email rules.' },
  { key: 'meetings', label: 'Recent meeting docs', description: 'The newest meeting docs.' },
  { key: 'setup', label: 'Project setup', description: 'What is connected and what is still missing.' },
  { key: 'details', label: 'Project details', description: 'Status, timeline, Google account, and instructions.' },
];

const KNOWN = new Set<string>(OVERVIEW_CARDS.map((card) => card.key));

function isCardKey(value: string): value is OverviewCardKey {
  return KNOWN.has(value);
}

/** One card's place in a layout. */
export interface OverviewLayoutEntry {
  key: OverviewCardKey;
  visible: boolean;
}

/**
 * The project's Overview layout: its saved order first (unknown keys dropped), then any cards it does not list in
 * their default order, each marked visible unless the user hid it.
 */
export function overviewLayout(project: Pick<Project, 'overviewCardOrder' | 'hiddenOverviewCards'>): OverviewLayoutEntry[] {
  const hidden = new Set(project.hiddenOverviewCards ?? []);
  const keys: OverviewCardKey[] = [];
  (project.overviewCardOrder ?? []).forEach((key) => {
    if (isCardKey(key) && !keys.includes(key)) keys.push(key);
  });
  OVERVIEW_CARDS.forEach((card) => {
    if (!keys.includes(card.key)) keys.push(card.key);
  });
  return keys.map((key) => ({ key, visible: !hidden.has(key) }));
}

/** The default layout: every card, in the default order, visible. */
export function defaultOverviewLayout(): OverviewLayoutEntry[] {
  return OVERVIEW_CARDS.map((card) => ({ key: card.key, visible: true }));
}

/** Whether a layout is the default one, so it can be stored as "no customization". */
export function isDefaultLayout(layout: OverviewLayoutEntry[]): boolean {
  return layout.every((entry, index) => entry.visible && entry.key === OVERVIEW_CARDS[index]?.key);
}

/** The project fields that store a layout; `null` for the default layout. */
export function layoutFields(layout: OverviewLayoutEntry[]): Pick<Project, 'overviewCardOrder' | 'hiddenOverviewCards'> {
  if (isDefaultLayout(layout)) return { overviewCardOrder: null, hiddenOverviewCards: null };
  const hidden = layout.filter((entry) => !entry.visible).map((entry) => entry.key);
  return { overviewCardOrder: layout.map((entry) => entry.key), hiddenOverviewCards: hidden.length ? hidden : null };
}

export function overviewCardLabel(key: OverviewCardKey): string {
  return OVERVIEW_CARDS.find((card) => card.key === key)?.label ?? key;
}
