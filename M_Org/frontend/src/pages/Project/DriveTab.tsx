/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useState } from 'react';
import { HardDrive, Plus } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { emptyValues, FieldValues } from '@/components/project/fieldUtils';
import {
  DriveKindIcon,
  EmptyBlock,
  ExternalAnchor,
  LoadingBlock,
  RowActions,
} from '@/components/project/ProjectDisplay';
import { ConfirmModal, RecordFormModal } from '@/components/project/RecordFormModal';
import { DRIVE_FIELDS } from '@/components/project/recordFields';
import type { DriveLink, Project } from '@/Interfaces';
import { C3_TYPES, createRecord, removeRecord, updateRecord } from '@/lib/projectApi';
import { blankToNull, detectDriveKind, driveHomeUrl, errorMessage, withGoogleAccount } from '@/lib/projectFormat';
import { useDriveLinks, useRefreshProject } from './projectQueries';

function toValues(link: DriveLink): FieldValues {
  return { url: link.url ?? '', name: link.name ?? '', description: link.description ?? '' };
}

/** The Google Drive folders and files linked to the project. */
export default function DriveTab({ project }: { project: Project }) {
  const projectId = project.id;
  const links = useDriveLinks(projectId);
  const refresh = useRefreshProject(projectId);
  const [editing, setEditing] = useState<DriveLink | 'new' | null>(null);
  const [deleting, setDeleting] = useState<DriveLink | null>(null);
  const google = project.googleAccountEmail;

  const save = async (values: FieldValues) => {
    const url = values.url.trim();
    const fields = {
      url,
      name: values.name.trim(),
      linkKind: detectDriveKind(url),
      description: blankToNull(values.description),
    };
    if (editing === 'new' || editing == null) {
      await createRecord(C3_TYPES.driveLink, { project: { id: projectId }, ...fields });
    } else {
      await updateRecord(C3_TYPES.driveLink, { id: editing.id, ...fields }, Object.keys(fields));
    }
    await refresh();
  };

  const addButton = (
    <Button variant="outline" appearance="secondary" size="sm" leadingIcon={<Plus />} onClick={() => setEditing('new')}>
      Add Drive link
    </Button>
  );

  let body: React.ReactNode;
  if (links.isLoading) {
    body = <LoadingBlock label="Loading Drive links…" />;
  } else if (links.isError) {
    body = (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>Drive links could not be loaded</AlertTitle>
          <AlertDescription>{errorMessage(links.error)}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  } else if ((links.data ?? []).length === 0) {
    body = (
      <EmptyBlock
        icon={HardDrive}
        title="No Drive links yet"
        description="Link the folders, docs, sheets, and slides this project lives in."
        action={addButton}
      />
    );
  } else {
    body = (
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {(links.data ?? []).map((link) => (
          <li
            key={link.id}
            className="flex items-start gap-3 rounded-sm border border-[var(--c3-style-basic-border-border)] p-4"
          >
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-sm bg-[var(--c3-style-basic-bg-secondary)] text-[var(--c3-style-basic-fg-secondary)]">
              <DriveKindIcon kind={link.linkKind} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-c3-bold-label-l1 text-[var(--c3-style-basic-fg-primary)]">
                {link.name || 'Untitled link'}
              </span>
              <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                {link.linkKind ?? 'File'}
                {link.description ? ` · ${link.description}` : ''}
              </span>
              <div className="pt-1">
                <ExternalAnchor href={withGoogleAccount(link.url, google)}>Open in Drive</ExternalAnchor>
              </div>
            </div>
            <RowActions label={link.name || 'Drive link'} onEdit={() => setEditing(link)} onDelete={() => setDeleting(link)} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Container
      title="Drive links"
      subtitle={google ? `Links open in ${google}` : 'Links open in your current Google account'}
      actions={
        <>
          {google ? <ExternalAnchor href={driveHomeUrl(google)}>Open Drive</ExternalAnchor> : null}
          {addButton}
        </>
      }
    >
      {body}

      <RecordFormModal
        open={editing != null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === 'new' ? 'Add a Google Drive link' : 'Edit Drive link'}
        subtitle="Paste a link to a Drive folder or a Google Doc, Sheet, Slides deck, Form, or file."
        fields={DRIVE_FIELDS}
        initialValues={editing && editing !== 'new' ? toValues(editing) : emptyValues(DRIVE_FIELDS)}
        submitLabel={editing === 'new' ? 'Add link' : 'Save changes'}
        onSubmit={save}
      />
      <ConfirmModal
        open={deleting != null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Remove this Drive link?"
        description={`"${deleting?.name ?? 'This link'}" is removed from the project. The file in Google Drive is not touched.`}
        confirmLabel="Remove"
        onConfirm={async () => {
          if (deleting) await removeRecord(C3_TYPES.driveLink, deleting.id);
          await refresh();
        }}
      />
    </Container>
  );
}
