/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useState } from 'react';
import { Bot, Check, RotateCcw, Sparkles } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { InputFrame } from '@/components/ui/input-frame';
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalFooterActions,
  ModalFooterTertiary,
  ModalHeader,
  ModalSubtitle,
  ModalTitle,
} from '@/components/ui/modal';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { Markdown } from '@/components/project/ProjectDisplay';
import type { ProjectTask, TaskStatus } from '@/Interfaces';
import { C3_TYPES, createRecord, removeRecord, saveTask } from '@/lib/projectApi';
import { errorMessage, formatDateTime, fromDateInput, toDateInput } from '@/lib/projectFormat';
import { BOARD_COLUMNS, PRIORITY_LABELS } from '@/lib/taskBoard';
import { useRefreshTasks, useRunTaskWithAgent } from './projectQueries';

/** What the modal edits: an existing task, or a new one starting in a column. */
export type TaskDraft = { mode: 'new'; status: TaskStatus } | { mode: 'edit'; task: ProjectTask };

interface FormState {
  title: string;
  details: string;
  status: TaskStatus;
  priority: number;
  dueDate: string;
  blockedReason: string;
  feedback: string;
}

function initialState(draft: TaskDraft): FormState {
  if (draft.mode === 'new') {
    return { title: '', details: '', status: draft.status, priority: 3, dueDate: '', blockedReason: '', feedback: '' };
  }
  const { task } = draft;
  return {
    title: task.name ?? '',
    details: task.details ?? '',
    status: task.status,
    priority: task.priority,
    dueDate: toDateInput(task.dueDate),
    blockedReason: task.blockedReason ?? '',
    feedback: '',
  };
}

interface TaskModalProps {
  projectId: string;
  draft: TaskDraft | null;
  onClose: () => void;
}

