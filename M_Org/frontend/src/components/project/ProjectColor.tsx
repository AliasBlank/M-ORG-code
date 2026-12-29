/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { InputFrame } from '@/components/ui/input-frame';
import { normalizeHex, PROJECT_COLOR_SUGGESTIONS, projectColorStyle } from '@/lib/projectColors';
import { cn } from '@/lib/utils';

/** A filled circle in the project's color. */
export function ProjectColorDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={projectColorStyle(color)}
      className={cn(
        'inline-block size-2.5 shrink-0 rounded-full bg-[var(--project-color)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--c3-style-basic-fg-primary)_28%,transparent)]',
        className
      )}
    />
  );
}

interface ColorDotPickerProps {
  color: string;
  label: string;
  /** Called with the final color once the user stops adjusting it. */
  onCommit: (color: string) => void;
  className?: string;
}

/**
 * A color swatch that opens the system's full color picker when clicked. Changes are previewed immediately and
 * committed after the user pauses for a moment.
 */
export function ColorDotPicker({ color, label, onCommit, className }: ColorDotPickerProps) {
  const [draft, setDraft] = useState(color);

  useEffect(() => setDraft(color), [color]);

  useEffect(() => {
    if (draft === color) return undefined;
    const timer = window.setTimeout(() => onCommit(draft), 600);
    return () => window.clearTimeout(timer);
  }, [draft, color, onCommit]);

  return (
    <label
      title={label}
      style={projectColorStyle(draft)}
      className={cn(
        'relative inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--project-color)]',
        'ring-1 ring-inset ring-[color-mix(in_srgb,var(--c3-style-basic-fg-primary)_28%,transparent)] outline-none focus-within:shadow-[0_0_0_3px_var(--c3-style-shadow-ring-accent)]',
        className
      )}
    >
      <span className="sr-only">{label}</span>
      <input
        type="color"
        value={draft}
        aria-label={label}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        onChange={(event) => setDraft(event.target.value)}
        onClick={(event) => event.stopPropagation()}
      />
    </label>
  );
}

interface ColorFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
  helperText?: string;
}

/** A full color picker with a hex field and a row of suggested colors. */
export function ColorField({ id, label, value, onChange, disabled, helperText }: ColorFieldProps) {
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value), [value]);

  return (
    <InputFrame
      className="w-full"
      label={<label htmlFor={id}>{label}</label>}
      helperText={helperText}
      disabled={disabled}
    >
      <div className="flex w-full flex-wrap items-center gap-3">
        <input
          id={`${id}-picker`}
          type="color"
          value={value}
          disabled={disabled}
          aria-label={`${label} picker`}
          className="h-8 w-12 shrink-0 cursor-pointer rounded-xs border border-[var(--c3-style-basic-border-input)] bg-transparent p-0.5"
          onChange={(event) => onChange(event.target.value)}
        />
        <Input
          id={id}
          className="w-32"
          value={hex}
          disabled={disabled}
          placeholder="#00274c"
          onChange={(event) => {
            setHex(event.target.value);
            const normalized = normalizeHex(event.target.value);
            if (normalized) onChange(normalized);
          }}
          onBlur={() => setHex(value)}
        />
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Suggested colors">
          {PROJECT_COLOR_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={disabled}
              aria-label={`Use ${suggestion}`}
              aria-pressed={suggestion === value}
              style={projectColorStyle(suggestion)}
              className="inline-flex size-6 items-center justify-center rounded-full bg-[var(--project-color)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--c3-style-basic-fg-primary)_28%,transparent)] outline-none aria-pressed:shadow-[0_0_0_2px_var(--c3-style-basic-bg-primary),0_0_0_4px_var(--c3-style-basic-fg-primary)] focus-visible:shadow-[0_0_0_2px_var(--c3-style-basic-bg-primary),0_0_0_4px_var(--c3-style-shadow-ring-accent)]"
              onClick={() => onChange(suggestion)}
            >
              {suggestion === value ? (
                <span className="inline-flex size-4 items-center justify-center rounded-full bg-[var(--c3-style-basic-bg-primary)] text-[var(--c3-style-basic-fg-primary)]">
                  <Check aria-hidden="true" className="size-3" />
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
    </InputFrame>
  );
}
