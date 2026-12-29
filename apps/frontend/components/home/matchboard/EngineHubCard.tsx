import React from 'react';
import type { MatchboardJob } from '@/components/home/data/matchboard-jobs';

interface EngineHubCardProps {
  job: MatchboardJob;
}

/** Column 2 of the Matchboard: deep-navy AI keyword & ATS delta hub. */
export function EngineHubCard({ job }: EngineHubCardProps): React.ReactElement {
  return (
    <div className="lg:col-span-3 flex flex-col justify-center">
      <div className="hidden lg:flex items-center justify-center mb-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
          02 · Keyword &amp; Diff Engine
        </span>
      </div>
      <div className="rounded-xl bg-primary text-white p-5 shadow-sw-lg flex flex-col justify-between h-full">
        <div>
          <div className="flex items-center justify-between border-b border-white/15 pb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/80">
              Taylor AI Core
            </span>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          </div>
          <div className="mt-4">
            <div className="text-[10px] uppercase tracking-wider text-white/60">
              Extracted Signals
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {job.keywords.map((kw) => (
                <span
                  key={kw}
                  className="px-2 py-1 rounded-lg bg-white/10 text-[11px] font-medium text-white border border-white/10"
                >
                  {kw}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-5 rounded-lg bg-white/10 p-3 border border-white/10">
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="text-white/70">ATS Score Delta</span>
              <span className="font-bold text-emerald-300">{job.delta}</span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                style={{ width: `${job.pct}%` }}
              />
            </div>
          </div>
        </div>
        <div className="mt-5 pt-3 border-t border-white/15 flex items-center justify-between text-[11px] text-white/80">
          <span>Zero hallucination</span>
          <span>Diff-only</span>
        </div>
      </div>
    </div>
  );
}
