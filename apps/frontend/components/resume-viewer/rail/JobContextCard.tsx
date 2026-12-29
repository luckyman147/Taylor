'use client';

import React, { useState } from 'react';

interface JobContextCardProps {
  jobDescription: string;
}

/** Taylor-styled Target Job Context card with expand/collapse toggle. */
export function JobContextCard({ jobDescription }: JobContextCardProps): React.ReactElement {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl border border-border bg-background p-5 shadow-sw-xs">
      <div className="flex items-center justify-between pb-3 border-b border-border">
        <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
          Tailored For · Job Context
        </span>
      </div>
      <p
        className={`mt-3 text-xs text-ink-soft leading-relaxed whitespace-pre-wrap ${
          expanded ? '' : 'line-clamp-4'
        }`}
      >
        {jobDescription}
      </p>
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="mt-3 text-[11px] font-bold uppercase tracking-wider text-primary hover:underline cursor-pointer"
      >
        {expanded ? 'Collapse JD -' : 'Show full JD +'}
      </button>
    </div>
  );
}
