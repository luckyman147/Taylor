'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Trophy } from 'lucide-react';
import { fetchResumeList, type ResumeListItem } from '@/lib/api/resume';
import { compareResumes, type CompareResult, type ResumeScore } from '@/lib/api/resume-compare';
import { SideBySideDialog } from './side-by-side-dialog';
import type { ResumeData } from '@/components/dashboard/resume-component';
import type { TemplateSettings } from '@/lib/types/template-settings';
import { useTranslations } from '@/lib/i18n';

interface CompareResumesProps {
  currentResumeId?: string | null;
  jobDescription: string;
  /** Opens the import dialog on the given resume. */
  onImportFrom?: (resumeId: string) => void;
  /** The resume being edited, for the side-by-side view. */
  currentData?: ResumeData;
  currentTitle?: string | null;
  currentSettings?: Partial<TemplateSettings>;
}

const label = (r: ResumeListItem): string => r.title || r.filename || r.resume_id;

function Column({ score, isWinner }: { score: ResumeScore; isWinner: boolean }) {
  const { t } = useTranslations();
  return (
    <div
      className={`rounded-lg border p-3 ${isWinner ? 'border-success bg-green-50/50' : 'border-border'}`}
    >
      <div className="flex items-center gap-1 font-medium text-ink">
        {isWinner && <Trophy className="h-3.5 w-3.5 text-success" aria-hidden="true" />}
        <span className="truncate">{score.title}</span>
      </div>
      <div className="mt-1 text-2xl font-semibold text-ink">{Math.round(score.overall_score)}</div>
      <div className="text-xs text-ink-soft">
        {t('builder.redesign.compare.keywords')}: {Math.round(score.keyword_match)}%
      </div>
      {score.missing_keywords.length > 0 && (
        <div className="mt-2 text-xs text-ink-soft">
          {t('builder.redesign.compare.missing')}: {score.missing_keywords.slice(0, 6).join(', ')}
        </div>
      )}
    </div>
  );
}

export function CompareResumes({
  currentResumeId,
  jobDescription,
  onImportFrom,
  currentData,
  currentTitle,
  currentSettings,
}: CompareResumesProps) {
  const { t } = useTranslations();
  const [others, setOthers] = useState<ResumeListItem[]>([]);
  const [otherId, setOtherId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [result, setResult] = useState<CompareResult | null>(null);
  const [sideBySideOpen, setSideBySideOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchResumeList(true)
      .then((list) => {
        if (cancelled) return;
        setOthers(
          list.filter((r) => r.resume_id !== currentResumeId && r.processing_status === 'ready')
        );
      })
      .catch(() => {
        if (!cancelled) setOthers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [currentResumeId]);

  if (!currentResumeId || others.length === 0) return null;

  const run = async () => {
    if (!otherId) return;
    setLoading(true);
    setError(false);
    try {
      setResult(await compareResumes(currentResumeId, otherId, jobDescription));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  const winnerId = result?.winner === 'a' ? result.a.resume_id : result?.b.resume_id;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-white p-4 text-sm">
      <div>
        <div className="font-medium text-ink">{t('builder.redesign.compare.title')}</div>
        <p className="text-ink-soft">{t('builder.redesign.compare.body')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={otherId}
          onChange={(e) => {
            setOtherId(e.target.value);
            setResult(null);
          }}
          aria-label={t('builder.redesign.compare.pick')}
          className="min-w-0 flex-1 rounded-lg border border-border bg-white px-2 py-1 text-xs"
        >
          <option value="">{t('builder.redesign.compare.pick')}</option>
          {others.map((r) => (
            <option key={r.resume_id} value={r.resume_id}>
              {label(r)}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={run}
          disabled={!otherId || loading}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1 text-xs text-primary hover:bg-primary/5 disabled:opacity-60"
        >
          {loading && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
          {loading ? t('builder.redesign.compare.running') : t('builder.redesign.compare.run')}
        </button>
        {currentData && (
          <button
            type="button"
            onClick={() => setSideBySideOpen(true)}
            disabled={!otherId}
            className="rounded-full border border-border bg-white px-3 py-1 text-xs text-primary hover:bg-primary/5 disabled:opacity-60"
          >
            {t('builder.redesign.compare.sideBySide')}
          </button>
        )}
      </div>
      {error && <p className="text-warning">{t('builder.redesign.compare.failed')}</p>}
      {result && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Column score={result.a} isWinner={result.winner === 'a'} />
            <Column score={result.b} isWinner={result.winner === 'b'} />
          </div>
          <p className="font-medium text-ink">
            {result.winner === 'tie'
              ? t('builder.redesign.compare.tie')
              : t('builder.redesign.compare.winner').replace(
                  '{title}',
                  result.winner === 'a' ? result.a.title : result.b.title
                )}
          </p>
          <ul className="list-disc space-y-1 pl-5 text-ink-soft">
            {result.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          {onImportFrom && winnerId && winnerId !== currentResumeId && (
            <button
              type="button"
              onClick={() => onImportFrom(winnerId)}
              className="rounded-full border border-border bg-white px-3 py-1 text-xs text-primary hover:bg-primary/5"
            >
              {t('builder.redesign.compare.useFromWinner')}
            </button>
          )}
        </div>
      )}
      {currentData && (
        <SideBySideDialog
          open={sideBySideOpen}
          onOpenChange={setSideBySideOpen}
          current={{
            title: currentTitle || 'Current resume',
            data: currentData,
            settings: currentSettings,
          }}
          otherResumeId={otherId || null}
          otherTitle={others.find((r) => r.resume_id === otherId)?.title ?? undefined}
        />
      )}
    </div>
  );
}
