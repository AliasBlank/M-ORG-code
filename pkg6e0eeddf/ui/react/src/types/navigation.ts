/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import type { LucideIcon } from 'lucide-react';

export interface NavigationItem {
  id: string;
  path: string;
  icon: LucideIcon;
  iconActive?: LucideIcon;
  label: string;
  tooltip: string;
  badge?: number;
  disabled?: boolean;
  /** Other route prefixes that also mark this item active (e.g. detail pages under a list page). */
  activePathPrefixes?: string[];
  /** Where the item sits in the side navigation: with the main items (default) or at the bottom, above the theme toggle. */
  placement?: 'top' | 'bottom';
}

export interface NavigationConfig {
  items: NavigationItem[];
}
