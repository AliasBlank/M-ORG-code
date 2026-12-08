/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CriticalSourceKind, FetchResult, Project } from '@/Interfaces';
import {
  countInboxEmails,
  fetchAccountSummary,
  updateAccountName,
  criticalMessageId,
  fetchCalendar,
  fetchChatMessages,
  fetchCriticalItems,
  fetchCriticalMessages,
  fetchDriveLinks,
  fetchGoogleCalendarStatus,
  fetchMatchingEmails,
  fetchMeetingDocs,
  fetchNotes,
  fetchProject,
  fetchProjects,
  fetchSlackChannels,
  fetchMyTodos,
  fetchTasks,
  generateSummary,
  generateTodos,
  removeRecord,
  reorderProjects,
  runTaskWithAgent,
  saveCriticalMessage,
  C3_TYPES,
} from '@/lib/projectApi';

/** React Query keys. Everything under `['project', id]` belongs to one project, so it can be refreshed together. */
export const projectKeys = {
  list: ['projects'] as const,
  inboxCount: ['inbox', 'count'] as const,
  calendar: ['calendar'] as const,
  calendarRange: (start: string, end: string) => ['calendar', start, end] as const,
  critical: ['critical'] as const,
  criticalFeed: (days: number) => ['critical', days] as const,
  googleCalendar: ['googleCalendar'] as const,
  myTodos: ['myTodos'] as const,
  account: ['account'] as const,
  detail: (id: string) => ['project', id] as const,
  owned: (
    id: string,
    kind: 'slack' | 'meetings' | 'drive' | 'notes' | 'chat' | 'emails' | 'critical' | 'tasks'
  ) => ['project', id, kind] as const,
  summaryMutation: (id: string) => ['generateSummary', id] as const,
  askMutation: (id: string) => ['askAgent', id] as const,
  todoMutation: (id: string) => ['generateTodos', id] as const,
  agentTaskMutation: ['runTaskWithAgent'] as const,
};

export function useProjects() {
  return useQuery({ queryKey: projectKeys.list, queryFn: fetchProjects });
}

/**
 * Saves the user's own project order. The cached project list is reordered at once, so the sidebar and the home
 * strip move without waiting for the server; the list is refetched afterwards either way.
 */
export function useReorderProjects() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (projectIds: string[]) => reorderProjects(projectIds),
    onMutate: async (projectIds: string[]) => {
      await queryClient.cancelQueries({ queryKey: projectKeys.list });
      const previous = queryClient.getQueryData<FetchResult<Project>>(projectKeys.list);
      const position = new Map(projectIds.map((id, index) => [id, index]));
      queryClient.setQueryData<FetchResult<Project>>(projectKeys.list, (current) =>
        current
          ? {
              ...current,
              objs: (current.objs ?? []).map((project) =>
                position.has(project.id) ? { ...project, sidebarOrder: position.get(project.id) } : project
              ),
            }
          : current
      );
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) queryClient.setQueryData(projectKeys.list, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: projectKeys.list }),
  });
}

export function useProject(id: string) {
  return useQuery({ queryKey: projectKeys.detail(id), queryFn: () => fetchProject(id) });
}

export function useSlackChannels(id: string) {
  return useQuery({ queryKey: projectKeys.owned(id, 'slack'), queryFn: () => fetchSlackChannels(id) });
}

export function useMeetingDocs(id: string) {
  return useQuery({ queryKey: projectKeys.owned(id, 'meetings'), queryFn: () => fetchMeetingDocs(id) });
}

export function useDriveLinks(id: string) {
  return useQuery({ queryKey: projectKeys.owned(id, 'drive'), queryFn: () => fetchDriveLinks(id) });
}

export function useNotes(id: string) {
  return useQuery({ queryKey: projectKeys.owned(id, 'notes'), queryFn: () => fetchNotes(id) });
}

export function useChatMessages(id: string) {
  return useQuery({ queryKey: projectKeys.owned(id, 'chat'), queryFn: () => fetchChatMessages(id) });
}

export function useMatchingEmails(id: string) {
  return useQuery({ queryKey: projectKeys.owned(id, 'emails'), queryFn: () => fetchMatchingEmails(id, 50) });
}

/** The signed-in user's account details, refetched each time the account menu opens. */
export function useAccountSummary(enabled = true) {
  return useQuery({ queryKey: projectKeys.account, queryFn: fetchAccountSummary, enabled });
}

/** Changes the signed-in user's name; the account menu shows the new name at once. */
export function useUpdateAccountName() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ firstName, lastName }: { firstName: string; lastName: string }) =>
      updateAccountName(firstName, lastName),
    onSuccess: (account) => queryClient.setQueryData(projectKeys.account, account),
  });
}

export function useInboxCount() {
  return useQuery({ queryKey: projectKeys.inboxCount, queryFn: countInboxEmails });
}

