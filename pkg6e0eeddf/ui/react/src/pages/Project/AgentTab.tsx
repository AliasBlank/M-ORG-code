/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Copy, MessageSquarePlus, Send, Sparkles } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ConfirmModal } from '@/components/project/RecordFormModal';
import { LoadingBlock, Markdown } from '@/components/project/ProjectDisplay';
import type { ChatMessage, Project } from '@/Interfaces';
import { askAgent, clearChat } from '@/lib/projectApi';
import { errorMessage, formatDateTime } from '@/lib/projectFormat';
import { AGENT_SUGGESTIONS } from './agentSuggestions';
import { projectKeys, useChatMessages, useCriticalMarks, useMatchingEmails } from './projectQueries';
import { CriticalFlagButton } from '@/components/project/CriticalFlagButton';

function AssistantAvatar({ working = false }: { working?: boolean }) {
  return (
    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--c3-style-basic-bg-accent)] text-[var(--c3-style-basic-fg-accent)]">
      <Sparkles aria-hidden="true" className={working ? 'size-4 animate-pulse' : 'size-4'} />
    </span>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const { reportError } = useErrorBoundary();
  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded-xs px-1 text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-secondary)] outline-none hover:text-[var(--c3-style-basic-fg-primary)] focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
        } catch (error) {
          reportError(error);
        }
      }}
    >
      {copied ? <Check aria-hidden="true" className="size-3" /> : <Copy aria-hidden="true" className="size-3" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function MessageRow({ message, marks }: { message: ChatMessage; marks: ReturnType<typeof useCriticalMarks> }) {
  const time = formatDateTime(message.meta?.created);
  if (message.role === 'User') {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-sm bg-[var(--c3-style-basic-bg-accent)] px-3 py-2 text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-primary)]">
          {message.content}
        </div>
        {time ? <span className="text-c3-regular-label-l4 text-[var(--c3-style-basic-fg-secondary)]">{time}</span> : null}
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <AssistantAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Markdown>{message.content}</Markdown>
        <div className="flex items-center gap-2">
          {time ? (
            <span className="text-c3-regular-label-l4 text-[var(--c3-style-basic-fg-secondary)]">{time}</span>
          ) : null}
          <CopyButton text={message.content} />
          {!message.id.startsWith('pending-') ? (
            <CriticalFlagButton
              marks={marks}
              target={{
                sourceKind: 'Agent answer',
                sourceId: message.id,
                title: `Agent: ${message.content.replace(/[#*_`>|-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)}`,
                detail: message.content.slice(0, 300),
                sourceDate: message.meta?.created ?? null,
              }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface AgentTabProps {
  project: Project;
  /** A question sent from elsewhere on the page (e.g. the Overview tab); `nonce` makes repeats distinct. */
  incoming: { text: string; nonce: number } | null;
  /** Called once `incoming` has been sent, so a later re-mount does not send it again. */
  onIncomingHandled: () => void;
}

/** Chat with the project's own agent, which only sees this project's information. */
export default function AgentTab({ project, incoming, onIncomingHandled }: AgentTabProps) {
  const projectId = project.id;
  const queryClient = useQueryClient();
  const { reportError } = useErrorBoundary();
  const chat = useChatMessages(projectId);
  const marks = useCriticalMarks(projectId);
  const emails = useMatchingEmails(projectId);
  const [draft, setDraft] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const handledNonce = useRef<number | null>(null);
  const chatKey = projectKeys.owned(projectId, 'chat');

  const { mutate } = useMutation({
    mutationKey: projectKeys.askMutation(projectId),
    mutationFn: (question: string) => askAgent(projectId, question),
    // Show the exchange immediately; the refetch below replaces it with the saved messages.
    onSuccess: (reply: ChatMessage, question: string) => {
      queryClient.setQueryData<ChatMessage[]>(chatKey, (previous) => [
        ...(previous ?? []),
        { id: `pending-${reply.id}`, role: 'User', content: question, meta: { created: reply.meta?.created } },
        reply,
      ]);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: chatKey }),
  });

  // Read the in-flight question from the mutation cache so it still shows after switching tabs and back.
  const pendingQuestions = useMutationState({
    filters: { mutationKey: projectKeys.askMutation(projectId), status: 'pending' },
    select: (mutation) => mutation.state.variables as string,
  });
  const pending = pendingQuestions.length > 0 ? pendingQuestions[pendingQuestions.length - 1] : null;

  const send = useCallback(
    (text: string) => {
      const question = text.trim();
      if (!question) return;
      setFailure(null);
      setDraft('');
      mutate(question, {
        onError: (error) => {
          setFailure(errorMessage(error));
          setDraft(question);
          reportError(error);
        },
      });
    },
    [mutate, reportError]
  );

  // Questions asked from the Overview tab arrive here once each.
  useEffect(() => {
    if (incoming && handledNonce.current !== incoming.nonce) {
      handledNonce.current = incoming.nonce;
      send(incoming.text);
      onIncomingHandled();
    }
  }, [incoming, send, onIncomingHandled]);

  const messages = chat.data ?? [];

  // Keep the newest message in view.
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length, pending]);

  const knows = [
    `${project.meetingDocCount ?? 0} meeting docs`,
    `${project.noteCount ?? 0} notes & files`,
    `${emails.data?.length ?? 0} emails`,
    `${project.slackChannelCount ?? 0} Slack channels`,
    `${project.driveLinkCount ?? 0} Drive links`,
  ].join(' · ');

  return (
    <Card className="h-[calc(100vh-320px)] min-h-[520px] gap-0 p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--c3-style-basic-border-border)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <AssistantAvatar working={!!pending} />
          <div className="flex min-w-0 flex-col">
            <span className="text-c3-bold-heading-h4 text-[var(--c3-style-basic-fg-primary)]">Project agent</span>
            <span className="truncate text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
              Uses only this project&apos;s information: {knows}
            </span>
          </div>
        </div>
        <Button
          variant="ghost"
          appearance="secondary"
          size="sm"
          leadingIcon={<MessageSquarePlus />}
          disabled={messages.length === 0 || !!pending}
          onClick={() => setClearOpen(true)}
        >
          New conversation
        </Button>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {chat.isLoading ? (
          <LoadingBlock label="Loading the conversation…" />
        ) : chat.isError ? (
          <Alert variant="soft" appearance="destructive">
            <AlertAppearanceIcon appearance="destructive" />
            <AlertContent>
              <AlertTitle>The conversation could not be loaded</AlertTitle>
              <AlertDescription>{errorMessage(chat.error)}</AlertDescription>
            </AlertContent>
          </Alert>
        ) : messages.length === 0 && !pending ? (
          <div className="mx-auto flex max-w-xl flex-col items-center gap-4 py-8 text-center">
            <span className="inline-flex size-12 items-center justify-center rounded-full bg-[var(--c3-style-basic-bg-accent)] text-[var(--c3-style-basic-fg-accent)]">
              <Bot aria-hidden="true" className="size-6" />
            </span>
            <div className="flex flex-col gap-1">
              <span className="text-c3-bold-heading-h5 text-[var(--c3-style-basic-fg-primary)]">
                Ask anything about {project.name || 'this project'}
              </span>
              <span className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">
                The agent reads this project&apos;s details, notes and files, meeting docs, Slack channels, Drive
                links, and highlighted emails, and nothing from your other projects. It tells you when something
                isn&apos;t in the project&apos;s information.
              </span>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {AGENT_SUGGESTIONS.map((suggestion) => (
                <Button
                  key={suggestion}
                  variant="soft"
                  appearance="secondary"
                  size="sm"
                  disabled={!!pending}
                  onClick={() => send(suggestion)}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-5">
            {messages.map((message) => (
              <MessageRow key={message.id} message={message} marks={marks} />
            ))}
            {pending ? (
              <>
                <div className="flex justify-end">
                  <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-sm bg-[var(--c3-style-basic-bg-accent)] px-3 py-2 text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-primary)]">
                    {pending}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <AssistantAvatar working />
                  <span className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-secondary)]">
                    Reading the project&apos;s information…
                  </span>
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-[var(--c3-style-basic-border-border)] px-4 py-3">
        {failure ? (
          <Alert variant="soft" appearance="destructive">
            <AlertAppearanceIcon appearance="destructive" />
            <AlertContent>
              <AlertTitle>The agent could not answer</AlertTitle>
              <AlertDescription>{failure}</AlertDescription>
            </AlertContent>
          </Alert>
        ) : null}
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) send(draft);
          }}
        >
          <Textarea
            aria-label="Message the project agent"
            rows={2}
            className="min-h-[44px] flex-1"
            placeholder="Ask about this project… (Enter to send, Shift+Enter for a new line)"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                if (!pending) send(draft);
              }
            }}
          />
          <Button type="submit" leadingIcon={<Send />} disabled={!draft.trim() || !!pending}>
            Send
          </Button>
        </form>
      </div>

      <ConfirmModal
        open={clearOpen}
        onOpenChange={setClearOpen}
        title="Start a new conversation?"
        description="This deletes the current conversation with the project agent. The project's information is not changed."
        confirmLabel="Delete conversation"
        onConfirm={async () => {
          await clearChat(projectId);
          await queryClient.invalidateQueries({ queryKey: chatKey });
        }}
      />
    </Card>
  );
}
