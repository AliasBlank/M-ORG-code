/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useMemo, useState } from 'react';
import { useIsMutating, useMutationState, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, CircleX, Play, Plus, RotateCcw, Sparkles, UserRound, X } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { LoadingBlock } from '@/components/project/ProjectDisplay';
import { SectionHeader } from '@/components/project/SectionHeader';
import { PriorityBadge, TaskDue } from '@/components/project/TaskBadges';
import { useStoredState } from '@/hooks/useStoredState';
import type { Project, ProjectTask, TaskStatus } from '@/Interfaces';
import { saveTask } from '@/lib/projectApi';
import { errorMessage, formatRelative } from '@/lib/projectFormat';
import { BOARD_COLUMNS, moveFields, sortTasks, statusLabel, TASK_SORTS, TaskSort } from '@/lib/taskBoard';
import { cn } from '@/lib/utils';
import {
  projectKeys,
  useGenerateTodos,
  useRefreshTasks,
  useRunTaskWithAgent,
  useTasks,
} from './projectQueries';
import TaskModal, { TaskDraft } from './TaskModal';

/** Accent stripe per column, from the semantic status tokens. */
const COLUMN_ACCENT: Record<string, string> = {
  'To do (user)': 'border-t-[var(--c3-style-basic-border-accent)]',
  'In progress (user)': 'border-t-[var(--c3-style-basic-border-info)]',
  'To do (agent)': 'border-t-[var(--c3-style-basic-border-accent)]',
  'Ready for review': 'border-t-[var(--c3-style-basic-border-warning)]',
  Blocked: 'border-t-[var(--c3-style-basic-border-danger)]',
  Completed: 'border-t-[var(--c3-style-basic-border-success)]',
};

interface CardProps {
  task: ProjectTask;
  agentRunning: boolean;
  onOpen: (task: ProjectTask) => void;
  onMove: (task: ProjectTask, status: TaskStatus) => void;
  onRunAgent: (task: ProjectTask) => void;
}

function TaskCard({ task, agentRunning, onOpen, onMove, onRunAgent }: CardProps) {
  let action: React.ReactNode = null;
  if (agentRunning) {
    action = (
      <span className="inline-flex items-center gap-1.5 text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-accent)]">
        <Bot aria-hidden="true" className="size-3.5 animate-pulse" />
        Agent working…
      </span>
    );
  } else if (task.status === 'To do (user)') {
    action = (
      <Button variant="ghost" appearance="secondary" size="sm" leadingIcon={<Play />} onClick={() => onMove(task, 'In progress (user)')}>
        Start
      </Button>
    );
  } else if (task.status === 'In progress (user)') {
    action = (
      <Button variant="ghost" appearance="success" size="sm" leadingIcon={<Check />} onClick={() => onMove(task, 'Completed')}>
        Mark complete
      </Button>
    );
  } else if (task.status === 'To do (agent)') {
    action = (
      <Button variant="soft" appearance="accent" size="sm" leadingIcon={<Bot />} onClick={() => onRunAgent(task)}>
        Send to agent
      </Button>
    );
  } else if (task.status === 'Ready for review') {
    action = (
      <span className="inline-flex gap-1">
        <Button variant="soft" appearance="accent" size="sm" onClick={() => onOpen(task)}>
          Review
        </Button>
        <Button variant="ghost" appearance="success" size="sm" leadingIcon={<Check />} onClick={() => onMove(task, 'Completed')}>
          Approve
        </Button>
      </span>
    );
  } else if (task.status === 'Blocked') {
    action = task.agentRanAt ? (
      <Button variant="ghost" appearance="accent" size="sm" leadingIcon={<Bot />} onClick={() => onRunAgent(task)}>
        Send back to agent
      </Button>
    ) : (
      <Button variant="ghost" appearance="secondary" size="sm" leadingIcon={<RotateCcw />} onClick={() => onMove(task, 'To do (user)')}>
        Unblock
      </Button>
    );
  } else if (task.status === 'Completed') {
    action = (
      <Button variant="ghost" appearance="secondary" size="sm" leadingIcon={<RotateCcw />} onClick={() => onMove(task, 'To do (user)')}>
        Reopen
      </Button>
    );
  }

  return (
    <li
      draggable={!agentRunning}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', task.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      className={cn(
        'flex flex-col gap-2 rounded-sm border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] p-3 shadow-xs',
        !agentRunning && 'cursor-grab active:cursor-grabbing'
      )}
    >
      <div className="flex items-start gap-2">
        <PriorityBadge priority={task.priority} />
        <button
          type="button"
          onClick={() => onOpen(task)}
          className={cn(
            'min-w-0 flex-1 rounded-xs text-left text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)] outline-none hover:underline focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]',
            task.status === 'Completed' && 'text-[var(--c3-style-basic-fg-secondary)] line-through'
          )}
        >
          {task.name || 'Untitled to-do'}
        </button>
      </div>
      {task.details ? (
        <p className="line-clamp-2 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">{task.details}</p>
      ) : null}
      {task.status === 'Blocked' && task.blockedReason ? (
        <p className="line-clamp-2 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-danger)]">{task.blockedReason}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <TaskDue task={task} />
        {task.origin === 'AI' ? (
          <Badge variant="soft" appearance="accent" size="sm" leadingIcon={<Sparkles />} title={task.sourceLabel ?? undefined}>
            AI
          </Badge>
        ) : null}
        {task.agentRanAt && task.status !== 'Blocked' ? (
          <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
            Agent {formatRelative(task.agentRanAt)}
          </span>
        ) : null}
      </div>
      {action ? <div className="-mx-1 flex">{action}</div> : null}
    </li>
  );
}

