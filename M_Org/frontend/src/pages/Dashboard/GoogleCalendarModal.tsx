/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useState } from 'react';
import { RefreshCw, Unlink } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import type { CalendarSyncResult } from '@/Interfaces';
import { connectGoogleCalendar, disconnectGoogleCalendar, syncGoogleCalendar } from '@/lib/projectApi';
import { errorMessage, formatDateTime } from '@/lib/projectFormat';
import { useGoogleCalendarStatus, useRefreshHome } from '@/pages/Project/projectQueries';

function resultText(result: CalendarSyncResult): string {
  const parts = [`${result.imported ?? 0} new`, `${result.updated ?? 0} updated`, `${result.removed ?? 0} removed`];
  let text = `Synced: ${parts.join(', ')}.`;
  if (result.unassigned)
    text += ` ${result.unassigned} event(s) match no project yet; click one on the calendar to assign it.`;
  if (result.skipped) text += ` ${result.skipped} entr${result.skipped === 1 ? 'y' : 'ies'} could not be read.`;
  return text;
}

/** Connects, syncs, or disconnects Google Calendar through the calendar's secret iCal address. */
export default function GoogleCalendarModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { reportError } = useErrorBoundary();
  const status = useGoogleCalendarStatus();
  const refreshHome = useRefreshHome();
  const [address, setAddress] = useState('');
  const [working, setWorking] = useState<'connect' | 'sync' | 'disconnect' | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAddress('');
      setResult(null);
      setFailure(null);
    }
  }, [open]);

  const run = async (action: 'connect' | 'sync' | 'disconnect') => {
    setWorking(action);
    setFailure(null);
    setResult(null);
    try {
      if (action === 'disconnect') {
        const removed = await disconnectGoogleCalendar();
        setResult(`Disconnected. ${removed} imported event(s) were removed from the calendar.`);
      } else {
        const outcome = action === 'connect' ? await connectGoogleCalendar(address.trim()) : await syncGoogleCalendar();
        setAddress('');
        setResult(resultText(outcome));
      }
      await refreshHome();
    } catch (error) {
      setFailure(errorMessage(error));
      reportError(error);
    } finally {
      setWorking(null);
    }
  };

  const connected = !!status.data?.connected;

  return (
    <Modal open={open} onOpenChange={(next) => !working && onOpenChange(next)}>
      <ModalContent width={620} footerMode="fixed" className="max-h-[90vh] max-w-[96vw]">
        <ModalHeader>
          <ModalTitle>Google Calendar</ModalTitle>
          <ModalSubtitle>
            {connected
              ? `Connected · ${status.data?.eventCount ?? 0} imported events · last synced ${formatDateTime(status.data?.lastSyncedAt) || 'never'}`
              : 'Bring your Google Calendar events onto the project calendar (read-only).'}
          </ModalSubtitle>
        </ModalHeader>
        <ModalBody className="min-h-0 overflow-y-auto">
          <div className="flex flex-col gap-4 text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-primary)]">
            {!connected ? (
              <>
                <ol className="flex list-decimal flex-col gap-1 pl-5 text-[var(--c3-style-basic-fg-secondary)]">
                  <li>Open Google Calendar on the web and go to Settings.</li>
                  <li>
                    Under &quot;Settings for my calendars&quot;, pick the calendar, then open &quot;Integrate
                    calendar&quot;.
                  </li>
                  <li>Copy the &quot;Secret address in iCal format&quot; and paste it below.</li>
                </ol>
                <InputFrame
                  className="w-full"
                  label={<label htmlFor="google-ical">Secret address in iCal format</label>}
                  helperText="Stored on the server as a secret and never shown again. Anyone with it can read the calendar."
                >
                  <Input
                    id="google-ical"
                    type="password"
                    autoComplete="off"
                    value={address}
                    disabled={!!working}
                    placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
                    onChange={(event) => setAddress(event.target.value)}
                  />
                </InputFrame>
              </>
            ) : (
              <p className="text-[var(--c3-style-basic-fg-secondary)]">
                Events from the last 60 days and the next year are imported. Each one goes to the project whose name or
                calendar keywords (set in a project&apos;s Edit dialog) appear in its title or description; the rest
                show in gray until you assign a project. Your project and label choices are kept on every sync.
              </p>
            )}
            {result ? (
              <Alert variant="soft" appearance="success">
                <AlertAppearanceIcon appearance="success" />
                <AlertContent>
                  <AlertDescription>{result}</AlertDescription>
                </AlertContent>
              </Alert>
            ) : null}
            {failure ? (
              <Alert variant="soft" appearance="destructive">
                <AlertAppearanceIcon appearance="destructive" />
                <AlertContent>
                  <AlertTitle>Google Calendar could not be reached</AlertTitle>
                  <AlertDescription>{failure}</AlertDescription>
                </AlertContent>
              </Alert>
            ) : null}
          </div>
        </ModalBody>
        <ModalFooter>
          {connected ? (
            <ModalFooterTertiary>
              <Button
                variant="ghost"
                appearance="danger"
                leadingIcon={<Unlink />}
                loading={working === 'disconnect'}
                disabled={!!working}
                onClick={() => run('disconnect')}
              >
                Disconnect
              </Button>
            </ModalFooterTertiary>
          ) : null}
          <ModalFooterActions className="gap-2">
            <Button variant="outline" appearance="secondary" disabled={!!working} onClick={() => onOpenChange(false)}>
              Close
            </Button>
            {connected ? (
              <Button
                leadingIcon={<RefreshCw />}
                loading={working === 'sync'}
                disabled={!!working}
                onClick={() => run('sync')}
              >
                Sync now
              </Button>
            ) : (
              <Button
                loading={working === 'connect'}
                disabled={!!working || !address.trim()}
                onClick={() => run('connect')}
              >
                Connect and import
              </Button>
            )}
          </ModalFooterActions>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
