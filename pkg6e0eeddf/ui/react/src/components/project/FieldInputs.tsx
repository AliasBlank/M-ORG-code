/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React from 'react';

import { Input } from '@/components/ui/input';
import { InputFrame } from '@/components/ui/input-frame';
import { Textarea } from '@/components/ui/textarea';
import type { FieldDef, FieldErrors, FieldValues } from '@/components/project/fieldUtils';
import { cn } from '@/lib/utils';

interface FieldInputsProps {
  /** Prefix that makes the input ids unique on the page. */
  idPrefix: string;
  fields: FieldDef[];
  values: FieldValues;
  errors?: FieldErrors;
  onChange: (key: string, value: string) => void;
  disabled?: boolean;
}

/** Renders labeled inputs for a set of {@link FieldDef}s in a responsive two-column grid. */
export function FieldInputs({ idPrefix, fields, values, errors, onChange, disabled }: FieldInputsProps) {
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-2">
      {fields.map((field) => {
        const id = `${idPrefix}-${field.key}`;
        const error = errors?.[field.key];
        const appearance = error ? 'danger' : 'default';
        const value = values[field.key] ?? '';
        return (
          <InputFrame
            key={field.key}
            className={cn('w-full min-w-0', (field.kind === 'textarea' || field.fullWidth) && 'md:col-span-2')}
            label={<label htmlFor={id}>{field.label}</label>}
            required={field.required ? 'Required' : undefined}
            helperText={error || field.helperText}
            appearance={appearance}
            disabled={disabled}
          >
            {field.kind === 'textarea' ? (
              <Textarea
                id={id}
                rows={field.rows ?? 4}
                value={value}
                placeholder={field.placeholder}
                appearance={appearance}
                disabled={disabled}
                onChange={(event) => onChange(field.key, event.target.value)}
              />
            ) : (
              <Input
                id={id}
                type={field.kind}
                value={value}
                placeholder={field.placeholder}
                appearance={appearance}
                disabled={disabled}
                onChange={(event) => onChange(field.key, event.target.value)}
              />
            )}
          </InputFrame>
        );
      })}
    </div>
  );
}

/** A label + value row used in detail cards. */
export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-secondary)]">{label}</span>
      <span className="min-w-0 break-words text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-primary)]">
        {children}
      </span>
    </div>
  );
}
