/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React from 'react';
import { Flag } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import type { CriticalTarget, useCriticalMarks } from '@/pages/Project/projectQueries';

interface CriticalFlagButtonProps {
  marks: ReturnType<typeof useCriticalMarks>;
  target: CriticalTarget;
  /** Show the "Critical" text next to the flag. */
  withLabel?: boolean;
}

/** Marks an item as critical (it then appears in the home page's critical feed), or unmarks it. */
export function CriticalFlagButton({ marks, target, withLabel = false }: CriticalFlagButtonProps) {
  const { reportError } = useErrorBoundary();
  const marked = marks.isMarked(target.sourceKind, target.sourceId);
  const label = marked ? 'Remove from critical' : 'Mark critical';
  return (
    <Button
      variant={marked ? 'soft' : 'ghost'}
      appearance={marked ? 'danger' : 'secondary'}
      size={withLabel ? 'sm' : 'icon-sm'}
      aria-pressed={marked}
      aria-label={label}
      title={label}
      disabled={marks.toggle.isPending && marks.toggle.variables?.sourceId === target.sourceId}
      leadingIcon={withLabel ? <Flag /> : undefined}
      onClick={() => marks.toggle.mutate(target, { onError: (error) => reportError(error) })}
    >
      {withLabel ? (marked ? 'Critical' : 'Mark critical') : <Flag />}
    </Button>
  );
}
