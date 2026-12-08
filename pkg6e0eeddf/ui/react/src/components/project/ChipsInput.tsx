/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useState } from 'react';
import { Plus } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InputFrame } from '@/components/ui/input-frame';
import { cn } from '@/lib/utils';

interface ChipsInputProps {
  id: string;
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

/**
 * A list of short values (keywords, senders) edited as chips: type a value and press Enter or comma to add it,
 * click × to remove one. Duplicates are ignored case-insensitively.
 */
export function ChipsInput({
  id,
  label,
  values,
  onChange,
  placeholder,
  helperText,
  leftIcon,
  disabled,
  className,
}: ChipsInputProps) {
  const [draft, setDraft] = useState('');

  const add = (raw: string) => {
    const additions = raw
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    if (additions.length === 0) return;
    const seen = new Set(values.map((value) => value.toLowerCase()));
    const next = [...values];
    additions.forEach((value) => {
      if (!seen.has(value.toLowerCase())) {
        seen.add(value.toLowerCase());
        next.push(value);
      }
    });
    setDraft('');
    if (next.length !== values.length) onChange(next);
  };

  const remove = (value: string) => onChange(values.filter((existing) => existing !== value));

  return (
    <InputFrame
      className={cn('w-full min-w-0', className)}
      label={<label htmlFor={id}>{label}</label>}
      helperText={helperText}
      disabled={disabled}
    >
      <div className="flex w-full gap-2">
        <Input
          id={id}
          value={draft}
          placeholder={placeholder}
          leftIcon={leftIcon}
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault();
              add(draft);
            } else if (event.key === 'Backspace' && !draft && values.length > 0) {
              remove(values[values.length - 1]);
            }
          }}
          onBlur={() => add(draft)}
        />
        <Button
          type="button"
          variant="outline"
          appearance="secondary"
          leadingIcon={<Plus />}
          disabled={disabled || !draft.trim()}
          onClick={() => add(draft)}
        >
          Add
        </Button>
      </div>
      {values.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {values.map((value) => (
            <Badge
              key={value}
              variant="soft"
              appearance="accent"
              size="md"
              onDelete={disabled ? undefined : () => remove(value)}
            >
              {value}
            </Badge>
          ))}
        </div>
      ) : null}
    </InputFrame>
  );
}
