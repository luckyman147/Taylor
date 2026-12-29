'use client';

import React from 'react';
import { DiffPreviewModal } from '@/components/tailor/diff-preview-modal';
import { ProjectsPickerModal } from '@/components/tailor/projects-picker-modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { ImprovedResult, ResumeFieldDiff } from '@/components/common/resume_previewer_context';
import type { ProjectSuggestion } from '@/lib/api/resume';
import type { ShouldApplyResponse } from '@/lib/api/job-intel';

interface TailorModalsProps {
  t: (key: string) => string;
  showDiffModal: boolean;
  pendingResult: ImprovedResult | null;
  diffConfirmError: string | null;
  isConfirming: boolean;
  modalShouldApply: ShouldApplyResponse | null;
  onCloseDiff: () => void;
  onRejectDiff: () => void;
  onConfirmDiff: (rejected: ResumeFieldDiff[]) => void;
  showProjectsPicker: boolean;
  pickerFetching: boolean;
  pickerTailoring: boolean;
  pickerSuggestions: ProjectSuggestion[];
  pickerError: string | null;
  selectedJobId: string | null;
  onClosePicker: () => void;
  onTailorWithProjects: (names: string[]) => void;
  onKeepProjects: () => void;
  showRegenerateDialog: boolean;
  setShowRegenerateDialog: (open: boolean) => void;
  onRegenerateConfirm: () => void;
  showMissingDiffDialog: boolean;
  missingDiffResult: ImprovedResult | null;
  missingDiffError: string | null;
  isLoading: boolean;
  onCloseMissingDiff: () => void;
  onConfirmMissingDiff: () => void;
}

/** Groups DiffPreviewModal, ProjectsPickerModal, and confirmation dialogs for TailorPage. */
export function TailorModals(p: TailorModalsProps): React.ReactElement {
  return (
    <>
      {p.showDiffModal && p.pendingResult && (
        <DiffPreviewModal
          isOpen={p.showDiffModal}
          isConfirming={p.isConfirming}
          onClose={p.onCloseDiff}
          onReject={p.onRejectDiff}
          onConfirm={p.onConfirmDiff}
          diffSummary={p.pendingResult.data.diff_summary}
          detailedChanges={p.pendingResult.data.detailed_changes}
          shouldApply={p.modalShouldApply ?? undefined}
          errorMessage={p.diffConfirmError ?? undefined}
          warnings={p.pendingResult.data.warnings}
        />
      )}
      <ProjectsPickerModal
        isOpen={p.showProjectsPicker}
        isFetching={p.pickerFetching}
        isTailoring={p.pickerTailoring}
        suggestions={p.pickerSuggestions}
        errorMessage={p.pickerError}
        jobId={p.selectedJobId}
        onClose={p.onClosePicker}
        onTailor={p.onTailorWithProjects}
        onKeepCurrent={p.onKeepProjects}
      />
      <ConfirmDialog
        open={p.showRegenerateDialog}
        onOpenChange={p.setShowRegenerateDialog}
        title={p.t('tailor.regenerateDialog.title')}
        description={p.t('tailor.regenerateDialog.description')}
        confirmLabel={p.t('tailor.regenerateDialog.confirmLabel')}
        cancelLabel={p.t('common.cancel')}
        variant="warning"
        onConfirm={p.onRegenerateConfirm}
      />
      <ConfirmDialog
        open={p.showMissingDiffDialog}
        onOpenChange={(open) => !open && p.onCloseMissingDiff()}
        title={p.t('tailor.missingDiffDialog.title')}
        description={p.t('tailor.missingDiffDialog.description')}
        confirmLabel={p.t('tailor.missingDiffDialog.confirmLabel')}
        cancelLabel={p.t('common.cancel')}
        variant="warning"
        closeOnConfirm={false}
        onConfirm={p.onConfirmMissingDiff}
        onCancel={p.onCloseMissingDiff}
        confirmDisabled={p.isLoading || !p.missingDiffResult}
        errorMessage={p.missingDiffError ?? undefined}
      />
    </>
  );
}
