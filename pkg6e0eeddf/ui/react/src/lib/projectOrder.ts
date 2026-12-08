/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import type { Project } from '@/Interfaces';

/** The side-nav value (and route) of a project's page. */
export function projectNavValue(projectId: string): string {
  return `/projects/${encodeURIComponent(projectId)}`;
}

function createdTime(project: Project): number {
  return project.meta?.created ? new Date(project.meta.created).getTime() : Number.POSITIVE_INFINITY;
}

/**
 * A new copy of the projects in the user's own order (`sidebarOrder`). Projects never reordered (new ones) come
 * after the ordered ones, oldest first, so a newly created project lands at the end.
 */
export function orderProjects(projects: Project[]): Project[] {
  return [...projects].sort((a, b) => {
    const orderA = a.sidebarOrder ?? Number.POSITIVE_INFINITY;
    const orderB = b.sidebarOrder ?? Number.POSITIVE_INFINITY;
    if (orderA !== orderB) return orderA - orderB;
    const created = createdTime(a) - createdTime(b);
    if (created !== 0 && !Number.isNaN(created)) return created;
    return (a.name ?? '').localeCompare(b.name ?? '') || a.id.localeCompare(b.id);
  });
}

/** Ordered projects split into the ones still going and the completed ones (shown in a collapsed group). */
export function splitProjects(projects: Project[]): { open: Project[]; completed: Project[] } {
  const ordered = orderProjects(projects);
  return {
    open: ordered.filter((project) => project.status !== 'Completed'),
    completed: ordered.filter((project) => project.status === 'Completed'),
  };
}

/** Where a dragged item lands relative to the item under the pointer. */
export type DropPlace = 'before' | 'after';

/**
 * A new list of ids with `movedId` placed before or after `targetId`. Returns the list unchanged when either id is
 * missing or the item is dropped on itself.
 */
export function moveId(ids: string[], movedId: string, targetId: string, place: DropPlace): string[] {
  if (movedId === targetId || !ids.includes(movedId) || !ids.includes(targetId)) return ids;
  const without = ids.filter((id) => id !== movedId);
  const targetIndex = without.indexOf(targetId);
  without.splice(place === 'before' ? targetIndex : targetIndex + 1, 0, movedId);
  return without;
}

/** A new list with the item at `index` moved one step up (-1) or down (+1); unchanged at the ends. */
export function shiftId(ids: string[], index: number, step: -1 | 1): string[] {
  const next = index + step;
  if (index < 0 || index >= ids.length || next < 0 || next >= ids.length) return ids;
  const copy = [...ids];
  [copy[index], copy[next]] = [copy[next], copy[index]];
  return copy;
}
