'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { fetchLlmConfig, testLlmConnection } from '@/lib/api/config';

interface TailorHeaderProps {
  title: string;
  backLabel: string;
  configured: boolean;
}

/** Compact sticky top header with Newsreader title and AI connection pill. */
export function TailorHeader({
  title,
  backLabel,
  configured,
}: TailorHeaderProps): React.ReactElement {
  const [summary, setSummary] = useState<{ provider?: string; model?: string }>({});
  const [testing, setTesting] = useState(false);
  const [testLabel, setTestLabel] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchLlmConfig()
      .then((c) => alive && setSummary({ provider: c.provider, model: c.model }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handleTest = async () => {
    setTesting(true);
    setTestLabel(null);
    try {
      const res = await testLlmConnection();
      setTestLabel(res.healthy ? 'Connected' : 'Failed');
    } catch {
      setTestLabel('Failed');
    } finally {
      setTesting(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold uppercase tracking-wide text-ink-soft hover:border-ink hover:text-ink transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {backLabel}
          </Link>
          <div className="h-5 w-px bg-border hidden sm:block" />
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-ink truncate">{title}</h1>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-secondary/50 px-3 py-1.5 text-xs">
            <span className={`w-2 h-2 rounded-full ${configured ? 'bg-success' : 'bg-warning'}`} />
            <span className="font-semibold text-ink">
              {summary.provider && summary.model
                ? `${summary.provider} · ${summary.model}`
                : configured
                  ? 'AI Ready'
                  : 'AI Not Configured'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || !configured}
            className="rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold uppercase tracking-wide text-primary hover:border-primary transition-colors cursor-pointer disabled:opacity-50"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : testLabel || 'Test AI'}
          </button>
        </div>
      </div>
    </header>
  );
}
