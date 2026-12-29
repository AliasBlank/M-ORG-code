/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  CircleCheck,
  Copy,
  FolderKanban,
  KeyRound,
  ListTodo,
  LogOut,
  Pencil,
  Presentation,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InputFrame } from '@/components/ui/input-frame';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { DetailRow } from '@/components/project/FieldInputs';
import { LoadingBlock } from '@/components/project/ProjectDisplay';
import type { AccountSummary } from '@/Interfaces';
import { MAX_NAME_LENGTH } from '@/lib/projectApi';
import { errorMessage, formatDate, formatRelative } from '@/lib/projectFormat';
import { cn } from '@/lib/utils';
import { projectKeys, useAccountSummary, useUpdateAccountName } from '@/pages/Project/projectQueries';
import { useAuth } from '@/contexts/AuthContext';

/** Up to two initials from the user's name, or the first character of their email or id. */
function initialsFor(account?: AccountSummary): string {
  if (!account) return '';
  const fromParts = [account.firstName, account.lastName]
    .filter((part): part is string => !!part?.trim())
    .map((part) => part.trim()[0]);
  if (fromParts.length) return fromParts.join('').toUpperCase();
  const name = (account.displayName ?? '').trim();
  if (name && !name.includes('@')) {
    const words = name.split(/\s+/);
    return ((words[0]?.[0] ?? '') + (words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '')).toUpperCase();
  }
  return (name || account.email || account.userId || '?')[0].toUpperCase();
}

/** "C3.EnvAdmin" → "Env Admin". */
function roleLabel(role: string): string {
  return role
    .replace(/^C3\./, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .trim();
}

/** A maize circle with the user's initials. */
function Initials({ value, size }: { value: string; size: 'sm' | 'lg' }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--michigan-maize)] font-bold text-[var(--michigan-blue)]',
        size === 'sm' ? 'size-8 text-c3-bold-label-l3' : 'size-14 text-c3-bold-heading-h4',
      )}
    >
      {value || <UserRound className={size === 'sm' ? 'size-4' : 'size-6'} />}
    </span>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof ListTodo; label: string; value?: number }) {
  return (
    <div className="flex flex-col gap-1 rounded-sm border border-[var(--c3-style-basic-border-border)] p-3">
      <span className="inline-flex items-center gap-1.5 text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-secondary)]">
        <Icon aria-hidden="true" className="size-3.5 text-[var(--c3-style-basic-fg-accent)]" />
        {label}
      </span>
      <span className="text-c3-bold-heading-h4 text-[var(--c3-style-basic-fg-primary)]">{value ?? 0}</span>
    </div>
  );
}

/** The user id with a button that copies it. */
function CopyableId({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const id = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(id);
  }, [copied]);

  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="min-w-0 truncate font-mono text-c3-regular-body-p3">{value}</span>
      <Button
        variant="ghost"
        appearance="secondary"
        size="icon-sm"
        aria-label={copied ? 'Copied' : 'Copy user ID'}
        title={copied ? 'Copied' : 'Copy user ID'}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          } catch {
            // Clipboard access can be blocked (for example in an embedded preview); the id stays selectable.
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </span>
  );
}

/** Messages the server sends for invalid names; shown on their own instead of the full server error. */
const SERVER_NAME_ERRORS = ['Enter a first name.', 'First name can be at most', 'Last name can be at most'];

function nameError(error: unknown): string {
  const message = errorMessage(error);
  const known = SERVER_NAME_ERRORS.find((text) => message.includes(text));
  if (!known) return message;
  return known.endsWith('.') ? known : `${known} ${MAX_NAME_LENGTH} characters.`;
}

