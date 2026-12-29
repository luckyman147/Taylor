import React from 'react';
import Link from 'next/link';
import { WORKSPACE_MODULES } from '@/components/home/data/welcome-sections';

/** Quick-launch workspace modules row mirroring the Dashboard's Quick Actions. */
export function ModulesDock(): React.ReactElement {
  return (
    <section className="pt-4 border-t border-border">
      <div className="flex items-center justify-between mb-4">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
          WORKSPACE MODULES
        </span>
        <Link
          href="/dashboard"
          className="text-[11px] font-bold uppercase tracking-wider text-primary hover:underline"
        >
          OPEN FULL DASHBOARD &gt;
        </Link>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {WORKSPACE_MODULES.map((mod) => (
          <Link
            key={mod.href}
            href={mod.href}
            className="group rounded-xl border border-border bg-background p-4 hover:border-primary hover:shadow-sw-sm transition-all"
          >
            <div className="text-xs font-bold uppercase tracking-wide text-ink group-hover:text-primary">
              {mod.title}
            </div>
            <div className="text-xs text-ink-soft mt-1">{mod.subtitle}</div>
          </Link>
        ))}
      </div>
    </section>
  );
}
