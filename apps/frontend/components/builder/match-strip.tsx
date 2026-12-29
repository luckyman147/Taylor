'use client';

import React, { useDeferredValue, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Check, Plus } from 'lucide-react';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { computeResumeStats } from '@/lib/utils/resume-stats';
import { getKeywordGaps } from '@/lib/utils/keyword-gaps';
import { useTranslations } from '@/lib/i18n';

interface MatchStripProps {
  resumeData: ResumeData;
  /** Job description of a tailored resume; enables the keyword part. */
  jobDescription?: string | null;
  /** Curated JD keywords from the backend; enables an accurate keyword match. */
  jobKeywords?: readonly string[] | null;
  onAddKeyword: (keyword: string) => void;
}

const MAX_MISSING_CHIPS = 8;
const MAX_MATCHED_CHIPS = 5;

export function MatchStrip({
  resumeData,
  jobDescription,
  jobKeywords,
  onAddKeyword,
}: MatchStripProps) {
  const { t } = useTranslations();
  const [expanded, setExpanded] = useState(false);

  // Deferred so typing never waits on the scoring pass.
  const deferred = useDeferredValue(resumeData);
  const stats = useMemo(
    () => computeResumeStats(deferred, jobDescription, jobKeywords),
    [deferred, jobDescription, jobKeywords]
  );
  const gaps = useMemo(
    () => getKeywordGaps(deferred, jobDescription, jobKeywords),
    [deferred, jobDescription, jobKeywords]
  );

  const hasJob = Boolean(jobDescription && jobDescription.trim());
  const score = Math.round(stats.overall);
  const ringColor = score >= 85 ? 'var(--color-success)' : 'var(--color-warning)';

  const subScores: Array<{ label: string; value: number | null }> = [
    { label: t('builder.redesign.match.completeness'), value: stats.scores.sectionCompleteness },
    { label: t('builder.redesign.match.numbers'), value: stats.scores.quantification },
    { label: t('builder.redesign.match.verbs'), value: stats.scores.actionVerbs },
    { label: t('builder.redesign.match.keywords'), value: stats.scores.keywordMatch },
  ];

  return (
    <section
      aria-label={t('builder.redesign.match.title')}
      className="no-print border-t border-border bg-secondary/40"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <div
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full"
          style={{ background: `conic-gradient(${ringColor} ${score}%, var(--color-border) 0)` }}
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-white text-sm font-bold tabular-nums text-ink">
            {score}
          </span>
        </div>
        <div className="min-w-[140px]">
          <div className="text-sm font-medium text-ink">{t('builder.redesign.match.title')}</div>
          <div className="text-xs text-ink-soft">
            {!hasJob
              ? t('builder.redesign.match.noJob')
              : gaps.missing.length > 0
                ? t('builder.redesign.match.addKeywords', { count: gaps.missing.length })
                : t('builder.redesign.match.strong')}
          </div>
        </div>
        {hasJob && (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {gaps.matched.slice(0, MAX_MATCHED_CHIPS).map((k) => (
              <span
                key={`m-${k}`}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs text-success"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                {k}
              </span>
            ))}
            {gaps.missing.slice(0, MAX_MISSING_CHIPS).map((k) => (
              <button
                key={`x-${k}`}
                type="button"
                onClick={() => onAddKeyword(k)}
                aria-label={t('builder.redesign.match.addKeyword', { keyword: k })}
                className="inline-flex items-center gap-1 rounded-full border border-transparent bg-amber-50 px-2.5 py-0.5 text-xs text-warning hover:border-warning"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                {k}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-1.5 text-xs hover:bg-secondary"
        >
          {expanded ? t('builder.redesign.match.hide') : t('builder.redesign.match.details')}
          {expanded ? (
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-3 w-3" aria-hidden="true" />
          )}
        </button>
      </div>
      {expanded && (
        <div className="grid grid-cols-2 gap-2 border-t border-border px-4 pb-3 pt-2 md:grid-cols-4">
          {subScores.map(({ label, value }) => (
            <div
              key={label}
              className="rounded-lg border border-border bg-white px-3 py-2 text-xs text-ink-soft"
            >
              <div className="text-base font-bold tabular-nums text-ink">
                {value === null ? '–' : `${Math.round(value)}%`}
              </div>
              {label}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