/** Adds or edits a to-do, and reviews what the agent produced for it. */
export default function TaskModal({ projectId, draft, onClose }: TaskModalProps) {
  const { reportError } = useErrorBoundary();
  const refreshTasks = useRefreshTasks(projectId);
  const runAgent = useRunTaskWithAgent();
  const [form, setForm] = useState<FormState | null>(draft ? initialState(draft) : null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (draft) {
      setForm(initialState(draft));
      setFailure(null);
      setCopied(false);
    }
  }, [draft]);

  const task = draft?.mode === 'edit' ? draft.task : null;
  const update = (patch: Partial<FormState>) => setForm((previous) => (previous ? { ...previous, ...patch } : previous));

  const write = async (status: TaskStatus, extra: Partial<ProjectTask> = {}) => {
    if (!form) return;
    if (!form.title.trim()) {
      setFailure('Give the to-do a title.');
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      const fields = {
        name: form.title.trim(),
        details: form.details.trim() || null,
        status,
        priority: form.priority,
        dueDate: fromDateInput(form.dueDate),
        blockedReason: status === 'Blocked' ? form.blockedReason.trim() || null : null,
        completedAt: status === 'Completed' ? (task?.completedAt ?? new Date().toISOString()) : null,
        reviewFeedback: task?.reviewFeedback ?? null,
        ...extra,
      };
      if (task) {
        await saveTask({ id: task.id, ...fields });
      } else {
        await createRecord(C3_TYPES.task, { project: { id: projectId }, origin: 'User', ...fields });
      }
      await refreshTasks();
      onClose();
      return true;
    } catch (error) {
      setFailure(errorMessage(error));
      reportError(error);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const sendBack = async () => {
    if (!task || !form) return;
    const saved = await write('To do (agent)', { reviewFeedback: form.feedback.trim() || null });
    if (saved) runAgent.mutate(task.id, { onError: (error) => reportError(error) });
  };

  const remove = async () => {
    if (!task) return;
    setSaving(true);
    try {
      // AI tasks are dismissed rather than deleted so the AI does not suggest them again.
      if (task.origin === 'AI') await saveTask({ id: task.id, status: 'Dismissed' }, ['status']);
      else await removeRecord(C3_TYPES.task, task.id);
      await refreshTasks();
      onClose();
    } catch (error) {
      setFailure(errorMessage(error));
      reportError(error);
    } finally {
      setSaving(false);
    }
  };

  const reviewing = task?.status === 'Ready for review';

  return (
    <Modal open={draft != null} onOpenChange={(open) => !open && !saving && onClose()}>
      <ModalContent width={reviewing || task?.agentOutput ? 760 : 600} footerMode="fixed" className="max-h-[92vh] max-w-[96vw]">
        {form ? (
          <form
            className="flex min-h-0 flex-1 flex-col"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              write(form.status);
            }}
          >
            <ModalHeader>
              <ModalTitle>{task ? (reviewing ? 'Review the agent’s work' : 'Edit to-do') : 'Add a to-do'}</ModalTitle>
              <ModalSubtitle>
                {task?.origin === 'AI' ? (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <Badge variant="soft" appearance="accent" size="sm" leadingIcon={<Sparkles />}>
                      AI
                    </Badge>
                    {task.sourceLabel ? `From ${task.sourceLabel}` : 'Suggested from the project’s information'}
                  </span>
                ) : (
                  'Pick its column and a priority from 1 (most urgent) to 5.'
                )}
              </ModalSubtitle>
            </ModalHeader>
            <ModalBody className="min-h-0 overflow-y-auto">
              <div className="flex flex-col gap-4">
                {task?.agentOutput ? (
                  <section className="flex flex-col gap-2 rounded-sm border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-secondary)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
                        <Bot aria-hidden="true" className="size-4" />
                        Agent’s work {task.agentRanAt ? `· ${formatDateTime(task.agentRanAt)}` : ''}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        appearance="secondary"
                        size="sm"
                        leadingIcon={copied ? <Check /> : undefined}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(task.agentOutput ?? '');
                            setCopied(true);
                          } catch (error) {
                            reportError(error);
                          }
                        }}
                      >
                        {copied ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                    <div className="max-h-80 overflow-y-auto rounded-xs bg-[var(--c3-style-basic-bg-primary)] p-3">
                      <Markdown>{task.agentOutput}</Markdown>
                    </div>
                  </section>
                ) : null}
                {reviewing ? (
                  <InputFrame className="w-full" label={<label htmlFor="task-feedback">Changes for the agent (optional)</label>}>
                    <Textarea
                      id="task-feedback"
                      rows={2}
                      value={form.feedback}
                      disabled={saving}
                      placeholder="e.g. Make it shorter and add the Dec 15 QA date"
                      onChange={(event) => update({ feedback: event.target.value })}
                    />
                  </InputFrame>
                ) : null}
                <InputFrame className="w-full" label={<label htmlFor="task-title">Title</label>} required="Required">
                  <Input
                    id="task-title"
                    value={form.title}
                    disabled={saving}
                    placeholder="Draft the launch announcement"
                    onChange={(event) => update({ title: event.target.value })}
                  />
                </InputFrame>
                <InputFrame className="w-full" label={<label htmlFor="task-details">Details</label>}>
                  <Textarea
                    id="task-details"
                    rows={3}
                    value={form.details}
                    disabled={saving}
                    placeholder="What exactly needs to happen? The agent follows this when it does the to-do."
                    onChange={(event) => update({ details: event.target.value })}
                  />
                </InputFrame>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <InputFrame className="w-full" label={<label htmlFor="task-column">Column</label>}>
                    <Combobox
                      id="task-column"
                      className="w-full"
                      options={BOARD_COLUMNS.map((column) => ({ value: column.status, label: column.label }))}
                      value={form.status}
                      disabled={saving}
                      onValueChange={(value) => value && update({ status: value as TaskStatus })}
                    />
                  </InputFrame>
                  <InputFrame className="w-full" label={<label htmlFor="task-due">Due date</label>}>
                    <Input
                      id="task-due"
                      type="date"
                      value={form.dueDate}
                      disabled={saving}
                      onChange={(event) => update({ dueDate: event.target.value })}
                    />
                  </InputFrame>
                </div>
                <InputFrame
                  className="w-full"
                  label="Priority"
                  helperText={`${form.priority} · ${PRIORITY_LABELS[form.priority]} (1 is the most urgent)`}
                >
                  <Tabs value={String(form.priority)} onValueChange={(value) => update({ priority: Number(value) })}>
                    <TabsList aria-label="Priority">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <TabsTrigger key={value} value={String(value)} disabled={saving} className="min-w-10 px-3">
                          {value}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                </InputFrame>
                {form.status === 'Blocked' ? (
                  <InputFrame className="w-full" label={<label htmlFor="task-blocked">What is it waiting on?</label>}>
                    <Textarea
                      id="task-blocked"
                      rows={2}
                      value={form.blockedReason}
                      disabled={saving}
                      onChange={(event) => update({ blockedReason: event.target.value })}
                    />
                  </InputFrame>
                ) : null}
                {failure ? (
                  <Alert variant="soft" appearance="destructive">
                    <AlertAppearanceIcon appearance="destructive" />
                    <AlertContent>
                      <AlertTitle>The to-do could not be saved</AlertTitle>
                      <AlertDescription>{failure}</AlertDescription>
                    </AlertContent>
                  </Alert>
                ) : null}
              </div>
            </ModalBody>
            <ModalFooter>
              {task ? (
                <ModalFooterTertiary>
                  <Button type="button" variant="ghost" appearance="danger" disabled={saving} onClick={remove}>
                    {task.origin === 'AI' ? 'Dismiss to-do' : 'Delete to-do'}
                  </Button>
                </ModalFooterTertiary>
              ) : null}
              <ModalFooterActions className="gap-2">
                <Button type="button" variant="outline" appearance="secondary" disabled={saving} onClick={onClose}>
                  Cancel
                </Button>
                {reviewing ? (
                  <>
                    <Button type="button" variant="outline" appearance="accent" leadingIcon={<RotateCcw />} disabled={saving} onClick={sendBack}>
                      Send back to agent
                    </Button>
                    <Button type="button" leadingIcon={<Check />} loading={saving} onClick={() => write('Completed')}>
                      Approve and mark complete
                    </Button>
                  </>
                ) : (
                  <Button type="submit" loading={saving}>
                    {task ? 'Save changes' : 'Add to-do'}
                  </Button>
                )}
              </ModalFooterActions>
            </ModalFooter>
          </form>
        ) : null}
      </ModalContent>
    </Modal>
  );
}
