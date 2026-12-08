/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ExternalLink,
  File,
  FileSpreadsheet,
  FileText,
  Folder,
  LucideIcon,
  Pencil,
  Presentation,
  Trash2,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import type { DriveLinkKind, ProjectStatus } from '@/Interfaces';
import { isHttpUrl, STATUS_APPEARANCE } from '@/lib/projectFormat';
import { cn } from '@/lib/utils';

export function StatusBadge({ status, size = 'sm' }: { status?: ProjectStatus; size?: 'sm' | 'md' }) {
  if (!status) {
    return (
      <Badge variant="outline" appearance="secondary" size={size}>
        No status
      </Badge>
    );
  }
  return (
    <Badge variant="soft" appearance={STATUS_APPEARANCE[status]} size={size}>
      {status}
    </Badge>
  );
}

const DRIVE_KIND_ICONS: Record<DriveLinkKind, LucideIcon> = {
  Folder: Folder,
  Document: FileText,
  Spreadsheet: FileSpreadsheet,
  Presentation: Presentation,
  Form: ClipboardList,
  File: File,
};

export function DriveKindIcon({ kind, className }: { kind?: DriveLinkKind; className?: string }) {
  const Icon = DRIVE_KIND_ICONS[kind ?? 'File'];
  return <Icon aria-hidden="true" className={cn('size-4 shrink-0', className)} />;
}

// react-markdown renders bare elements; these descendant utilities give them the C3 type scale.
const MARKDOWN_CLASSES = cn(
  'min-w-0 break-words text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-primary)]',
  '[&_p]:my-2 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
  '[&_h1]:mb-2 [&_h1]:mt-4 [&_h1]:text-c3-bold-heading-h5',
  '[&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-c3-bold-heading-h5',
  '[&_h3]:mb-1.5 [&_h3]:mt-4 [&_h3]:text-c3-bold-heading-h6',
  '[&_h4]:mb-1 [&_h4]:mt-3 [&_h4]:text-c3-bold-body-p2',
  '[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1',
  '[&_a]:text-[var(--c3-style-basic-fg-accent)] [&_a]:underline',
  '[&_strong]:font-semibold',
  '[&_code]:rounded-xs [&_code]:bg-[var(--c3-style-basic-bg-secondary)] [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.85em]',
  '[&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-sm [&_pre]:bg-[var(--c3-style-basic-bg-secondary)] [&_pre]:p-3',
  '[&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_table]:text-c3-regular-body-p3',
  '[&_th]:border [&_th]:border-[var(--c3-style-basic-border-border)] [&_th]:bg-[var(--c3-style-basic-bg-secondary)] [&_th]:px-2 [&_th]:py-1 [&_th]:text-left',
  '[&_td]:border [&_td]:border-[var(--c3-style-basic-border-border)] [&_td]:px-2 [&_td]:py-1 [&_td]:align-top',
  '[&_blockquote]:border-l-2 [&_blockquote]:border-[var(--c3-style-basic-border-border)] [&_blockquote]:pl-3 [&_blockquote]:text-[var(--c3-style-basic-fg-secondary)]',
  '[&_hr]:my-3 [&_hr]:border-[var(--c3-style-basic-border-border)]'
);

