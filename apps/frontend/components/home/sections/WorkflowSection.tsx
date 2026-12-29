import React from 'react';
import { WORKFLOW_STEPS } from '@/components/home/data/welcome-sections';

/** Four-step workflow strip ("How it works"). */
export function WorkflowSection(): React.ReactElement {
  return (
    <section className="rounded-xl border border-border bg-secondary/45 p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-primary">
            HOW IT WORKS
          </div>
          <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Four steps. Zero fluff.
          </h2>
        </div>
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-soft">
          Under 2 minutes per application
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {WORKFLOW_STEPS.map((step) => (
          <div key={step.num} className="rounded-xl border border-border bg-background p-5">
            <span className="text-xs font-bold text-primary tabular-nums">{step.num}</span>
            <h3 className="mt-3 text-xs font-bold uppercase tracking-wide text-ink">
              {step.title}
            </h3>
            <p className="mt-1.5 text-xs text-ink-soft leading-relaxed">{step.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
