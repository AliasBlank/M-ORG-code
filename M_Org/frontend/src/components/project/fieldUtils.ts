/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import { isHttpUrl } from '@/lib/projectFormat';

export type FieldKind = 'text' | 'url' | 'email' | 'date' | 'textarea';

/** One field of a record form. `key` is the record field the value is saved to. */
export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  placeholder?: string;
  helperText?: string;
  rows?: number;
  /** Spans both columns of the form grid. Text areas always do. */
  fullWidth?: boolean;
}

export type FieldValues = Record<string, string>;
export type FieldErrors = Record<string, string>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emptyValues(fields: FieldDef[]): FieldValues {
  return Object.fromEntries(fields.map((field) => [field.key, '']));
}

export function isBlank(values: FieldValues): boolean {
  return Object.values(values).every((value) => !value.trim());
}

/** Required fields must be filled; links must be full http(s) URLs; emails must look like emails. */
export function validateFields(fields: FieldDef[], values: FieldValues): FieldErrors {
  const errors: FieldErrors = {};
  fields.forEach((field) => {
    const value = (values[field.key] ?? '').trim();
    if (!value) {
      if (field.required) errors[field.key] = `${field.label} is required`;
    } else if (field.kind === 'url' && !isHttpUrl(value)) {
      errors[field.key] = 'Use a full link that starts with https://';
    } else if (field.kind === 'email' && !EMAIL_PATTERN.test(value)) {
      errors[field.key] = 'Enter an email address like name@company.com';
    }
  });
  return errors;
}
