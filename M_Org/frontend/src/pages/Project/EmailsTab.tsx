/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AtSign, ChevronDown, ChevronUp, Inbox, Mail, Plus, Tag } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Container } from '@/components/ui/container';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ChipsInput } from '@/components/project/ChipsInput';
import { EmptyBlock, HighlightedText, LoadingBlock } from '@/components/project/ProjectDisplay';
import { RecordFormModal } from '@/components/project/RecordFormModal';
import { EMAIL_FIELDS } from '@/components/project/recordFields';
import type { EmailMatch, Project } from '@/Interfaces';
import { C3_TYPES, createRecord, updateRecord } from '@/lib/projectApi';
import {
  blankToUndefined,
  errorMessage,
  formatDateTime,
  fromDateInput,
  initialsOf,
  todayInput,
} from '@/lib/projectFormat';
import { projectKeys, useCriticalMarks, useInboxCount, useMatchingEmails, useRefreshProject } from './projectQueries';
import { CriticalFlagButton } from '@/components/project/CriticalFlagButton';

type Rules = Pick<Project, 'emailKeywords' | 'emailSenders'>;

function EmailRow({
  match,
  keywords,
  marks,
}: {
  match: EmailMatch;
  keywords: string[];
  marks: ReturnType<typeof useCriticalMarks>;
}) {
  const [expanded, setExpanded] = useState(false);
  const { email } = match;
  const matchedKeywords = match.matchedKeywords ?? [];
  const matchedSenders = match.matchedSenders ?? [];
  const body = email.body ?? '';
  const long = body.length > 280;

  return (
    <li className="flex gap-3 py-4 first:pt-0 last:pb-0">
      <Avatar type="initials" shape="circle" initials={initialsOf(email.fromName || email.fromAddress)} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
              {email.fromName || email.fromAddress}
            </span>
            <span className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
              {email.fromAddress}
            </span>
            {matchedSenders.length > 0 ? (
              <Badge variant="soft" appearance="accent" size="sm" leadingIcon={<AtSign />}>
                Sender: {matchedSenders.join(', ')}
              </Badge>
            ) : null}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
            {formatDateTime(email.receivedAt)}
            <CriticalFlagButton
              marks={marks}
              target={{
                sourceKind: 'Email',
                sourceId: email.id,
                title: email.subject,
                detail: `From ${email.fromName || email.fromAddress}: ${(email.body ?? '').slice(0, 240)}`,
                sourceDate: email.receivedAt,
              }}
            />
          </span>
        </div>
        <span className="text-c3-bold-body-p2 text-[var(--c3-style-basic-fg-primary)]">
          <HighlightedText text={email.subject} terms={keywords} />
        </span>
        {body ? (
          <p
            className={
              expanded
                ? 'whitespace-pre-wrap break-words text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]'
                : 'line-clamp-2 break-words text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]'
            }
          >
            <HighlightedText text={body} terms={keywords} />
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-1.5">
          {matchedKeywords.map((keyword) => (
            <Badge key={keyword} variant="soft" appearance="warning" size="sm" leadingIcon={<Tag />}>
              {keyword}
            </Badge>
          ))}
          {long ? (
            <Button
              variant="ghost"
              appearance="accent"
              size="sm"
              trailingIcon={expanded ? <ChevronUp /> : <ChevronDown />}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? 'Show less' : 'Show full email'}
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** Email rules (keywords and senders) for the project and the inbox emails they highlight. */
export default function EmailsTab({ project }: { project: Project }) {
  const projectId = project.id;
  const queryClient = useQueryClient();
  const { reportError } = useErrorBoundary();
  const refresh = useRefreshProject(projectId);
  const emails = useMatchingEmails(projectId);
  const inboxCount = useInboxCount();
  const marks = useCriticalMarks(projectId);
  const [addOpen, setAddOpen] = useState(false);
  const [trackSender, setTrackSender] = useState(true);
  const [rulesError, setRulesError] = useState<string | null>(null);

  const keywords = project.emailKeywords ?? [];
  const senders = project.emailSenders ?? [];

  const saveRules = useMutation({
    mutationFn: (rules: Rules) =>
      updateRecord(C3_TYPES.project, { id: projectId, ...rules }, ['emailKeywords', 'emailSenders']),
    onSettled: refresh,
  });

  const changeRules = (rules: Rules) => {
    setRulesError(null);
    // Show the new rules right away; the refresh afterwards brings back the saved values and new matches.
    queryClient.setQueryData<Project | null>(projectKeys.detail(projectId), (previous) =>
      previous ? { ...previous, ...rules } : previous
    );
    saveRules.mutate(rules, {
      onError: (error) => {
        setRulesError(errorMessage(error));
        reportError(error);
      },
    });
  };

  const matches = emails.data ?? [];
  const noRules = keywords.length + senders.length === 0;

  let list: React.ReactNode;
  if (emails.isLoading) {
    list = <LoadingBlock label="Finding matching emails…" />;
  } else if (emails.isError) {
    list = (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>Emails could not be loaded</AlertTitle>
          <AlertDescription>{errorMessage(emails.error)}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  } else if (noRules) {
    list = (
      <EmptyBlock
        icon={Mail}
        title="No email rules yet"
        description="Add keywords or senders above and matching emails will be highlighted here."
      />
    );
  } else if (matches.length === 0) {
    list = (
      <EmptyBlock
        icon={Inbox}
        title="No matching emails"
        description="None of the emails in your inbox match these keywords or senders yet."
      />
    );
  } else {
    list = (
      <ul className="flex flex-col divide-y divide-[var(--c3-style-basic-border-border)]">
        {matches.map((match) => (
          <EmailRow key={match.email.id} match={match} keywords={keywords} marks={marks} />
        ))}
      </ul>
    );
  }

  const inboxTotal = inboxCount.data;
  const subtitle =
    noRules || emails.isLoading
      ? 'Emails in your inbox that match this project’s rules'
      : `${matches.length}${matches.length === 50 ? '+' : ''} of ${inboxTotal ?? '…'} inbox emails match, newest first`;

  return (
    <div className="flex flex-col gap-6">
      <Container title="Email rules" subtitle="Highlight emails by keyword or by sender">
        <p className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
          An email is highlighted when a keyword starts a word in its subject or body, or when one of these senders
          appears in its from address or name. Matching ignores upper and lower case.
        </p>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChipsInput
            id="email-rule-keywords"
            label="Keywords"
            leftIcon={<Tag />}
            placeholder="Add a keyword or phrase"
            values={keywords}
            onChange={(next) => changeRules({ emailKeywords: next, emailSenders: senders })}
          />
          <ChipsInput
            id="email-rule-senders"
            label="Senders"
            leftIcon={<AtSign />}
            placeholder="Add an email, domain, or name"
            values={senders}
            onChange={(next) => changeRules({ emailKeywords: keywords, emailSenders: next })}
          />
        </div>
        {saveRules.isPending ? (
          <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">Saving rules…</span>
        ) : null}
        {rulesError ? (
          <Alert variant="soft" appearance="destructive">
            <AlertAppearanceIcon appearance="destructive" />
            <AlertContent>
              <AlertTitle>The rules could not be saved</AlertTitle>
              <AlertDescription>{rulesError}</AlertDescription>
            </AlertContent>
          </Alert>
        ) : null}
      </Container>

      <Container
        title="Highlighted emails"
        subtitle={subtitle}
        actions={
          <Button
            variant="outline"
            appearance="secondary"
            size="sm"
            leadingIcon={<Plus />}
            onClick={() => {
              setTrackSender(true);
              setAddOpen(true);
            }}
          >
            Add email
          </Button>
        }
      >
        <Alert variant="soft" appearance="info">
          <AlertAppearanceIcon appearance="info" />
          <AlertContent>
            <AlertDescription>
              Your mailbox isn&apos;t synced yet, so the inbox holds emails added here (plus the demo emails). Use
              Add email to paste one in.
            </AlertDescription>
          </AlertContent>
        </Alert>
        {list}
      </Container>

      <RecordFormModal
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add an email"
        subtitle="Paste an email into your inbox. It is highlighted in every project whose rules it matches."
        fields={EMAIL_FIELDS}
        initialValues={{ fromAddress: '', fromName: '', subject: '', receivedAt: todayInput(), body: '' }}
        submitLabel="Add email"
        extra={
          <Checkbox
            checked={trackSender}
            onCheckedChange={(value) => setTrackSender(value === true)}
            label="Also highlight emails from this sender in this project"
          />
        }
        onSubmit={async (values) => {
          const fromAddress = values.fromAddress.trim();
          // Today's emails keep the current time; older ones are pinned to midday so the date reads the same everywhere.
          const receivedAt =
            values.receivedAt === todayInput()
              ? new Date().toISOString()
              : (fromDateInput(values.receivedAt) ?? new Date().toISOString()).replace('T00:00:00Z', 'T12:00:00Z');
          await createRecord(C3_TYPES.inboxEmail, {
            fromAddress,
            fromName: blankToUndefined(values.fromName),
            subject: values.subject.trim(),
            body: blankToUndefined(values.body),
            receivedAt,
          });
          const alreadyTracked = senders.some((sender) =>
            `${fromAddress} ${values.fromName}`.toLowerCase().includes(sender.toLowerCase())
          );
          if (trackSender && !alreadyTracked) {
            await updateRecord(
              C3_TYPES.project,
              { id: projectId, emailKeywords: keywords, emailSenders: [...senders, fromAddress] },
              ['emailKeywords', 'emailSenders']
            );
          }
          await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: projectKeys.inboxCount })]);
        }}
      />
    </div>
  );
}
