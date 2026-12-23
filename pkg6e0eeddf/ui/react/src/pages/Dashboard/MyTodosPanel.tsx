/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ListTodo } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ProjectColorDot } from '@/components/project/ProjectColor';
import { EmptyBlock, LoadingBlock } from '@/components/project/ProjectDisplay';
import { GroupLabel, SectionHeader } from '@/components/project/SectionHeader';
import { PriorityBadge, TaskDue } from '@/components/project/TaskBadges';
import type { ProjectTask, TaskStatus } from '@/Interfaces';
import { saveTask } from '@/lib/projectApi';
import { projectColor } from '@/lib/projectColors';
import { errorMessage } from '@/lib/projectFormat';
import { moveFields, sortTasks } from '@/lib/taskBoard';
import { projectKeys, useMyTodos } from '@/pages/Project/projectQueries';

const GROUPS: { status: TaskStatus; label: string }[] = [
  { status: 'Ready for review', label: 'Ready for review' },
  { status: 'In progress (user)', label: 'In progress' },
  { status: 'To do (user)', label: 'Not started' },
  { status: 'Blocked', label: 'Blocked' },
];

/** Most tasks shown per group before "and N more". */
const GROUP_LIMIT = 6;

/** The user's open to-dos across every project, grouped by stage and sorted by priority. */
export default function MyTodosPanel() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { reportError } = useErrorBoundary();
  const todos = useMyTodos();
  const groups = useMemo(
    () =>
      GROUPS.map((group) => ({
        ...group,
        tasks: sortTasks(
          (todos.data ?? []).filter((task) => task.status === group.status),
          'priority',
        ),
      })).filter((group) => group.tasks.length > 0),
    [todos.data],
  );

  const open = (task: ProjectTask) =>
    task.project && navigate(`/projects/${encodeURIComponent(task.project.id)}?tab=todos`);

  const complete = async (task: ProjectTask) => {
    try {
      await saveTask(moveFields(task, 'Completed'), ['status', 'completedAt', 'blockedReason']);
    } catch (error) {
      reportError(error);
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: projectKeys.myTodos }),
        queryClient.invalidateQueries({ queryKey: ['project'] }),
      ]);
    }
  };

  return (
    <Card className="min-w-0 gap-5 self-start p-4 sm:p-6">
      <SectionHeader title="My to-dos" description="Your open to-dos across all projects, most urgent first." />
      {todos.isLoading ? (
        <LoadingBlock label="Loading to-dos…" />
      ) : todos.isError ? (
        <Alert variant="soft" appearance="destructive">
          <AlertAppearanceIcon appearance="destructive" />
          <AlertContent>
            <AlertTitle>To-dos could not be loaded</AlertTitle>
            <AlertDescription>{errorMessage(todos.error)}</AlertDescription>
          </AlertContent>
        </Alert>
      ) : groups.length === 0 ? (
        <EmptyBlock
          icon={ListTodo}
          title="All caught up"
          description="Nothing is waiting on you. Open a project to add or accept to-dos."
        />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <section key={group.status} className="flex flex-col gap-3">
              <GroupLabel count={group.tasks.length}>{group.label}</GroupLabel>
              <ul className="flex flex-col divide-y divide-[var(--c3-style-basic-border-border)]">
                {group.tasks.slice(0, GROUP_LIMIT).map((task) => (
                  <li key={task.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <PriorityBadge priority={task.priority} />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => open(task)}
                        className="truncate rounded-xs text-left text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)] outline-none hover:underline focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
                      >
                        {task.name || 'Untitled to-do'}
                      </button>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <ProjectColorDot color={projectColor(task.project)} className="size-2" />
                          <span className="truncate">{task.project?.name ?? 'Project'}</span>
                        </span>
                        <TaskDue task={task} />
                      </span>
                    </div>
                    {group.status === 'Ready for review' ? (
                      <Button variant="soft" appearance="accent" size="sm" onClick={() => open(task)}>
                        Review
                      </Button>
                    ) : group.status !== 'Blocked' ? (
                      <Button
                        variant="ghost"
                        appearance="success"
                        size="icon-sm"
                        aria-label={`Complete ${task.name}`}
                        title="Mark complete"
                        onClick={() => complete(task)}
                      >
                        <Check />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {group.tasks.length > GROUP_LIMIT ? (
                <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                  and {group.tasks.length - GROUP_LIMIT} more
                </span>
              ) : null}
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}
