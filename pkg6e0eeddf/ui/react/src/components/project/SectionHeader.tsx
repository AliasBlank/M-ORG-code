/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React from 'react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

interface SectionHeaderProps {
  title: React.ReactNode;
  /** One short sentence under the title. Leave it out when the title says enough. */
  description?: React.ReactNode;
  icon?: LucideIcon;
  /** Controls on the right; they wrap under the title on narrow screens. */
  actions?: React.ReactNode;
  /** Heading level for the document outline: page sections are h2, sections inside a tab are h3. */
  level?: 'h2' | 'h3';
  className?: string;
}

/**
 * The title row of every card and section in the app: a 20px title, an optional accent icon and one-line
 * description, and actions aligned right.
 */
export function SectionHeader({ title, description, icon: Icon, actions, level = 'h2', className }: SectionHeaderProps) {
  const Heading = level;
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-x-4 gap-y-3', className)}>
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
        {Icon ? (
          <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-sm bg-[var(--c3-style-basic-bg-accent)] text-[var(--c3-style-basic-fg-accent)]">
            <Icon aria-hidden="true" className="size-4" />
          </span>
        ) : null}
        <div className="flex min-w-0 flex-col gap-1">
          <Heading className="text-c3-bold-heading-h3 text-[var(--c3-style-basic-fg-primary)]">{title}</Heading>
          {description ? (
            <p className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">{description}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** A group label inside a section, such as "Pinned (2)". */
export function GroupLabel({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <h3 className="text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-secondary)]">
      {children}
      {count != null ? <span className="ml-1.5 font-normal">{count}</span> : null}
    </h3>
  );
}
