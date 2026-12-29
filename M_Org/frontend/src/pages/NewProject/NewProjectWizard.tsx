/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AtSign,
  CircleCheck,
  FileText,
  FolderKanban,
  HardDrive,
  Hash,
  LucideIcon,
  Mail,
  Plus,
  StickyNote,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ChipsInput } from '@/components/project/ChipsInput';
import { FieldInputs } from '@/components/project/FieldInputs';
import {
  emptyValues,
  FieldDef,
  FieldErrors,
  FieldValues,
  isBlank,
  validateFields,
} from '@/components/project/fieldUtils';
import { DRIVE_FIELDS, MEETING_FIELDS, NOTE_FIELDS, SLACK_FIELDS } from '@/components/project/recordFields';
import type { ProjectStatus } from '@/Interfaces';
import { C3_TYPES, createRecord } from '@/lib/projectApi';
import {
  blankToUndefined,
  cleanChannelName,
  detectDriveKind,
  errorMessage,
  fromDateInput,
  isTextFile,
  MAX_TEXT_FILE_BYTES,
  PROJECT_STATUSES,
  TEXT_FILE_ACCEPT,
  titleFromFileName,
} from '@/lib/projectFormat';
import { cn } from '@/lib/utils';
import { nextProjectColor } from '@/lib/projectColors';
import { ColorField } from '@/components/project/ProjectColor';
import { projectKeys, useProjects } from '@/pages/Project/projectQueries';

const DETAIL_FIELDS: FieldDef[] = [
  {
    key: 'name',
    label: 'Project name',
    kind: 'text',
    required: true,
    fullWidth: true,
    placeholder: 'Website redesign',
  },
  {
    key: 'description',
    label: 'Goal and description',
    kind: 'textarea',
    rows: 4,
    placeholder: 'What is this project, who is involved, and what does success look like?',
  },
  { key: 'startDate', label: 'Start date', kind: 'date' },
  { key: 'targetDate', label: 'Target date', kind: 'date' },
];

const GOOGLE_FIELDS: FieldDef[] = [
  {
    key: 'googleAccountEmail',
    label: 'Google account',
    kind: 'email',
    fullWidth: true,
    placeholder: 'you@company.com',
    helperText: 'Meeting docs and Drive links will open in this account.',
  },
];

const STEPS: { id: StepId; label: string; hint: string; icon: LucideIcon }[] = [
  { id: 'details', label: 'Project details', hint: 'Name, goal, timeline', icon: FolderKanban },
  { id: 'slack', label: 'Slack channels', hint: 'Where the team talks', icon: Hash },
  { id: 'google', label: 'Google account & docs', hint: 'Meeting docs, Drive links', icon: HardDrive },
  { id: 'email', label: 'Email & calendar', hint: 'Keywords and senders', icon: Mail },
  { id: 'info', label: 'Notes & files', hint: 'Notes and uploads', icon: StickyNote },
];

type StepId = 'details' | 'slack' | 'google' | 'email' | 'info';
type RowGroup = 'slack' | 'meetings' | 'drive' | 'notes';

const ROW_FIELDS: Record<RowGroup, FieldDef[]> = {
  slack: SLACK_FIELDS,
  meetings: MEETING_FIELDS,
  drive: DRIVE_FIELDS,
  notes: NOTE_FIELDS,
};

const ROW_STEP: Record<RowGroup, StepId> = { slack: 'slack', meetings: 'google', drive: 'google', notes: 'info' };

interface DraftRow {
  key: string;
  values: FieldValues;
  errors: FieldErrors;
}

interface DraftFile {
  key: string;
  fileName: string;
  content: string;
  size: number;
}

interface WizardDraft {
  details: FieldValues;
  detailErrors: FieldErrors;
  status: ProjectStatus;
  google: FieldValues;
  googleErrors: FieldErrors;
  rows: Record<RowGroup, DraftRow[]>;
  files: DraftFile[];
  emailKeywords: string[];
  emailSenders: string[];
  calendarKeywords: string[];
  color: string;
}

