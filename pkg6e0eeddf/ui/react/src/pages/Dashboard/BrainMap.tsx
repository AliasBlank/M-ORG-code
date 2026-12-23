/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useId, useMemo, useRef } from 'react';

import type { Project } from '@/Interfaces';
import {
  BRAIN_STEM,
  BRAIN_STEM_LINES,
  BRAIN_VIEWBOX,
  brainRegions,
  CEREBELLUM,
  CEREBELLUM_FOLIA,
  CEREBRUM_SULCI,
  Point,
  SULCUS_Y,
  TEMPORAL_SULCI,
  TEMPORAL_LOBE,
  toPercent,
  UPPER_CEREBRUM,
} from '@/lib/brainGeometry';
import { projectColor, projectColorStyle } from '@/lib/projectColors';
import { cn } from '@/lib/utils';
import { useBrainRegions, useBrainStats, useRegionPreview } from './brainData';
import { MoreProjectsPreview, ProjectPreview } from './BrainPreviews';

/** Shortens a label to about the characters that fit. */
function fit(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

/** Splits a name into at most two lines of about `maxChars`, breaking between words; the rest is shortened. */
function wrapLabel(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const words = text.split(/\s+/);
  let first = '';
  while (words.length && `${first} ${words[0]}`.trim().length <= maxChars) first = `${first} ${words.shift()}`.trim();
  if (!first) return [fit(text, maxChars)];
  return words.length ? [first, fit(words.join(' '), maxChars)] : [first];
}

/**
 * Where the preview card opens: just below the lateral sulcus, over the temporal lobe, so it never covers another
 * project's region label.
 */
function anchorStyle(point: Point): React.CSSProperties {
  const { left } = toPercent(point);
  const x = Math.min(74, Math.max(26, left));
  const y = toPercent([0, SULCUS_Y]).top + 3;
  // The card's position follows the drawing; it reaches CSS through custom properties.
  return { '--brain-card-x': `${x}%`, '--brain-card-y': `${y}%` } as React.CSSProperties;
}

interface BrainMapProps {
  projects: Project[];
  onNewProject: () => void;
}

/**
 * The Home page brain: each active project is a region of the cerebrum, front to back in the user's sidebar order.
 * Hovering, focusing, or tapping a region shows a preview with a way in; clicking it (or a second tap) opens it.
 */
export default function BrainMap({ projects, onNewProject }: BrainMapProps) {
  const clipId = `brain-${useId().replace(/:/g, '')}`;
  const lastPointer = useRef<string>('mouse');
  const items = useBrainRegions(projects);
  const regions = useMemo(() => brainRegions(items.length), [items.length]);
  const { todoCounts, nextDeadlines } = useBrainStats();
  const { active, show, hide, scheduleHide, cancelHide, openPath, activate } = useRegionPreview(items, onNewProject);

  /** Mouse: hover previews, click opens. Touch and pen: the first tap previews, the second opens. */
  const regionHandlers = (key: string, label: string) => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    'aria-expanded': active === key,
    'data-active': active === key ? 'true' : undefined,
    className: 'brain-map__region',
    onPointerDown: (event: React.PointerEvent) => {
      lastPointer.current = event.pointerType;
    },
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse') show(key);
    },
    onPointerLeave: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse') scheduleHide();
    },
    onClick: () => {
      if (lastPointer.current !== 'mouse' && active !== key) {
        show(key);
        return;
      }
      activate(key);
    },
    onFocus: () => show(key),
    onBlur: scheduleHide,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activate(key);
      } else if (event.key === 'Escape') {
        hide();
      }
    },
  });

  const fontSize = items.length <= 4 ? 26 : items.length <= 7 ? 22 : 18;
  const activeIndex = items.findIndex((item) => item.key === active);
  const activeAnchor: Point | null = activeIndex >= 0 ? regions[activeIndex].label : null;

  let preview: React.ReactNode = null;
  if (activeIndex >= 0) {
    const item = items[activeIndex];
    if (item.kind === 'project') {
      preview = (
        <ProjectPreview
          project={item.project}
          todos={todoCounts.get(item.project.id)}
          nextDeadline={nextDeadlines.get(item.project.id)}
          onOpen={openPath}
        />
      );
    } else if (item.kind === 'more') {
      preview = <MoreProjectsPreview projects={item.projects} onOpen={openPath} />;
    }
  }

  // What each region shows: its color, label lines (wrapped or shortened to fit), and subtitle.
  const views = items.map((item, index) => {
    const region = regions[index];
    const color = item.kind === 'project' ? projectColor(item.project) : null;
    const name =
      item.kind === 'project'
        ? item.project.name || 'Untitled project'
        : item.kind === 'more'
          ? `+${item.projects.length} more`
          : 'Add your first project';
    // Rotated labels run along narrow regions, so the region's thickness caps their size.
    const size = region.labelAngle ? Math.min(fontSize, region.labelThickness * 0.42) : fontSize;
    const maxChars = Math.max(4, Math.floor((region.labelWidth * 0.92) / (size * 0.56)));
    const counts = item.kind === 'project' ? todoCounts.get(item.project.id) : undefined;
    const roomForSubtitle = !region.labelAngle || region.labelThickness > size * 2.6;
    const subtitle = !roomForSubtitle
      ? ''
      : item.kind === 'project'
        ? counts?.open
          ? `${counts.open} to-do${counts.open === 1 ? '' : 's'}`
          : ''
        : item.kind === 'empty'
          ? 'Click to start'
          : 'Hover to see them';
    // Horizontal labels may wrap onto a second line; rotated ones run along the region on one line.
    const lines = region.labelAngle ? [fit(name, maxChars)] : wrapLabel(name, maxChars);
    const blockHeight = lines.length * size * 1.08 + (subtitle ? size * 0.75 : 0);
    const firstLineOffset = -blockHeight / 2 + size * 0.54;
    const ariaLabel =
      item.kind === 'project'
        ? `${name}${counts?.open ? `, ${counts.open} open to-dos` : ''}. Open project`
        : item.kind === 'more'
          ? `${item.projects.length} more projects`
          : 'Add your first project';
    return { item, region, color, size, maxChars, subtitle, lines, firstLineOffset, ariaLabel };
  });

  return (
    <div className="brain-map relative mx-auto w-full max-w-[820px]" data-active={active ? 'true' : undefined}>
      <svg
        viewBox={`${BRAIN_VIEWBOX.x} ${BRAIN_VIEWBOX.y} ${BRAIN_VIEWBOX.width} ${BRAIN_VIEWBOX.height}`}
        className="block h-auto w-full overflow-visible"
        role="group"
        aria-label="Your projects as regions of a brain"
      >
        <defs>
          <clipPath id={`${clipId}-upper`}>
            <path d={UPPER_CEREBRUM} />
          </clipPath>
          <clipPath id={`${clipId}-temporal`}>
            <path d={TEMPORAL_LOBE} />
          </clipPath>
          <clipPath id={`${clipId}-cerebellum`}>
            <path d={CEREBELLUM} />
          </clipPath>
        </defs>

        {/* Brain stem. */}
        <g className="pointer-events-none">
          <path d={BRAIN_STEM} className="brain-map__paper" />
          {BRAIN_STEM_LINES.map((line) => (
            <path key={line.d} d={line.d} className="brain-map__ink" strokeWidth={line.width} />
          ))}
          <path d={BRAIN_STEM} className="brain-map__ink" strokeWidth={5.5} />
        </g>

        {/* Cerebellum (decoration). */}
        <path d={CEREBELLUM} className="brain-map__paper pointer-events-none" />
        <g className="pointer-events-none" clipPath={`url(#${clipId}-cerebellum)`}>
          {CEREBELLUM_FOLIA.map((line) => (
            <path key={line.d} d={line.d} className="brain-map__ink" strokeWidth={line.width} />
          ))}
        </g>
        <path d={CEREBELLUM} className="brain-map__ink pointer-events-none" strokeWidth={5.5} />

        {/* Temporal lobe. */}
        <g className="pointer-events-none">
          <path d={TEMPORAL_LOBE} className="brain-map__paper" />
          <g clipPath={`url(#${clipId}-temporal)`}>
            {TEMPORAL_SULCI.map((line) => (
              <path key={line.d} d={line.d} className="brain-map__ink" strokeWidth={line.width} />
            ))}
          </g>
          <path d={TEMPORAL_LOBE} className="brain-map__ink" strokeWidth={5.5} />
        </g>

        {/* One region per project (fills only; the line work and labels go on top). */}
        {views.map((view) => (
          <g key={view.item.key} {...regionHandlers(view.item.key, view.ariaLabel)}>
            <path
              d={view.region.path}
              clipPath={`url(#${clipId}-upper)`}
              style={view.color ? projectColorStyle(view.color) : undefined}
              className={cn('brain-map__fill', !view.color && 'brain-map__fill--empty')}
            />
          </g>
        ))}

        {/* Ink: winding sulci, the seams between projects, and the outline. */}
        <g className="pointer-events-none" clipPath={`url(#${clipId}-upper)`}>
          {CEREBRUM_SULCI.map((line) => (
            <path key={line.d} d={line.d} className="brain-map__ink" strokeWidth={line.width} />
          ))}
          {views.map((view) =>
            view.region.seam ? (
              <path key={`seam-${view.item.key}`} d={view.region.seam} className="brain-map__ink" strokeWidth={6} />
            ) : null,
          )}
        </g>
        <path d={UPPER_CEREBRUM} className="brain-map__ink pointer-events-none" strokeWidth={6} />

        {/* Labels, above everything, with a paper-colored halo so they read over the line work. */}
        <g className="pointer-events-none select-none">
          {views.map((view) => (
            <g
              key={`label-${view.item.key}`}
              transform={
                view.region.labelAngle
                  ? `rotate(${view.region.labelAngle.toFixed(1)} ${view.region.label[0].toFixed(1)} ${view.region.label[1].toFixed(1)})`
                  : undefined
              }
            >
              {view.lines.map((line, lineIndex) => (
                <text
                  key={lineIndex}
                  x={view.region.label[0]}
                  y={view.region.label[1] + view.firstLineOffset + lineIndex * view.size * 1.08}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="brain-map__label font-bold"
                  fontSize={view.size}
                >
                  {line}
                </text>
              ))}
              {view.subtitle ? (
                <text
                  x={view.region.label[0]}
                  y={
                    view.region.label[1] +
                    view.firstLineOffset +
                    view.lines.length * view.size * 1.08 -
                    view.size * 0.15
                  }
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="brain-map__label"
                  fontSize={view.size * 0.68}
                >
                  {fit(view.subtitle, view.maxChars + 2)}
                </text>
              ) : null}
            </g>
          ))}
        </g>
      </svg>

      {preview && activeAnchor ? (
        <div
          role="region"
          aria-label="Preview"
          style={anchorStyle(activeAnchor)}
          onPointerEnter={cancelHide}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') scheduleHide();
          }}
          onFocusCapture={cancelHide}
          onBlurCapture={scheduleHide}
          className={cn(
            'z-20 mt-4 w-full rounded-sm border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] shadow-lg animate-in fade-in zoom-in-95 duration-150',
            'sm:absolute sm:mt-0 sm:w-[300px] sm:left-[var(--brain-card-x)] sm:top-[var(--brain-card-y)] sm:-translate-x-1/2',
          )}
        >
          {preview}
        </div>
      ) : null}
    </div>
  );
}
