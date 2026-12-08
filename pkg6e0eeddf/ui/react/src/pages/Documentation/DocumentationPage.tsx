/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Keyboard,
  Maximize2,
  Minimize2,
  NotebookText,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { SectionHeader } from '@/components/project/SectionHeader';
import { useStoredState } from '@/hooks/useStoredState';
import { cn } from '@/lib/utils';
import { DECK_SECONDS, SLIDES } from './slides';

/** "m:ss". */
function clock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Seconds into the talk by which each slide should be finished. */
const FINISH_BY = SLIDES.reduce<number[]>((acc, slide) => [...acc, (acc[acc.length - 1] ?? 0) + slide.seconds], []);

function clampIndex(value: number): number {
  return Math.min(SLIDES.length - 1, Math.max(0, value));
}

/** The slide number in the URL (`?slide=3`, 1-based), so a link opens on that slide. */
function indexFromParam(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? clampIndex(parsed - 1) : 0;
}

/** A presenter's stopwatch that ticks once a second while running. */
function usePresenterTimer() {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return undefined;
    const started = Date.now() - elapsed * 1000;
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(id);
    // `elapsed` is read only when the timer starts, so pausing and resuming continues from where it stopped.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  return {
    elapsed,
    running,
    toggle: () => setRunning((value) => !value),
    start: () => setRunning(true),
    reset: () => {
      setRunning(false);
      setElapsed(0);
    },
  };
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** A slide drawn at any size; its contents scale with its width. */
function SlideStage({
  index,
  direction = 1,
  presenting = false,
  className,
}: {
  index: number;
  direction?: 1 | -1;
  presenting?: boolean;
  className?: string;
}) {
  const { Body } = SLIDES[index];
  return (
    <div
      className={cn(
        'slide-deck__stage @container relative aspect-video w-full overflow-hidden',
        presenting ? '' : 'rounded-sm border border-[var(--c3-style-basic-border-border)]',
        className,
      )}
    >
      <div
        key={index}
        className={cn(
          'absolute inset-0 animate-in fade-in duration-500',
          direction === 1 ? 'slide-in-from-right-8' : 'slide-in-from-left-8',
        )}
      >
        <Body />
      </div>
      <span className="pointer-events-none absolute bottom-[1.8cqw] right-[2.4cqw] text-[length:1cqw] font-semibold tracking-[0.12em] text-[var(--deck-muted)]">
        M-ORG · {index + 1}/{SLIDES.length}
      </span>
    </div>
  );
}

/** A small live copy of a slide for the slide list. */
function SlideThumbnail({ index }: { index: number }) {
  const { Body } = SLIDES[index];
  return (
    <div
      aria-hidden="true"
      className="slide-deck__stage @container pointer-events-none relative aspect-video w-full overflow-hidden rounded-xs"
    >
      <Body />
    </div>
  );
}

/** Flex-grow classes for the progress segments, keyed by a slide's suggested seconds. */
const GROW_BY_SECONDS: Record<number, string> = {
  10: 'grow-[10]',
  15: 'grow-[15]',
  20: 'grow-[20]',
  25: 'grow-[25]',
  30: 'grow-[30]',
  35: 'grow-[35]',
  40: 'grow-[40]',
  45: 'grow-[45]',
  60: 'grow-[60]',
};

/** One segment per slide, as wide as the slide's share of the talk; filled up to the current slide. */
function DeckProgress({ index, onSelect }: { index: number; onSelect: (index: number) => void }) {
  return (
    <div className="flex w-full gap-1" role="group" aria-label="Slides">
      {SLIDES.map((slide, slideIndex) => (
        <button
          key={slide.id}
          type="button"
          title={`${slideIndex + 1}. ${slide.title} (${slide.seconds}s)`}
          aria-label={`Go to slide ${slideIndex + 1}: ${slide.title}`}
          aria-current={slideIndex === index ? 'step' : undefined}
          onClick={() => onSelect(slideIndex)}
          className={cn(
            'h-2 basis-0 rounded-full outline-none transition-colors focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]',
            // Segment widths are proportional to each slide's speaking time.
            GROW_BY_SECONDS[slide.seconds] ?? 'grow',
            slideIndex <= index
              ? 'bg-[var(--michigan-maize)]'
              : 'bg-[var(--c3-style-basic-bg-secondary)] hover:bg-[var(--c3-style-basic-border-border)]',
          )}
        />
      ))}
    </div>
  );
}

