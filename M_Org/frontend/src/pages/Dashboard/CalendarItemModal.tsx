/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, MapPin } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalFooterActions,
  ModalHeader,
  ModalTitle,
} from '@/components/ui/modal';
import { ProjectColorDot } from '@/components/project/ProjectColor';
import type { CalendarItem } from '@/Interfaces';
import { formatLongDay, fromDayKey, itemDayKeys, timeLabel } from '@/lib/calendarDates';
import { projectColor } from '@/lib/projectColors';
import { isHttpUrl } from '@/lib/projectFormat';
import { EventKindIcon } from '@/components/project/EventKindIcon';

const SOURCE_NOTE: Record<CalendarItem['source'], string> = {
  Event: 'Calendar event',
  'Meeting doc': "From the project's meeting docs",
  'Project start': "The project's start date",
  'Project target': "The project's target date",
};

interface CalendarItemModalProps {
  item: CalendarItem | null;
  onClose: () => void;
  onEdit: (item: CalendarItem) => void;
}

/** Details of one calendar item, with ways to edit it or open its project. */
export default function CalendarItemModal({ item, onClose, onEdit }: CalendarItemModalProps) {
  const navigate = useNavigate();
  if (!item) return null;

  const days = itemDayKeys(item);
  const when =
    days.length > 1
      ? `${formatLongDay(fromDayKey(days[0]))} – ${formatLongDay(fromDayKey(days[days.length - 1]))}`
      : formatLongDay(fromDayKey(days[0]));
  const projectId = item.project?.id;
  const openProject = (tab?: string) => {
    if (!projectId) return;
    onClose();
    navigate(`/projects/${encodeURIComponent(projectId)}${tab ? `?tab=${tab}` : ''}`);
  };

  return (
    <Modal open onOpenChange={(open) => !open && onClose()}>
      <ModalContent width={520} className="max-w-[96vw]">
        <ModalHeader>
          <ModalTitle>{item.title}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <div className="flex flex-col gap-3 text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-primary)]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="soft"
                appearance={item.eventKind === 'Deadline' ? 'danger' : 'secondary'}
                size="sm"
                leadingIcon={<EventKindIcon kind={item.eventKind} className="size-3" />}
              >
                {item.eventKind}
              </Badge>
              {item.project ? (
                <span className="inline-flex items-center gap-1.5">
                  <ProjectColorDot color={projectColor(item.project)} />
                  {item.project.name}
                </span>
              ) : (
                <span className="text-[var(--c3-style-basic-fg-secondary)]">No project yet</span>
              )}
            </div>
            <span className="inline-flex items-start gap-2">
              <CalendarDays
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-[var(--c3-style-basic-fg-secondary)]"
              />
              <span>
                {when}
                <br />
                <span className="text-[var(--c3-style-basic-fg-secondary)]">{timeLabel(item)}</span>
              </span>
            </span>
            {item.location ? (
              <span className="inline-flex items-start gap-2 break-words">
                <MapPin
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-[var(--c3-style-basic-fg-secondary)]"
                />
                {isHttpUrl(item.location) ? (
                  <a
                    href={item.location}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 break-all text-[var(--c3-style-basic-fg-accent)] hover:underline"
                  >
                    {item.location}
                  </a>
                ) : (
                  item.location
                )}
              </span>
            ) : null}
            {item.description ? (
              <p className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words text-[var(--c3-style-basic-fg-secondary)]">
                {item.description}
              </p>
            ) : null}
            <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
              {item.origin === 'Google Calendar' ? 'Imported from Google Calendar' : SOURCE_NOTE[item.source]}
            </span>
          </div>
        </ModalBody>
        <ModalFooter>
          <ModalFooterActions className="gap-2">
            {projectId ? (
              <Button
                variant="outline"
                appearance="secondary"
                onClick={() => openProject(item.source === 'Meeting doc' ? 'meetings' : undefined)}
              >
                {item.source === 'Meeting doc' ? 'Open meeting doc' : 'Open project'}
              </Button>
            ) : null}
            {item.source === 'Event' ? (
              <Button
                onClick={() => {
                  onClose();
                  onEdit(item);
                }}
              >
                {item.origin === 'Google Calendar'
                  ? item.project
                    ? 'Change project or label'
                    : 'Assign a project'
                  : 'Edit event'}
              </Button>
            ) : (
              <Button variant="outline" appearance="secondary" onClick={onClose}>
                Close
              </Button>
            )}
          </ModalFooterActions>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