/** Refreshes everything shown for one project, plus the home page data that depends on it. */
export function useRefreshProject(id: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: projectKeys.detail(id) }),
      queryClient.invalidateQueries({ queryKey: projectKeys.list }),
      queryClient.invalidateQueries({ queryKey: projectKeys.calendar }),
      queryClient.invalidateQueries({ queryKey: projectKeys.critical }),
    ]);
  }, [id, queryClient]);
}

/** Refreshes the home page's calendar, critical feed, and project list. */
export function useRefreshHome() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: projectKeys.calendar }),
      queryClient.invalidateQueries({ queryKey: projectKeys.critical }),
      queryClient.invalidateQueries({ queryKey: projectKeys.list }),
      queryClient.invalidateQueries({ queryKey: projectKeys.googleCalendar }),
      queryClient.invalidateQueries({ queryKey: ['project'] }),
    ]);
  }, [queryClient]);
}

export function useCalendar(start: string, end: string) {
  return useQuery({ queryKey: projectKeys.calendarRange(start, end), queryFn: () => fetchCalendar(start, end) });
}

export function useTasks(projectId: string) {
  return useQuery({ queryKey: projectKeys.owned(projectId, 'tasks'), queryFn: () => fetchTasks(projectId) });
}

export function useMyTodos() {
  return useQuery({ queryKey: projectKeys.myTodos, queryFn: fetchMyTodos });
}

/** Refreshes one project's board and the home page's "My to-dos" panel. */
export function useRefreshTasks(projectId?: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: projectId ? projectKeys.owned(projectId, 'tasks') : ['project'] }),
      queryClient.invalidateQueries({ queryKey: projectKeys.myTodos }),
    ]);
  }, [projectId, queryClient]);
}

/** Adds AI to-do suggestions for a project. */
export function useGenerateTodos(projectId: string) {
  const refreshTasks = useRefreshTasks(projectId);
  return useMutation({
    mutationKey: projectKeys.todoMutation(projectId),
    mutationFn: () => generateTodos(projectId),
    onSettled: refreshTasks,
  });
}

/** Sends a task to its project's agent; refreshes the boards when the agent is done. */
export function useRunTaskWithAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: projectKeys.agentTaskMutation,
    mutationFn: (taskId: string) => runTaskWithAgent(taskId),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['project'] }),
        queryClient.invalidateQueries({ queryKey: projectKeys.myTodos }),
      ]),
  });
}

export function useCriticalItems(days: number) {
  return useQuery({ queryKey: projectKeys.criticalFeed(days), queryFn: () => fetchCriticalItems(days) });
}

export function useGoogleCalendarStatus() {
  return useQuery({ queryKey: projectKeys.googleCalendar, queryFn: fetchGoogleCalendarStatus });
}

/** What a "mark critical" button refers to. */
export interface CriticalTarget {
  sourceKind: CriticalSourceKind;
  sourceId: string;
  title: string;
  detail?: string | null;
  sourceDate?: string | null;
}

/** Which of a project's items are marked critical, and a toggle to mark or unmark one. */
export function useCriticalMarks(projectId: string) {
  const queryClient = useQueryClient();
  const marks = useQuery({
    queryKey: projectKeys.owned(projectId, 'critical'),
    queryFn: () => fetchCriticalMessages(projectId),
  });
  const marked = new Set(
    (marks.data ?? []).filter((message) => message.state !== 'Dismissed').map((message) => message.id)
  );
  const toggle = useMutation({
    mutationFn: async (target: CriticalTarget) => {
      const id = criticalMessageId(projectId, target.sourceKind, target.sourceId);
      if (marked.has(id)) {
        await removeRecord(C3_TYPES.criticalMessage, id);
      } else {
        await saveCriticalMessage({
          id,
          project: { id: projectId },
          sourceKind: target.sourceKind,
          sourceId: target.sourceId,
          name: target.title.slice(0, 500),
          detail: target.detail ? target.detail.slice(0, 1000) : null,
          sourceDate: target.sourceDate ?? null,
          state: 'Open',
        });
      }
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: projectKeys.owned(projectId, 'critical') }),
        queryClient.invalidateQueries({ queryKey: projectKeys.critical }),
      ]),
  });
  return {
    isMarked: (sourceKind: CriticalSourceKind, sourceId: string) =>
      marked.has(criticalMessageId(projectId, sourceKind, sourceId)),
    toggle,
  };
}

/**
 * Regenerates the AI summary. The result is written into the cached project from the mutation itself, so it lands
 * even if the page that started it has re-mounted.
 */
export function useGenerateSummary(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: projectKeys.summaryMutation(id),
    mutationFn: () => generateSummary(id),
    onSuccess: (updated: Project) => {
      queryClient.setQueryData<Project | null>(projectKeys.detail(id), (previous) =>
        previous
          ? { ...previous, aiSummary: updated.aiSummary, aiSummaryGeneratedAt: updated.aiSummaryGeneratedAt }
          : previous
      );
      queryClient.invalidateQueries({ queryKey: projectKeys.list });
    },
  });
}