/** Controls drawn over the black presenting background. */
const PRESENT_CONTROL = 'text-[var(--deck-ink)] hover:bg-[var(--deck-surface-strong)] hover:text-[var(--deck-maize)]';

const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: '→ / Space', action: 'Next slide' },
  { keys: '←', action: 'Previous slide' },
  { keys: 'Home / End', action: 'First / last slide' },
  { keys: 'F', action: 'Present full screen' },
  { keys: 'N', action: 'Show or hide notes' },
  { keys: 'T', action: 'Start or pause the timer' },
  { keys: 'Esc', action: 'Stop presenting' },
];

/**
 * Documentation: a five-minute slide deck about M-ORG with presenter tools: keyboard navigation, a full-screen
 * presenting mode (click a slide to advance), a timer that compares your pace with each slide's suggested time,
 * speaker notes, and a list of live slide thumbnails.
 */
export default function DocumentationPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const index = indexFromParam(searchParams.get('slide'));
  const [direction, setDirection] = useState<1 | -1>(1);
  const [notesOpen, setNotesOpen] = useStoredState('m-org.docs.notes', true);
  const [fullscreen, setFullscreen] = useState(false);
  // Used when the browser does not allow real full screen (for example inside an embedded preview).
  const [overlay, setOverlay] = useState(false);
  const deckRef = useRef<HTMLDivElement>(null);
  const timer = usePresenterTimer();
  const presenting = fullscreen || overlay;
  const slide = SLIDES[index];

  const goTo = useCallback(
    (next: number) => {
      const target = clampIndex(next);
      if (target === index) return;
      setDirection(target > index ? 1 : -1);
      setSearchParams(target === 0 ? {} : { slide: String(target + 1) }, {
        replace: true,
      });
    },
    [index, setSearchParams],
  );

  const startPresenting = useCallback(async () => {
    if (timer.elapsed === 0) timer.start();
    const element = deckRef.current;
    if (element?.requestFullscreen) {
      try {
        await element.requestFullscreen();
        return;
      } catch {
        // Full screen was refused; present in the window instead.
      }
    }
    setOverlay(true);
  }, [timer]);

  const stopPresenting = useCallback(async () => {
    setOverlay(false);
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Already left full screen.
      }
    }
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === deckRef.current && !!deckRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || isTypingTarget(event.target)) return;
      // Space and Enter on a focused button or link should press it, not also change the slide.
      const onControl = event.target instanceof HTMLElement && !!event.target.closest('button, a');
      switch (event.key) {
        case 'ArrowRight':
        case 'PageDown':
          event.preventDefault();
          goTo(index + 1);
          break;
        case ' ':
          if (onControl) return;
          event.preventDefault();
          goTo(index + 1);
          break;
        case 'ArrowLeft':
        case 'PageUp':
          event.preventDefault();
          goTo(index - 1);
          break;
        case 'Home':
          event.preventDefault();
          goTo(0);
          break;
        case 'End':
          event.preventDefault();
          goTo(SLIDES.length - 1);
          break;
        case 'f':
        case 'F':
          event.preventDefault();
          if (presenting) void stopPresenting();
          else void startPresenting();
          break;
        case 'n':
        case 'N':
          setNotesOpen(!notesOpen);
          break;
        case 't':
        case 'T':
          timer.toggle();
          break;
        case 'Escape':
          if (presenting) void stopPresenting();
          break;
        default:
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, index, notesOpen, presenting, setNotesOpen, startPresenting, stopPresenting, timer]);

  const finishBy = FINISH_BY[index];
  const startedAt = finishBy - slide.seconds;
  const pace = useMemo(() => {
    if (timer.elapsed === 0) return { label: 'Not started', tone: 'neutral' as const };
    if (timer.elapsed > finishBy)
      return {
        label: `${clock(timer.elapsed - finishBy)} behind`,
        tone: 'behind' as const,
      };
    if (timer.elapsed < startedAt)
      return {
        label: `${clock(startedAt - timer.elapsed)} ahead`,
        tone: 'ahead' as const,
      };
    return { label: 'On pace', tone: 'ahead' as const };
  }, [finishBy, startedAt, timer.elapsed]);

  const timerBlock = (
    <div className="flex items-center gap-2">
      <span className="inline-flex items-center gap-1.5 tabular-nums text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
        <Timer aria-hidden="true" className="size-4 text-[var(--c3-style-basic-fg-accent)]" />
        {clock(timer.elapsed)}
        <span className="font-normal text-[var(--c3-style-basic-fg-secondary)]">/ {clock(DECK_SECONDS)}</span>
      </span>
      <span
        className={cn(
          'rounded-full px-2 py-0.5 text-c3-regular-label-l4',
          pace.tone === 'behind'
            ? 'bg-[var(--c3-style-basic-bg-danger)] text-[var(--c3-style-basic-fg-danger)]'
            : pace.tone === 'ahead'
              ? 'bg-[var(--c3-style-basic-bg-success)] text-[var(--c3-style-basic-fg-success)]'
              : 'bg-[var(--c3-style-basic-bg-secondary)] text-[var(--c3-style-basic-fg-secondary)]',
        )}
      >
        {pace.label}
      </span>
      <Button
        variant="ghost"
        appearance="secondary"
        size="icon-sm"
        aria-label={timer.running ? 'Pause timer' : 'Start timer'}
        title={timer.running ? 'Pause timer (T)' : 'Start timer (T)'}
        onClick={timer.toggle}
      >
        {timer.running ? <Pause /> : <Play />}
      </Button>
      <Button
        variant="ghost"
        appearance="secondary"
        size="icon-sm"
        aria-label="Reset timer"
        title="Reset timer"
        disabled={timer.elapsed === 0}
        onClick={timer.reset}
      >
        <RotateCcw />
      </Button>
    </div>
  );

  return (
    <div className="flex min-h-full min-w-0 flex-col">
      <PageHeader
        title="Documentation"
        description={`A ${Math.round(DECK_SECONDS / 60)}-minute tour of M-ORG: the problem, how to use it, how it's built, and why it helps.`}
        actions={
          <Button size="lg" leadingIcon={<Maximize2 />} onClick={() => void startPresenting()}>
            Present
          </Button>
        }
      />

      <div className="grid min-w-0 grid-cols-1 gap-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 2xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div
            ref={deckRef}
            className={cn(
              'slide-deck flex flex-col gap-4',
              presenting && 'fixed inset-0 z-50 items-center justify-center gap-0 bg-black',
            )}
          >
            {presenting ? (
              <button
                type="button"
                aria-label={`Slide ${index + 1} of ${SLIDES.length}: ${slide.title}. Click for the next slide.`}
                onClick={() => goTo(index + 1)}
                className="block w-[min(100vw,calc(100vh*16/9))] cursor-pointer text-left outline-none"
              >
                <SlideStage index={index} direction={direction} presenting />
              </button>
            ) : (
              <section
                aria-label={`Slide ${index + 1} of ${SLIDES.length}: ${slide.title}`}
                aria-roledescription="slide"
              >
                <SlideStage index={index} direction={direction} />
              </section>
            )}

            {presenting ? (
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-[rgb(0_0_0/0.55)] px-3 py-1 opacity-30 transition-opacity hover:opacity-100 focus-within:opacity-100">
                <Button
                  variant="ghost"
                  appearance="secondary"
                  size="icon-sm"
                  className={PRESENT_CONTROL}
                  aria-label="Previous slide"
                  onClick={() => goTo(index - 1)}
                >
                  <ChevronLeft />
                </Button>
                <span className="tabular-nums text-c3-regular-label-l3 text-[var(--deck-ink)]">
                  {index + 1} / {SLIDES.length} · {clock(timer.elapsed)}
                </span>
                <Button
                  variant="ghost"
                  appearance="secondary"
                  size="icon-sm"
                  className={PRESENT_CONTROL}
                  aria-label="Next slide"
                  onClick={() => goTo(index + 1)}
                >
                  <ChevronRight />
                </Button>
                <Button
                  variant="ghost"
                  appearance="secondary"
                  size="icon-sm"
                  className={PRESENT_CONTROL}
                  aria-label="Stop presenting"
                  title="Stop presenting (Esc)"
                  onClick={() => void stopPresenting()}
                >
                  <Minimize2 />
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <DeckProgress index={index} onSelect={goTo} />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      appearance="secondary"
                      size="icon-md"
                      aria-label="Previous slide"
                      title="Previous (←)"
                      disabled={index === 0}
                      onClick={() => goTo(index - 1)}
                    >
                      <ChevronLeft />
                    </Button>
                    <Button
                      variant="outline"
                      appearance="secondary"
                      size="icon-md"
                      aria-label="Next slide"
                      title="Next (→)"
                      disabled={index === SLIDES.length - 1}
                      onClick={() => goTo(index + 1)}
                    >
                      <ChevronRight />
                    </Button>
                    <span
                      className="ml-1 text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]"
                      aria-live="polite"
                    >
                      {index + 1} / {SLIDES.length} · {slide.title}
                    </span>
                    <span className="text-c3-regular-body-p3 text-[var(--c3-style-basic-fg-secondary)]">
                      ~{slide.seconds}s
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {timerBlock}
                    <Button
                      variant={notesOpen ? 'soft' : 'ghost'}
                      appearance="secondary"
                      size="sm"
                      leadingIcon={<NotebookText />}
                      aria-pressed={notesOpen}
                      onClick={() => setNotesOpen(!notesOpen)}
                    >
                      Notes
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {notesOpen && !presenting ? (
            <Card className="gap-3 p-4 sm:p-6">
              <SectionHeader
                level="h3"
                icon={NotebookText}
                title="Speaker notes"
                description={`Slide ${index + 1}: aim for about ${slide.seconds} seconds, finishing by ${clock(finishBy)}.`}
              />
              <p className="max-w-[80ch] text-c3-regular-body-p1 text-[var(--c3-style-basic-fg-primary)]">
                {slide.notes}
              </p>
            </Card>
          ) : null}
        </div>

        <aside className="flex min-w-0 flex-col gap-4" aria-label="All slides">
          <SectionHeader
            level="h3"
            title="Slides"
            description={`${SLIDES.length} slides · ${clock(DECK_SECONDS)} total`}
          />
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-1">
            {SLIDES.map((item, slideIndex) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-label={`Slide ${slideIndex + 1}: ${item.title}`}
                  aria-current={slideIndex === index ? 'true' : undefined}
                  onClick={() => goTo(slideIndex)}
                  className={cn(
                    'slide-deck flex w-full flex-col gap-1.5 rounded-sm border-2 p-1 text-left outline-none transition-colors focus-visible:shadow-[0_0_0_2px_var(--c3-style-shadow-ring-accent)]',
                    slideIndex === index
                      ? 'border-[var(--michigan-maize)]'
                      : 'border-transparent hover:border-[var(--c3-style-basic-border-border)]',
                  )}
                >
                  <SlideThumbnail index={slideIndex} />
                  <span className="flex items-center justify-between gap-2 px-1 pb-0.5">
                    <span className="truncate text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-primary)]">
                      {slideIndex + 1}. {item.title}
                    </span>
                    <span className="shrink-0 text-c3-regular-label-l4 text-[var(--c3-style-basic-fg-secondary)]">
                      {item.seconds}s
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <Card className="gap-2 p-4">
            <span className="inline-flex items-center gap-2 text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">
              <Keyboard aria-hidden="true" className="size-4 text-[var(--c3-style-basic-fg-accent)]" />
              Shortcuts
            </span>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-c3-regular-body-p3">
              {SHORTCUTS.map((shortcut) => (
                <React.Fragment key={shortcut.keys}>
                  <dt className="font-semibold text-[var(--c3-style-basic-fg-primary)]">{shortcut.keys}</dt>
                  <dd className="text-[var(--c3-style-basic-fg-secondary)]">{shortcut.action}</dd>
                </React.Fragment>
              ))}
            </dl>
          </Card>
        </aside>
      </div>
    </div>
  );
}
