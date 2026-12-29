'use client';

import React, { useDeferredValue, useMemo, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { CompareResumes } from './compare-resumes';
import type { TemplateSettings } from '@/lib/types/template-settings';
import { fetchCompetitorReview, type CompetitorReviewResult } from '@/lib/api/competitor-review';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { getAllSections } from '@/lib/utils/section-helpers';
import { getKeywordGaps } from '@/lib/utils/keyword-gaps';
import { getSectionStatus } from '@/lib/utils/section-status';
import { calculateMatchStats, getJobKeywordSet } from '@/lib/utils/keyword-matcher';
import { useTranslations } from '@/lib/i18n';

interface TailorPanelProps {
  resumeData: ResumeData;
  jobDescription?: string | null;
  jobKeywords?: readonly string[] | null;
  onAddKeyword: (keyword: string) => void;
  onGoToSection: (sectionId: string) => void;
  currentResumeId?: string | null;
  onImportFrom?: (resumeId: string) => void;
  currentTitle?: string | null;
  currentSettings?: Partial<TemplateSettings>;
}

const MAX_FIXES = 3;
const MAX_KEYWORD_CHIPS = 5;

export function TailorPanel({
  resumeData,
  jobDescription,
  jobKeywords,
  onAddKeyword,
  onGoToSection,
  currentResumeId,
  onImportFrom,
  currentTitle,
  currentSettings,
}: TailorPanelProps) {
  const { t } = useTranslations();
  const deferred = useDeferredValue(resumeData);
  const hasJob = Boolean(jobDescription && jobDescription.trim());

  const analysis = useMemo(() => {
    if (!hasJob) return null;
    const sections = getAllSections(deferred);
    const nameOf = (id: string) => sections.find((s) => s.id === id)?.displayName ?? id;
    const missing = getKeywordGaps(deferred, jobDescription, jobKeywords).missing;
    const experience = sections.find((s) => s.id === 'workExperience');
    const numbers = experience
      ? getSectionStatus(deferred, experience, jobDescription, jobKeywords).attentionCount
      : 0;
    const summary = deferred.summary?.trim() ?? '';
    const jdKeywords = getJobKeywordSet(jobDescription, jobKeywords);
    const summaryGeneric =
      summary.length > 0 && calculateMatchStats(summary, jdKeywords).matchCount === 0;
    return { missing, numbers, summaryGeneric, nameOf };
  }, [deferred, jobDescription, jobKeywords, hasJob]);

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
      {hasJob && (
        <CompareResumes
          currentResumeId={currentResumeId}
          jobDescription={jobDescription ?? ''}
          onImportFrom={onImportFrom}
          currentData={resumeData}
          currentTitle={currentTitle}
          currentSettings={currentSettings}
        />
      )}
      {hasJob && <CompetitorReview resumeData={resumeData} jobDescription={jobDescription ?? ''} />}
    </div>
  );
}

function ReviewList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className="font-medium text-ink">{title}</div>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-soft">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function CompetitorReview({
  resumeData,
  jobDescription,
}: {
  resumeData: ResumeData;
  jobDescription: string;
}) {
  const { t } = useTranslations();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [result, setResult] = useState<CompetitorReviewResult | null>(null);

  const run = async () => {
    setLoading(true);
    setError(false);
    try {
      setResult(await fetchCompetitorReview(resumeData, jobDescription));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-white p-4 text-sm">
      <div>
        <div className="font-medium text-ink">{t('builder.redesign.tailor.reviewTitle')}</div>
        <p className="text-ink-soft">{t('builder.redesign.tailor.reviewBody')}</p>
      </div>
      <button
        type="button"
        onClick={run}
        disabled={loading}
        className="inline-flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1 text-xs text-primary hover:bg-primary/5 disabled:opacity-60"
      >
        {loading && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
        {loading
          ? t('builder.redesign.tailor.reviewRunning')
          : t('builder.redesign.tailor.reviewRun')}
      </button>
      {error && <p className="text-warning">{t('builder.redesign.tailor.reviewFailed')}</p>}
      {result && (
        <div className="space-y-3">
          <div>
            <div className="font-medium text-ink">{t('builder.redesign.tailor.reviewAts')}</div>
            <p className="text-ink-soft">
              {t('builder.redesign.tailor.reviewBefore')}: {result.ats_before} →{' '}
              {t('builder.redesign.tailor.reviewAfter')}: {result.ats_after}
            </p>
          </div>
          <ReviewList title={t('builder.redesign.tailor.reviewWeak')} items={result.weak_points} />
          <ReviewList
            title={t('builder.redesign.tailor.reviewCompetitor')}
            items={result.competitor_has}
          />
          <ReviewList
            title={t('builder.redesign.tailor.reviewLevel')}
            items={result.already_level}
          />
          <ReviewList
            title={t('builder.redesign.tailor.reviewChanges')}
            items={result.exact_changes.map((c) => `${c.section}: ${c.change}`)}
          />
          {result.improved_summary && (
            <div>
              <div className="font-medium text-ink">
                {t('builder.redesign.tailor.reviewSummary')}
              </div>
              <p className="mt-1 text-ink-soft">{result.improved_summary}</p>
            </div>
          )}
          <ReviewList
            title={t('builder.redesign.tailor.reviewConfirm')}
            items={result.to_confirm}
          />
          <ReviewList
            title={t('builder.redesign.tailor.reviewTips')}
            items={result.raise_score_tips}
          />
        </div>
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
