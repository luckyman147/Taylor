'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useResumePreview,
  type ImprovedResult,
  type ResumeFieldDiff,
} from '@/components/common/resume_previewer_context';
import {
  confirmImproveResume,
  fetchProjectsSuggestions,
  fetchResumeList,
  previewImproveResume,
  uploadJobDescriptions,
  type ProjectSuggestion,
  type ResumeListItem,
} from '@/lib/api/resume';
import { fetchPromptConfig, type PromptOption } from '@/lib/api/config';
import { markScrapedJobApplied } from '@/lib/api/job-scraper';
import { fetchShouldApply, type ShouldApplyResponse } from '@/lib/api/job-intel';
import { useStatusCache } from '@/lib/context/status-cache';
import { useLanguage } from '@/lib/context/language-context';
import { useTranslations } from '@/lib/i18n';
import {
  buildTailorConfirmPayload,
  extractJdSignals,
  mapPreviewError,
} from '@/lib/utils/tailor-helpers';
import { useTailorOcr } from '@/hooks/use-tailor-ocr';

/** Manages all state and workflows for the Tailoring Workbench. */
export function useTailorWorkbench() {
  const { t } = useTranslations();
  const { uiLanguage, contentLanguage } = useLanguage();
  const router = useRouter();
  const { setImprovedData } = useResumePreview();
  const {
    status: systemStatus,
    isLoading: statusLoading,
    incrementJobs,
    incrementImprovements,
    incrementResumes,
  } = useStatusCache();

  const [jobDescription, setJobDescription] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [masterResumeId, setMasterResumeId] = useState<string | null>(null);
  const [masterResumes, setMasterResumes] = useState<ResumeListItem[]>([]);
  const [mastersLoading, setMastersLoading] = useState(true);
  const [promptOptions, setPromptOptions] = useState<PromptOption[]>([]);
  const [selectedPromptId, setSelectedPromptId] = useState('keywords');
  const [promptLoading, setPromptLoading] = useState(false);
  const hasUserSelectedPrompt = useRef(false);

  const [showDiffModal, setShowDiffModal] = useState(false);
  const [pendingResult, setPendingResult] = useState<ImprovedResult | null>(null);
  const [diffConfirmError, setDiffConfirmError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [showRegenerateDialog, setShowRegenerateDialog] = useState(false);
  const [showMissingDiffDialog, setShowMissingDiffDialog] = useState(false);
  const [missingDiffResult, setMissingDiffResult] = useState<ImprovedResult | null>(null);
  const [missingDiffError, setMissingDiffError] = useState<string | null>(null);
  const missingDiffInFlight = useRef(false);
  const [pendingScrapedJobId, setPendingScrapedJobId] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [modalShouldApply, setModalShouldApply] = useState<ShouldApplyResponse | null>(null);

  const [showProjectsPicker, setShowProjectsPicker] = useState(false);
  const [pickerSuggestions, setPickerSuggestions] = useState<ProjectSuggestion[]>([]);
  const [pickerFetching, setPickerFetching] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [pickerTailoring, setPickerTailoring] = useState(false);
  const pendingJobIdRef = useRef<string | null>(null);

  const [elapsed, setElapsed] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setElapsed(0);
    timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
  }, []);
  const stopTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setElapsed(0);
  }, []);

  const ocr = useTailorOcr({
    uiLanguage,
    contentLanguage,
    isLoading,
    t,
    onAppendText: (text) =>
      setJobDescription((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${text}` : text)),
    onError: setError,
  });

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
    },
    []
  );

  useEffect(() => {
    if (!showDiffModal || !selectedJobId) {
      setModalShouldApply(null);
      return;
    }
    let cancelled = false;
    fetchShouldApply(selectedJobId)
      .then((d) => !cancelled && setModalShouldApply(d))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showDiffModal, selectedJobId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setMastersLoading(true);
      try {
        const masters = (await fetchResumeList(true)).filter((r) => r.is_master);
        if (cancelled) return;
        setMasterResumes(masters);
        if (masters.length === 0) {
          router.push('/dashboard');
          return;
        }
        const storedId = localStorage.getItem('master_resume_id');
        const sel = masters.some((m) => m.resume_id === storedId)
          ? storedId
          : (masters[0].resume_id ?? null);
        if (sel) {
          localStorage.setItem('master_resume_id', sel);
          setMasterResumeId(sel);
        }
      } catch {
        if (!cancelled) router.push('/dashboard');
      } finally {
        if (!cancelled) setMastersLoading(false);
      }
    })();
    const pendingJD = localStorage.getItem('pending_job_description');
    if (pendingJD) {
      setJobDescription(pendingJD);
      localStorage.removeItem('pending_job_description');
    }
    const scrapedId = localStorage.getItem('pending_scraped_job_id');
    if (scrapedId) {
      setPendingScrapedJobId(scrapedId);
      localStorage.removeItem('pending_scraped_job_id');
    }
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setPromptLoading(true);
      try {
        const cfg = await fetchPromptConfig();
        if (!cancelled) {
          setPromptOptions(cfg.prompt_options || []);
          if (!hasUserSelectedPrompt.current)
            setSelectedPromptId(cfg.default_prompt_id || 'keywords');
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setPromptLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const runPreview = async (jobId: string, selectedProjects?: string[], keepProjects?: boolean) => {
    try {
      const result = await previewImproveResume(
        masterResumeId ?? '',
        jobId,
        selectedPromptId,
        selectedProjects,
        keepProjects
      );
      if (!result?.data?.diff_summary || !result?.data?.detailed_changes) {
        setDiffConfirmError(null);
        setPendingResult(null);
        setShowDiffModal(false);
        setMissingDiffError(null);
        setMissingDiffResult(result);
        setShowMissingDiffDialog(true);
        return;
      }
      setDiffConfirmError(null);
      setMissingDiffError(null);
      setPendingResult(result);
      setShowDiffModal(true);
    } catch (err) {
      setError(mapPreviewError(err, t));
    }
  };

  const runGenerate = async (resumeId: string, description: string) => {
    try {
      const jobId = await uploadJobDescriptions([description], resumeId);
      incrementJobs();
      setSelectedJobId(jobId);
      pendingJobIdRef.current = jobId;
      setPickerSuggestions([]);
      setPickerError(null);
      setPickerFetching(true);
      setShowProjectsPicker(true);
      let suggestions: ProjectSuggestion[] = [];
      try {
        suggestions = (await fetchProjectsSuggestions(resumeId, jobId)).projects ?? [];
      } catch {
        /* optional */
      } finally {
        setPickerFetching(false);
      }
      if (suggestions.length > 0) {
        setPickerSuggestions(suggestions);
        return;
      }
      setShowProjectsPicker(false);
      setPickerSuggestions([]);
      pendingJobIdRef.current = null;
      await runPreview(jobId, undefined, true);
    } catch {
      setError(t('tailor.errors.failedToGenerate'));
    }
  };

  const handleGenerate = async () => {
    if (ocr.isImageBusy) {
      setError(t('tailor.image.waitForImage'));
      return;
    }
    const trimmed = jobDescription.trim();
    if (!trimmed || !masterResumeId) return;
    if (trimmed.length < 50) {
      setError(t('tailor.errors.jobDescriptionTooShort'));
      return;
    }
    setIsLoading(true);
    setError(null);
    startTimer();
    try {
      await runGenerate(masterResumeId, trimmed);
    } finally {
      setIsLoading(false);
      stopTimer();
    }
  };

  const confirmAndNavigate = async (result: ImprovedResult, rejected: ResumeFieldDiff[] = []) => {
    const confirmed = await confirmImproveResume(
      buildTailorConfirmPayload(masterResumeId, result, rejected)
    );
    incrementImprovements();
    incrementResumes();
    setImprovedData(confirmed);
    const newId = confirmed?.data?.resume_id;
    if (pendingScrapedJobId && newId) {
      try {
        await markScrapedJobApplied(pendingScrapedJobId, newId);
      } catch {
        /* ignore */
      }
    }
    router.push(newId ? `/resumes/${newId}` : '/builder');
  };

  const signals = useMemo(() => extractJdSignals(jobDescription), [jobDescription]);
  const isLlmConfigured = !statusLoading && Boolean(systemStatus?.llm_configured);

  return {
    t,
    router,
    jobDescription,
    setJobDescription,
    signals,
    isLoading,
    error,
    elapsed,
    masterResumeId,
    setMasterResumeId,
    masterResumes,
    mastersLoading,
    promptOptions,
    selectedPromptId,
    promptLoading,
    selectPrompt: (v: string) => {
      hasUserSelectedPrompt.current = true;
      setSelectedPromptId(v);
    },
    statusLoading,
    isLlmConfigured,
    ocr,
    showDiffModal,
    pendingResult,
    diffConfirmError,
    isConfirming,
    modalShouldApply,
    showRegenerateDialog,
    setShowRegenerateDialog,
    showMissingDiffDialog,
    missingDiffResult,
    missingDiffError,
    showProjectsPicker,
    pickerSuggestions,
    pickerFetching,
    pickerError,
    pickerTailoring,
    selectedJobId,
    handleGenerate,
    handleConfirmChanges: async (rejected: ResumeFieldDiff[] = []) => {
      if (!pendingResult || isConfirming) return;
      setIsConfirming(true);
      setError(null);
      setDiffConfirmError(null);
      try {
        await confirmAndNavigate(pendingResult, rejected);
        setShowDiffModal(false);
        setPendingResult(null);
      } catch {
        const m = t('tailor.errors.failedToConfirm');
        setError(m);
        setDiffConfirmError(m);
      } finally {
        setIsConfirming(false);
      }
    },
    handleRejectChanges: () => {
      setShowDiffModal(false);
      setPendingResult(null);
      setDiffConfirmError(null);
      setShowRegenerateDialog(true);
    },
    handleCloseDiffModal: () => {
      setShowDiffModal(false);
      setPendingResult(null);
      setDiffConfirmError(null);
    },
    handleRegenerateConfirm: async () => {
      setShowRegenerateDialog(false);
      await handleGenerate();
    },
    handleCloseMissingDiffDialog: () => {
      setShowMissingDiffDialog(false);
      setMissingDiffResult(null);
      setMissingDiffError(null);
      missingDiffInFlight.current = false;
    },
    handleMissingDiffConfirm: async () => {
      if (!missingDiffResult || isLoading || missingDiffInFlight.current) return;
      missingDiffInFlight.current = true;
      setIsLoading(true);
      setError(null);
      setMissingDiffError(null);
      try {
        await confirmAndNavigate(missingDiffResult);
        setShowMissingDiffDialog(false);
      } catch {
        const m = t('tailor.errors.failedToConfirm');
        setError(m);
        setMissingDiffError(m);
      } finally {
        missingDiffInFlight.current = false;
        setIsLoading(false);
      }
    },
    handleTailorWithSelection: async (names: string[]) => {
      const jobId = pendingJobIdRef.current;
      if (!jobId || pickerTailoring) return;
      setPickerTailoring(true);
      setPickerError(null);
      try {
        setShowProjectsPicker(false);
        setIsLoading(true);
        startTimer();
        await runPreview(jobId, names, false);
      } catch {
        setPickerError(t('tailor.errors.failedToPreview'));
      } finally {
        setIsLoading(false);
        stopTimer();
        setPickerTailoring(false);
        pendingJobIdRef.current = null;
      }
    },
    handleKeepCurrentProjects: async () => {
      const jobId = pendingJobIdRef.current;
      if (!jobId || pickerTailoring) return;
      setPickerTailoring(true);
      setPickerError(null);
      try {
        setShowProjectsPicker(false);
        setIsLoading(true);
        startTimer();
        await runPreview(jobId, undefined, true);
      } catch {
        setPickerError(t('tailor.errors.failedToPreview'));
      } finally {
        setIsLoading(false);
        stopTimer();
        setPickerTailoring(false);
        pendingJobIdRef.current = null;
      }
    },
    handleCloseProjectsPicker: () => {
      if (!pickerTailoring) {
        setShowProjectsPicker(false);
        setPickerSuggestions([]);
        pendingJobIdRef.current = null;
      }
    },
  };
}
