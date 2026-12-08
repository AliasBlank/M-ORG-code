/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, RotateCcw } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ChipsInput } from '@/components/project/ChipsInput';
import { FieldInputs } from '@/components/project/FieldInputs';
import { FieldDef, FieldErrors, FieldValues, validateFields } from '@/components/project/fieldUtils';
import { ColorField } from '@/components/project/ProjectColor';
import type { Project, ProjectStatus } from '@/Interfaces';
import {
  defaultOverviewLayout,
  isDefaultLayout,
  layoutFields,
  OVERVIEW_CARDS,
  OverviewLayoutEntry,
  overviewLayout,
} from '@/lib/overviewLayout';
import { C3_TYPES, updateRecord } from '@/lib/projectApi';
import { projectColor } from '@/lib/projectColors';
import { blankToNull, errorMessage, fromDateInput, PROJECT_STATUSES, toDateInput } from '@/lib/projectFormat';
import { DropPlace, moveId, shiftId } from '@/lib/projectOrder';
import { cn } from '@/lib/utils';

/** The two parts of the settings window. */
export type ProjectSettingsSection = 'details' | 'layout';

const PROJECT_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Project name', kind: 'text', required: true, fullWidth: true },
  { key: 'description', label: 'Goal and description', kind: 'textarea', rows: 4 },
  { key: 'startDate', label: 'Start date', kind: 'date' },
  { key: 'targetDate', label: 'Target date', kind: 'date' },
  {
    key: 'googleAccountEmail',
    label: 'Google account',
    kind: 'email',
    fullWidth: true,
    placeholder: 'you@company.com',
    helperText: 'Meeting docs and Drive links open in this account.',
  },
  {
    key: 'agentInstructions',
    label: 'Instructions for the project agent',
    kind: 'textarea',
    rows: 3,
    placeholder: 'e.g. Answer as a project manager and flag deadline risks.',
  },
];

function toValues(project: Project): FieldValues {
  return {
    name: project.name ?? '',
    description: project.description ?? '',
    startDate: toDateInput(project.startDate),
    targetDate: toDateInput(project.targetDate),
    googleAccountEmail: project.googleAccountEmail ?? '',
    agentInstructions: project.agentInstructions ?? '',
  };
}

const CARD_INFO = new Map(OVERVIEW_CARDS.map((card) => [card.key, card]));

interface LayoutEditorProps {
  layout: OverviewLayoutEntry[];
  disabled: boolean;
  onChange: (layout: OverviewLayoutEntry[]) => void;
}

