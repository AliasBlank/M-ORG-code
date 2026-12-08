/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useState } from 'react';
import { Hash, Plus } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { emptyValues, FieldValues } from '@/components/project/fieldUtils';
import { EmptyBlock, ExternalAnchor, LoadingBlock, RowActions } from '@/components/project/ProjectDisplay';
import { ConfirmModal, RecordFormModal } from '@/components/project/RecordFormModal';
import { SLACK_FIELDS } from '@/components/project/recordFields';
import type { Project, SlackChannel } from '@/Interfaces';
import { C3_TYPES, createRecord, removeRecord, updateRecord } from '@/lib/projectApi';
import { blankToNull, cleanChannelName, errorMessage } from '@/lib/projectFormat';
import { useRefreshProject, useSlackChannels } from './projectQueries';

function toValues(channel: SlackChannel): FieldValues {
  return { name: channel.name ?? '', channelUrl: channel.channelUrl ?? '', purpose: channel.purpose ?? '' };
}

/** The Slack channels connected to the project. */
export default function SlackTab({ project }: { project: Project }) {
  const projectId = project.id;
  const channels = useSlackChannels(projectId);
  const refresh = useRefreshProject(projectId);
  const [editing, setEditing] = useState<SlackChannel | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SlackChannel | null>(null);

  const save = async (values: FieldValues) => {
    const fields = {
      name: cleanChannelName(values.name),
      channelUrl: blankToNull(values.channelUrl),
      purpose: blankToNull(values.purpose),
    };
    if (editing === 'new' || editing == null) {
      await createRecord(C3_TYPES.slackChannel, { project: { id: projectId }, ...fields });
    } else {
      await updateRecord(C3_TYPES.slackChannel, { id: editing.id, ...fields }, Object.keys(fields));
    }
    await refresh();
  };

  const addButton = (
    <Button variant="outline" appearance="secondary" size="sm" leadingIcon={<Plus />} onClick={() => setEditing('new')}>
      Connect channel
    </Button>
  );

  let body: React.ReactNode;
  if (channels.isLoading) {
    body = <LoadingBlock label="Loading Slack channels…" />;
  } else if (channels.isError) {
    body = (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>Slack channels could not be loaded</AlertTitle>
          <AlertDescription>{errorMessage(channels.error)}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  } else if ((channels.data ?? []).length === 0) {
    body = (
      <EmptyBlock
        icon={Hash}
        title="No Slack channels connected"
        description="Connect the channels where this project is discussed so they're one click away."
        action={addButton}
      />
    );
  } else {
    body = (
      <ul className="flex flex-col divide-y divide-[var(--c3-style-basic-border-border)]">
        {(channels.data ?? []).map((channel) => (
          <li key={channel.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-sm bg-[var(--c3-style-basic-bg-secondary)] text-[var(--c3-style-basic-fg-secondary)]">
              <Hash aria-hidden="true" className="size-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-c3-bold-label-l1 text-[var(--c3-style-basic-fg-primary)]">
                #{channel.name || 'unnamed'}
              </span>
              <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                {channel.purpose || 'No purpose noted'}
              </span>
            </div>
            <RowActions
              label={`#${channel.name ?? 'channel'}`}
              onEdit={() => setEditing(channel)}
              onDelete={() => setDeleting(channel)}
            >
              <ExternalAnchor href={channel.channelUrl}>Open in Slack</ExternalAnchor>
            </RowActions>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Container title="Slack channels" subtitle="Where this project is discussed" actions={addButton}>
      <Alert variant="soft" appearance="info">
        <AlertAppearanceIcon appearance="info" />
        <AlertContent>
          <AlertDescription>
            Channels are linked, not synced yet: the agent knows each channel&apos;s name and purpose, but not its
            messages. Paste important threads into Notes &amp; files to share them with the agent.
          </AlertDescription>
        </AlertContent>
      </Alert>
      {body}

      <RecordFormModal
        open={editing != null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === 'new' ? 'Connect a Slack channel' : 'Edit Slack channel'}
        fields={SLACK_FIELDS}
        initialValues={editing && editing !== 'new' ? toValues(editing) : emptyValues(SLACK_FIELDS)}
        submitLabel={editing === 'new' ? 'Connect channel' : 'Save changes'}
        onSubmit={save}
      />
      <ConfirmModal
        open={deleting != null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Disconnect this channel?"
        description={`#${deleting?.name ?? 'channel'} is removed from this project. Nothing changes in Slack.`}
        confirmLabel="Disconnect"
        onConfirm={async () => {
          if (deleting) await removeRecord(C3_TYPES.slackChannel, deleting.id);
          await refresh();
        }}
      />
    </Container>
  );
}
