'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { computeResumeStats } from '@/lib/utils/resume-stats';
import { useTranslations } from '@/lib/i18n';

export type PageTarget = 'any' | 1 | 2;

interface ResumeStatsBarProps {
  resumeData: ResumeData;
  /** Job description of a tailored resume; enables the keyword-match part. */
  jobDescription?: string | null;
  /** Curated JD keywords from the backend; enables an accurate keyword match. */
  jobKeywords?: readonly string[] | null;
  /** Pages the preview currently renders (null until the first measurement). */
  pageCount: number | null;
  pageTarget: PageTarget;
  onPageTargetChange: (target: PageTarget) => void;
  /** Jump to the design controls (spacing, fonts, margins). */
  onOpenDesign: () => void;
}

function scoreColor(value: number): string {
  if (value >= 80) return 'text-green-700';
  if (value >= 60) return 'text-yellow-700';
  return 'text-red-700';
}

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px]">
        <span className="text-ink-soft">{label}</span>
        <span className={`font-bold tabular-nums ${scoreColor(value)}`}>{Math.round(value)}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }}
        />
      </div>
    </div>
  );
}

export function ResumeStatsBar({
  resumeData,
  jobDescription,
  jobKeywords,
  pageCount,
  pageTarget,
  onPageTargetChange,
  onOpenDesign,
}: ResumeStatsBarProps) {
  const { t } = useTranslations();
  const [expanded, setExpanded] = useState(false);

  // Deferred so typing never waits on the stats pass.
  const deferredResume = useDeferredValue(resumeData);
  const stats = useMemo(
    () => computeResumeStats(deferredResume, jobDescription, jobKeywords),
    [deferredResume, jobDescription, jobKeywords]
  );

  const overflow = pageTarget !== 'any' && pageCount !== null && pageCount > pageTarget;

  return (
    <div className="border-b border-[#e6e3dc] bg-white px-4 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-bold text-ink">
          {t('builder.stats.words', { count: stats.words })}
        </span>
        {pageCount !== null && (
          <span className={overflow ? 'font-bold text-red-700' : 'text-ink-soft'}>
            {t(pageCount === 1 ? 'preview.pageCountSingular' : 'preview.pageCountPlural', {
              count: pageCount,
            })}
          </span>
        )}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex items-center gap-1 text-ink-soft hover:text-ink"
        >
          {t('builder.stats.atsEstimate')}{' '}
          <span className={`font-bold tabular-nums ${scoreColor(stats.overall)}`}>
            {Math.round(stats.overall)}%
          </span>
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
        <label className="ml-auto flex items-center gap-1.5 text-ink-soft">
          {t('builder.stats.target')}
          <select
            value={String(pageTarget)}
            onChange={(e) => {
              const v = e.target.value;
              onPageTargetChange(v === '1' ? 1 : v === '2' ? 2 : 'any');
            }}
            className="rounded border border-[#e6e3dc] bg-white px-1 py-0.5 text-xs"
          >
            <option value="any">{t('builder.stats.targetAny')}</option>
            <option value="1">{t('preview.pageCountSingular', { count: 1 })}</option>
            <option value="2">{t('preview.pageCountPlural', { count: 2 })}</option>
          </select>
        </label>
      </div>

      {overflow && (
        <div
          role="alert"
          className="mt-2 flex flex-wrap items-center gap-2 rounded border border-[#eec2c2] bg-[#fdf3f2] px-3 py-2 text-red-700"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{t('builder.stats.overflow', { pages: pageCount, target: pageTarget })}</span>
          <button type="button" onClick={onOpenDesign} className="ml-auto font-bold underline">
            {t('builder.stats.openDesign')}
          </button>
        </div>
      )}

      {expanded && (
        <div className="mt-3 space-y-2 pb-1">
          {stats.scores.keywordMatch !== null && (
            <Bar label={t('builder.stats.keywordMatch')} value={stats.scores.keywordMatch} />
          )}
          <Bar label={t('builder.stats.sections')} value={stats.scores.sectionCompleteness} />
          <Bar label={t('builder.stats.quantification')} value={stats.scores.quantification} />
          <Bar label={t('builder.stats.actionVerbs')} value={stats.scores.actionVerbs} />
          {stats.bulletCount > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-ink-soft">
              {stats.scores.quantification < 50 && (
                <li>
                  {t('builder.stats.tipQuantify', {
                    count: stats.quantifiedBullets,
                    total: stats.bulletCount,
                  })}
                </li>
              )}
              {stats.scores.actionVerbs < 50 && (
                <li>
                  {t('builder.stats.tipVerbs', {
                    count: stats.actionVerbBullets,
                    total: stats.bulletCount,
                  })}
                </li>
              )}
            </ul>
          )}
          <p className="text-[10px] text-ink-soft">
            {stats.scores.keywordMatch === null
              ? t('builder.stats.noJobNote')
              : t('builder.stats.estimateNote')}
          </p>
        </div>
      )}
    </div>
  );
}
