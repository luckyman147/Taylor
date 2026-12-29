'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, Settings } from 'lucide-react';
import SidebarNav from '@/components/common/SidebarNav';
import { ATSScoreCard } from '@/components/tailor/ats-score-card';
import { TailorHeader } from '@/components/tailor/workbench/TailorHeader';
import { TailorConfigRail } from '@/components/tailor/workbench/TailorConfigRail';
import { JobDescriptionStudio } from '@/components/tailor/workbench/JobDescriptionStudio';
import { TailorModals } from '@/components/tailor/modals/TailorModals';
import { useTailorWorkbench } from '@/hooks/use-tailor-workbench';
import { useTabStatus } from '@/hooks/use-tab-status';
import type { TabStatus } from '@/lib/utils/tab-status';

export default function TailorPage(): React.ReactElement {
  const w = useTailorWorkbench();

  // Browser tab: spinner while tailoring, "!" when the user must choose projects,
  // check mark once the tailored CV is ready to review.
  const tabStatus: TabStatus =
    w.isLoading || w.pickerFetching || w.pickerTailoring || w.isConfirming
      ? 'busy'
      : w.showDiffModal && w.pendingResult
        ? 'ready'
        : w.showProjectsPicker
          ? 'input'
          : 'idle';
  useTabStatus(tabStatus, {
    busy: w.t('tailor.tab.tailoring'),
    input: w.t('tailor.tab.input'),
    ready: w.t('tailor.tab.ready'),
  });

  return (
    <div className="min-h-screen bg-background pl-16">
      <SidebarNav currentPage="tailor" onNavigate={(page) => w.router.push(page)} />
      <TailorHeader
        title={w.t('tailor.heroTitle')}
        backLabel={w.t('common.back')}
        configured={w.isLlmConfigured}
      />

      <main className="max-w-7xl mx-auto px-6 py-8">
        {!w.statusLoading && !w.isLlmConfigured && (
          <div className="mb-6 rounded-xl border-2 border-[#d9c9a3] bg-[#fbf6e9] p-5 shadow-sw-xs flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="text-sm font-bold uppercase tracking-wider text-amber-800">
                {w.t('tailor.setupRequiredTitle')}
              </p>
              <p className="mt-1 text-xs text-amber-700">{w.t('tailor.noApiKeyMessage')}</p>
              <Link
                href="/settings"
                className="mt-3 inline-flex items-center gap-2 text-xs font-bold uppercase underline text-amber-700 hover:text-amber-900"
              >
                <Settings className="h-4 w-4" />
                {w.t('tailor.configureApiKey')}
              </Link>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <TailorConfigRail
            t={w.t}
            mastersLoading={w.mastersLoading}
            masterResumes={w.masterResumes}
            masterResumeId={w.masterResumeId}
            onSelectMaster={(id) => {
              w.setMasterResumeId(id);
              localStorage.setItem('master_resume_id', id);
            }}
            promptOptions={w.promptOptions}
            selectedPromptId={w.selectedPromptId}
            promptLoading={w.promptLoading}
            onSelectPrompt={w.selectPrompt}
            isLoading={w.isLoading}
            charCount={w.jobDescription.length}
            signals={w.signals}
          />
          <JobDescriptionStudio
            t={w.t}
            jobDescription={w.jobDescription}
            onChangeJd={w.setJobDescription}
            isLoading={w.isLoading}
            statusLoading={w.statusLoading}
            mastersLoading={w.mastersLoading}
            isLlmConfigured={w.isLlmConfigured}
            hasMaster={Boolean(w.masterResumeId)}
            elapsed={w.elapsed}
            error={w.error}
            ocr={w.ocr}
            onGenerate={w.handleGenerate}
          />
        </div>

        {w.pendingResult?.data?.ats_score && (
          <div className="mt-6">
            <ATSScoreCard atsScore={w.pendingResult.data.ats_score} />
          </div>
        )}
      </main>

      <TailorModals
        t={w.t}
        showDiffModal={w.showDiffModal}
        pendingResult={w.pendingResult}
        diffConfirmError={w.diffConfirmError}
        isConfirming={w.isConfirming}
        modalShouldApply={w.modalShouldApply}
        onCloseDiff={w.handleCloseDiffModal}
        onRejectDiff={w.handleRejectChanges}
        onConfirmDiff={w.handleConfirmChanges}
        showProjectsPicker={w.showProjectsPicker}
        pickerFetching={w.pickerFetching}
        pickerTailoring={w.pickerTailoring}
        pickerSuggestions={w.pickerSuggestions}
        pickerError={w.pickerError}
        selectedJobId={w.selectedJobId}
        onClosePicker={w.handleCloseProjectsPicker}
        onTailorWithProjects={w.handleTailorWithSelection}
        onKeepProjects={w.handleKeepCurrentProjects}
        showRegenerateDialog={w.showRegenerateDialog}
        setShowRegenerateDialog={w.setShowRegenerateDialog}
        onRegenerateConfirm={w.handleRegenerateConfirm}
        showMissingDiffDialog={w.showMissingDiffDialog}
        missingDiffResult={w.missingDiffResult}
        missingDiffError={w.missingDiffError}
        isLoading={w.isLoading}
        onCloseMissingDiff={w.handleCloseMissingDiffDialog}
        onConfirmMissingDiff={w.handleMissingDiffConfirm}
      />
    </div>
  );
}
