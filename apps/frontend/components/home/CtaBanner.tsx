import React from 'react';
import Link from 'next/link';

/** Bottom deep-navy call-to-action banner. */
export function CtaBanner(): React.ReactElement {
  return (
    <section className="rounded-xl bg-primary text-white p-8 sm:p-12 shadow-sw-lg flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
      <div className="max-w-xl">
        <div className="text-[11px] font-bold uppercase tracking-widest text-white/70 mb-2">
          READY TO START
        </div>
        <h2 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
          Your next job deserves a tailored resume.
        </h2>
        <p className="mt-2.5 text-sm text-white/75">
          Stop sending the same generic PDF to every company. Open Taylor and tailor your next
          application in minutes.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3 shrink-0">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-xl bg-background px-7 py-3.5 text-xs font-bold uppercase tracking-wide text-primary shadow-sw-sm hover:bg-secondary transition-colors"
        >
          Launch Taylor -&gt;
        </Link>
      </div>
    </section>
  );
}
