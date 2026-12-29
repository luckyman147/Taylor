'use client';

import React from 'react';
import { JobContextCard } from '@/components/resume-viewer/rail/JobContextCard';

interface InspectorRailProps {
  isMasterResume: boolean;
  isTailoredResume: boolean;
  templateName: string;
  pageSize: string;
  jobDescription: string | null;
  isCopying: boolean;
  deleteLabel: string;
  onCopy: () => void;
  onEdit: () => void;
  onDeleteClick: () => void;
}

/** Sticky right-hand Inspector Rail for document metadata, JD context, and actions. */
export function InspectorRail(props: InspectorRailProps): React.ReactElement {
  return (
    <aside className="lg:col-span-4 lg:sticky lg:top-24 flex flex-col gap-4 no-print">
      <div className="rounded-xl border border-border bg-background p-5 shadow-sw-xs">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
            Document Overview
          </span>
          <span className="inline-flex items-center rounded-lg bg-primary/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-primary">
            {props.isMasterResume ? 'Master Resume' : 'Tailored Resume'}
          </span>
        </div>
        <dl className="mt-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <dt className="text-ink-soft">Status</dt>
            <dd className="inline-flex items-center gap-1.5 font-bold uppercase text-success">
              <span className="w-1.5 h-1.5 bg-success inline-block" />
              Ready
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-ink-soft">Template</dt>
            <dd className="font-semibold text-ink">{props.templateName}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-ink-soft">Page Format</dt>
            <dd className="font-semibold text-ink">{props.pageSize}</dd>
          </div>
        </dl>
        <div className="mt-5 pt-4 border-t border-border grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={props.onCopy}
            disabled={props.isCopying}
            className="rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold uppercase tracking-wide text-ink hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
          >
            {props.isCopying ? 'Copying...' : 'Make a Copy'}
          </button>
          <button
            type="button"
            onClick={props.onEdit}
            className="rounded-xl bg-primary px-3 py-2 text-xs font-bold uppercase tracking-wide text-white hover:bg-primary/90 transition-colors cursor-pointer"
          >
            Open Builder
          </button>
        </div>
      </div>

      {props.isTailoredResume && props.jobDescription && (
        <JobContextCard jobDescription={props.jobDescription} />
      )}

      <div className="rounded-xl border border-border bg-background p-5 shadow-sw-xs flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wide text-ink">
            {props.deleteLabel}
          </div>
          <div className="text-[11px] text-ink-soft mt-0.5">Permanently remove this version</div>
        </div>
        <button
          type="button"
          onClick={props.onDeleteClick}
          className="rounded-xl border border-destructive/30 bg-red-50/60 px-3.5 py-2 text-xs font-bold uppercase tracking-wide text-destructive hover:bg-destructive hover:text-white transition-colors cursor-pointer shrink-0"
        >
          Delete
        </button>
      </div>
    </aside>
  );
}
