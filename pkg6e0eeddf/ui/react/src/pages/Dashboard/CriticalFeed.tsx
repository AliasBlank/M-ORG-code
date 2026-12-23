/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import {
  Bot,
  CircleAlert,
  CircleCheck,
  FileText,
  Flag,
  LucideIcon,
  Mail,
  Pin,
  PinOff,
  Plus,
  StickyNote,
  X,
} from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { InputFrame } from '@/components/ui/input-frame';
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalFooterActions,
  ModalHeader,
  ModalSubtitle,
  ModalTitle,
} from '@/components/ui/modal';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ProjectColorDot } from '@/components/project/ProjectColor';
import { EmptyBlock, LoadingBlock } from '@/components/project/ProjectDisplay';
import { GroupLabel, SectionHeader } from '@/components/project/SectionHeader';
import { useStoredState } from '@/hooks/useStoredState';
import type { CriticalItem, CriticalSourceKind, CriticalState, Project } from '@/Interfaces';
import { daysUntil, dueLabel } from '@/lib/calendarDates';
import { C3_TYPES, createRecord, removeRecord, saveCriticalMessage } from '@/lib/projectApi';
import { projectColor } from '@/lib/projectColors';
import { errorMessage, formatRelative } from '@/lib/projectFormat';
import { cn } from '@/lib/utils';
import { useCriticalItems, useRefreshHome } from '@/pages/Project/projectQueries';

const KIND_ICON: Record<CriticalSourceKind, LucideIcon> = {
  Deadline: CircleAlert,
  'Project target': CircleAlert,
  Email: Mail,
  'Meeting doc': FileText,
  Note: StickyNote,
  'Agent answer': Bot,
  Custom: Flag,
};

/** The project tab where each kind of item lives. */
const KIND_TAB: Partial<Record<CriticalSourceKind, string>> = {
  Email: 'emails',
  'Meeting doc': 'meetings',
  Note: 'notes',
  'Agent answer': 'agent',
};

const WINDOWS = [7, 14, 30];

function isDeadline(item: CriticalItem): boolean {
  return item.sourceKind === 'Deadline' || item.sourceKind === 'Project target';
}

function FeedItem({
  item,
  busy,
  onState,
  onResolve,
  onOpen,
}: {
  item: CriticalItem;
  busy: boolean;
  onState: (item: CriticalItem, state: CriticalState) => void;
  onResolve: (item: CriticalItem) => void;
  onOpen: (item: CriticalItem) => void;
}) {
  const Icon = KIND_ICON[item.sourceKind] ?? Flag;
  const deadline = isDeadline(item);
  const pinned = item.state === 'Pinned';
  const days = item.occursAt ? daysUntil(item.occursAt) : null;
  const urgent = deadline && days != null && days <= 2;
  return (
    <li className="group flex gap-3 py-3.5 first:pt-0 last:pb-0">
      <span
        className={cn(
          'mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full',
          urgent
            ? 'bg-[var(--c3-style-basic-bg-danger)] text-[var(--c3-style-basic-fg-danger)]'
            : 'bg-[var(--c3-style-basic-bg-secondary)] text-[var(--c3-style-basic-fg-secondary)]',
        )}
      >
        <Icon aria-hidden="true" className="size-3.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <button
          type="button"
          onClick={() => onOpen(item)}
          title="Open in its project"
          className="line-clamp-2 rounded-xs text-left text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)] outline-none hover:underline focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
        >
          {pinned ? (
            <Pin aria-label="Pinned" className="mr-1 inline size-3 text-[var(--c3-style-basic-fg-accent)]" />
          ) : null}
          {item.title}
        </button>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
          <span className="inline-flex min-w-0 items-center gap-1">
            <ProjectColorDot color={projectColor(item.project)} className="size-2" />
            <span className="truncate">{item.project?.name ?? 'Project'}</span>
          </span>
          {item.occursAt ? (
            <span
              className={cn(
                deadline && days != null && days < 0 && 'text-[var(--c3-style-basic-fg-danger)]',
                deadline && days != null && days >= 0 && days <= 2 && 'text-[var(--c3-style-basic-fg-warning)]',
              )}
            >
              {deadline ? dueLabel(item.occursAt) : `${item.sourceKind} · ${formatRelative(item.occursAt)}`}
            </span>
          ) : null}
        </span>
        {item.detail ? (
          <span className="line-clamp-2 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
            {item.detail}
          </span>
        ) : null}
      </div>
      {/* Row actions appear on hover or focus with a mouse, and stay visible on touch screens. */}
      <div className="flex shrink-0 items-start gap-0.5 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
        <Button
          variant="ghost"
          appearance="secondary"
          size="icon-sm"
          disabled={busy}
          aria-label={pinned ? 'Unpin' : 'Pin to top'}
          title={pinned ? 'Unpin' : 'Pin to top'}
          onClick={() => onState(item, pinned ? 'Open' : 'Pinned')}
        >
          {pinned ? <PinOff /> : <Pin />}
        </Button>
        <Button
          variant="ghost"
          appearance="secondary"
          size="icon-sm"
          disabled={busy}
          aria-label={deadline ? 'Dismiss deadline' : 'Remove from critical'}
          title={deadline ? 'Dismiss deadline' : 'Remove from critical'}
          onClick={() => (deadline ? onState(item, 'Dismissed') : onResolve(item))}
        >
          {deadline ? <X /> : <CircleCheck />}
        </Button>
      </div>
    </li>
  );
}

