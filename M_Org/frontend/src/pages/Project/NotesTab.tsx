/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useRef, useState } from 'react';
import { FileText, Plus, StickyNote, Upload } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { emptyValues, FieldValues } from '@/components/project/fieldUtils';
import { EmptyBlock, ExpandableText, LoadingBlock, RowActions } from '@/components/project/ProjectDisplay';
import { ConfirmModal, RecordFormModal } from '@/components/project/RecordFormModal';
import { NOTE_FIELDS } from '@/components/project/recordFields';
import type { Project, ProjectNote } from '@/Interfaces';
import { C3_TYPES, createRecord, removeRecord, updateRecord } from '@/lib/projectApi';
import {
  errorMessage,
  formatRelative,
  isTextFile,
  MAX_TEXT_FILE_BYTES,
  TEXT_FILE_ACCEPT,
  titleFromFileName,
} from '@/lib/projectFormat';
import { useCriticalMarks, useNotes, useRefreshProject } from './projectQueries';
import { CriticalFlagButton } from '@/components/project/CriticalFlagButton';

/** Notes and uploaded text files: the project information the summary and agent read. */
export default function NotesTab({ project }: { project: Project }) {
  const projectId = project.id;
  const { reportError } = useErrorBoundary();
  const notes = useNotes(projectId);
  const marks = useCriticalMarks(projectId);
  const refresh = useRefreshProject(projectId);
  const fileInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<ProjectNote | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ProjectNote | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{ added: number; skipped: string[] } | null>(null);

  const save = async (values: FieldValues) => {
    const fields = { name: values.name.trim(), content: values.content.trim() };
    if (editing === 'new' || editing == null) {
      await createRecord(C3_TYPES.note, { project: { id: projectId }, ...fields });
    } else {
      await updateRecord(C3_TYPES.note, { id: editing.id, ...fields }, Object.keys(fields));
    }
    await refresh();
  };

  const upload = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setUploading(true);
    setUploadResult(null);
    const skipped: string[] = [];
    let added = 0;
    for (const file of Array.from(list)) {
      if (!isTextFile(file)) {
        skipped.push(`${file.name} (only text files can be read for now)`);
        continue;
      }
      if (file.size > MAX_TEXT_FILE_BYTES) {
        skipped.push(`${file.name} (larger than 1 MB)`);
        continue;
      }
      try {
        const content = await file.text();
        if (!content.trim()) {
          skipped.push(`${file.name} (empty)`);
          continue;
        }
        await createRecord(C3_TYPES.note, {
          project: { id: projectId },
          name: titleFromFileName(file.name),
          content,
          fileName: file.name,
        });
        added += 1;
      } catch (error) {
        skipped.push(`${file.name} (${errorMessage(error)})`);
        reportError(error);
      }
    }
    if (fileInput.current) fileInput.current.value = '';
    setUploadResult({ added, skipped });
    setUploading(false);
    if (added > 0) await refresh();
  };

  const actions = (
    <>
      <input
        ref={fileInput}
        type="file"
        multiple
        accept={TEXT_FILE_ACCEPT}
        className="hidden"
        aria-label="Choose files to upload"
        onChange={(event) => upload(event.target.files)}
      />
      <Button
        variant="outline"
        appearance="secondary"
        size="sm"
        leadingIcon={<Upload />}
        loading={uploading}
        onClick={() => fileInput.current?.click()}
      >
        Upload files
      </Button>
      <Button variant="outline" appearance="secondary" size="sm" leadingIcon={<Plus />} onClick={() => setEditing('new')}>
        Add note
      </Button>
    </>
  );

  let body: React.ReactNode;
  if (notes.isLoading) {
    body = <LoadingBlock label="Loading notes…" />;
  } else if (notes.isError) {
    body = (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>Notes could not be loaded</AlertTitle>
          <AlertDescription>{errorMessage(notes.error)}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  } else if ((notes.data ?? []).length === 0) {
    body = (
      <EmptyBlock
        icon={StickyNote}
        title="No information added yet"
        description="Add a project brief, plans, budgets, decisions, or pasted Slack threads, or upload text files. The summary and the agent use all of it."
        action={
          <Button leadingIcon={<Plus />} onClick={() => setEditing('new')}>
            Add note
          </Button>
        }
      />
    );
  } else {
    body = (
      <ul className="flex flex-col gap-3">
        {(notes.data ?? []).map((note) => (
          <li
            key={note.id}
            className="flex flex-col gap-2 rounded-sm border border-[var(--c3-style-basic-border-border)] p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {note.fileName ? (
                  <FileText aria-hidden="true" className="size-4 shrink-0 text-[var(--c3-style-basic-fg-secondary)]" />
                ) : (
                  <StickyNote aria-hidden="true" className="size-4 shrink-0 text-[var(--c3-style-basic-fg-secondary)]" />
                )}
                <span className="truncate text-c3-bold-heading-h6 text-[var(--c3-style-basic-fg-primary)]">
                  {note.name || 'Untitled note'}
                </span>
                {note.fileName ? (
                  <Badge variant="outline" appearance="secondary" size="sm">
                    {note.fileName}
                  </Badge>
                ) : null}
                {note.meta?.updated ? (
                  <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                    {formatRelative(note.meta.updated)}
                  </span>
                ) : null}
              </div>
              <RowActions label={note.name || 'note'} onEdit={() => setEditing(note)} onDelete={() => setDeleting(note)}>
                <CriticalFlagButton
                  marks={marks}
                  target={{
                    sourceKind: 'Note',
                    sourceId: note.id,
                    title: note.name || 'Note',
                    detail: note.content.slice(0, 240),
                    sourceDate: note.meta?.updated ?? null,
                  }}
                />
              </RowActions>
            </div>
            <ExpandableText text={note.content} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Container title="Notes & files" subtitle="What the project's summary and agent know" actions={actions}>
      {uploadResult ? (
        <Alert variant="soft" appearance={uploadResult.skipped.length ? 'warning' : 'success'}>
          <AlertAppearanceIcon appearance={uploadResult.skipped.length ? 'warning' : 'success'} />
          <AlertContent>
            <AlertTitle>
              {uploadResult.added} file{uploadResult.added === 1 ? '' : 's'} added
            </AlertTitle>
            {uploadResult.skipped.length ? (
              <AlertDescription>Skipped: {uploadResult.skipped.join('; ')}</AlertDescription>
            ) : null}
          </AlertContent>
        </Alert>
      ) : null}
      {body}

      <RecordFormModal
        open={editing != null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === 'new' ? 'Add a note' : 'Edit note'}
        fields={NOTE_FIELDS}
        initialValues={
          editing && editing !== 'new'
            ? { name: editing.name ?? '', content: editing.content ?? '' }
            : emptyValues(NOTE_FIELDS)
        }
        submitLabel={editing === 'new' ? 'Add note' : 'Save changes'}
        width={720}
        onSubmit={save}
      />
      <ConfirmModal
        open={deleting != null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this note?"
        description={`"${deleting?.name ?? 'This note'}" is removed from the project, and the agent will no longer use it.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (deleting) await removeRecord(C3_TYPES.note, deleting.id);
          await refresh();
        }}
      />
    </Container>
  );
}
