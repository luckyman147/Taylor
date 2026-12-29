'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ResumeData } from '@/components/dashboard/resume-component';
import {
  DEFAULT_TEMPLATE_SETTINGS,
  normalizeTemplateSettings,
  type TemplateSettings,
} from '@/lib/types/template-settings';
import {
  copyResume,
  deleteResume,
  downloadResumePdf,
  fetchJobDescription,
  fetchResume,
  getResumePdfUrl,
  renameResume,
  retryProcessing,
} from '@/lib/api/resume';
import { useStatusCache } from '@/lib/context/status-cache';
import { useLanguage } from '@/lib/context/language-context';
import { useTranslations } from '@/lib/i18n';
import { withLocalizedDefaultSections } from '@/lib/utils/section-helpers';
import { downloadBlobAsFile, openUrlInNewTab, sanitizeFilename } from '@/lib/utils/download';
import {
  loadLocalTemplateSettings,
  resolveResumeContent,
  shouldPromptCompanyApproval,
  type ViewerProcessingStatus,
} from '@/lib/utils/resume-viewer-helpers';

/** Manages all data fetching, dialogs, and actions for the Resume Detail viewer. */
export function useResumeViewer(resumeId: string) {
  const { t } = useTranslations();
  const { uiLanguage } = useLanguage();
  const router = useRouter();
  const { decrementResumes, setHasMasterResume } = useStatusCache();

  const [resumeData, setResumeData] = useState<ResumeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingStatus, setProcessingStatus] = useState<ViewerProcessingStatus | null>(null);
  const [isMasterResume, setIsMasterResume] = useState(false);
  const [isTailoredResume, setIsTailoredResume] = useState(false);
  const [resumeTitle, setResumeTitle] = useState<string | null>(null);
  const [jobDescription, setJobDescription] = useState<string | null>(null);
  const [templateSettings, setTemplateSettings] =
    useState<TemplateSettings>(DEFAULT_TEMPLATE_SETTINGS);

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showDeleteSuccessDialog, setShowDeleteSuccessDialog] = useState(false);
  const [showDownloadSuccessDialog, setShowDownloadSuccessDialog] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showEnrichmentModal, setShowEnrichmentModal] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isCopying, setIsCopying] = useState(false);

  const [companyInfo, setCompanyInfo] = useState({ name: '', website: '', industry: '' });
  const [showCompanyApproval, setShowCompanyApproval] = useState(false);

  const localizedResumeData = useMemo(
    () => (resumeData ? withLocalizedDefaultSections(resumeData, t) : null),
    [resumeData, t]
  );

  useEffect(() => {
    if (!resumeId) return;
    setTemplateSettings(loadLocalTemplateSettings());

    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await fetchResume(resumeId);
        const status = (data.raw_resume?.processing_status || 'pending') as ViewerProcessingStatus;
        setProcessingStatus(status);
        setResumeTitle(data.title ?? null);
        setIsTailoredResume(Boolean(data.parent_id));
        setIsMasterResume(Boolean(data.is_master));
        if (data.template_settings) {
          setTemplateSettings(
            normalizeTemplateSettings(data.template_settings as Partial<TemplateSettings>)
          );
        }
        if (data.parent_id) {
          try {
            const jd = await fetchJobDescription(resumeId);
            setJobDescription(jd.content);
            if (jd.company) {
              setCompanyInfo({
                name: jd.company,
                website: jd.website || '',
                industry: jd.industry || '',
              });
              if (await shouldPromptCompanyApproval(resumeId, jd.company)) {
                setShowCompanyApproval(true);
              }
            }
          } catch {
            // JD optional
          }
        }
        const resolved = resolveResumeContent(data, status, t);
        setResumeData(resolved.resumeData);
        setError(resolved.error);
      } catch (err) {
        console.error('Failed to load resume:', err);
        setError(t('resumeViewer.errors.failedToLoad'));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [resumeId, t]);

  const handleRename = async (nextTitle: string) => {
    const trimmed = nextTitle.trim();
    if (!trimmed || trimmed === resumeTitle) return;
    try {
      await renameResume(resumeId, trimmed);
      setResumeTitle(trimmed);
    } catch (err) {
      console.error('Failed to rename resume:', err);
    }
  };

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const blob = await downloadResumePdf(resumeId, templateSettings, uiLanguage);
      downloadBlobAsFile(blob, sanitizeFilename(resumeTitle, resumeId, 'resume'));
      setShowDownloadSuccessDialog(true);
    } catch (err) {
      console.error('Failed to download resume:', err);
      if (err instanceof TypeError && err.message.includes('Failed to fetch')) {
        const url = getResumePdfUrl(resumeId, templateSettings, uiLanguage);
        if (!openUrlInNewTab(url)) alert(t('common.popupBlocked', { url }));
      }
    } finally {
      setIsDownloading(false);
    }
  };

  const handleCopy = async () => {
    setIsCopying(true);
    try {
      const result = await copyResume(resumeId);
      router.push(`/resumes/${result.resume_id}`);
    } catch (err) {
      console.error('Failed to copy resume:', err);
    } finally {
      setIsCopying(false);
    }
  };

  const handleDelete = async () => {
    try {
      setDeleteError(null);
      await deleteResume(resumeId);
      decrementResumes();
      if (isMasterResume) {
        localStorage.removeItem('master_resume_id');
        setHasMasterResume(false);
      }
      setShowDeleteDialog(false);
      setShowDeleteSuccessDialog(true);
    } catch (err) {
      console.error('Failed to delete resume:', err);
      setDeleteError(t('resumeViewer.errors.failedToDelete'));
      setShowDeleteDialog(false);
    }
  };

  const handleRetry = async () => {
    setIsRetrying(true);
    try {
      const res = await retryProcessing(resumeId);
      if (res.processing_status === 'ready') window.location.reload();
      else setError(t('resumeViewer.errors.processingFailed'));
    } catch {
      setError(t('resumeViewer.errors.processingFailed'));
    } finally {
      setIsRetrying(false);
    }
  };

  const handleEnrichmentComplete = async () => {
    setShowEnrichmentModal(false);
    try {
      const data = await fetchResume(resumeId);
      if (data.processed_resume) {
        setResumeData(data.processed_resume as ResumeData);
        setError(null);
      }
    } catch (err) {
      console.error('Failed to reload resume:', err);
    }
  };

  return {
    t,
    router,
    resumeData,
    localizedResumeData,
    loading,
    error,
    processingStatus,
    isMasterResume,
    isTailoredResume,
    resumeTitle,
    jobDescription,
    templateSettings,
    isRetrying,
    isDownloading,
    isCopying,
    showDeleteDialog,
    setShowDeleteDialog,
    showDeleteSuccessDialog,
    setShowDeleteSuccessDialog,
    showDownloadSuccessDialog,
    setShowDownloadSuccessDialog,
    deleteError,
    setDeleteError,
    showEnrichmentModal,
    setShowEnrichmentModal,
    companyInfo,
    showCompanyApproval,
    setShowCompanyApproval,
    handleRename,
    handleDownload,
    handleCopy,
    handleDelete,
    handleRetry,
    handleEnrichmentComplete,
  };
}
