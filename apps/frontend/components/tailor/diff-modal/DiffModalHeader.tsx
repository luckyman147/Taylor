'use client';

import React from 'react';
import { DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ShouldApplyResponse } from '@/lib/api/job-intel';

interface DiffModalHeaderProps {
  title: string;
  subtitle: string;
  shouldApply?: ShouldApplyResponse;
}

/** Sticky modal header with Inter title and compact Should-I-Apply / Ghost Risk pills. */
export function DiffModalHeader({
  title,
  subtitle,
  shouldApply,
}: DiffModalHeaderProps): React.ReactElement {
  const verdictTone =
    shouldApply?.verdict === 'apply'
      ? 'bg-emerald-50 border-emerald-200 text-success'
      : shouldApply?.verdict === 'stretch'
        ? 'bg-amber-50 border-amber-200 text-warning'
        : 'bg-red-50 border-red-200 text-destructive';

  return (
    <DialogHeader className="border-b border-border bg-background px-6 py-4 -mx-6 -mt-6 shrink-0">
      <div className="flex flex-wrap items-center gap-3 pr-8">
        <DialogTitle className="font-sans text-xl sm:text-2xl font-bold uppercase tracking-tight text-ink">
          {title}
        </DialogTitle>
        {shouldApply && (
          <>
            <span
              className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${verdictTone}`}
            >
              {shouldApply.verdict_label} · {shouldApply.match_percentage}%
            </span>
            {typeof shouldApply.ghost_probability === 'number' && (
              <span className="inline-flex items-center rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-warning">
                {shouldApply.ghost_probability}% Ghost Risk
              </span>
            )}
          </>
        )}
      </div>
      <p className="text-xs text-ink-soft mt-1">{subtitle}</p>
    </DialogHeader>
  );
}