function Suggestions({
  tasks,
  onAccept,
  onDismiss,
}: {
  tasks: ProjectTask[];
  onAccept: (tasks: ProjectTask[]) => void;
  onDismiss: (tasks: ProjectTask[]) => void;
}) {
  if (tasks.length === 0) return null;
  return (
    <Card className="gap-4 border-l-4 border-l-[var(--c3-style-basic-border-accent)] p-4 sm:p-5">
      <SectionHeader
        level="h3"
        icon={Sparkles}
        title={`AI suggestions (${tasks.length})`}
        description="Accept a suggestion to put it on the board, or dismiss it so it isn’t suggested again."
        actions={
          <>
            <Button variant="ghost" appearance="secondary" size="sm" onClick={() => onDismiss(tasks)}>
              Dismiss all
            </Button>
            <Button variant="outline" appearance="secondary" size="sm" leadingIcon={<Check />} onClick={() => onAccept(tasks)}>
              Accept all
            </Button>
          </>
        }
      />
      <ul className="flex flex-col divide-y divide-[var(--c3-style-basic-border-border)]">
        {tasks.map((task) => {
          const forAgent = task.suggestedStatus === 'To do (agent)';
          return (
            <li key={task.id} className="flex flex-wrap items-start gap-3 py-3.5 first:pt-0 last:pb-0">
              <PriorityBadge priority={task.priority} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">{task.name}</span>
                {task.details ? (
                  <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">{task.details}</span>
                ) : null}
                <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <Badge
                    variant="outline"
                    appearance={forAgent ? 'accent' : 'secondary'}
                    size="sm"
                    leadingIcon={forAgent ? <Bot /> : <UserRound />}
                    title="The column it goes to when you accept it"
                  >
                    {statusLabel(forAgent ? 'To do (agent)' : 'To do (user)')}
                  </Badge>
                  <TaskDue task={task} />
                  {task.sourceLabel ? (
                    <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">From {task.sourceLabel}</span>
                  ) : null}
                </span>
              </div>
              <span className="inline-flex shrink-0 gap-1">
                <Button variant="ghost" appearance="secondary" size="icon-sm" aria-label={`Dismiss ${task.name}`} title="Dismiss" onClick={() => onDismiss([task])}>
                  <X />
                </Button>
                <Button variant="soft" appearance="accent" size="sm" leadingIcon={<Check />} onClick={() => onAccept([task])}>
                  Accept
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The project's to-do board: AI suggestions, then one column per stage, left to right. */
export default function TodosTab({ project }: { project: Project }) {
  const projectId = project.id;
  const queryClient = useQueryClient();
  const { reportError } = useErrorBoundary();
  const tasksQuery = useTasks(projectId);
  const refreshTasks = useRefreshTasks(projectId);
  const generate = useGenerateTodos(projectId);
  const generating = useIsMutating({ mutationKey: projectKeys.todoMutation(projectId) }) > 0;
  const runAgent = useRunTaskWithAgent();
  const running = useMutationState({
    filters: { mutationKey: projectKeys.agentTaskMutation, status: 'pending' },
    select: (mutation) => mutation.state.variables as string,
  });
  const [sort, setSort] = useStoredState<TaskSort>('projectHub.tasks.sort', 'priority');
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [dropTarget, setDropTarget] = useState<TaskStatus | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const tasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const suggestions = useMemo(() => sortTasks(tasks.filter((task) => task.status === 'Suggested'), 'priority'), [tasks]);
  const columns = useMemo(
    () =>
      BOARD_COLUMNS.map((column) => ({
        ...column,
        tasks: sortTasks(
          tasks.filter((task) => task.status === column.status),
          sort
        ),
      })),
    [tasks, sort]
  );

  const tasksKey = projectKeys.owned(projectId, 'tasks');

  /** Writes status changes, showing them right away and refreshing afterwards. */
  const apply = async (changes: (Partial<ProjectTask> & { id: string })[], fields: string[]) => {
    setFailure(null);
    queryClient.setQueryData<ProjectTask[]>(tasksKey, (previous) =>
      (previous ?? [])
        .map((task) => {
          const change = changes.find((entry) => entry.id === task.id);
          return change ? { ...task, ...change } : task;
        })
        .filter((task) => task.status !== 'Dismissed')
    );
    try {
      await Promise.all(changes.map((change) => saveTask(change, fields)));
    } catch (error) {
      setFailure(errorMessage(error));
      reportError(error);
    } finally {
      await refreshTasks();
    }
  };

  const move = (task: ProjectTask, status: TaskStatus) => {
    if (task.status !== status) apply([moveFields(task, status)], ['status', 'completedAt', 'blockedReason']);
  };

  const runWithAgent = (task: ProjectTask) => {
    setFailure(null);
    runAgent.mutate(task.id, {
      onError: (error) => {
        setFailure(errorMessage(error));
        reportError(error);
      },
    });
  };

  const accept = (list: ProjectTask[]) =>
    apply(
      list.map((task) => ({ id: task.id, status: task.suggestedStatus ?? 'To do (user)' })),
      ['status']
    );
  const dismiss = (list: ProjectTask[]) =>
    apply(
      list.map((task) => ({ id: task.id, status: 'Dismissed' as TaskStatus })),
      ['status']
    );

  const runGenerate = () => {
    setNotice(null);
    setFailure(null);
    generate.mutate(undefined, {
      onSuccess: (result) =>
        setNotice(
          result.suggested
            ? `Added ${result.suggested} suggestion${result.suggested === 1 ? '' : 's'}. Accept the ones you want on the board.`
            : 'No new to-dos found in the project’s information.'
        ),
      onError: (error) => {
        setFailure(errorMessage(error));
        reportError(error);
      },
    });
  };

  if (tasksQuery.isLoading) return <LoadingBlock label="Loading to-dos…" />;
  if (tasksQuery.isError) {
    return (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>To-dos could not be loaded</AlertTitle>
          <AlertDescription>{errorMessage(tasksQuery.error)}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <SectionHeader
        title="To-dos"
        description="The AI suggests to-dos a few minutes after new emails, meeting docs, notes, links, or events arrive. Drag cards between columns."
        actions={
          <>
            <Tabs value={sort} onValueChange={(value) => setSort(value as TaskSort)} size="sm">
              <TabsList aria-label="Sort to-dos by">
                {TASK_SORTS.map((option) => (
                  <TabsTrigger key={option.value} value={option.value} className="px-2">
                    {option.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Button variant="outline" appearance="secondary" size="sm" leadingIcon={<Sparkles />} loading={generating} onClick={runGenerate}>
              {generating ? 'Reading the project…' : 'Suggest to-dos'}
            </Button>
            <Button leadingIcon={<Plus />} onClick={() => setDraft({ mode: 'new', status: 'To do (user)' })}>
              Add to-do
            </Button>
          </>
        }
      />

      {notice ? (
        <Alert variant="soft" appearance="success">
          <AlertAppearanceIcon appearance="success" />
          <AlertContent>
            <AlertDescription>{notice}</AlertDescription>
          </AlertContent>
        </Alert>
      ) : null}
      {failure ? (
        <Alert variant="soft" appearance="destructive">
          <AlertAppearanceIcon appearance="destructive" />
          <AlertContent>
            <AlertTitle>That didn’t work</AlertTitle>
            <AlertDescription>{failure}</AlertDescription>
          </AlertContent>
        </Alert>
      ) : null}

      <Suggestions tasks={suggestions} onAccept={accept} onDismiss={dismiss} />

      <div className="-mx-4 min-w-0 snap-x snap-mandatory overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
        <div className="flex gap-4">
          {columns.map((column) => (
            <section
              key={column.status}
              aria-label={column.label}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (dropTarget !== column.status) setDropTarget(column.status);
              }}
              onDragLeave={() => setDropTarget((current) => (current === column.status ? null : current))}
              onDrop={(event) => {
                event.preventDefault();
                setDropTarget(null);
                const task = tasks.find((candidate) => candidate.id === event.dataTransfer.getData('text/plain'));
                if (task) move(task, column.status);
              }}
              className={cn(
                'flex min-h-96 w-[min(82vw,288px)] shrink-0 snap-start flex-col gap-3 rounded-sm border border-t-[3px] border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-secondary)] p-3 transition-colors',
                COLUMN_ACCENT[column.status],
                dropTarget === column.status && 'bg-[var(--c3-style-basic-bg-selected)]'
              )}
            >
              <div className="flex items-start justify-between gap-2 px-1 pt-1">
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-c3-bold-heading-h5 text-[var(--c3-style-basic-fg-primary)]">
                    {column.label} <span className="font-normal text-[var(--c3-style-basic-fg-secondary)]">{column.tasks.length}</span>
                  </span>
                  <span className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">{column.hint}</span>
                </div>
                {column.status !== 'Completed' && column.status !== 'Ready for review' ? (
                  <Button
                    variant="ghost"
                    appearance="secondary"
                    size="icon-sm"
                    aria-label={`Add a to-do to ${column.label}`}
                    title={`Add to ${column.label}`}
                    onClick={() => setDraft({ mode: 'new', status: column.status })}
                  >
                    <Plus />
                  </Button>
                ) : null}
              </div>
              {column.tasks.length === 0 ? (
                <p className="flex flex-1 items-center justify-center rounded-xs border border-dashed border-[var(--c3-style-basic-border-border)] p-4 text-center text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                  {column.status === 'To do (agent)'
                    ? 'Drop to-dos here that the agent can draft, summarize, or plan.'
                    : 'Drop a to-do here'}
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {column.tasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      agentRunning={running.includes(task.id)}
                      onOpen={(selected) => setDraft({ mode: 'edit', task: selected })}
                      onMove={move}
                      onRunAgent={runWithAgent}
                    />
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </div>

      {tasks.length === 0 ? (
        <span className="inline-flex items-center gap-1.5 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
          <CircleX aria-hidden="true" className="size-3.5" />
          No to-dos yet. Use Suggest to-dos to have the AI read the project, or add one yourself.
        </span>
      ) : null}

      <TaskModal projectId={projectId} draft={draft} onClose={() => setDraft(null)} />
    </div>
  );
}
