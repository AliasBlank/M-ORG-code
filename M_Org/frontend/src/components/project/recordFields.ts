/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import type { FieldDef } from '@/components/project/fieldUtils';

/** Form fields for a `Project.SlackChannel`. */
export const SLACK_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Channel name', kind: 'text', required: true, placeholder: 'proj-website-redesign' },
  {
    key: 'channelUrl',
    label: 'Channel link',
    kind: 'url',
    placeholder: 'https://yourteam.slack.com/archives/C0123ABCD',
    helperText: 'In Slack: channel name › Copy link',
  },
  {
    key: 'purpose',
    label: 'What the channel is for',
    kind: 'text',
    fullWidth: true,
    placeholder: 'Daily coordination with the agency',
  },
];

/** Form fields for a `Project.MeetingDoc`. */
export const MEETING_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Meeting title', kind: 'text', required: true, placeholder: 'Weekly sync' },
  { key: 'meetingDate', label: 'Meeting date', kind: 'date' },
  {
    key: 'docUrl',
    label: 'Google Doc link',
    kind: 'url',
    placeholder: 'https://docs.google.com/document/d/…',
  },
  { key: 'attendees', label: 'Attendees', kind: 'text', placeholder: 'Dana Wu, Sam Patel' },
  {
    key: 'notes',
    label: 'Notes, decisions, and action items',
    kind: 'textarea',
    rows: 5,
    placeholder: 'Paste the meeting notes so the summary and agent can use them.',
  },
];

/** Form fields for a `Project.DriveLink`. */
export const DRIVE_FIELDS: FieldDef[] = [
  {
    key: 'url',
    label: 'Google Drive link',
    kind: 'url',
    required: true,
    fullWidth: true,
    placeholder: 'https://drive.google.com/drive/folders/…',
  },
  { key: 'name', label: 'Title', kind: 'text', required: true, placeholder: 'Project folder' },
  { key: 'description', label: "What's in it", kind: 'text', placeholder: 'Briefs, contracts, and exports' },
];

/** Form fields for a `Project.Note`. */
export const NOTE_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Title', kind: 'text', required: true, fullWidth: true, placeholder: 'Project brief' },
  {
    key: 'content',
    label: 'Information',
    kind: 'textarea',
    required: true,
    rows: 8,
    placeholder: 'Goals, scope, budget, stakeholders, decisions… anything the agent should know.',
  },
];

/** Form fields for an `InboxEmail` added by hand. */
export const EMAIL_FIELDS: FieldDef[] = [
  { key: 'fromAddress', label: 'From (email)', kind: 'email', required: true, placeholder: 'dana.wu@acme.co' },
  { key: 'fromName', label: 'From (name)', kind: 'text', placeholder: 'Dana Wu' },
  { key: 'subject', label: 'Subject', kind: 'text', required: true, fullWidth: true },
  { key: 'receivedAt', label: 'Received', kind: 'date', required: true },
  { key: 'body', label: 'Email text', kind: 'textarea', rows: 7, placeholder: 'Paste the email body.' },
];
