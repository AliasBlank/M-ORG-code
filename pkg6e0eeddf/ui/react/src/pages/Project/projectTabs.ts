/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/** The sections of a project page, in tab order. */
export const PROJECT_TABS = ['overview', 'todos', 'agent', 'emails', 'meetings', 'slack', 'drive', 'notes'] as const;

export type ProjectTab = (typeof PROJECT_TABS)[number];

export function isProjectTab(value: string | null): value is ProjectTab {
  return value != null && (PROJECT_TABS as readonly string[]).includes(value);
}
