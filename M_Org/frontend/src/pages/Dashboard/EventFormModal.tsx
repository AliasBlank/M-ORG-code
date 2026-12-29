/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useState } from 'react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import type { CalendarItem, EventKind, Project } from '@/Interfaces';
import { fromFormDates, toFormDates } from '@/lib/calendarDates';
import { EVENT_KIND_LIST } from '@/lib/eventKinds';
import { C3_TYPES, createRecord, removeRecord, updateRecord } from '@/lib/projectApi';
import { blankToNull, errorMessage } from '@/lib/projectFormat';

/** What the event form starts from: an existing event item, or defaults for a new one. */
export type EventDraft = { mode: 'new'; date: string; projectId?: string } | { mode: 'edit'; item: CalendarItem };

interface FormState {
  title: string;
  projectId: string | null;
  kind: EventKind;
  allDay: boolean;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  location: string;
  description: string;
}

function initialState(draft: EventDraft): FormState {
  if (draft.mode === 'new') {
    return {
      title: '',
      projectId: draft.projectId ?? null,
      kind: 'Meeting',
      allDay: false,
      date: draft.date,
      endDate: draft.date,
      startTime: '10:00',
      endTime: '11:00',
      location: '',
      description: '',
    };
  }
  const { item } = draft;
  const dates = toFormDates(item);
  return {
    title: item.title,
    projectId: item.project?.id ?? null,
    kind: item.eventKind,
    allDay: !!item.allDay,
    date: dates.date,
    endDate: dates.endDate,
    startTime: dates.startTime || '10:00',
    endTime: dates.endTime,
    location: item.location ?? '',
    description: item.description ?? '',
  };
}

interface EventFormModalProps {
  draft: EventDraft | null;
  projects: Project[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

/**
 * Adds or edits a calendar event with its project and label. Events imported from Google Calendar keep their
 * title, time, and details from Google; only their project and label can be changed here.
 */
export default function EventFormModal({ draft, projects, onClose, onSaved }: EventFormModalProps) {
  const { reportError } = useErrorBoundary();
  const [form, setForm] = useState<FormState | null>(draft ? initialState(draft) : null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (draft) {
      setForm(initialState(draft));
      setTitleError(null);
      setFailure(null);
    }
  }, [draft]);

  const isEdit = draft?.mode === 'edit';
  const fromGoogle = draft?.mode === 'edit' && draft.item.origin === 'Google Calendar';
  const update = (patch: Partial<FormState>) =>
    setForm((previous) => (previous ? { ...previous, ...patch } : previous));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form || !draft) return;
    if (!form.title.trim()) {
      setTitleError('Title is required');
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      const project = form.projectId ? { id: form.projectId } : null;
      if (fromGoogle && draft.mode === 'edit' && draft.item.eventId) {
        await updateRecord(C3_TYPES.event, { id: draft.item.eventId, project, eventKind: form.kind }, [
          'project',
          'eventKind',
        ]);
      } else {
        const fields = {
          name: form.title.trim(),
          project,
          eventKind: form.kind,
          allDay: form.allDay,
          ...fromFormDates(form),
          location: blankToNull(form.location),
          description: blankToNull(form.description),
        };
        if (draft.mode === 'edit' && draft.item.eventId) {
          await updateRecord(C3_TYPES.event, { id: draft.item.eventId, ...fields }, Object.keys(fields));
        } else {
          await createRecord(C3_TYPES.event, { ...fields, origin: 'Manual' });
        }
      }
      await onSaved();
      onClose();
    } catch (error) {
      setFailure(errorMessage(error));
      reportError(error);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (draft?.mode !== 'edit' || !draft.item.eventId) return;
    setSaving(true);
    setFailure(null);
    try {
      await removeRecord(C3_TYPES.event, draft.item.eventId);
      await onSaved();
      onClose();
    } catch (error) {
      setFailure(errorMessage(error));
      reportError(error);
    } finally {
      setSaving(false);
    }
  };

  const projectOptions = projects.map((project) => ({ value: project.id, label: project.name || 'Untitled project' }));