/** Edits the name the user is shown by in M-ORG, or goes back to the name from their sign-in. */
function NameEditor({ account, onDone }: { account: AccountSummary; onDone: () => void }) {
  const { reportError } = useErrorBoundary();
  const update = useUpdateAccountName();
  const [firstName, setFirstName] = useState(account.firstName ?? '');
  const [lastName, setLastName] = useState(account.lastName ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = (first: string, last: string) => {
    setError(null);
    update.mutate(
      { firstName: first, lastName: last },
      {
        onSuccess: onDone,
        onError: (failure) => {
          setError(nameError(failure));
          reportError(failure);
        },
      },
    );
  };

  const firstMissing = !firstName.trim();
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (firstMissing) {
          setError('Enter a first name.');
          return;
        }
        save(firstName.trim(), lastName.trim());
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <InputFrame
          className="w-full min-w-0"
          label={<label htmlFor="account-first-name">First name</label>}
          appearance={error && firstMissing ? 'danger' : 'default'}
          disabled={update.isPending}
        >
          <Input
            id="account-first-name"
            autoFocus
            autoComplete="given-name"
            maxLength={MAX_NAME_LENGTH}
            value={firstName}
            appearance={error && firstMissing ? 'danger' : 'default'}
            disabled={update.isPending}
            onChange={(event) => setFirstName(event.target.value)}
          />
        </InputFrame>
        <InputFrame
          className="w-full min-w-0"
          label={<label htmlFor="account-last-name">Last name</label>}
          disabled={update.isPending}
        >
          <Input
            id="account-last-name"
            autoComplete="family-name"
            maxLength={MAX_NAME_LENGTH}
            value={lastName}
            disabled={update.isPending}
            onChange={(event) => setLastName(event.target.value)}
          />
        </InputFrame>
      </div>
      {error ? (
        <span role="alert" className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-danger)]">
          {error}
        </span>
      ) : (
        <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
          Shown across M-ORG. Your sign-in account is not changed.
        </span>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {account.hasCustomName ? (
          <Button
            type="button"
            variant="ghost"
            appearance="secondary"
            size="sm"
            disabled={update.isPending}
            title={account.signInName ? `Go back to "${account.signInName}"` : undefined}
            onClick={() => save('', '')}
          >
            Use sign-in name
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            appearance="secondary"
            size="sm"
            disabled={update.isPending}
            onClick={onDone}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={update.isPending}>
            Save name
          </Button>
        </div>
      </div>
    </form>
  );
}

function AccountDetails({
  account,
  onNavigate,
  onSignOut,
}: {
  account: AccountSummary;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
}) {
  const { updateSettings } = useAuth();
  const [editingKey, setEditingKey] = useState(false);
  const [geminiKey, setGeminiKey] = useState('');
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState(false);
  const roles = account.roles ?? [];
  const [editingName, setEditingName] = useState(false);
  return (
    <div className="flex flex-col">
      {editingName ? (
        <div className="flex flex-col gap-3 border-b border-[var(--c3-style-basic-border-border)] p-4">
          <span className="flex items-center gap-3">
            <Initials value={initialsFor(account)} size="sm" />
            <span className="text-c3-bold-label-l1 text-[var(--c3-style-basic-fg-primary)]">Change your name</span>
          </span>
          <NameEditor account={account} onDone={() => setEditingName(false)} />
        </div>
      ) : (
        <div className="flex items-center gap-3 border-b border-[var(--c3-style-basic-border-border)] p-4">
          <Initials value={initialsFor(account)} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-c3-bold-heading-h5 text-[var(--c3-style-basic-fg-primary)]">
              {account.displayName || account.userId}
            </span>
            {account.email ? (
              <span className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                {account.email}
              </span>
            ) : null}
            {account.isAdmin ? (
              <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-[var(--c3-style-basic-bg-accent)] px-2 py-0.5 text-c3-bold-label-l4 text-[var(--c3-style-basic-fg-accent)]">
                <ShieldCheck aria-hidden="true" className="size-3" />
                Administrator
              </span>
            ) : null}
          </div>
          <Button
            variant="ghost"
            appearance="secondary"
            size="icon-sm"
            className="self-start"
            aria-label="Change your name"
            title="Change your name"
            onClick={() => setEditingName(true)}
          >
            <Pencil />
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-3 border-b border-[var(--c3-style-basic-border-border)] p-4">
        <span className="text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">Your M-ORG activity</span>
        <div className="grid grid-cols-2 gap-2">
          <Stat icon={FolderKanban} label="Active projects" value={account.activeProjectCount} />
          <Stat icon={ListTodo} label="Open to-dos" value={account.openTodoCount} />
          <Stat icon={Sparkles} label="Ready for review" value={account.reviewTodoCount} />
          <Stat icon={CircleCheck} label="Completed to-dos" value={account.completedTodoCount} />
        </div>
        <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
          {account.projectsCreated ?? 0} of {account.projectCount ?? 0} project{account.projectCount === 1 ? '' : 's'}{' '}
          created by you
          {account.lastActivityAt ? ` · last change ${formatRelative(account.lastActivityAt)}` : ''}
        </span>
      </div>

      <div className="flex flex-col gap-3 border-b border-[var(--c3-style-basic-border-border)] p-4">
        <DetailRow label="Username (for sharing)">
          <CopyableId value={account.username ? `@${account.username}` : account.userId} />
        </DetailRow>
        <DetailRow label="Gemini AI Key">
          {editingKey ? (
            <div className="flex flex-col gap-1.5 mt-1">
              <input
                type="password"
                placeholder="Paste GEMINI_API_KEY (AIza...)"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                className="w-full rounded border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] px-2 py-1 text-xs"
              />
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  loading={savingKey}
                  onClick={async () => {
                    setSavingKey(true);
                    setKeyStatus(null);
                    try {
                      await updateSettings({ geminiApiKey: geminiKey });
                      setGeminiKey('');
                      setEditingKey(false);
                      setKeyStatus(geminiKey ? 'Gemini key saved.' : 'Personal key cleared.');
                    } catch (e) {
                      setKeyStatus(e instanceof Error ? e.message : 'Failed to save key.');
                    } finally {
                      setSavingKey(false);
                    }
                  }}
                >
                  Save
                </Button>
                <Button variant="ghost" appearance="secondary" size="sm" onClick={() => setEditingKey(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--c3-style-basic-fg-secondary)]">
                {account.geminiApiKeySet ? 'Personal key saved' : 'Using server .env key'}
              </span>
              <Button variant="ghost" appearance="secondary" size="sm" leadingIcon={<KeyRound />} onClick={() => setEditingKey(true)}>
                {account.geminiApiKeySet ? 'Change' : 'Set key'}
              </Button>
            </div>
          )}
          {keyStatus ? <span className="text-[11px] text-emerald-600 dark:text-emerald-400">{keyStatus}</span> : null}
        </DetailRow>
        <DetailRow label={roles.length === 1 ? 'Role' : 'Roles'}>
          {roles.length ? (
            <span className="flex flex-wrap gap-1">
              {roles.map((role) => (
                <span
                  key={role}
                  title={role}
                  className="rounded-full bg-[var(--c3-style-basic-bg-secondary)] px-2 py-0.5 text-c3-regular-label-l4 text-[var(--c3-style-basic-fg-primary)]"
                >
                  {roleLabel(role)}
                </span>
              ))}
            </span>
          ) : (
            'No roles assigned'
          )}
        </DetailRow>
        <div className="grid grid-cols-2 gap-3">
          <DetailRow label="Using M-ORG since">
            {account.memberSince ? formatDate(account.memberSince) : 'No projects yet'}
          </DetailRow>
          <DetailRow label="Workspace">
            <span className="break-all">
              {[account.environment, account.application].filter(Boolean).join(' / ') || 'Unknown'}
            </span>
          </DetailRow>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 p-3">
        <Button
          variant="ghost"
          appearance="secondary"
          size="sm"
          leadingIcon={<ListTodo />}
          onClick={() => onNavigate('/')}
        >
          My to-dos
        </Button>
        <Button
          variant="ghost"
          appearance="secondary"
          size="sm"
          leadingIcon={<Presentation />}
          onClick={() => onNavigate('/documentation')}
        >
          Documentation
        </Button>
        <Button
          variant="ghost"
          appearance="danger"
          size="sm"
          leadingIcon={<LogOut />}
          onClick={onSignOut}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}

/**
 * The account button at the top right: the signed-in user's initials and first name. It opens a panel with their
 * name, email, roles, user id, workspace, and M-ORG activity, from {@link AccountSummary}.
 */
export default function AccountMenu() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const { logout } = useAuth();
  const account = useAccountSummary();
  const data = account.data;
  const shortName =
    data?.firstName || (data?.displayName && !data.displayName.includes('@') ? data.displayName.split(/\s+/)[0] : '');

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // The counts change as you work, so they are refreshed whenever the panel opens.
        if (next) void queryClient.invalidateQueries({ queryKey: projectKeys.account });
      }}
    >
      <PopoverTrigger
        aria-label={data ? `Account: ${data.displayName || data.userId}` : 'Account'}
        className="inline-flex items-center gap-2 rounded-full py-0.5 pl-0.5 pr-2 text-[var(--c3-style-basic-fg-primary)] outline-none transition-colors hover:bg-[color-mix(in_srgb,var(--michigan-maize)_14%,transparent)] focus-visible:shadow-[0_0_0_2px_var(--michigan-maize)] data-[state=open]:bg-[color-mix(in_srgb,var(--michigan-maize)_18%,transparent)]"
      >
        <Initials value={initialsFor(data)} size="sm" />
        {shortName ? (
          <span className="hidden max-w-32 truncate text-c3-bold-label-l2 sm:inline">{shortName}</span>
        ) : null}
        <ChevronDown aria-hidden="true" className="hidden size-4 sm:inline" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(360px,calc(100vw-16px))] overflow-hidden rounded-sm border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] p-0 shadow-lg"
      >
        {account.isLoading ? (
          <div className="p-4">
            <LoadingBlock label="Loading your account…" />
          </div>
        ) : account.isError || !data ? (
          <div className="flex flex-col gap-1 p-4">
            <span className="text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
              Account details could not be loaded
            </span>
            <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-danger)]">
              {account.isError ? errorMessage(account.error) : 'No account information was returned.'}
            </span>
          </div>
        ) : (
          <AccountDetails
            account={data}
            onNavigate={(path) => {
              setOpen(false);
              navigate(path);
            }}
            onSignOut={async () => {
              setOpen(false);
              await logout();
              queryClient.clear();
              navigate('/');
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
