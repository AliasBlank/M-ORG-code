/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { CalendarRange, FileText, Hash, HardDrive, StickyNote } from 'lucide-react';

import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ColorDotPicker } from '@/components/project/ProjectColor';
import { StatusBadge } from '@/components/project/ProjectDisplay';
import type { Project } from '@/Interfaces';
import { C3_TYPES, updateRecord } from '@/lib/projectApi';
import { projectColor, projectColorStyle } from '@/lib/projectColors';
import { formatDate } from '@/lib/projectFormat';
import { useRefreshHome } from '@/pages/Project/projectQueries';

function Count({ icon: Icon, value, label }: { icon: typeof Hash; value?: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1" title={label}>
      <Icon aria-hidden="true" className="size-3" />
      {value ?? 0}
      <span className="sr-only">{label}</span>
    </span>
  );
}

function StripCard({ project, onColor }: { project: Project; onColor: (project: Project, color: string) => void }) {
  const color = projectColor(project);
  const commit = useCallback((next: string) => onColor(project, next), [onColor, project]);
  return (
    <div
      style={projectColorStyle(color)}
      className="flex w-[min(80vw,288px)] shrink-0 snap-start flex-col gap-3 rounded-sm border border-[var(--c3-style-basic-border-border)] border-t-4 border-t-[var(--project-color)] bg-[var(--c3-style-basic-bg-primary)] p-4"
    >
      <div className="flex items-center gap-2.5">
        <ColorDotPicker color={color} label={`Change the color of ${project.name || 'this project'}`} onCommit={commit} />
        <Link
          to={`/projects/${encodeURIComponent(project.id)}`}
          className="min-w-0 flex-1 truncate rounded-xs text-c3-bold-heading-h5 text-[var(--c3-style-basic-fg-primary)] outline-none hover:underline focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
        >
          {project.name || 'Untitled project'}
        </Link>
        <StatusBadge status={project.status} />
      </div>
      <span className="inline-flex items-center gap-1.5 text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">
        <CalendarRange aria-hidden="true" className="size-3.5" />
        {project.targetDate ? `Target ${formatDate(project.targetDate)}` : 'No target date'}
      </span>
      <div className="flex items-center gap-4 border-t border-[var(--c3-style-basic-border-border)] pt-3 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
        <Count icon={Hash} value={project.slackChannelCount} label="Slack channels" />
        <Count icon={FileText} value={project.meetingDocCount} label="Meeting docs" />
        <Count icon={HardDrive} value={project.driveLinkCount} label="Drive links" />
        <Count icon={StickyNote} value={project.noteCount} label="Notes & files" />
      </div>
    </div>
  );
}

/**
 * A horizontal strip of every project, with a color swatch that opens a full color picker. New projects are created
 * from the page header's "New project" button, the page's one primary action.
 */
export default function ProjectStrip({ projects }: { projects: Project[] }) {
  const { reportError } = useErrorBoundary();
  const refreshHome = useRefreshHome();

  const saveColor = useCallback(
    async (project: Project, color: string) => {
      try {
        await updateRecord(C3_TYPES.project, { id: project.id, color }, ['color']);
        await refreshHome();
      } catch (error) {
        reportError(error);
      }
    },
    [refreshHome, reportError]
  );

  return (
    <div className="-mx-4 min-w-0 snap-x snap-mandatory overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
      <ul className="flex gap-4">
        {projects.map((project) => (
          <li key={project.id} className="flex">
            <StripCard project={project} onColor={saveColor} />
          </li>
        ))}
      </ul>
    </div>
  );
}
