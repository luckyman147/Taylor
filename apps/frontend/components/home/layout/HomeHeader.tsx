import React from 'react';
import Link from 'next/link';
import Image from 'next/image';

/** Minimal top navigation bar matching Taylor's dashboard header. */
export function HomeHeader(): React.ReactElement {
  return (
    <header className="border-b border-border bg-background sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <Image
            src="/logo.png"
            alt="Taylor logo"
            width={24}
            height={24}
            unoptimized
            className="w-6 h-6"
          />
          <span className="text-sm font-bold tracking-wide uppercase text-ink">Taylor</span>
        </Link>
        <div className="flex items-center gap-2.5">
          <a
            href="https://github.com/luckyman147/Taylor"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold uppercase tracking-wide text-ink-soft hover:border-ink hover:text-ink transition-colors"
          >
            GitHub
          </a>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-sw-sm hover:bg-primary/90 transition-colors"
          >
            Open Dashboard
          </Link>
        </div>
      </div>
    </header>
  );
}
