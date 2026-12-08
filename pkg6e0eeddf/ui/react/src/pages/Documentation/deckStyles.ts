/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/* Class names shared by the Documentation slides; sizes are in `cqw` (percent of the slide's width). */

/** Text styles shared by every slide. */
export const deckText = {
  kicker: 'text-[length:1.2cqw] font-semibold uppercase tracking-[0.18em] text-[var(--deck-maize)]',
  hero: 'text-[length:7.5cqw] font-black leading-[0.95] tracking-tight text-[var(--deck-ink)]',
  title: 'text-[length:3.6cqw] font-bold leading-[1.08] tracking-tight text-[var(--deck-ink)]',
  lead: 'text-[length:1.75cqw] leading-snug text-[var(--deck-muted)]',
  body: 'text-[length:1.45cqw] leading-snug text-[var(--deck-muted)]',
  strong: 'text-[length:1.55cqw] font-semibold leading-snug text-[var(--deck-ink)]',
  small: 'text-[length:1.1cqw] leading-snug text-[var(--deck-muted)]',
  tiny: 'text-[length:0.85cqw] leading-tight text-[var(--deck-muted)]',
} as const;

/** Mock-up project colors (the app's suggested palette). */
export const deckColors = {
  maize: 'bg-[var(--deck-maize)]',
  sky: 'bg-[var(--deck-sky)]',
  teal: 'bg-[var(--deck-teal)]',
  orange: 'bg-[var(--deck-orange)]',
  plum: 'bg-[var(--deck-plum)]',
} as const;

export type DeckColor = keyof typeof deckColors;

export const deckBorderColors: Record<DeckColor, string> = {
  maize: 'border-t-[var(--deck-maize)]',
  sky: 'border-t-[var(--deck-sky)]',
  teal: 'border-t-[var(--deck-teal)]',
  orange: 'border-t-[var(--deck-orange)]',
  plum: 'border-t-[var(--deck-plum)]',
};