const MARKDOWN_COMPONENTS: Components = {
  // Links leave the app in a new tab without handing it a window reference.
  a: ({ node: _node, children, ...props }) => (
    <a {...props} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
};

/** Renders AI output (summaries and agent answers) written in Markdown. Raw HTML is not rendered. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn(MARKDOWN_CLASSES, className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Text with every term that starts a word wrapped in a highlight, case-insensitively. This mirrors how
 * `Project#matchingEmails` matches keywords.
 */
export function HighlightedText({ text, terms }: { text: string; terms: string[] }) {
  const pattern = useMemo(() => {
    const cleaned = terms.map((term) => term.trim()).filter(Boolean);
    if (cleaned.length === 0) return null;
    // Longest first so "pricing page" wins over "pricing".
    cleaned.sort((a, b) => b.length - a.length);
    return new RegExp(`(${cleaned.map(escapeRegExp).join('|')})`, 'gi');
  }, [terms]);

  const parts = useMemo(() => {
    if (!pattern) return [text];
    const nodes: React.ReactNode[] = [];
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      const before = start > 0 ? text[start - 1] : '';
      if (before && /[A-Za-z0-9_]/.test(before)) continue;
      if (start > last) nodes.push(text.slice(last, start));
      nodes.push(
        <mark
          key={`${start}-${match[0]}`}
          className="rounded-xs bg-[var(--c3-style-basic-bg-warning)] px-0.5 text-[var(--c3-style-basic-fg-primary)]"
        >
          {match[0]}
        </mark>
      );
      last = start + match[0].length;
    }
    if (last < text.length) nodes.push(text.slice(last));
    return nodes;
  }, [pattern, text]);

  return <>{parts}</>;
}

interface EmptyBlockProps {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

/** A centered placeholder for a section with nothing to show yet. */
export function EmptyBlock({ icon: Icon, title, description, action, className }: EmptyBlockProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-sm border border-dashed border-[var(--c3-style-basic-border-border)] px-6 py-10 text-center',
        className
      )}
    >
      <span className="inline-flex size-10 items-center justify-center rounded-full bg-[var(--c3-style-basic-bg-secondary)] text-[var(--c3-style-basic-fg-secondary)]">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="flex max-w-md flex-col gap-1">
        <span className="text-c3-bold-heading-h5 text-[var(--c3-style-basic-fg-primary)]">{title}</span>
        {description ? (
          <span className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">{description}</span>
        ) : null}
      </div>
      {action}
    </div>
  );
}

/** A full-width loading row. */
export function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">
      <span className="size-4 animate-spin rounded-full border-2 border-[var(--c3-style-basic-border-border)] border-t-[var(--c3-style-basic-fg-accent)]" />
      {label}
    </div>
  );
}

/** Plain text that shows its first lines with a toggle to reveal the rest. */
export function ExpandableText({ text, lines = 4 }: { text: string; lines?: 3 | 4 | 6 }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 320 || text.split('\n').length > lines;
  const clamp = { 3: 'line-clamp-3', 4: 'line-clamp-4', 6: 'line-clamp-6' }[lines];
  return (
    <div className="flex flex-col items-start gap-1">
      <p
        className={cn(
          'w-full whitespace-pre-wrap break-words text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]',
          !expanded && long && clamp
        )}
      >
        {text}
      </p>
      {long ? (
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-xs text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-accent)] outline-none hover:underline focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronUp aria-hidden="true" className="size-3" /> : <ChevronDown aria-hidden="true" className="size-3" />}
          {expanded ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </div>
  );
}

interface RowActionsProps {
  label: string;
  onEdit: () => void;
  onDelete: () => void;
  children?: React.ReactNode;
}

/** Edit and delete buttons for one record, after any extra actions passed as children. */
export function RowActions({ label, onEdit, onDelete, children }: RowActionsProps) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      {children}
      <Button
        variant="ghost"
        appearance="secondary"
        size="icon-sm"
        aria-label={`Edit ${label}`}
        title={`Edit ${label}`}
        onClick={onEdit}
      >
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        appearance="danger"
        size="icon-sm"
        aria-label={`Delete ${label}`}
        title={`Delete ${label}`}
        onClick={onDelete}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

/** An external link that opens in a new tab; renders nothing for anything but an http(s) URL. */
export function ExternalAnchor({ href, children }: { href?: string; children: React.ReactNode }) {
  if (!isHttpUrl(href)) return null;
  return (
    <Link href={href} target="_blank" rel="noopener noreferrer" size="sm" trailingIcon={<ExternalLink />}>
      {children}
    </Link>
  );
}