let rowSequence = 0;
function newRow(group: RowGroup): DraftRow {
  rowSequence += 1;
  return { key: `${group}-${rowSequence}`, values: emptyValues(ROW_FIELDS[group]), errors: {} };
}

function emptyDraft(): WizardDraft {
  return {
    details: emptyValues(DETAIL_FIELDS),
    detailErrors: {},
    status: 'Planning',
    google: emptyValues(GOOGLE_FIELDS),
    googleErrors: {},
    rows: { slack: [newRow('slack')], meetings: [newRow('meetings')], drive: [newRow('drive')], notes: [] },
    files: [],
    emailKeywords: [],
    emailSenders: [],
    calendarKeywords: [],
    color: '#00274c',
  };
}

/** Rows the user started filling in; rows left completely blank are ignored. */
function filledRows(rows: DraftRow[]): DraftRow[] {
  return rows.filter((row) => !isBlank(row.values));
}

/** Validates the draft and returns it with errors attached, plus the first step that has a problem. */
function validateDraft(draft: WizardDraft, steps: StepId[]): { draft: WizardDraft; firstInvalid: StepId | null } {
  const invalid = new Set<StepId>();
  const next: WizardDraft = { ...draft, rows: { ...draft.rows } };
  if (steps.includes('details')) {
    next.detailErrors = validateFields(DETAIL_FIELDS, draft.details);
    if (Object.keys(next.detailErrors).length) invalid.add('details');
  }
  if (steps.includes('google')) {
    next.googleErrors = validateFields(GOOGLE_FIELDS, draft.google);
    if (Object.keys(next.googleErrors).length) invalid.add('google');
  }
  (Object.keys(ROW_FIELDS) as RowGroup[]).forEach((group) => {
    if (!steps.includes(ROW_STEP[group])) return;
    next.rows[group] = draft.rows[group].map((row) => {
      const errors = isBlank(row.values) ? {} : validateFields(ROW_FIELDS[group], row.values);
      if (Object.keys(errors).length) invalid.add(ROW_STEP[group]);
      return { ...row, errors };
    });
  });
  return { draft: next, firstInvalid: STEPS.map((step) => step.id).find((id) => invalid.has(id)) ?? null };
}

interface RowListProps {
  group: RowGroup;
  title: string;
  description: string;
  itemLabel: string;
  addLabel: string;
  rows: DraftRow[];
  disabled: boolean;
  onAdd: () => void;
  onRemove: (key: string) => void;
  onChange: (key: string, field: string, value: string) => void;
}

function RowList({
  group,
  title,
  description,
  itemLabel,
  addLabel,
  rows,
  disabled,
  onAdd,
  onRemove,
  onChange,
}: RowListProps) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-c3-bold-heading-h6 text-[var(--c3-style-basic-fg-primary)]">{title}</h3>
        <p className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">{description}</p>
      </div>
      {rows.map((row, index) => (
        <div
          key={row.key}
          className="flex flex-col gap-3 rounded-sm border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] p-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-c3-bold-label-l3 text-[var(--c3-style-basic-fg-secondary)]">
              {itemLabel} {index + 1}
            </span>
            <Button
              type="button"
              variant="ghost"
              appearance="secondary"
              size="icon-sm"
              aria-label={`Remove ${itemLabel.toLowerCase()} ${index + 1}`}
              disabled={disabled}
              onClick={() => onRemove(row.key)}
            >
              <Trash2 />
            </Button>
          </div>
          <FieldInputs
            idPrefix={`wizard-${group}-${row.key}`}
            fields={ROW_FIELDS[group]}
            values={row.values}
            errors={row.errors}
            disabled={disabled}
            onChange={(field, value) => onChange(row.key, field, value)}
          />
        </div>
      ))}
      <div>
        <Button
          type="button"
          variant="outline"
          appearance="secondary"
          leadingIcon={<Plus />}
          disabled={disabled}
          onClick={onAdd}
        >
          {addLabel}
        </Button>
      </div>
    </section>
  );
}

