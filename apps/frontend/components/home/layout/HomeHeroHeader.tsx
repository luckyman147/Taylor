import React from 'react';
import Link from 'next/link';

/** Compact editorial hero header with primary workspace CTAs. */
export function HomeHeroHeader(): React.ReactElement {
  return (
    <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-border pb-8">
      <div className="max-w-2xl">
        <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-primary mb-3">
          <span className="w-2 h-2 bg-success" />
          <span>OPEN-SOURCE RESUME MATCHER</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-ink leading-[1.04]">
          One master resume. <span className="text-primary">Matched</span> to every job.
        </h1>
        <p className="mt-3 text-sm sm:text-base text-ink-soft max-w-xl leading-relaxed">
          Select a target role below to see how Taylor extracts job keywords, rewrites your bullets
          with inline diffs, and scores ATS fit before you export.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 shrink-0">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-xs font-bold uppercase tracking-wide text-white shadow-sw-lg hover:bg-primary/90 active:scale-[0.99] transition-all"
        >
          <span>Get Started</span>
          <span aria-hidden="true">-&gt;</span>
        </Link>
        <Link
          href="/tailor"
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-6 py-3 text-xs font-bold uppercase tracking-wide text-ink hover:border-primary hover:text-primary transition-colors"
        >
          Tailor Resume
        </Link>
      </div>
    </section>
  );
}
