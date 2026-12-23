/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarRange, Flag, FolderKanban, ListTodo, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ProjectColorDot } from '@/components/project/ProjectColor';
import { StatusBadge } from '@/components/project/ProjectDisplay';
import type { CriticalItem, Project } from '@/Interfaces';
import { daysUntil, dueLabel } from '@/lib/calendarDates';
import { projectColor } from '@/lib/projectColors';
import { formatDate } from '@/lib/projectFormat';
import type { ProjectTodoCounts } from './brainData';

/** The first couple of sentences of a Markdown summary, as plain text. */
function summaryExcerpt(markdown?: string | null, length = 190): string | null {
  if (!markdown) return null;
  const text = markdown
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join(' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>]/g, '')
    .replace(/(^|\s)[-•]\s+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return text.length > length ? `${text.slice(0, length).replace(/\s+\S*$/, '')}…` : text;
}

function CardShell({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-3 p-4">{children}</div>;
}

function Fact({ icon: Icon, children }: { icon: typeof Flag; children: React.ReactNode }) {
  return (
    <span className="flex items-start gap-2 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-primary)]">
      <Icon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-[var(--c3-style-basic-fg-accent)]" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** What a project region shows on hover: status, dates, to-dos, the AI summary, and links into the project. */
export function ProjectPreview({
  project,
  todos,
  nextDeadline,
  onOpen,
}: {
  project: Project;
  todos?: ProjectTodoCounts;
  nextDeadline?: CriticalItem;
  onOpen: (path: string) => void;
}) {
  const path = `/projects/${encodeURIComponent(project.id)}`;
  const excerpt = summaryExcerpt(project.aiSummary);
  return (
    <CardShell>
      <div className="flex items-start gap-2">
        <ProjectColorDot color={projectColor(project)} className="mt-1.5 size-3" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-c3-bold-heading-h5 leading-tight text-[var(--c3-style-basic-fg-primary)]">
            {project.name || 'Untitled project'}
          </span>
          <span className="self-start">
            <StatusBadge status={project.status} />
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Fact icon={CalendarRange}>
          {project.targetDate ? `Target ${formatDate(project.targetDate)}` : 'No target date'}
        </Fact>
        <Fact icon={Flag}>
          {nextDeadline?.occursAt ? (
            <>
              <span className="font-semibold">{nextDeadline.title}</span> ·{' '}
              <span
                className={daysUntil(nextDeadline.occursAt) < 0 ? 'text-[var(--c3-style-basic-fg-danger)]' : undefined}
              >
                {dueLabel(nextDeadline.occursAt)}
              </span>
            </>
          ) : (
            'No upcoming deadlines'
          )}
        </Fact>
        <Fact icon={ListTodo}>
          {todos?.open ? `${todos.open} open to-do${todos.open === 1 ? '' : 's'}` : 'No open to-dos'}
          {todos?.review ? ` · ${todos.review} ready for review` : ''}
        </Fact>
      </div>
      <div className="rounded-sm bg-[var(--c3-style-basic-bg-secondary)] p-2.5">
        <p className="line-clamp-3 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
          <Sparkles
            aria-hidden="true"
            className="mr-1 inline size-3.5 align-[-2px] text-[var(--c3-style-basic-fg-accent)]"
          />
          {excerpt ?? 'No AI summary yet. Open the project to generate one.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" trailingIcon={<ArrowRight />} onClick={() => onOpen(path)}>
          Open project
        </Button>
        <Button variant="ghost" appearance="secondary" size="sm" onClick={() => onOpen(`${path}?tab=todos`)}>
          To-dos
        </Button>
      </div>
    </CardShell>
  );
}

/** The "More projects" region: links to the projects that did not get their own region. */
export function MoreProjectsPreview({ projects, onOpen }: { projects: Project[]; onOpen: (path: string) => void }) {
  return (
    <CardShell>
      <span className="flex items-center gap-2 text-c3-bold-heading-h5 text-[var(--c3-style-basic-fg-primary)]">
        <FolderKanban aria-hidden="true" className="size-5 text-[var(--c3-style-basic-fg-accent)]" />
        {projects.length} more project{projects.length === 1 ? '' : 's'}
      </span>
      <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto">
        {projects.map((project) => (
          <li key={project.id}>
            <Link
              to={`/projects/${encodeURIComponent(project.id)}`}
              onClick={(event) => {
                event.preventDefault();
                onOpen(`/projects/${encodeURIComponent(project.id)}`);
              }}
              className="flex items-center gap-2 rounded-xs px-1.5 py-1 text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-primary)] outline-none hover:bg-[var(--c3-style-basic-bg-hover)] focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
            >
              <ProjectColorDot color={projectColor(project)} />
              <span className="truncate">{project.name || 'Untitled project'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </CardShell>
  );
}
