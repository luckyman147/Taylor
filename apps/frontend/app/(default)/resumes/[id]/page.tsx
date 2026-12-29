'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import SidebarNav from '@/components/common/SidebarNav';
import Resume from '@/components/dashboard/resume-component';
import { useResumeViewer } from '@/hooks/use-resume-viewer';
import { ViewerTopBar } from '@/components/resume-viewer/header/ViewerTopBar';
import { InspectorRail } from '@/components/resume-viewer/rail/InspectorRail';
import { ViewerStatusState } from '@/components/resume-viewer/states/ViewerStatusState';
import { ViewerDialogs } from '@/components/resume-viewer/states/ViewerDialogs';

export default function ResumeViewerPage(): React.ReactElement {
  const params = useParams();
  const resumeId = params?.id as string;
  const v = useResumeViewer(resumeId);

  const dialogs = (
    <ViewerDialogs
      resumeId={resumeId}
      isMasterResume={v.isMasterResume}
      t={v.t}
      showDeleteDialog={v.showDeleteDialog}
      setShowDeleteDialog={v.setShowDeleteDialog}
      showDeleteSuccessDialog={v.showDeleteSuccessDialog}
      setShowDeleteSuccessDialog={v.setShowDeleteSuccessDialog}
      showDownloadSuccessDialog={v.showDownloadSuccessDialog}
      setShowDownloadSuccessDialog={v.setShowDownloadSuccessDialog}
      deleteError={v.deleteError}
      setDeleteError={v.setDeleteError}
      showEnrichmentModal={v.showEnrichmentModal}
      setShowEnrichmentModal={v.setShowEnrichmentModal}
      companyInfo={v.companyInfo}
      showCompanyApproval={v.showCompanyApproval}
      setShowCompanyApproval={v.setShowCompanyApproval}
      onDeleteConfirm={v.handleDelete}
      onDeleteSuccessConfirm={() => {
        v.setShowDeleteSuccessDialog(false);
        v.router.push('/dashboard');
      }}
      onEnrichmentComplete={v.handleEnrichmentComplete}
    />
  );

  if (v.loading || v.error || !v.resumeData) {
    return (
      <>
        <ViewerStatusState
          loading={v.loading}
          error={v.error}
          processingStatus={v.processingStatus}
          isRetrying={v.isRetrying}
          labels={{
            loading: v.t('resumeViewer.loading'),
            notFound: v.t('resumeViewer.resumeNotFound'),
            processing: v.t('common.processing'),
            retry: v.t('resumeViewer.retryProcessing'),
            deleteStartOver: v.t('resumeViewer.deleteAndStartOver'),
            returnDashboard: v.t('resumeViewer.returnToDashboard'),
          }}
          onRetry={v.handleRetry}
          onDelete={() => v.setShowDeleteDialog(true)}
          onBack={() => v.router.push('/dashboard')}
        />
        {!v.loading && dialogs}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-background pl-16 overflow-y-auto">
      <SidebarNav currentPage="resumes" onNavigate={(page) => v.router.push(page)} />
      <ViewerTopBar
        title={v.resumeTitle}
        titlePlaceholder={v.t('resumeViewer.titlePlaceholder')}
        isMasterResume={v.isMasterResume}
        isTailoredResume={v.isTailoredResume}
        isDownloading={v.isDownloading}
        labels={{
          back: v.t('nav.backToDashboard'),
          enhance: v.t('resumeViewer.enhanceResume'),
          edit: v.t('dashboard.editResume'),
          interviewPrep: v.t('interviewPrep.title'),
          download: v.t('resumeViewer.downloadResume'),
          generating: v.t('common.generating'),
        }}
        onBack={() => v.router.push('/dashboard')}
        onRename={v.handleRename}
        onEnhance={() => v.setShowEnrichmentModal(true)}
        onEdit={() => v.router.push(`/builder?id=${resumeId}`)}
        onInterviewPrep={() => v.router.push(`/builder?id=${resumeId}&tab=interview-prep`)}
        onDownload={v.handleDownload}
      />

      <main className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <section className="lg:col-span-8 rounded-2xl border border-border bg-secondary/45 p-5 sm:p-8">
            <div className="flex items-center justify-between mb-4 no-print">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
                {v.templateSettings.pageSize} · {v.templateSettings.template}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-success">
                <span className="w-1.5 h-1.5 bg-success inline-block" />
                Ready
              </span>
            </div>
            <div className="resume-print w-full max-w-[210mm] mx-auto rounded-xl shadow-sw-lg border border-border bg-white overflow-hidden">
              <Resume
                resumeData={v.localizedResumeData || v.resumeData}
                template={v.templateSettings.template}
                settings={v.templateSettings}
                additionalSectionLabels={{
                  technicalSkills: v.t('resume.additionalLabels.technicalSkills'),
                  languages: v.t('resume.additionalLabels.languages'),
                  certifications: v.t('resume.additionalLabels.certifications'),
                  awards: v.t('resume.additionalLabels.awards'),
                }}
                sectionHeadings={{
                  summary: v.t('resume.sections.summary'),
                  experience: v.t('resume.sections.experience'),
                  education: v.t('resume.sections.education'),
                  projects: v.t('resume.sections.projects'),
                  certifications: v.t('resume.sections.certifications'),
                  skills: v.t('resume.sections.skillsOnly'),
                  languages: v.t('resume.sections.languages'),
                  awards: v.t('resume.sections.awards'),
                  links: v.t('resume.sections.links'),
                }}
                fallbackLabels={{ name: v.t('resume.defaults.name') }}
              />
            </div>
          </section>

          <InspectorRail
            isMasterResume={v.isMasterResume}
            isTailoredResume={v.isTailoredResume}
            templateName={v.templateSettings.template}
            pageSize={v.templateSettings.pageSize}
            jobDescription={v.jobDescription}
            isCopying={v.isCopying}
            deleteLabel={
              v.isMasterResume
                ? v.t('confirmations.deleteMasterResumeTitle')
                : v.t('dashboard.deleteResume')
            }
            onCopy={v.handleCopy}
            onEdit={() => v.router.push(`/builder?id=${resumeId}`)}
            onDeleteClick={() => v.setShowDeleteDialog(true)}
          />
        </div>
      </main>
      {dialogs}
    </div>
  );
}
