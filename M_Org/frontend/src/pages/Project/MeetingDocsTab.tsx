/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useState } from 'react';
import { CalendarDays, FileText, Plus, Users } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { emptyValues, FieldValues } from '@/components/project/fieldUtils';
import {
  EmptyBlock,
  ExpandableText,
  ExternalAnchor,
  LoadingBlock,
  RowActions,
} from '@/components/project/ProjectDisplay';
import { ConfirmModal, RecordFormModal } from '@/components/project/RecordFormModal';
import { MEETING_FIELDS } from '@/components/project/recordFields';
import type { MeetingDoc, Project } from '@/Interfaces';
import { C3_TYPES, createRecord, removeRecord, updateRecord } from '@/lib/projectApi';
import {
  blankToNull,
  errorMessage,
  formatDate,
  fromDateInput,
  toDateInput,
  withGoogleAccount,
} from '@/lib/projectFormat';
import { useCriticalMarks, useMeetingDocs, useRefreshProject } from './projectQueries';
import { CriticalFlagButton } from '@/components/project/CriticalFlagButton';

function toValues(doc: MeetingDoc): FieldValues {
  return {
    name: doc.name ?? '',
    meetingDate: toDateInput(doc.meetingDate),
    docUrl: doc.docUrl ?? '',
    attendees: doc.attendees ?? '',
    notes: doc.notes ?? '',
  };
}

/** The project's meeting documents, opened in the project's Google account. */
export default function MeetingDocsTab({ project, onEditProject }: { project: Project; onEditProject: () => void }) {
  const projectId = project.id;
  const docs = useMeetingDocs(projectId);
  const marks = useCriticalMarks(projectId);
  const refresh = useRefreshProject(projectId);
  const [editing, setEditing] = useState<MeetingDoc | 'new' | null>(null);
  const [deleting, setDeleting] = useState<MeetingDoc | null>(null);
  const google = project.googleAccountEmail;

  const save = async (values: FieldValues) => {
    const fields = {
      name: values.name.trim(),
      meetingDate: fromDateInput(values.meetingDate),
      docUrl: blankToNull(values.docUrl),
      attendees: blankToNull(values.attendees),
      notes: blankToNull(values.notes),
    };
    if (editing === 'new' || editing == null) {
      await createRecord(C3_TYPES.meetingDoc, { project: { id: projectId }, ...fields });
    } else {
      await updateRecord(C3_TYPES.meetingDoc, { id: editing.id, ...fields }, Object.keys(fields));
    }
    await refresh();
  };

  const addButton = (
    <Button variant="outline" appearance="secondary" size="sm" leadingIcon={<Plus />} onClick={() => setEditing('new')}>
      Add meeting doc
    </Button>
  );

  let body: React.ReactNode;
  if (docs.isLoading) {
    body = <LoadingBlock label="Loading meeting docs…" />;
  } else if (docs.isError) {
    body = (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>Meeting docs could not be loaded</AlertTitle>
          <AlertDescription>{errorMessage(docs.error)}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  } else if ((docs.data ?? []).length === 0) {
    body = (
      <EmptyBlock
        icon={FileText}
        title="No meeting docs yet"
        description="Link each meeting's Google Doc and paste its notes. The AI summary and the agent read the notes."
        action={addButton}
      />
    );
  } else {
    body = (
      <ul className="flex flex-col gap-3">
        {(docs.data ?? []).map((doc) => (
          <li
            key={doc.id}
            className="flex flex-col gap-2 rounded-sm border border-[var(--c3-style-basic-border-border)] p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-c3-bold-heading-h6 text-[var(--c3-style-basic-fg-primary)]">
                  {doc.name || 'Untitled meeting'}
                </span>
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays aria-hidden="true" className="size-3.5" />
                    {formatDate(doc.meetingDate) || 'No date'}
                  </span>
                  {doc.attendees ? (
                    <span className="inline-flex items-center gap-1">
                      <Users aria-hidden="true" className="size-3.5" />
                      {doc.attendees}
                    </span>
                  ) : null}
                </span>
              </div>
              <RowActions
                label={doc.name || 'meeting doc'}
                onEdit={() => setEditing(doc)}
                onDelete={() => setDeleting(doc)}
              >
                <ExternalAnchor href={doc.docUrl ? withGoogleAccount(doc.docUrl, google) : undefined}>
                  Open doc
                </ExternalAnchor>
                <CriticalFlagButton
                  marks={marks}
                  target={{
                    sourceKind: 'Meeting doc',
                    sourceId: doc.id,
                    title: doc.name || 'Meeting',
                    detail: doc.notes ? doc.notes.slice(0, 240) : null,
                    sourceDate: doc.meetingDate ?? null,
                  }}
                />
              </RowActions>
            </div>
            {doc.notes ? (
              <ExpandableText text={doc.notes} />
            ) : (
              <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                No notes yet. Paste the notes so the summary and agent can use this meeting.
              </span>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Container
      title="Meeting docs"
      subtitle={google ? `Google account: ${google}` : 'No Google account set for this project'}
      actions={addButton}
    >
      {!google ? (
        <Alert variant="soft" appearance="info">
          <AlertAppearanceIcon appearance="info" />
          <AlertContent>
            <AlertDescription>
              Set the project&apos;s Google account so meeting docs and Drive links open in the right account.
            </AlertDescription>
          </AlertContent>
          <Button variant="outline" appearance="secondary" size="sm" onClick={onEditProject}>
            Set account
          </Button>
        </Alert>
      ) : null}
      {body}

      <RecordFormModal
        open={editing != null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === 'new' ? 'Add a meeting doc' : 'Edit meeting doc'}
        fields={MEETING_FIELDS}
        initialValues={editing && editing !== 'new' ? toValues(editing) : emptyValues(MEETING_FIELDS)}
        submitLabel={editing === 'new' ? 'Add meeting doc' : 'Save changes'}
        onSubmit={save}
      />
      <ConfirmModal
        open={deleting != null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this meeting doc?"
        description={`"${deleting?.name ?? 'This meeting'}" and its notes are removed from the project. The Google Doc itself is not touched.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (deleting) await removeRecord(C3_TYPES.meetingDoc, deleting.id);
          await refresh();
        }}
      />
    </Container>
  );
}
