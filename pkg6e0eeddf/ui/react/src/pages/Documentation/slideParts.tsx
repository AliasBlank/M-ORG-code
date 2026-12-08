/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/*
 * Building blocks for the Documentation slides. Everything is sized in container-query units (`cqw`, a percent of
 * the slide's width), so a slide looks the same in the page preview and in full-screen presenting.
 */

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Bot, CalendarDays, Check, Flag, GripVertical, Settings, Sparkles } from 'lucide-react';

import { MichiganLogo } from '@/components/TopNav/MichiganLogo';
import { cn } from '@/lib/utils';
import { DeckColor, deckBorderColors, deckColors, deckText } from './deckStyles';

/** A slide's standard layout: kicker, title, optional lead, then content. */
export function SlideShell({
  kicker,
  title,
  lead,
  children,
  className,
}: {
  kicker: string;
  title: React.ReactNode;
  lead?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex h-full flex-col gap-[2.2cqw] px-[5cqw] pb-[4.5cqw] pt-[4cqw]', className)}>
      <header className="flex flex-col gap-[0.9cqw]">
        <span className={deckText.kicker}>{kicker}</span>
        <h2 className={deckText.title}>{title}</h2>
        {lead ? <p className={cn(deckText.lead, 'max-w-[70cqw]')}>{lead}</p> : null}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

/** Highlights words in a title with maize. */
export function Maize({ children }: { children: React.ReactNode }) {
  return <span className="text-[var(--deck-maize)]">{children}</span>;
}

/** A translucent card on the slide. */
export function DeckCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex flex-col gap-[0.8cqw] rounded-[0.8cqw] border border-[var(--deck-line)] bg-[var(--deck-surface)] p-[1.6cqw]',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** An icon in a maize-tinted tile. */
export function IconTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-[3.4cqw] shrink-0 items-center justify-center rounded-[0.7cqw] bg-[var(--deck-maize)] text-[var(--deck-navy)]',
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-[1.8cqw]" />
    </span>
  );
}

/** A feature card: icon, heading, and one or two lines. */
export function FeatureCard({
  icon,
  title,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <DeckCard className={className}>
      <IconTile icon={icon} />
      <h3 className={cn(deckText.strong, 'mt-[0.4cqw]')}>{title}</h3>
      <p className={deckText.body}>{children}</p>
    </DeckCard>
  );
}

/** A small rounded label. */
export function Chip({
  children,
  tone = 'muted',
  className,
}: {
  children: React.ReactNode;
  tone?: 'muted' | 'maize' | 'danger';
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-[0.35cqw] whitespace-nowrap rounded-full px-[0.7cqw] py-[0.2cqw] text-[length:0.85cqw] font-semibold',
        tone === 'maize' && 'bg-[var(--deck-maize)] text-[var(--deck-navy)]',
        tone === 'danger' && 'bg-[var(--deck-red)] text-[var(--deck-ink)]',
        tone === 'muted' && 'bg-[var(--deck-surface-strong)] text-[var(--deck-ink)]',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A colored project dot. */
export function Dot({ color, className }: { color: DeckColor; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-[0.8cqw] shrink-0 rounded-full', deckColors[color], className)}
    />
  );
}

/** A gray placeholder line standing in for text in a mock-up. */
export function Line({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('block h-[0.5cqw] rounded-full bg-[var(--deck-line)]', className)} />;
}

/** An app window frame for mock-ups, with the M-ORG top bar. */
export function MockWindow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex flex-col overflow-hidden rounded-[0.9cqw] border border-[var(--deck-line)] bg-[var(--deck-navy-deep)] shadow-[0_1.5cqw_4cqw_rgb(0_0_0/0.45)]',
        className,
      )}
    >
      <div className="flex items-center gap-[0.6cqw] border-b-[0.2cqw] border-[var(--deck-maize)] px-[1cqw] py-[0.6cqw]">
        <span className="h-[1.1cqw] w-[1.6cqw] text-[var(--deck-maize)] [&_svg]:h-full [&_svg]:w-full">
          <MichiganLogo />
        </span>
        <span className="text-[length:0.9cqw] font-bold text-[var(--deck-maize)]">M-ORG</span>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

