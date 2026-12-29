import React from 'react';
import Link from 'next/link';
import type { MatchboardJob } from '@/components/home/data/matchboard-jobs';

interface DiffOutputCardProps {
  job: MatchboardJob;
}

/** Column 3 of the Matchboard: approved inline resume diff preview. */
export function DiffOutputCard({ job }: DiffOutputCardProps): React.ReactElement {
  return (
    <div className="lg:col-span-5 flex flex-col gap-3">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
          03 · Approved Resume Diff
        </span>
        <span className="text-[11px] font-bold text-primary uppercase">{job.outputTitle}</span>
      </div>
      <div className="rounded-xl border border-border bg-background p-5 shadow-sw-card flex-1 flex flex-col justify-between">
        <div className="space-y-4">
          <div className="rounded-lg bg-secondary/60 border border-border p-3.5">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-destructive mb-1.5">
              - Master Resume Bullet
            </span>
            <p className="text-xs text-ink-soft leading-relaxed line-through decoration-destructive/60">
              {job.before}
            </p>
          </div>
          <div className="rounded-lg bg-emerald-50/60 border border-emerald-200 p-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-success">
                + Tailored for Job Description
              </span>
              <span className="text-[10px] font-bold text-success">APPROVED</span>
            </div>
            <p className="text-xs text-ink font-medium leading-relaxed">{job.after}</p>
          </div>
        </div>
        <div className="mt-5 pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[11px] text-ink-soft">
            <span className="w-2 h-2 bg-success inline-block" />
            <span>LaTeX PDF Ready</span>
          </div>
          <Link
            href="/builder"
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-[11px] font-bold uppercase tracking-wide text-ink hover:border-primary hover:text-primary transition-colors"
          >
            Open in Builder -&gt;
          </Link>
        </div>
      </div>
    </div>
  );
}