  return (
    <Modal open={draft != null} onOpenChange={(open) => !open && !saving && onClose()}>
      <ModalContent width={620} footerMode="fixed" className="max-h-[90vh] max-w-[96vw]">
        {form ? (
          <form onSubmit={save} className="flex min-h-0 flex-1 flex-col" noValidate>
            <ModalHeader>
              <ModalTitle>{isEdit ? 'Edit event' : 'Add an event'}</ModalTitle>
              <ModalSubtitle>
                {fromGoogle
                  ? 'Imported from Google Calendar. Change its project or label here; edit everything else in Google Calendar.'
                  : 'Pick the project and a label so it shows in the right color and filters.'}
              </ModalSubtitle>
            </ModalHeader>
            <ModalBody className="min-h-0 overflow-y-auto">
              <div className="flex flex-col gap-4">
                <InputFrame
                  className="w-full"
                  label={<label htmlFor="event-title">Title</label>}
                  required="Required"
                  helperText={titleError ?? undefined}
                  appearance={titleError ? 'danger' : 'default'}
                >
                  <Input
                    id="event-title"
                    value={form.title}
                    disabled={saving || fromGoogle}
                    appearance={titleError ? 'danger' : 'default'}
                    placeholder="Design review"
                    onChange={(event) => {
                      setTitleError(null);
                      update({ title: event.target.value });
                    }}
                  />
                </InputFrame>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <InputFrame className="w-full" label={<label htmlFor="event-project">Project</label>}>
                    <Combobox
                      id="event-project"
                      className="w-full"
                      options={projectOptions}
                      value={form.projectId}
                      placeholder="No project"
                      disabled={saving}
                      onValueChange={(value) => update({ projectId: value })}
                    />
                  </InputFrame>
                  <InputFrame className="w-full" label="Label">
                    <div className="max-w-full overflow-x-auto">
                      <Tabs value={form.kind} onValueChange={(value) => update({ kind: value as EventKind })}>
                        <TabsList aria-label="Event label">
                          {EVENT_KIND_LIST.map((kind) => (
                            <TabsTrigger key={kind} value={kind} disabled={saving} className="px-2">
                              {kind}
                            </TabsTrigger>
                          ))}
                        </TabsList>
                      </Tabs>
                    </div>
                  </InputFrame>
                </div>
                {!fromGoogle ? (
                  <>
                    <Checkbox
                      checked={form.allDay}
                      disabled={saving}
                      onCheckedChange={(value) => update({ allDay: value === true })}
                      label="All day"
                    />
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      <InputFrame
                        className="w-full"
                        label={<label htmlFor="event-date">{form.allDay ? 'First day' : 'Date'}</label>}
                      >
                        <Input
                          id="event-date"
                          type="date"
                          value={form.date}
                          disabled={saving}
                          onChange={(event) =>
                            update({
                              date: event.target.value,
                              endDate: event.target.value > form.endDate ? event.target.value : form.endDate,
                            })
                          }
                        />
                      </InputFrame>
                      {form.allDay ? (
                        <InputFrame className="w-full" label={<label htmlFor="event-end-date">Last day</label>}>
                          <Input
                            id="event-end-date"
                            type="date"
                            value={form.endDate}
                            min={form.date}
                            disabled={saving}
                            onChange={(event) => update({ endDate: event.target.value })}
                          />
                        </InputFrame>
                      ) : (
                        <>
                          <InputFrame className="w-full" label={<label htmlFor="event-start">Starts</label>}>
                            <Input
                              id="event-start"
                              type="time"
                              value={form.startTime}
                              disabled={saving}
                              onChange={(event) => update({ startTime: event.target.value })}
                            />
                          </InputFrame>
                          <InputFrame className="w-full" label={<label htmlFor="event-end">Ends</label>}>
                            <Input
                              id="event-end"
                              type="time"
                              value={form.endTime}
                              disabled={saving}
                              onChange={(event) => update({ endTime: event.target.value })}
                            />
                          </InputFrame>
                        </>
                      )}
                    </div>
                    <InputFrame className="w-full" label={<label htmlFor="event-location">Location</label>}>
                      <Input
                        id="event-location"
                        value={form.location}
                        disabled={saving}
                        placeholder="Room, address, or video-call link"
                        onChange={(event) => update({ location: event.target.value })}
                      />
                    </InputFrame>
                    <InputFrame className="w-full" label={<label htmlFor="event-description">Details</label>}>
                      <Textarea
                        id="event-description"
                        rows={3}
                        value={form.description}
                        disabled={saving}
                        onChange={(event) => update({ description: event.target.value })}
                      />
                    </InputFrame>
                  </>
                ) : null}
                {form.kind === 'Deadline' ? (
                  <Alert variant="soft" appearance="info">
                    <AlertAppearanceIcon appearance="info" />
                    <AlertContent>
                      <AlertDescription>
                        Deadlines appear in the critical feed as their date approaches.
                      </AlertDescription>
                    </AlertContent>
                  </Alert>
                ) : null}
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
              {isEdit && !fromGoogle ? (
                <ModalFooterTertiary>
                  <Button type="button" variant="ghost" appearance="danger" disabled={saving} onClick={remove}>
                    Delete event
                  </Button>
                </ModalFooterTertiary>
              ) : null}
              <ModalFooterActions className="gap-2">
                <Button type="button" variant="outline" appearance="secondary" disabled={saving} onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  {isEdit ? 'Save changes' : 'Add event'}
                </Button>
              </ModalFooterActions>
            </ModalFooter>
          </form>
        ) : null}
      </ModalContent>
    </Modal>
  );
}