function MockSidebar({ active }: { active?: string }) {
  const projects: { name: string; color: DeckColor }[] = [
    { name: 'Website Redesign', color: 'maize' },
    { name: 'Acme Connect 2027', color: 'sky' },
    { name: 'Thesis research', color: 'teal' },
  ];
  return (
    <div className="flex w-[22%] shrink-0 flex-col gap-[0.5cqw] border-r border-[var(--deck-line)] p-[0.8cqw]">
      <span
        className={cn(
          'rounded-[0.4cqw] px-[0.6cqw] py-[0.35cqw] text-[length:0.8cqw]',
          active === 'home'
            ? 'bg-[var(--deck-surface-strong)] font-semibold text-[var(--deck-maize)]'
            : 'text-[var(--deck-ink)]',
        )}
      >
        Home
      </span>
      <span className={cn(deckText.tiny, 'px-[0.6cqw] pt-[0.4cqw]')}>Projects</span>
      {projects.map((project) => (
        <span
          key={project.name}
          className={cn(
            'flex items-center gap-[0.5cqw] truncate rounded-[0.4cqw] px-[0.6cqw] py-[0.35cqw] text-[length:0.8cqw] text-[var(--deck-ink)]',
            active === project.name && 'bg-[var(--deck-surface-strong)] font-semibold',
          )}
        >
          <Dot color={project.color} className="size-[0.6cqw]" />
          <span className="truncate">{project.name}</span>
        </span>
      ))}
      <span className="px-[0.6cqw] py-[0.35cqw] text-[length:0.8cqw] text-[var(--deck-muted)]">+ New project</span>
    </div>
  );
}

const CALENDAR_MARKS: Record<number, DeckColor[]> = {
  2: ['maize'],
  4: ['sky', 'teal'],
  8: ['maize'],
  10: ['orange'],
  11: ['sky'],
  15: ['maize', 'sky'],
  17: ['teal'],
  22: ['orange'],
  24: ['maize'],
  29: ['sky'],
};

