/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useMemo, useState } from 'react';
import { CircleAlert, CircleCheck, Loader2, Plus } from 'lucide-react';

import { SideNavPanelV2Group, SideNavPanelV2Item, SideNavPanelV2Section } from '@/components/ui/side-nav-panel-v2';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ProjectColorDot } from '@/components/project/ProjectColor';
import type { Project } from '@/Interfaces';
import { projectColor } from '@/lib/projectColors';
import { DropPlace, moveId, projectNavValue, shiftId, splitProjects } from '@/lib/projectOrder';
import { cn } from '@/lib/utils';
import NewProjectWizard from '@/pages/NewProject/NewProjectWizard';
import { useProjects, useReorderProjects } from '@/pages/Project/projectQueries';

const NEW_PROJECT_VALUE = '__new-project';

type Group = 'open' | 'completed';

interface DragState {
  id: string;
  group: Group;
}

interface DropState {
  id: string;
  place: DropPlace;
}

interface ProjectNavItemProps {
  /** Read by the nav group to tell whether it holds the selected page; must be the item's nav value. */
  value: string;
  project: Project;
  expanded: boolean;
  dropPlace: DropPlace | null;
  dragging: boolean;
  onDragStart: (event: React.DragEvent<HTMLButtonElement>) => void;
  onDragOver: (event: React.DragEvent<HTMLButtonElement>) => void;
  onDrop: (event: React.DragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
  onMove: (step: -1 | 1) => void;
}

/** One project in the sidebar: its color dot and name. Drag it, or press Alt+↑ / Alt+↓, to move it. */
function ProjectNavItem({
  value,
  project,
  expanded,
  dropPlace,
  dragging,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMove,
}: ProjectNavItemProps) {
  const name = project.name || 'Untitled project';
  return (
    <div className={cn('relative', expanded ? 'w-full' : '', dragging && 'opacity-50')}>
      {dropPlace ? (
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full bg-[var(--c3-style-basic-fg-accent)]',
            dropPlace === 'before' ? '-top-[3px]' : '-bottom-[3px]'
          )}
        />
      ) : null}
      <SideNavPanelV2Item
        value={value}
        icon={<ProjectColorDot color={projectColor(project)} className="size-3" />}
        label={name}
        title={expanded ? `${name} — drag, or press Alt+↑ / Alt+↓, to reorder` : undefined}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        draggable={expanded}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
        onKeyDown={(event) => {
          if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            event.preventDefault();
            onMove(event.key === 'ArrowUp' ? -1 : 1);
          }
        }}
      />
    </div>
  );
}

/**
 * The sidebar's Projects section: every project in the user's own drag order, completed projects in a collapsed
 * group, and a "New project" item that opens the new-project wizard.
 */
export default function SideNavProjects({ expanded }: { expanded: boolean }) {
  const { reportError } = useErrorBoundary();
  const projectsQuery = useProjects();
  const reorder = useReorderProjects();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [drop, setDrop] = useState<DropState | null>(null);

  const { open, completed } = useMemo(() => splitProjects(projectsQuery.data?.objs ?? []), [projectsQuery.data]);
  const openIds = useMemo(() => open.map((project) => project.id), [open]);
  const completedIds = useMemo(() => completed.map((project) => project.id), [completed]);

  const save = (nextOpen: string[], nextCompleted: string[]) => {
    reorder.mutate([...nextOpen, ...nextCompleted], { onError: (error) => reportError(error) });
  };

  const reorderGroup = (group: Group, nextIds: string[]) => {
    const current = group === 'open' ? openIds : completedIds;
    if (nextIds.every((id, index) => id === current[index])) return;
    if (group === 'open') save(nextIds, completedIds);
    else save(openIds, nextIds);
  };

  const clearDrag = () => {
    setDrag(null);
    setDrop(null);
  };

  const renderItems = (projects: Project[], group: Group) => {
    const ids = group === 'open' ? openIds : completedIds;
    return projects.map((project, index) => (
      <ProjectNavItem
        key={project.id}
        value={projectNavValue(project.id)}
        project={project}
        expanded={expanded}
        dragging={drag?.id === project.id}
        dropPlace={drop?.id === project.id && drag?.group === group ? drop.place : null}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', project.name || project.id);
          setDrag({ id: project.id, group });
        }}
        onDragOver={(event) => {
          // Only projects from the same group can be dropped here.
          if (!drag || drag.group !== group) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          const box = event.currentTarget.getBoundingClientRect();
          const place: DropPlace = event.clientY < box.top + box.height / 2 ? 'before' : 'after';
          if (drop?.id !== project.id || drop.place !== place) setDrop({ id: project.id, place });
        }}
        onDrop={(event) => {
          if (!drag || drag.group !== group) return;
          event.preventDefault();
          const box = event.currentTarget.getBoundingClientRect();
          const place: DropPlace = event.clientY < box.top + box.height / 2 ? 'before' : 'after';
          reorderGroup(group, moveId(ids, drag.id, project.id, place));
          clearDrag();
        }}
        onDragEnd={clearDrag}
        onMove={(step) => reorderGroup(group, shiftId(ids, index, step))}
      />
    ));
  };

  let status: React.ReactNode = null;
  if (projectsQuery.isLoading) {
    status = (
      <SideNavPanelV2Item value="__projects-loading" icon={<Loader2 className="animate-spin" />} label="Loading projects…" disabled />
    );
  } else if (projectsQuery.isError) {
    status = (
      <SideNavPanelV2Item
        value="__projects-error"
        icon={<CircleAlert />}
        label="Projects could not be loaded"
        title="Reload the page to try again"
        disabled
      />
    );
  }

  return (
    <>
      <SideNavPanelV2Section label="Projects" divider={false}>
        {status}
        {renderItems(open, 'open')}
        {completed.length > 0 ? (
          <SideNavPanelV2Group icon={<CircleCheck />} label={`Completed (${completed.length})`} defaultOpen={false}>
            {renderItems(completed, 'completed')}
          </SideNavPanelV2Group>
        ) : null}
        <SideNavPanelV2Item
          value={NEW_PROJECT_VALUE}
          icon={<Plus />}
          label="New project"
          onClick={(event) => {
            // An action, not a page: open the wizard without changing the selected item.
            event.preventDefault();
            setWizardOpen(true);
          }}
        />
      </SideNavPanelV2Section>
      <NewProjectWizard open={wizardOpen} onOpenChange={setWizardOpen} />
    </>
  );
}
