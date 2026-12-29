'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTranslations } from '@/lib/i18n';
import type {
  ResumeDiffSummary,
  ResumeFieldDiff,
} from '@/components/common/resume_previewer_context';
import type { ShouldApplyResponse } from '@/lib/api/job-intel';
import { useDiffPreview } from '@/hooks/use-diff-preview';
import { DiffModalHeader } from '@/components/tailor/diff-modal/DiffModalHeader';
import { DiffSummaryRail } from '@/components/tailor/diff-modal/DiffSummaryRail';
import { DiffChangeList } from '@/components/tailor/diff-modal/DiffChangeList';

interface DiffPreviewModalProps {
  isOpen: boolean;
  isConfirming?: boolean;
  onClose: () => void;
  onReject: () => void;
  /** Called with the changes the user chose to refuse (keep the original). */
  onConfirm: (rejected: ResumeFieldDiff[]) => void;
  diffSummary?: ResumeDiffSummary;
  detailedChanges?: ResumeFieldDiff[];
  errorMessage?: string;
  shouldApply?: ShouldApplyResponse;
  warnings?: string[];
}

export function DiffPreviewModal(props: DiffPreviewModalProps): React.ReactElement {
  const { t } = useTranslations();
  const isConfirming = Boolean(props.isConfirming);
  const { filter, setFilter, expanded, toggleSection, sections, counts, elapsed } = useDiffPreview(
    props.detailedChanges,
    isConfirming
  );

  const [refused, setRefused] = useState<Set<ResumeFieldDiff>>(() => new Set());
  const toggleRefused = (change: ResumeFieldDiff) =>
    setRefused((prev) => {
      const next = new Set(prev);
      if (next.has(change)) next.delete(change);
      else next.add(change);
      return next;
    });
  const rejectedChanges = (props.detailedChanges ?? []).filter((c) => refused.has(c));

  if (!props.diffSummary || !props.detailedChanges) {
    return (
      <Dialog
        open={props.isOpen}
        onOpenChange={(open) => !open && !isConfirming && props.onClose()}
      >
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col p-6">
          <DialogHeader className="border-b border-border pb-4 bg-background -mx-6 -mt-6 px-6 pt-6">
            <DialogTitle className="font-sans text-xl font-bold uppercase tracking-tight">
              {t('tailor.missingDiffDialog.title')}
            </DialogTitle>
          </DialogHeader>
          <div className="mt-5 rounded-xl border border-border bg-background p-4 text-xs text-ink-soft">
            {t('tailor.missingDiffDialog.description')}
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-amber-700">
            <AlertTriangle className="w-4 h-4" />
            <span>{t('tailor.missingDiffDialog.confirmLabel')}</span>
          </div>
          <div className="flex justify-end items-center gap-3 pt-4 mt-4 border-t border-border bg-background -mx-6 -mb-6 px-6 py-4">
            <Button variant="outline" onClick={props.onClose} disabled={isConfirming}>
              {t('common.cancel')}
            </Button>
            <Button variant="warning" onClick={() => props.onConfirm([])} disabled={isConfirming}>
              {isConfirming ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                t('tailor.missingDiffDialog.confirmLabel')
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={props.isOpen} onOpenChange={(open) => !open && !isConfirming && props.onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col p-6">
        <DiffModalHeader
          title={t('tailor.diffModal.title')}
          subtitle={t('tailor.diffModal.subtitle')}
          shouldApply={props.shouldApply}
        />

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden -mx-6">
          <DiffSummaryRail
            t={t}
            filter={filter}
            onSelectFilter={setFilter}
            counts={counts}
            warningsCount={props.warnings?.length ?? 0}
            summary={props.diffSummary}
          />
          <DiffChangeList
            t={t}
            filter={filter}
            highRiskCount={props.diffSummary.high_risk_changes}
            sections={sections}
            expanded={expanded}
            warnings={props.warnings}
            errorMessage={props.errorMessage}
            onToggleSection={toggleSection}
            refused={refused}
            onToggleRefused={toggleRefused}
            onInspectRisk={() => setFilter('risk')}
          />
        </div>

        <footer className="flex justify-between items-center pt-4 border-t border-border bg-background -mx-6 -mb-6 px-6 py-4 shrink-0">
          <Button
            variant="outline"
            onClick={props.onReject}
            disabled={isConfirming}
            className="gap-2"
          >
            <X className="w-4 h-4" />
            {t('tailor.diffModal.rejectButton')}
          </Button>
          <div className="flex items-center gap-3">
            {rejectedChanges.length > 0 && (
              <span className="text-xs text-ink-soft">
                {t('tailor.diffModal.keptCount').replace('{count}', String(rejectedChanges.length))}
              </span>
            )}
            {isConfirming && elapsed > 0 && (
              <span className="text-xs text-steel-grey">{elapsed}s</span>
            )}
            <Button
              onClick={() => props.onConfirm(rejectedChanges)}
              disabled={isConfirming}
              className="gap-2 bg-success hover:bg-green-800"
            >
              {isConfirming ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle className="w-4 h-4" />
              )}
              {isConfirming ? t('common.saving') : t('tailor.diffModal.confirmButton')}
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