/** The Home page: project strip, calendar, and critical feed. */
export function MockHome({ className }: { className?: string }) {
  const strip: { name: string; color: DeckColor }[] = [
    { name: 'Website Redesign', color: 'maize' },
    { name: 'Acme Connect', color: 'sky' },
    { name: 'Thesis', color: 'teal' },
  ];
  return (
    <MockWindow className={className}>
      <div className="flex h-full">
        <MockSidebar active="home" />
        <div className="flex min-w-0 flex-1 flex-col gap-[0.8cqw] p-[1cqw]">
          <div className="flex gap-[0.6cqw]">
            {strip.map((card) => (
              <div
                key={card.name}
                className={cn(
                  'flex flex-1 flex-col gap-[0.4cqw] rounded-[0.4cqw] border border-[var(--deck-line)] border-t-[0.3cqw] bg-[var(--deck-surface)] p-[0.6cqw]',
                  deckBorderColors[card.color],
                )}
              >
                <span className="truncate text-[length:0.8cqw] font-semibold text-[var(--deck-ink)]">{card.name}</span>
                <Line className="w-2/3" />
              </div>
            ))}
          </div>
          <div className="flex min-h-0 flex-1 gap-[0.8cqw]">
            <div className="grid flex-[1.6] grid-cols-7 gap-[0.25cqw] rounded-[0.4cqw] border border-[var(--deck-line)] p-[0.5cqw]">
              {Array.from({ length: 35 }, (_, day) => (
                <div
                  key={day}
                  className="flex flex-col gap-[0.15cqw] rounded-[0.2cqw] bg-[var(--deck-surface)] p-[0.2cqw]"
                >
                  <span className="text-[length:0.6cqw] text-[var(--deck-muted)]">{(day % 31) + 1}</span>
                  <span className="flex gap-[0.15cqw]">
                    {(CALENDAR_MARKS[day] ?? []).map((color, index) => (
                      <Dot key={index} color={color} className="size-[0.45cqw]" />
                    ))}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-1 flex-col gap-[0.45cqw] rounded-[0.4cqw] border border-[var(--deck-line)] p-[0.6cqw]">
              <span className="flex items-center gap-[0.4cqw] text-[length:0.8cqw] font-semibold text-[var(--deck-ink)]">
                <Flag className="size-[0.8cqw] text-[var(--deck-red)]" /> Critical
              </span>
              {[
                {
                  label: 'Pricing sign-off',
                  due: 'Tomorrow',
                  color: 'maize' as DeckColor,
                },
                {
                  label: 'Venue contract',
                  due: '3 days',
                  color: 'sky' as DeckColor,
                },
                {
                  label: 'Draft chapter 2',
                  due: '5 days',
                  color: 'teal' as DeckColor,
                },
              ].map((item) => (
                <span
                  key={item.label}
                  className="flex items-center gap-[0.4cqw] rounded-[0.3cqw] bg-[var(--deck-surface)] px-[0.4cqw] py-[0.3cqw]"
                >
                  <Dot color={item.color} className="size-[0.5cqw]" />
                  <span className="min-w-0 flex-1 truncate text-[length:0.7cqw] text-[var(--deck-ink)]">
                    {item.label}
                  </span>
                  <span className="text-[length:0.6cqw] text-[var(--deck-maize)]">{item.due}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </MockWindow>
  );
}

/** The new-project wizard's five steps. */
export function MockWizard({ className }: { className?: string }) {
  const steps = ['Project details', 'Slack channels', 'Google account & docs', 'Email & calendar', 'Notes & files'];
  return (
    <div aria-hidden="true" className={cn('flex flex-col gap-[0.5cqw]', className)}>
      {steps.map((step, index) => (
        <span
          key={step}
          className={cn(
            'flex items-center gap-[0.7cqw] rounded-[0.5cqw] border px-[0.8cqw] py-[0.5cqw] text-[length:1cqw]',
            index < 2
              ? 'border-transparent bg-[var(--deck-surface-strong)] text-[var(--deck-ink)]'
              : index === 2
                ? 'border-[var(--deck-maize)] bg-[var(--deck-surface)] font-semibold text-[var(--deck-ink)]'
                : 'border-[var(--deck-line)] text-[var(--deck-muted)]',
          )}
        >
          <span
            className={cn(
              'inline-flex size-[1.5cqw] items-center justify-center rounded-full text-[length:0.8cqw] font-bold',
              index < 2
                ? 'bg-[var(--deck-maize)] text-[var(--deck-navy)]'
                : 'bg-[var(--deck-surface-strong)] text-[var(--deck-ink)]',
            )}
          >
            {index < 2 ? <Check className="size-[0.9cqw]" /> : index + 1}
          </span>
          {step}
        </span>
      ))}
    </div>
  );
}

/** A project page: tabs, AI summary, to-do snapshot, and the Settings window's layout list. */
export function MockProjectPage({ className }: { className?: string }) {
  const tabs = ['Overview', 'To-dos', 'Agent', 'Emails', 'Meeting docs', 'Slack', 'Drive', 'Notes'];
  return (
    <MockWindow className={className}>
      <div className="flex h-full">
        <MockSidebar active="Website Redesign" />
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex flex-col gap-[0.5cqw] border-b border-[var(--deck-line)] px-[1cqw] pt-[0.8cqw]">
            <div className="flex items-center gap-[0.5cqw]">
              <Dot color="maize" />
              <span className="text-[length:1.1cqw] font-bold text-[var(--deck-ink)]">Website Redesign</span>
              <Chip className="ml-[0.3cqw]">Active</Chip>
              <span className="ml-auto inline-flex items-center gap-[0.3cqw] rounded-[0.3cqw] border border-[var(--deck-line)] px-[0.5cqw] py-[0.2cqw] text-[length:0.7cqw] text-[var(--deck-ink)]">
                <Settings className="size-[0.8cqw]" /> Settings
              </span>
            </div>
            <div className="flex gap-[0.9cqw] overflow-hidden">
              {tabs.map((tab, index) => (
                <span
                  key={tab}
                  className={cn(
                    'whitespace-nowrap pb-[0.4cqw] text-[length:0.7cqw]',
                    index === 0
                      ? 'border-b-[0.15cqw] border-[var(--deck-maize)] font-semibold text-[var(--deck-ink)]'
                      : 'text-[var(--deck-muted)]',
                  )}
                >
                  {tab}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-[0.7cqw] p-[1cqw]">
            <div className="flex flex-col gap-[0.4cqw] rounded-[0.4cqw] border border-[var(--deck-line)] bg-[var(--deck-surface)] p-[0.7cqw]">
              <span className="flex items-center gap-[0.4cqw] text-[length:0.8cqw] font-semibold text-[var(--deck-ink)]">
                <Sparkles className="size-[0.8cqw] text-[var(--deck-maize)]" /> AI summary
              </span>
              <Line className="w-full" />
              <Line className="w-11/12" />
              <Line className="w-3/5" />
            </div>
            <div className="flex gap-[0.4cqw]">
              {['3', '2', '4', '1', '0'].map((count, index) => (
                <span
                  key={index}
                  className="flex flex-1 flex-col gap-[0.2cqw] rounded-[0.3cqw] border border-[var(--deck-line)] p-[0.4cqw]"
                >
                  <Line className="w-3/4" />
                  <span className="text-[length:1cqw] font-bold text-[var(--deck-ink)]">{count}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-[0.35cqw] px-[1cqw]">
            <span className="flex items-center gap-[0.4cqw] text-[length:0.8cqw] font-semibold text-[var(--deck-ink)]">
              <CalendarDays className="size-[0.8cqw] text-[var(--deck-maize)]" /> Upcoming events
            </span>
            {['Design review · Thu', 'Pricing sign-off · Fri', 'Launch rehearsal · Jan 9'].map((event) => (
              <span
                key={event}
                className="flex w-[52%] items-center gap-[0.4cqw] rounded-[0.3cqw] bg-[var(--deck-surface)] px-[0.5cqw] py-[0.3cqw] text-[length:0.7cqw] text-[var(--deck-ink)]"
              >
                <Dot color="maize" className="size-[0.5cqw]" />
                {event}
              </span>
            ))}
          </div>
          <div className="absolute bottom-[1cqw] right-[1cqw] flex w-[42%] flex-col gap-[0.35cqw] rounded-[0.5cqw] border border-[var(--deck-maize)] bg-[var(--deck-navy)] p-[0.7cqw] shadow-[0_1cqw_2.5cqw_rgb(0_0_0/0.5)]">
            <span className="text-[length:0.75cqw] font-semibold text-[var(--deck-ink)]">Overview layout</span>
            {['AI summary', 'To-do snapshot', 'Upcoming events', 'Recent emails'].map((card, index) => (
              <span
                key={card}
                className={cn(
                  'flex items-center gap-[0.4cqw] rounded-[0.3cqw] border border-[var(--deck-line)] px-[0.4cqw] py-[0.25cqw] text-[length:0.65cqw] text-[var(--deck-ink)]',
                  index === 1 && 'translate-x-[0.6cqw] border-[var(--deck-maize)] bg-[var(--deck-surface-strong)]',
                )}
              >
                <GripVertical className="size-[0.7cqw] text-[var(--deck-muted)]" />
                <span className="flex-1">{card}</span>
                <span
                  className={cn(
                    'h-[0.7cqw] w-[1.3cqw] rounded-full',
                    index === 3 ? 'bg-[var(--deck-surface-strong)]' : 'bg-[var(--deck-maize)]',
                  )}
                />
              </span>
            ))}
          </div>
        </div>
      </div>
    </MockWindow>
  );
}

interface BoardCard {
  title: string;
  priority: number;
  color: DeckColor;
  ai?: boolean;
}

const BOARD: { label: string; cards: BoardCard[]; agent?: boolean }[] = [
  {
    label: 'My to-dos',
    cards: [
      { title: 'Approve pricing tiers', priority: 1, color: 'maize' },
      { title: 'Book photographer', priority: 3, color: 'sky' },
    ],
  },
  {
    label: 'Agent to-dos',
    agent: true,
    cards: [
      { title: 'Draft kickoff agenda', priority: 2, color: 'maize', ai: true },
      { title: 'Summarize vendor emails', priority: 3, color: 'sky', ai: true },
    ],
  },
  {
    label: 'Ready for review',
    cards: [{ title: 'Stakeholder update', priority: 2, color: 'maize', ai: true }],
  },
  {
    label: 'Blocked',
    cards: [{ title: 'Venue contract', priority: 1, color: 'sky' }],
  },
];

/** The to-do board with priorities and the agent column. */
export function MockBoard({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('grid grid-cols-4 gap-[0.8cqw]', className)}>
      {BOARD.map((column) => (
        <div
          key={column.label}
          className={cn(
            'flex flex-col gap-[0.6cqw] rounded-[0.6cqw] border bg-[var(--deck-surface)] p-[0.8cqw]',
            column.agent ? 'border-[var(--deck-maize)]' : 'border-[var(--deck-line)]',
          )}
        >
          <span className="flex items-center gap-[0.4cqw] text-[length:0.95cqw] font-semibold text-[var(--deck-ink)]">
            {column.agent ? <Bot className="size-[1cqw] text-[var(--deck-maize)]" /> : null}
            {column.label}
          </span>
          {column.cards.map((card) => (
            <div
              key={card.title}
              className={cn(
                'flex flex-col gap-[0.4cqw] rounded-[0.4cqw] border border-[var(--deck-line)] border-t-[0.25cqw] bg-[var(--deck-navy-deep)] p-[0.6cqw]',
                deckBorderColors[card.color],
              )}
            >
              <span className="text-[length:0.85cqw] font-medium leading-tight text-[var(--deck-ink)]">
                {card.title}
              </span>
              <span className="flex items-center gap-[0.3cqw]">
                <Chip tone={card.priority === 1 ? 'danger' : 'muted'}>P{card.priority}</Chip>
                {card.ai ? (
                  <Chip>
                    <Sparkles className="size-[0.7cqw]" /> AI
                  </Chip>
                ) : null}
              </span>
              {column.agent ? (
                <span className="mt-[0.1cqw] inline-flex items-center justify-center gap-[0.3cqw] rounded-[0.3cqw] bg-[var(--deck-maize)] py-[0.25cqw] text-[length:0.75cqw] font-semibold text-[var(--deck-navy)]">
                  <Bot className="size-[0.8cqw]" /> Send to agent
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** A short exchange with a project's agent. */
export function MockChat({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('flex flex-col gap-[0.8cqw]', className)}>
      <span className="ml-auto max-w-[85%] rounded-[0.8cqw] rounded-br-[0.2cqw] bg-[var(--deck-maize)] px-[1cqw] py-[0.7cqw] text-[length:1cqw] font-medium text-[var(--deck-navy)]">
        What did we decide in the last meeting?
      </span>
      <div className="flex max-w-[92%] gap-[0.6cqw]">
        <span className="inline-flex size-[2cqw] shrink-0 items-center justify-center rounded-full bg-[var(--deck-surface-strong)] text-[var(--deck-maize)]">
          <Bot className="size-[1.1cqw]" />
        </span>
        <div className="flex flex-col gap-[0.5cqw] rounded-[0.8cqw] rounded-tl-[0.2cqw] border border-[var(--deck-line)] bg-[var(--deck-surface)] px-[1cqw] py-[0.7cqw]">
          <span className="text-[length:1cqw] leading-snug text-[var(--deck-ink)]">
            Launch moves to Jan 12. Dana owns pricing; the sign-off is due Friday.
          </span>
          <span className="flex flex-wrap gap-[0.4cqw]">
            <Chip>Kickoff notes · Dec 3</Chip>
            <Chip>Email from Dana Wu</Chip>
          </span>
        </div>
      </div>
      <span className={cn(deckText.tiny, 'pl-[2.6cqw]')}>Answers come only from this project&apos;s information.</span>
    </div>
  );
}