interface NewProjectWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Creates a project and prompts, step by step, for everything connected to it: Slack channels, the Google account
 * with meeting docs and Drive links, email keywords and senders, and notes or uploaded files. Every step after the
 * first is optional; the project page asks again for anything that was skipped.
 */
export default function NewProjectWizard({ open, onOpenChange }: NewProjectWizardProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const existingProjects = useProjects();
  const { reportError } = useErrorBoundary();
  const fileInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<WizardDraft>(emptyDraft);
  const [step, setStep] = useState<StepId>('details');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [skippedFiles, setSkippedFiles] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setDraft({ ...emptyDraft(), color: nextProjectColor(existingProjects.data?.objs ?? []) });
      setStep('details');
      setSaveError(null);
      setSkippedFiles([]);
    }
    // Start a fresh draft each time the wizard opens; the project list only picks the suggested color.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const stepIndex = STEPS.findIndex((candidate) => candidate.id === step);
  const isLastStep = stepIndex === STEPS.length - 1;
  const hasName = !!draft.details.name?.trim();

  const updateRows = (group: RowGroup, update: (rows: DraftRow[]) => DraftRow[]) =>
    setDraft((prev) => ({ ...prev, rows: { ...prev.rows, [group]: update(prev.rows[group]) } }));

  const rowHandlers = (group: RowGroup) => ({
    rows: draft.rows[group],
    disabled: saving,
    onAdd: () => updateRows(group, (rows) => [...rows, newRow(group)]),
    onRemove: (key: string) => updateRows(group, (rows) => rows.filter((row) => row.key !== key)),
    onChange: (key: string, field: string, value: string) =>
      updateRows(group, (rows) =>
        rows.map((row) =>
          row.key === key
            ? { ...row, values: { ...row.values, [field]: value }, errors: { ...row.errors, [field]: '' } }
            : row
        )
      ),
  });

  const stepDone: Record<StepId, boolean> = {
    details: hasName,
    slack: filledRows(draft.rows.slack).length > 0,
    google:
      !!draft.google.googleAccountEmail?.trim() ||
      filledRows(draft.rows.meetings).length > 0 ||
      filledRows(draft.rows.drive).length > 0,
    email: draft.emailKeywords.length + draft.emailSenders.length + draft.calendarKeywords.length > 0,
    info: filledRows(draft.rows.notes).length + draft.files.length > 0,
  };

  const goTo = (target: StepId) => {
    const { draft: checked, firstInvalid } = validateDraft(draft, [step]);
    setDraft(checked);
    // Moving back is always allowed; moving forward needs the current step to be valid.
    const targetIndex = STEPS.findIndex((candidate) => candidate.id === target);
    if (firstInvalid && targetIndex > stepIndex) return;
    setStep(target);
  };

  const addFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const skipped: string[] = [];
    const added: DraftFile[] = [];
    for (const file of Array.from(list)) {
      if (!isTextFile(file)) {
        skipped.push(`${file.name} (only text files such as .txt, .md, .csv, or .json can be read for now)`);
      } else if (file.size > MAX_TEXT_FILE_BYTES) {
        skipped.push(`${file.name} (larger than 1 MB)`);
      } else {
        try {
          const content = await file.text();
          rowSequence += 1;
          added.push({ key: `file-${rowSequence}`, fileName: file.name, content, size: file.size });
        } catch (error) {
          skipped.push(`${file.name} (${errorMessage(error)})`);
          reportError(error);
        }
      }
    }
    setSkippedFiles(skipped);
    if (added.length) setDraft((prev) => ({ ...prev, files: [...prev.files, ...added] }));
    if (fileInput.current) fileInput.current.value = '';
  };

  const create = async () => {
    const { draft: checked, firstInvalid } = validateDraft(
      draft,
      STEPS.map((candidate) => candidate.id)
    );
    setDraft(checked);
    if (firstInvalid) {
      setStep(firstInvalid);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const details = checked.details;
      const created = await createRecord(C3_TYPES.project, {
        name: details.name.trim(),
        description: blankToUndefined(details.description),
        status: checked.status,
        startDate: fromDateInput(details.startDate) ?? undefined,
        targetDate: fromDateInput(details.targetDate) ?? undefined,
        googleAccountEmail: blankToUndefined(checked.google.googleAccountEmail),
        emailKeywords: checked.emailKeywords,
        emailSenders: checked.emailSenders,
        calendarKeywords: checked.calendarKeywords,
        color: checked.color,
      });
      const project = { id: created.id };

      const writes: Promise<unknown>[] = [
        ...filledRows(checked.rows.slack).map(({ values }) =>
          createRecord(C3_TYPES.slackChannel, {
            project,
            name: cleanChannelName(values.name),
            channelUrl: blankToUndefined(values.channelUrl),
            purpose: blankToUndefined(values.purpose),
          })
        ),
        ...filledRows(checked.rows.meetings).map(({ values }) =>
          createRecord(C3_TYPES.meetingDoc, {
            project,
            name: values.name.trim(),
            meetingDate: fromDateInput(values.meetingDate) ?? undefined,
            docUrl: blankToUndefined(values.docUrl),
            attendees: blankToUndefined(values.attendees),
            notes: blankToUndefined(values.notes),
          })
        ),
        ...filledRows(checked.rows.drive).map(({ values }) =>
          createRecord(C3_TYPES.driveLink, {
            project,
            name: values.name.trim(),
            url: values.url.trim(),
            linkKind: detectDriveKind(values.url),
            description: blankToUndefined(values.description),
          })
        ),
        ...filledRows(checked.rows.notes).map(({ values }) =>
          createRecord(C3_TYPES.note, { project, name: values.name.trim(), content: values.content.trim() })
        ),
        ...checked.files.map((file) =>
          createRecord(C3_TYPES.note, {
            project,
            name: titleFromFileName(file.fileName),
            content: file.content,
            fileName: file.fileName,
          })
        ),
      ];
      const results = await Promise.allSettled(writes);
      const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
      failures.forEach((failure) => reportError(failure.reason));

      await queryClient.invalidateQueries({ queryKey: projectKeys.list });
      onOpenChange(false);
      navigate(`/projects/${encodeURIComponent(created.id)}`, {
        state: { justCreated: true, failedItems: failures.length },
      });
    } catch (error) {
      setSaveError(errorMessage(error));
      reportError(error);
    } finally {
      setSaving(false);
    }
  };

  let stepContent: React.ReactNode;
  if (step === 'details') {
    stepContent = (
      <div className="flex flex-col gap-4">
        <FieldInputs
          idPrefix="wizard-details"
          fields={DETAIL_FIELDS}
          values={draft.details}
          errors={draft.detailErrors}
          disabled={saving}
          onChange={(key, value) =>
            setDraft((prev) => ({
              ...prev,
              details: { ...prev.details, [key]: value },
              detailErrors: { ...prev.detailErrors, [key]: '' },
            }))
          }
        />
        <InputFrame className="w-full" label="Status">
          <Tabs
            value={draft.status}
            onValueChange={(value) => setDraft((prev) => ({ ...prev, status: value as ProjectStatus }))}
          >
            <TabsList aria-label="Project status">
              {PROJECT_STATUSES.map((status) => (
                <TabsTrigger key={status} value={status} disabled={saving} className="px-3">
                  {status}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </InputFrame>
        <ColorField
          id="wizard-color"
          label="Project color"
          value={draft.color}
          disabled={saving}
          helperText="Used for this project on the calendar, the critical feed, and its card."
          onChange={(color) => setDraft((prev) => ({ ...prev, color }))}
        />
      </div>
    );
  } else if (step === 'slack') {
    stepContent = (
      <RowList
        group="slack"
        title="Which Slack channels belong to this project?"
        description="Add each channel's name and link. The project page links to them, and the agent knows what each one is for."
        itemLabel="Channel"
        addLabel="Add another channel"
        {...rowHandlers('slack')}
      />
    );
  } else if (step === 'google') {
    stepContent = (
      <div className="flex flex-col gap-6">
        <FieldInputs
          idPrefix="wizard-google"
          fields={GOOGLE_FIELDS}
          values={draft.google}
          errors={draft.googleErrors}
          disabled={saving}
          onChange={(key, value) =>
            setDraft((prev) => ({
              ...prev,
              google: { ...prev.google, [key]: value },
              googleErrors: { ...prev.googleErrors, [key]: '' },
            }))
          }
        />
        <RowList
          group="meetings"
          title="Meeting docs"
          description="Link each meeting's Google Doc and paste its notes; the summary and agent read the notes."
          itemLabel="Meeting"
          addLabel="Add another meeting"
          {...rowHandlers('meetings')}
        />
        <RowList
          group="drive"
          title="Google Drive links"
          description="Folders and files the project lives in. The type (folder, doc, sheet, slides) is detected from the link."
          itemLabel="Link"
          addLabel="Add another link"
          {...rowHandlers('drive')}
        />
      </div>
    );
  } else if (step === 'email') {
    stepContent = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-c3-bold-heading-h6 text-[var(--c3-style-basic-fg-primary)]">
            Which emails are about this project?
          </h3>
          <p className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
            Emails that mention a keyword in the subject or body, or that come from one of these senders, are
            highlighted on the project page and shared with its agent.
          </p>
        </div>
        <ChipsInput
          id="wizard-keywords"
          label="Keywords"
          leftIcon={<Tag />}
          placeholder="e.g. website redesign, homepage"
          helperText="Press Enter or comma to add each keyword."
          values={draft.emailKeywords}
          disabled={saving}
          onChange={(values) => setDraft((prev) => ({ ...prev, emailKeywords: values }))}
        />
        <ChipsInput
          id="wizard-senders"
          label="Senders"
          leftIcon={<AtSign />}
          placeholder="e.g. dana@acme.co, agency.com, Priya Shah"
          helperText="Email addresses, whole domains, or names."
          values={draft.emailSenders}
          disabled={saving}
          onChange={(values) => setDraft((prev) => ({ ...prev, emailSenders: values }))}
        />
        <div className="flex flex-col gap-0.5 pt-2">
          <h3 className="text-c3-bold-heading-h6 text-[var(--c3-style-basic-fg-primary)]">
            Which Google Calendar events belong here?
          </h3>
          <p className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
            When Google Calendar is connected on the home page, events whose title or description contains the project
            name or one of these keywords are added to this project.
          </p>
        </div>
        <ChipsInput
          id="wizard-calendar-keywords"
          label="Calendar keywords"
          leftIcon={<Tag />}
          placeholder="e.g. website, Studio North"
          values={draft.calendarKeywords}
          disabled={saving}
          onChange={(values) => setDraft((prev) => ({ ...prev, calendarKeywords: values }))}
        />
      </div>
    );
  } else {
    stepContent = (
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="text-c3-bold-heading-h6 text-[var(--c3-style-basic-fg-primary)]">Upload files</h3>
            <p className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
              Briefs, plans, specs, or exports as text files (.txt, .md, .csv, .json, .html, .eml, up to 1 MB each).
              Their text becomes project information for the summary and the agent.
            </p>
          </div>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={TEXT_FILE_ACCEPT}
            className="hidden"
            aria-label="Choose files to upload"
            onChange={(event) => addFiles(event.target.files)}
          />
          <div>
            <Button
              type="button"
              variant="outline"
              appearance="secondary"
              leadingIcon={<Upload />}
              disabled={saving}
              onClick={() => fileInput.current?.click()}
            >
              Choose files
            </Button>
          </div>
          {skippedFiles.length > 0 ? (
            <Alert variant="soft" appearance="warning">
              <AlertAppearanceIcon appearance="warning" />
              <AlertContent>
                <AlertTitle>Some files were skipped</AlertTitle>
                <AlertDescription>{skippedFiles.join('; ')}</AlertDescription>
              </AlertContent>
            </Alert>
          ) : null}
          {draft.files.map((file) => (
            <div
              key={file.key}
              className="flex items-center gap-3 rounded-sm border border-[var(--c3-style-basic-border-border)] p-3"
            >
              <FileText aria-hidden="true" className="size-4 shrink-0 text-[var(--c3-style-basic-fg-secondary)]" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
                  {file.fileName}
                </span>
                <span className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                  {(file.size / 1024).toFixed(1)} KB · {file.content.slice(0, 120).replace(/\s+/g, ' ')}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                appearance="secondary"
                size="icon-sm"
                aria-label={`Remove ${file.fileName}`}
                disabled={saving}
                onClick={() =>
                  setDraft((prev) => ({ ...prev, files: prev.files.filter((item) => item.key !== file.key) }))
                }
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </section>
        <RowList
          group="notes"
          title="Notes"
          description="Type or paste anything else the project's agent should know: goals, budget, stakeholders, decisions."
          itemLabel="Note"
          addLabel="Add a note"
          {...rowHandlers('notes')}
        />
      </div>
    );
  }

  return (
    <Modal open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <ModalContent width={960} footerMode="fixed" className="h-[min(760px,92vh)] max-w-[96vw]">
        <ModalHeader>
          <ModalTitle>New project</ModalTitle>
          <ModalSubtitle>
            Add the links and information this project needs. Only the name is required; you can add the rest now or
            later.
          </ModalSubtitle>
        </ModalHeader>
        <ModalBody className="flex min-h-0 flex-col gap-4 overflow-hidden md:flex-row">
          <nav aria-label="Setup steps" className="flex shrink-0 gap-1 overflow-x-auto md:w-56 md:flex-col">
            {STEPS.map((candidate, index) => {
              const Icon = candidate.icon;
              const active = candidate.id === step;
              return (
                <button
                  key={candidate.id}
                  type="button"
                  onClick={() => goTo(candidate.id)}
                  aria-current={active ? 'step' : undefined}
                  className={cn(
                    'flex min-w-44 items-start gap-2 rounded-sm px-3 py-2 text-left outline-none transition-colors md:min-w-0',
                    'focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]',
                    active
                      ? 'bg-[var(--c3-style-basic-bg-selected)]'
                      : 'hover:bg-[var(--c3-style-basic-bg-hover)]'
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full',
                      stepDone[candidate.id]
                        ? 'bg-[var(--c3-style-basic-bg-success)] text-[var(--c3-style-basic-fg-success)]'
                        : 'bg-[var(--c3-style-basic-bg-secondary)] text-[var(--c3-style-basic-fg-secondary)]'
                    )}
                  >
                    {stepDone[candidate.id] ? <CircleCheck className="size-4" /> : <Icon className="size-3.5" />}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
                      {index + 1}. {candidate.label}
                    </span>
                    <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                      {candidate.hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto pr-1">
            <div className="flex flex-col gap-4 pb-2">
              {stepContent}
              {saveError ? (
                <Alert variant="soft" appearance="destructive">
                  <AlertAppearanceIcon appearance="destructive" />
                  <AlertContent>
                    <AlertTitle>The project could not be created</AlertTitle>
                    <AlertDescription>{saveError}</AlertDescription>
                  </AlertContent>
                </Alert>
              ) : null}
            </div>
          </div>
        </ModalBody>
        <ModalFooter>
          <ModalFooterTertiary>
            <Button variant="ghost" appearance="secondary" disabled={saving} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </ModalFooterTertiary>
          <ModalFooterActions className="gap-2">
            <Button
              variant="outline"
              appearance="secondary"
              disabled={saving || stepIndex === 0}
              onClick={() => goTo(STEPS[stepIndex - 1].id)}
            >
              Back
            </Button>
            {!isLastStep && hasName ? (
              <Button variant="outline" appearance="accent" loading={saving} onClick={create}>
                Create now
              </Button>
            ) : null}
            {isLastStep ? (
              <Button loading={saving} onClick={create}>
                Create project
              </Button>
            ) : (
              <Button disabled={saving} onClick={() => goTo(STEPS[stepIndex + 1].id)}>
                Next
              </Button>
            )}
          </ModalFooterActions>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
