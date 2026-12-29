import React from 'react';
import Link from 'next/link';
import Image from 'next/image';

/** Clean footer with direct workspace links. */
export function HomeFooter(): React.ReactElement {
  return (
    <footer className="border-t border-border bg-background mt-8">
      <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Image
            src="/logo.png"
            alt="Taylor logo"
            width={20}
            height={20}
            unoptimized
            className="w-5 h-5"
          />
          <span className="text-xs font-bold uppercase tracking-wider text-ink">Taylor</span>
          <span className="text-xs text-ink-soft">· Open-source Resume-Matcher</span>
        </div>
        <div className="flex items-center gap-6 text-xs font-medium uppercase tracking-wider text-ink-soft">
          <a
            href="https://github.com/luckyman147/Taylor"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-ink transition-colors"
          >
            GitHub
          </a>
          <Link href="/dashboard" className="hover:text-ink transition-colors">
            Dashboard
          </Link>
          <Link href="/tracker" className="hover:text-ink transition-colors">
            Tracker
          </Link>
          <Link href="/settings" className="hover:text-ink transition-colors">
            Settings
          </Link>
        </div>
      </div>
    </footer>
  );
}