function AddCriticalModal({
  open,
  onOpenChange,
  projects,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: Project[];
  onSaved: () => Promise<void>;
}) {
  const { reportError } = useErrorBoundary();
  const [projectId, setProjectId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setProjectId(projects[0]?.id ?? null);
      setTitle('');
      setDetail('');
      setFailure(null);
    }
    // Reset only when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!projectId || !title.trim()) {
      setFailure('Pick a project and write the message.');
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      await createRecord(C3_TYPES.criticalMessage, {
        project: { id: projectId },
        sourceKind: 'Custom',
        name: title.trim(),
        detail: detail.trim() || undefined,
        sourceDate: new Date().toISOString(),
        state: 'Open',
      });
      await onSaved();
      onOpenChange(false);
    } catch (error) {
      setFailure(errorMessage(error));
      reportError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <ModalContent width={520} footerMode="fixed" className="max-w-[96vw]">
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col" noValidate>
          <ModalHeader>
            <ModalTitle>Add a critical message</ModalTitle>
            <ModalSubtitle>It stays in the Critical list until you remove it.</ModalSubtitle>
          </ModalHeader>
          <ModalBody>
            <div className="flex flex-col gap-4">
              <InputFrame className="w-full" label={<label htmlFor="critical-project">Project</label>}>
                <Combobox
                  id="critical-project"
                  className="w-full"
                  options={projects.map((project) => ({
                    value: project.id,
                    label: project.name || 'Untitled project',
                  }))}
                  value={projectId}
                  disabled={saving}
                  onValueChange={setProjectId}
                />
              </InputFrame>
              <InputFrame
                className="w-full"
                label={<label htmlFor="critical-title">Message</label>}
                required="Required"
              >
                <Input
                  id="critical-title"
                  value={title}
                  disabled={saving}
                  placeholder="Confirm the keynote speaker before Friday"
                  onChange={(event) => setTitle(event.target.value)}
                />
              </InputFrame>
              <InputFrame className="w-full" label={<label htmlFor="critical-detail">Details</label>}>
                <Textarea
                  id="critical-detail"
                  rows={3}
                  value={detail}
                  disabled={saving}
                  onChange={(event) => setDetail(event.target.value)}
                />
              </InputFrame>
              {failure ? (
                <Alert variant="soft" appearance="destructive">
                  <AlertAppearanceIcon appearance="destructive" />
                  <AlertContent>
                    <AlertDescription>{failure}</AlertDescription>
                  </AlertContent>
                </Alert>
              ) : null}
            </div>
          </ModalBody>
          <ModalFooter>
            <ModalFooterActions className="gap-2">
              <Button
                type="button"
                variant="outline"
                appearance="secondary"
                disabled={saving}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Add message
              </Button>
            </ModalFooterActions>
          </ModalFooter>
        </form>
      </ModalContent>
    </Modal>
  );
}

/**
 * The critical feed across all projects: upcoming and overdue deadlines, plus any message marked critical. Items
 * can be pinned to the top, and deadlines dismissed or messages resolved.
 */
