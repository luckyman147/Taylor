'use client';

import React, { useDeferredValue, useMemo } from 'react';
import { Plus } from 'lucide-react';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { getAllSections } from '@/lib/utils/section-helpers';
import { getKeywordGaps } from '@/lib/utils/keyword-gaps';
import { getSectionStatus } from '@/lib/utils/section-status';
import { extractKeywords } from '@/lib/utils/keyword-matcher';
import { useTranslations } from '@/lib/i18n';

interface TailorPanelProps {
  resumeData: ResumeData;
  jobDescription?: string | null;
  onAddKeyword: (keyword: string) => void;
  onGoToSection: (sectionId: string) => void;
}

const MAX_FIXES = 3;
const MAX_KEYWORD_CHIPS = 5;

export function TailorPanel({
  resumeData,
  jobDescription,
  onAddKeyword,
  onGoToSection,
}: TailorPanelProps) {
  const { t } = useTranslations();
  const deferred = useDeferredValue(resumeData);
  const hasJob = Boolean(jobDescription && jobDescription.trim());

  const analysis = useMemo(() => {
    if (!hasJob) return null;
    const sections = getAllSections(deferred);
    const nameOf = (id: string) => sections.find((s) => s.id === id)?.displayName ?? id;
    const missing = getKeywordGaps(deferred, jobDescription).missing;
    const experience = sections.find((s) => s.id === 'workExperience');
    const numbers = experience
      ? getSectionStatus(deferred, experience, jobDescription).attentionCount
      : 0;
    const summary = deferred.summary?.trim() ?? '';
    const jdKeywords = extractKeywords(jobDescription ?? '');
    const summaryGeneric =
      summary.length > 0 && ![...extractKeywords(summary)].some((k) => jdKeywords.has(k));
    return { missing, numbers, summaryGeneric, nameOf };
  }, [deferred, jobDescription, hasJob]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-ink">{t('builder.redesign.tailor.title')}</h2>
        <p className="text-sm text-ink-soft">
          {hasJob ? t('builder.redesign.tailor.subtitle') : t('builder.redesign.tailor.noJob')}
        </p>
      </div>
      {analysis && (
        <Fixes analysis={analysis} onAddKeyword={onAddKeyword} onGoToSection={onGoToSection} />
      )}
    </div>
  );
}

function Fixes({
  analysis,
  onAddKeyword,
  onGoToSection,
}: {
  analysis: {
    missing: string[];
    numbers: number;
    summaryGeneric: boolean;
    nameOf: (id: string) => string;
  };
  onAddKeyword: (keyword: string) => void;
  onGoToSection: (sectionId: string) => void;
}) {
  const { t } = useTranslations();
  const { missing, numbers, summaryGeneric, nameOf } = analysis;

  const goTo = (id: string) => (
    <button
      type="button"
      onClick={() => onGoToSection(id)}
      className="mt-2 rounded-full border border-border bg-white px-3 py-1 text-xs text-primary hover:bg-primary/5"
    >
      {t('builder.redesign.tailor.goTo', { section: nameOf(id) })}
    </button>
  );

  const fixes: Array<{ key: string; node: React.ReactNode }> = [];
  if (missing.length > 0) {
    fixes.push({
      key: 'keywords',
      node: (
        <>
          <div className="font-medium text-ink">
            {t('builder.redesign.tailor.fixKeywords', { count: missing.length })}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {missing.slice(0, MAX_KEYWORD_CHIPS).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => onAddKeyword(k)}
                aria-label={t('builder.redesign.match.addKeyword', { keyword: k })}
                className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs text-warning hover:ring-1 hover:ring-warning"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                {k}
              </button>
            ))}
          </div>
        </>
      ),
    });
  }
  if (numbers > 0) {
    fixes.push({
      key: 'numbers',
      node: (
        <>
          <div className="font-medium text-ink">
            {t('builder.redesign.tailor.fixNumbers', { count: numbers })}
          </div>
          {goTo('workExperience')}
        </>
      ),
    });
  }
  if (summaryGeneric) {
    fixes.push({
      key: 'summary',
      node: (
        <>
          <div className="font-medium text-ink">{t('builder.redesign.tailor.fixSummary')}</div>
          {goTo('summary')}
        </>
      ),
    });
  }

  if (fixes.length === 0) {
    return <p className="text-sm text-success">{t('builder.redesign.match.strong')}</p>;
  }
  return (
    <ul className="space-y-3">
      {fixes.slice(0, MAX_FIXES).map((f) => (
        <li key={f.key} className="rounded-xl border border-border bg-white p-4 text-sm">
          {f.node}
        </li>
      ))}
    </ul>
  );
}
