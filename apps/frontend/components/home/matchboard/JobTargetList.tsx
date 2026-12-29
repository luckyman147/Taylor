import React from 'react';
import type { MatchboardJob, MatchboardJobKey } from '@/components/home/data/matchboard-jobs';

interface JobTargetListProps {
  jobs: MatchboardJob[];
  activeKey: MatchboardJobKey;
  onSelect: (key: MatchboardJobKey) => void;
}

/** Column 1 of the Matchboard: selectable scraped job target cards. */
export function JobTargetList({
  jobs,
  activeKey,
  onSelect,
}: JobTargetListProps): React.ReactElement {
  return (
    <div className="lg:col-span-4 flex flex-col gap-3">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
          01 · Select Job Target
        </span>
        <span className="text-[11px] text-ink-soft tabular-nums">{jobs.length} Scraped Roles</span>
      </div>
      {jobs.map((job) => {
        const isActive = job.key === activeKey;
        return (
          <button
            key={job.key}
            type="button"
            onClick={() => onSelect(job.key)}
            aria-pressed={isActive}
            className={`text-left rounded-xl border bg-background p-4 transition-all cursor-pointer ${
              isActive ? 'border-primary shadow-sw-card' : 'border-border hover:border-primary/60'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div
                  className={`w-9 h-9 rounded-lg ${job.badgeColor} text-white font-bold text-sm flex items-center justify-center shrink-0`}
                >
                  {job.initial}
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-ink">
                    {job.roleTitle}
                  </div>
                  <div className="text-xs text-ink-soft mt-0.5">{job.companyLine}</div>
                </div>
              </div>
              <span className="text-[11px] font-bold text-primary tabular-nums shrink-0">
                {job.fitLabel}
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-ink-soft">
              <span className={`w-1.5 h-1.5 ${job.dotColor} inline-block`} />
              <span>{job.statusLabel}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