/** The Overview cards in order: drag a row (or use the arrows) to move it, and switch cards on or off. */
function OverviewLayoutEditor({ layout, disabled, onChange }: LayoutEditorProps) {
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ key: string; place: DropPlace } | null>(null);
  const keys = layout.map((entry) => entry.key);
  const shown = layout.filter((entry) => entry.visible).length;

  const reorder = (nextKeys: string[]) => {
    onChange(nextKeys.map((key) => layout.find((entry) => entry.key === key) as OverviewLayoutEntry));
  };

  const placeFor = (event: React.DragEvent<HTMLElement>): DropPlace => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientY < box.top + box.height / 2 ? 'before' : 'after';
  };

  const clearDrag = () => {
    setDragKey(null);
    setDrop(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">
          {shown} of {layout.length} cards shown, top to bottom. Drag a card, or use the arrows, to move it.
        </p>
        <Button
          type="button"
          variant="ghost"
          appearance="secondary"
          size="sm"
          leadingIcon={<RotateCcw />}
          disabled={disabled || isDefaultLayout(layout)}
          onClick={() => onChange(defaultOverviewLayout())}
        >
          Reset to default
        </Button>
      </div>
      <ol className="flex flex-col gap-2" aria-label="Overview cards">
        {layout.map((entry, index) => {
          const info = CARD_INFO.get(entry.key);
          const label = info?.label ?? entry.key;
          const switchId = `overview-card-${entry.key}`;
          return (
            <li
              key={entry.key}
              draggable={!disabled}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', label);
                setDragKey(entry.key);
              }}
              onDragOver={(event) => {
                if (!dragKey) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                const place = placeFor(event);
                if (drop?.key !== entry.key || drop.place !== place) setDrop({ key: entry.key, place });
              }}
              onDrop={(event) => {
                if (!dragKey) return;
                event.preventDefault();
                reorder(moveId(keys, dragKey, entry.key, placeFor(event)));
                clearDrag();
              }}
              onDragEnd={clearDrag}
              className={cn(
                'relative flex items-center gap-3 rounded-sm border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] px-3 py-2.5',
                dragKey === entry.key && 'opacity-50',
                !entry.visible && 'bg-[var(--c3-style-basic-bg-secondary)]'
              )}
            >
              {drop?.key === entry.key && dragKey !== entry.key ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute inset-x-0 h-0.5 rounded-full bg-[var(--c3-style-basic-fg-accent)]',
                    drop.place === 'before' ? '-top-[5px]' : '-bottom-[5px]'
                  )}
                />
              ) : null}
              <GripVertical
                aria-hidden="true"
                className="size-4 shrink-0 cursor-grab text-[var(--c3-style-basic-fg-secondary)]"
              />
              <span className="w-6 shrink-0 text-center text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                {index + 1}
              </span>
              <label htmlFor={switchId} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5">
                <span
                  className={cn(
                    'truncate text-c3-bold-label-l2',
                    entry.visible ? 'text-[var(--c3-style-basic-fg-primary)]' : 'text-[var(--c3-style-basic-fg-secondary)]'
                  )}
                >
                  {label}
                  {!entry.visible ? <span className="ml-2 font-normal">(hidden)</span> : null}
                </span>
                <span className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                  {info?.description}
                </span>
              </label>
              <Switch
                id={switchId}
                size="sm"
                checked={entry.visible}
                disabled={disabled}
                aria-label={`Show ${label}`}
                onCheckedChange={(checked) =>
                  onChange(layout.map((item) => (item.key === entry.key ? { ...item, visible: checked } : item)))
                }
              />
              <div className="flex shrink-0 items-center">
                <Button
                  type="button"
                  variant="ghost"
                  appearance="secondary"
                  size="icon-sm"
                  aria-label={`Move ${label} up`}
                  title="Move up"
                  disabled={disabled || index === 0}
                  onClick={() => reorder(shiftId(keys, index, -1))}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  appearance="secondary"
                  size="icon-sm"
                  aria-label={`Move ${label} down`}
                  title="Move down"
                  disabled={disabled || index === layout.length - 1}
                  onClick={() => reorder(shiftId(keys, index, 1))}
                >
                  <ArrowDown />
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

interface ProjectSettingsModalProps {
  project: Project;
  open: boolean;
  /** The part shown when the window opens. */
  initialSection?: ProjectSettingsSection;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
}

/**
 * The project's settings: its details (name, status, dates, color, Google account, calendar keywords, agent
 * instructions) and the order and visibility of its Overview cards. One Save writes both.
 */
export default function ProjectSettingsModal({
  project,
  open,
  initialSection = 'details',
  onOpenChange,
  onSaved,
}: ProjectSettingsModalProps) {
  const { reportError } = useErrorBoundary();
  const [section, setSection] = useState<ProjectSettingsSection>(initialSection);
  const [values, setValues] = useState<FieldValues>(() => toValues(project));
  const [status, setStatus] = useState<ProjectStatus>(project.status ?? 'Planning');
  const [color, setColor] = useState(projectColor(project));
  const [calendarKeywords, setCalendarKeywords] = useState<string[]>(project.calendarKeywords ?? []);
  const [layout, setLayout] = useState<OverviewLayoutEntry[]>(() => overviewLayout(project));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSection(initialSection);
      setValues(toValues(project));
      setStatus(project.status ?? 'Planning');
      setColor(projectColor(project));
      setCalendarKeywords(project.calendarKeywords ?? []);
      setLayout(overviewLayout(project));
      setErrors({});
      setSaveError(null);
    }
    // Reset from the latest project each time the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const found = validateFields(PROJECT_FIELDS, values);
    setErrors(found);
    if (Object.keys(found).length) {
      setSection('details');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const fields = {
        name: values.name.trim(),
        description: blankToNull(values.description),
        status,
        startDate: fromDateInput(values.startDate),
        targetDate: fromDateInput(values.targetDate),
        googleAccountEmail: blankToNull(values.googleAccountEmail),
        agentInstructions: blankToNull(values.agentInstructions),
        color,
        calendarKeywords,
        ...layoutFields(layout),
      };
      await updateRecord(C3_TYPES.project, { id: project.id, ...fields }, Object.keys(fields));
      await onSaved();
      onOpenChange(false);
    } catch (error) {
      setSaveError(errorMessage(error));
      reportError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <ModalContent width={720} footerMode="fixed" className="max-h-[90vh] max-w-[96vw]">
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col" noValidate>
          <ModalHeader>
            <ModalTitle>Project settings</ModalTitle>
            <ModalSubtitle>Edit the project&apos;s details and arrange its Overview tab.</ModalSubtitle>
          </ModalHeader>
          <ModalBody className="min-h-0 overflow-y-auto">
            <div className="flex flex-col gap-5">
              <Tabs value={section} onValueChange={(value) => setSection(value as ProjectSettingsSection)}>
                <TabsList aria-label="Settings sections">
                  <TabsTrigger value="details" className="px-3">
                    Details
                  </TabsTrigger>
                  <TabsTrigger value="layout" className="px-3">
                    Overview layout
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {section === 'details' ? (
                <div className="flex flex-col gap-4">
                  <InputFrame className="w-full" label="Status">
                    <Tabs value={status} onValueChange={(value) => setStatus(value as ProjectStatus)}>
                      <TabsList aria-label="Project status">
                        {PROJECT_STATUSES.map((option) => (
                          <TabsTrigger key={option} value={option} disabled={saving} className="px-3">
                            {option}
                          </TabsTrigger>
                        ))}
                      </TabsList>
                    </Tabs>
                  </InputFrame>
                  <FieldInputs
                    idPrefix="edit-project"
                    fields={PROJECT_FIELDS}
                    values={values}
                    errors={errors}
                    disabled={saving}
                    onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
                  />
                  <ColorField
                    id="edit-project-color"
                    label="Project color"
                    value={color}
                    disabled={saving}
                    helperText="Used on the calendar, the critical feed, the sidebar, and the project card."
                    onChange={setColor}
                  />
                  <ChipsInput
                    id="edit-project-calendar-keywords"
                    label="Calendar keywords"
                    placeholder="Add a word that marks Google Calendar events for this project"
                    helperText="The project name always counts. Changes apply to events imported from now on."
                    values={calendarKeywords}
                    disabled={saving}
                    onChange={setCalendarKeywords}
                  />
                </div>
              ) : (
                <OverviewLayoutEditor layout={layout} disabled={saving} onChange={setLayout} />
              )}

              {saveError ? (
                <Alert variant="soft" appearance="destructive">
                  <AlertAppearanceIcon appearance="destructive" />
                  <AlertContent>
                    <AlertDescription>{saveError}</AlertDescription>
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
                Save changes
              </Button>
            </ModalFooterActions>
          </ModalFooter>
        </form>
      </ModalContent>
    </Modal>
  );
}
