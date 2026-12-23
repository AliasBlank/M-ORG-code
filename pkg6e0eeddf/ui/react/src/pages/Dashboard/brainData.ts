/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/*
 * Data shared by the 2D and 3D project brains: which regions there are, what each project's preview shows, and how
 * hovering, focusing, tapping, and clicking a region behave.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import type { CriticalItem, Project } from '@/Interfaces';
import { splitProjects } from '@/lib/projectOrder';
import { useCriticalItems, useMyTodos } from '@/pages/Project/projectQueries';

/** Most regions the brain is split into; past this, the last region holds the rest of the projects. */
export const MAX_REGIONS = 10;

/** Days ahead the previews look for deadlines. */
const LOOKAHEAD_DAYS = 30;

/** How long a preview stays up after the pointer or focus leaves, so it can be reached. */
const HIDE_DELAY_MS = 260;

/** Open to-dos of one project, from the cross-project "My to-dos" list. */
export interface ProjectTodoCounts {
  open: number;
  review: number;
}

/** One region of the brain: a project, the "+N more" overflow, or the "add your first project" prompt. */
export type RegionItem =
  | { key: string; kind: 'project'; project: Project }
  | { key: string; kind: 'more'; projects: Project[] }
  | { key: string; kind: 'empty' };

/** The label a region shows. */
export function regionName(item: RegionItem): string {
  if (item.kind === 'project') return item.project.name || 'Untitled project';
  if (item.kind === 'more') return `+${item.projects.length} more`;
  return 'Add your first project';
}

/** The regions for the given projects: active ones in sidebar order, capped at {@link MAX_REGIONS}. */
export function useBrainRegions(projects: Project[]): RegionItem[] {
  return useMemo(() => {
    const { open } = splitProjects(projects);
    if (open.length === 0) return [{ key: 'empty', kind: 'empty' }];
    if (open.length <= MAX_REGIONS) return open.map((project) => ({ key: project.id, kind: 'project', project }));
    return [
      ...open.slice(0, MAX_REGIONS - 1).map((project) => ({ key: project.id, kind: 'project' as const, project })),
      { key: 'more', kind: 'more', projects: open.slice(MAX_REGIONS - 1) },
    ];
  }, [projects]);
}

/** Open to-do counts and the next deadline per project, for the previews and labels. */
export function useBrainStats() {
  const todos = useMyTodos();
  const critical = useCriticalItems(LOOKAHEAD_DAYS);

  const todoCounts = useMemo(() => {
    const counts = new Map<string, ProjectTodoCounts>();
    (todos.data ?? []).forEach((task) => {
      const id = task.project?.id;
      if (!id) return;
      const entry = counts.get(id) ?? { open: 0, review: 0 };
      entry.open += 1;
      if (task.status === 'Ready for review') entry.review += 1;
      counts.set(id, entry);
    });
    return counts;
  }, [todos.data]);

  // The earliest deadline per project; the feed also keeps recently overdue ones, which come first.
  const nextDeadlines = useMemo(() => {
    const next = new Map<string, CriticalItem>();
    (critical.data ?? []).forEach((item) => {
      const id = item.project?.id;
      if (!id || !item.occursAt || (item.sourceKind !== 'Deadline' && item.sourceKind !== 'Project target')) return;
      const current = next.get(id);
      if (!current?.occursAt || new Date(item.occursAt) < new Date(current.occursAt)) next.set(id, item);
    });
    return next;
  }, [critical.data]);

  return { todoCounts, nextDeadlines };
}

/**
 * Which region's preview is showing, and what activating a region does: open the project, open the new-project
 * wizard, or (for "+N more") keep the preview open.
 */
export function useRegionPreview(items: RegionItem[], onNewProject: () => void) {
  const navigate = useNavigate();
  const [active, setActive] = useState<string | null>(null);
  const hideTimer = useRef<number | null>(null);

  const cancelHide = useCallback(() => {
    if (hideTimer.current != null) window.clearTimeout(hideTimer.current);
    hideTimer.current = null;
  }, []);

  const show = useCallback(
    (key: string) => {
      cancelHide();
      setActive(key);
    },
    [cancelHide],
  );

  const scheduleHide = useCallback(() => {
    cancelHide();
    hideTimer.current = window.setTimeout(() => setActive(null), HIDE_DELAY_MS);
  }, [cancelHide]);

  const hide = useCallback(() => {
    cancelHide();
    setActive(null);
  }, [cancelHide]);

  useEffect(() => cancelHide, [cancelHide]);

  const openPath = useCallback(
    (path: string) => {
      setActive(null);
      navigate(path);
    },
    [navigate],
  );

  const activate = useCallback(
    (key: string) => {
      const item = items.find((entry) => entry.key === key);
      if (!item) return;
      if (item.kind === 'project') openPath(`/projects/${encodeURIComponent(item.project.id)}`);
      else if (item.kind === 'empty') onNewProject();
      else show(key);
    },
    [items, onNewProject, openPath, show],
  );

  return { active, show, hide, scheduleHide, cancelHide, openPath, activate };
}
