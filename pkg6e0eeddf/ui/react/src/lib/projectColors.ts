/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import type React from 'react';

import type { Project } from '@/Interfaces';

/**
 * A project's color is user data, so it reaches CSS through a custom property; Tailwind classes such as
 * `bg-[var(--project-color)]` then use it.
 */
export function projectColorStyle(color: string): React.CSSProperties {
  return { '--project-color': color } as React.CSSProperties;
}

/**
 * Suggested starting colors for projects, led by Michigan Blue and Maize and followed by the University of
 * Michigan's secondary palette. These are user data (stored on `Project.color`), not theme colors; the user can
 * replace any of them with the full color picker.
 */
export const PROJECT_COLOR_SUGGESTIONS = [
  '#00274c',
  '#ffcb05',
  '#2f65a7',
  '#00b2a9',
  '#d86018',
  '#9a3324',
  '#702082',
  '#a5a508',
  '#3b6e8f',
  '#c99700',
  '#655a52',
  '#989c97',
];

const HEX = /^#[0-9a-f]{6}$/i;

export function isHexColor(value?: string | null): value is string {
  return !!value && HEX.test(value);
}

/** Normalizes "#ABC" / "abc123" style input to "#aabbcc", or null when it is not a color. */
export function normalizeHex(value: string): string | null {
  let hex = value.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.split('').map((char) => char + char).join('');
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null;
}

/** The project's color, or a stable suggested color derived from its id when none was chosen yet. */
export function projectColor(project?: Pick<Project, 'id' | 'color'> | null): string {
  if (isHexColor(project?.color)) return project.color;
  const id = project?.id ?? '';
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  return id ? PROJECT_COLOR_SUGGESTIONS[hash % PROJECT_COLOR_SUGGESTIONS.length] : '#94a3b8';
}

/** A suggested color for a new project, preferring ones no existing project uses. */
export function nextProjectColor(projects: Pick<Project, 'color'>[]): string {
  const used = new Set(projects.map((project) => project.color?.toLowerCase()));
  return PROJECT_COLOR_SUGGESTIONS.find((color) => !used.has(color)) ?? PROJECT_COLOR_SUGGESTIONS[projects.length % 12];
}

/** Whether a `#rrggbb` color is light enough that dark text reads better on it than white text. */
export function isLightColor(color: string): boolean {
  if (!isHexColor(color)) return true;
  const channel = (offset: number) => {
    const value = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  // Contrast with white vs. with Michigan Blue (luminance ≈ 0.02).
  return (luminance + 0.05) / 0.07 > 1.05 / (luminance + 0.05);
}