export default function CriticalFeed({ projects }: { projects: Project[] }) {
  const navigate = useNavigate();
  const { reportError } = useErrorBoundary();
  const refreshHome = useRefreshHome();
  const [windowDays, setWindowDays] = useStoredState<number>('projectHub.critical.days', 14);
  const [addOpen, setAddOpen] = useState(false);
  const feed = useCriticalItems(windowDays);

  const change = useMutation({
    mutationFn: async ({ item, state }: { item: CriticalItem; state: CriticalState | 'resolve' }) => {
      if (state === 'resolve') {
        if (item.messageId) await removeRecord(C3_TYPES.criticalMessage, item.messageId);
        return;
      }
      if (!item.project) return;
      await saveCriticalMessage({
        id: item.key,
        project: { id: item.project.id },
        sourceKind: item.sourceKind,
        sourceId: item.sourceId ?? null,
        name: item.title,
        detail: item.detail ?? null,
        sourceDate: item.occursAt ?? null,
        state,
      });
    },
    onSettled: refreshHome,
  });

  const items = useMemo(() => feed.data ?? [], [feed.data]);
  const pinned = items.filter((item) => item.state === 'Pinned');
  const deadlines = items.filter((item) => item.state !== 'Pinned' && isDeadline(item));
  const marked = items.filter((item) => item.state !== 'Pinned' && !isDeadline(item));

  const handlers = {
    busy: change.isPending,
    onState: (item: CriticalItem, state: CriticalState) =>
      change.mutate({ item, state }, { onError: (error) => reportError(error) }),
    onResolve: (item: CriticalItem) =>
      change.mutate({ item, state: 'resolve' }, { onError: (error) => reportError(error) }),
    onOpen: (item: CriticalItem) => {
      if (!item.project) return;
      const tab = KIND_TAB[item.sourceKind];
      navigate(`/projects/${encodeURIComponent(item.project.id)}${tab ? `?tab=${tab}` : ''}`);
    },
  };

  const section = (title: string, list: CriticalItem[], empty: string) => (
    <section className="flex flex-col gap-3">
      <GroupLabel count={list.length}>{title}</GroupLabel>
      {list.length === 0 ? (
        <p className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--c3-style-basic-border-border)]">
          {list.map((item) => (
            <FeedItem key={item.key} item={item} {...handlers} />
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <Card className="min-w-0 gap-5 self-start p-4 sm:p-6">
      <SectionHeader
        title="Critical"
        description={`Deadlines in the next ${windowDays} days, and anything you marked critical.`}
        actions={
          <>
            <Tabs value={String(windowDays)} onValueChange={(value) => setWindowDays(Number(value))} size="sm">
              <TabsList aria-label="Show deadlines due within">
                {WINDOWS.map((days) => (
                  <TabsTrigger key={days} value={String(days)} className="px-2">
                    {days} days
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Button
              variant="ghost"
              appearance="secondary"
              size="sm"
              leadingIcon={<Plus />}
              onClick={() => setAddOpen(true)}
              disabled={projects.length === 0}
            >
              Add message
            </Button>
          </>
        }
      />

      {feed.isLoading ? (
        <LoadingBlock label="Gathering critical items…" />
      ) : feed.isError ? (
        <Alert variant="soft" appearance="destructive">
          <AlertAppearanceIcon appearance="destructive" />
          <AlertContent>
            <AlertTitle>The critical feed could not be loaded</AlertTitle>
            <AlertDescription>{errorMessage(feed.error)}</AlertDescription>
          </AlertContent>
        </Alert>
      ) : items.length === 0 ? (
        <EmptyBlock
          icon={CircleCheck}
          title="Nothing critical"
          description={`No deadlines in the next ${windowDays} days and nothing marked critical. Use “Mark critical” on any email, meeting doc, note, or agent answer.`}
        />
      ) : (
        <div className="flex flex-col gap-6">
          {pinned.length > 0 ? section('Pinned', pinned, '') : null}
          {section('Deadlines', deadlines, `No deadlines in the next ${windowDays} days.`)}
          {section('Marked critical', marked, 'Use “Mark critical” on an email, meeting doc, note, or agent answer.')}
        </div>
      )}

      {change.isError ? (
        <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-danger)]">
          {errorMessage(change.error)}
        </span>
      ) : null}

      <AddCriticalModal open={addOpen} onOpenChange={setAddOpen} projects={projects} onSaved={refreshHome} />
    </Card>
  );
}
