/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useEffect, useState } from 'react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalFooterActions,
  ModalHeader,
  ModalSubtitle,
  ModalTitle,
} from '@/components/ui/modal';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { FieldInputs } from '@/components/project/FieldInputs';
import { FieldDef, FieldErrors, FieldValues, validateFields } from '@/components/project/fieldUtils';
import { errorMessage } from '@/lib/projectFormat';

interface RecordFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  fields: FieldDef[];
  /** Values the form starts with each time it opens. */
  initialValues: FieldValues;
  submitLabel: string;
  /** Saves the values; the modal closes when it resolves and shows the error when it rejects. */
  onSubmit: (values: FieldValues) => Promise<void>;
  /** Extra controls rendered under the fields. */
  extra?: React.ReactNode;
  width?: number;
}

/** A modal form that edits one record described by {@link FieldDef}s. */
export function RecordFormModal({
  open,
  onOpenChange,
  title,
  subtitle,
  fields,
  initialValues,
  submitLabel,
  onSubmit,
  extra,
  width = 640,
}: RecordFormModalProps) {
  const { reportError } = useErrorBoundary();
  const [values, setValues] = useState<FieldValues>(initialValues);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Start from the given values every time the modal opens.
  useEffect(() => {
    if (open) {
      setValues(initialValues);
      setErrors({});
      setSaveError(null);
    }
    // initialValues is a fresh object on every parent render; only reopening should reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const found = validateFields(fields, values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSubmit(values);
      onOpenChange(false);
    } catch (error) {
      setSaveError(errorMessage(error));
      reportError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <ModalContent width={width} className="max-h-[90vh]" footerMode="fixed">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <ModalHeader>
            <ModalTitle>{title}</ModalTitle>
            {subtitle ? <ModalSubtitle>{subtitle}</ModalSubtitle> : null}
          </ModalHeader>
          <ModalBody className="min-h-0 overflow-y-auto">
            <div className="flex flex-col gap-4">
              <FieldInputs
                idPrefix={`record-${title.replace(/\W+/g, '-').toLowerCase()}`}
                fields={fields}
                values={values}
                errors={errors}
                disabled={saving}
                onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
              />
              {extra}
              {saveError ? (
                <Alert variant="soft" appearance="destructive">
                  <AlertAppearanceIcon appearance="destructive" />
                  <AlertContent>
                    <AlertDescription>{saveError}</AlertDescription>
                  </AlertContent>
                </Alert>
              ) : null}
            </div>
          </ModalBody>
          <ModalFooter>
            <ModalFooterActions className="gap-2">
              <Button
                type="button"
                variant="outline"
                appearance="secondary"
                disabled={saving}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                {submitLabel}
              </Button>
            </ModalFooterActions>
          </ModalFooter>
        </form>
      </ModalContent>
    </Modal>
  );
}

interface ConfirmModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  /** Runs the action; the modal closes when it resolves. */
  onConfirm: () => Promise<void>;
}

/** Asks before a destructive action such as deleting a record. */
export function ConfirmModal({ open, onOpenChange, title, description, confirmLabel, onConfirm }: ConfirmModalProps) {
  const { reportError } = useErrorBoundary();
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (open) setFailure(null);
  }, [open]);

  const confirm = async () => {
    setWorking(true);
    setFailure(null);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (error) {
      setFailure(errorMessage(error));
      reportError(error);
    } finally {
      setWorking(false);
    }
  };

  return (
    <Modal open={open} onOpenChange={(next) => !working && onOpenChange(next)}>
      <ModalContent width={460}>
        <ModalHeader>
          <ModalTitle>{title}</ModalTitle>
          <ModalSubtitle>{description}</ModalSubtitle>
        </ModalHeader>
        {failure ? (
          <ModalBody>
            <Alert variant="soft" appearance="destructive">
              <AlertAppearanceIcon appearance="destructive" />
              <AlertContent>
                <AlertDescription>{failure}</AlertDescription>
              </AlertContent>
            </Alert>
          </ModalBody>
        ) : null}
        <ModalFooter>
          <ModalFooterActions className="gap-2">
            <Button variant="outline" appearance="secondary" disabled={working} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button appearance="danger" loading={working} onClick={confirm}>
              {confirmLabel}
            </Button>
          </ModalFooterActions>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
