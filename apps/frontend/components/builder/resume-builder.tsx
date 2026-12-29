'use client';

import React, { useState, useEffect, useRef, Suspense, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { type ResumeData } from '@/components/dashboard/resume-component';
import { ResumeForm } from './resume-form';
import { FormattingControls } from './formatting-controls';
import { BuilderTopBar, type EditorMode, type DocumentTab as TabId } from './builder-top-bar';
import { SectionRail } from './section-rail';
import { MatchStrip } from './match-strip';
import { TailorPanel } from './tailor-panel';
import { ImportFromResumeDialog } from './import-from-resume-dialog';
import { mergeImport, type ImportItem } from '@/lib/utils/resume-import';
import { CoverLetterEditor } from './cover-letter-editor';
import { OutreachEditor } from './outreach-editor';
import { CoverLetterPreview } from './cover-letter-preview';
import { CoverLetterDesignControls } from './cover-letter-design-controls';
import { OutreachPreview } from './outreach-preview';
import { GeneratePrompt } from './generate-prompt';
import { InterviewPrepView } from './interview-prep-view';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, type ConfirmDialogProps } from '@/components/ui/confirm-dialog';
import { Textarea } from '@/components/ui/textarea';
import { Copy, Check, Sparkles, Loader2 } from 'lucide-react';
import {
  useResumePreview,
  type InterviewPrepData,
} from '@/components/common/resume_previewer_context';
import { PaginatedPreview } from '@/components/preview';
import { ResumeStatsBar, type PageTarget } from '@/components/builder/resume-stats-bar';
import {
  downloadResumePdf,
  downloadCoverLetterPdf,
  getResumePdfUrl,
  getCoverLetterPdfUrl,
  fetchResume,
  updateResume,
  renameResume,
  updateResumeTemplateSettings,
  updateCoverLetterSettings,
  saveResumeAsMaster,
  updateCoverLetter,
  updateOutreachMessage,
  generateCoverLetter,
  generateOutreachMessage,
  generateInterviewPrep,
  fetchJobDescription,
  translateResume,
} from '@/lib/api/resume';
import { JDComparisonView } from './jd-comparison-view';
import { RegenerateWizard } from './regenerate-wizard';
import { useRegenerateWizard } from '@/hooks/use-regenerate-wizard';
import { useTranslations } from '@/lib/i18n';
import {
  type TemplateSettings,
  DEFAULT_TEMPLATE_SETTINGS,
  normalizeTemplateSettings,
} from '@/lib/types/template-settings';
import {
  type CoverLetterSettings,
  DEFAULT_COVER_LETTER_SETTINGS,
  normalizeCoverLetterSettings,
} from '@/lib/types/cover-letter-settings';
import {
  withLocalizedDefaultSections,
  ensureUniqueEntryIds,
  getAllSections,
  getSectionMeta,
  addCustomSectionToData,
} from '@/lib/utils/section-helpers';
import { isResumeEmpty } from '@/lib/utils/section-status';
import { addSkillKeyword } from '@/lib/utils/keyword-gaps';
import { onlyBlankPointsPruned } from '@/lib/utils/blank-points';
import { useResumeAutosave } from '@/hooks/use-resume-autosave';
import { useUndoHistory } from '@/hooks/use-undo-history';
import { useLanguage } from '@/lib/context/language-context';
import { type Locale } from '@/i18n/config';
import { buildResumeFilename, downloadBlobAsFile, openUrlInNewTab } from '@/lib/utils/download';
import type { RegenerateItemInput } from '@/lib/api/enrichment';

type JobContextStatus = 'idle' | 'loading' | 'available' | 'missing';
type BuilderSnapshot = {
  resumeData: ResumeData;
  templateSettings: TemplateSettings;
};

const STORAGE_KEY = 'resume_builder_draft';
const SETTINGS_STORAGE_KEY = 'resume_builder_settings';
const PAGE_TARGET_STORAGE_KEY = 'resume_builder_page_target';
const TAB_IDS: TabId[] = ['resume', 'cover-letter', 'outreach', 'interview-prep', 'jd-match'];
const AUTOSAVE_DELAY_MS = 1500;

type Translate = (key: string, params?: Record<string, string | number>) => string;

const getTabFromSearchParams = (searchParams: Pick<URLSearchParams, 'get'>): TabId => {
  const tab = searchParams.get('tab');
  return TAB_IDS.includes(tab as TabId) ? (tab as TabId) : 'resume';
};

const buildInitialData = (t: Translate): ResumeData => ({
  personalInfo: {
    name: t('builder.personalInfoForm.placeholders.name'),
    title: t('builder.personalInfoForm.placeholders.title'),
    email: t('builder.personalInfoForm.placeholders.email'),
    phone: t('builder.personalInfoForm.placeholders.phone'),
    location: t('builder.personalInfoForm.placeholders.location'),
    website: t('builder.personalInfoForm.placeholders.website'),
    linkedin: t('builder.personalInfoForm.placeholders.linkedin'),
    github: t('builder.personalInfoForm.placeholders.github'),
  },
  summary: t('builder.placeholders.summary'),
  workExperience: [],
  education: [],
  personalProjects: [],
  additional: {
    technicalSkills: [],
    languages: [],
    certificationsTraining: [],
    awards: [],
  },
});

/**
 * Renumber list entry ids by position. The builder targets entries by
 * `item.id`, so entries loaded without ids (old drafts, pre-validator
 * payloads) would all share id=0 and an edit would apply to every entry.
 */
const normalizeEntryIds = (data: ResumeData): ResumeData => {
  return {
    ...data,
    workExperience: ensureUniqueEntryIds(data.workExperience),
    education: ensureUniqueEntryIds(data.education),
    personalProjects: ensureUniqueEntryIds(data.personalProjects),
  };
};

const ResumeBuilderContent = () => {
  const { t } = useTranslations();
  const { uiLanguage, contentLanguage } = useLanguage();
  const [notificationDialog, setNotificationDialog] = useState<{
    title: string;
    description: string;
    variant: NonNullable<ConfirmDialogProps['variant']>;
  } | null>(null);

  const showNotification = useCallback(
    (
      description: string,
      variant: NonNullable<ConfirmDialogProps['variant']> = 'default',
      title?: string
    ) => {
      const fallbackTitle = variant === 'success' ? t('common.success') : t('common.error');
      setNotificationDialog({
        title: title ?? fallbackTitle,
        description,
        variant,
      });
    },
    [t]
  );

  const initialData = useMemo(() => buildInitialData(t), [t]);
  const [resumeData, setResumeData] = useState<ResumeData>(() => initialData);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedData, setLastSavedData] = useState<ResumeData>(() => initialData);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateProgress, setTranslateProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [loadingState, setLoadingState] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [templateSettings, setTemplateSettings] =
    useState<TemplateSettings>(DEFAULT_TEMPLATE_SETTINGS);
  const {
    push: pushUndo,
    undo: undoLastChange,
    redo: redoLastChange,
    clear: clearUndoHistory,
    canUndo,
    canRedo,
  } = useUndoHistory<BuilderSnapshot>();
  const snapshotRef = useRef<BuilderSnapshot>({ resumeData, templateSettings });

  useEffect(() => {
    snapshotRef.current = { resumeData, templateSettings };
  }, [resumeData, templateSettings]);

  const { improvedData } = useResumePreview();
  const improvedPreview = improvedData?.data?.resume_preview;
  const improvedCoverLetter = improvedData?.data?.cover_letter;
  const improvedOutreach = improvedData?.data?.outreach_message;
  const improvedInterviewPrep = improvedData?.data?.interview_prep ?? null;
  const searchParams = useSearchParams();
  const router = useRouter();
  const resumeId = searchParams.get('id');

  useEffect(() => {
    if (resumeId || hasUnsavedChanges || improvedPreview) {
      return;
    }
    const savedDraft = localStorage.getItem(STORAGE_KEY);
    if (savedDraft) {
      return;
    }
    setResumeData(initialData);
    setLastSavedData(initialData);
  }, [initialData, resumeId, hasUnsavedChanges, improvedPreview]);

  // Tab state
  const [activeTab, setActiveTab] = useState<TabId>(() => getTabFromSearchParams(searchParams));

  // Editor panel mode (resume tab only)
  const [editorMode, setEditorMode] = useState<EditorMode>('content');
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(true);
  const [previewPageCount, setPreviewPageCount] = useState<number | null>(null);
  const [pageTarget, setPageTarget] = useState<PageTarget>('any');

  // Remembered across sessions; read after mount so SSR and first paint match.
  useEffect(() => {
    try {
      const stored = localStorage.getItem(PAGE_TARGET_STORAGE_KEY);
      if (stored === '1') setPageTarget(1);
      else if (stored === '2') setPageTarget(2);
    } catch {
      // Storage unavailable (private mode, blocked): keep the default.
    }
  }, []);

  const handlePageTargetChange = useCallback((target: PageTarget) => {
    setPageTarget(target);
    try {
      localStorage.setItem(PAGE_TARGET_STORAGE_KEY, String(target));
    } catch {
      // Not persisted; the choice still applies for this session.
    }
  }, []);

  useEffect(() => {
    setActiveTab(getTabFromSearchParams(searchParams));
  }, [searchParams]);

  // Cover letter & outreach state
  const [coverLetter, setCoverLetter] = useState('');
  // Cover letter design (per resume, persisted like template settings)
  const [coverLetterSettings, setCoverLetterSettings] = useState<CoverLetterSettings>(
    DEFAULT_COVER_LETTER_SETTINGS
  );
  const coverLetterSettingsDirtyRef = useRef(false);
  const [outreachMessage, setOutreachMessage] = useState('');
  const [interviewPrep, setInterviewPrep] = useState<InterviewPrepData | null>(null);
  const [isCoverLetterSaving, setIsCoverLetterSaving] = useState(false);
  const [isOutreachSaving, setIsOutreachSaving] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [resumeTitle, setResumeTitle] = useState<string | null>(null);

  // On-demand generation state
  const [isTailoredResume, setIsTailoredResume] = useState(false);
  const [isMaster, setIsMaster] = useState(false);
  const [showSaveAsMasterDialog, setShowSaveAsMasterDialog] = useState(false);
  const [isSavingAsMaster, setIsSavingAsMaster] = useState(false);
  const [isGeneratingCoverLetter, setIsGeneratingCoverLetter] = useState(false);
  const [isGeneratingOutreach, setIsGeneratingOutreach] = useState(false);
  const [isGeneratingInterviewPrep, setIsGeneratingInterviewPrep] = useState(false);
  const [interviewPrepError, setInterviewPrepError] = useState<string | null>(null);
  const [showRegenerateDialog, setShowRegenerateDialog] = useState<
    'cover-letter' | 'outreach' | 'interview-prep' | null
  >(null);
  const [regenerateInstruction, setRegenerateInstruction] = useState('');

  useEffect(() => {
    if (!showRegenerateDialog) {
      setRegenerateInstruction('');
    }
  }, [showRegenerateDialog]);

  // JD comparison state
  const [jobDescription, setJobDescription] = useState<string | null>(null);
  // Curated JD keywords from the backend (null until loaded / for older jobs).
  const [jobKeywords, setJobKeywords] = useState<string[] | null>(null);
  const [jobContextStatus, setJobContextStatus] = useState<JobContextStatus>('idle');

  // AI Regenerate wizard
  const regenerateWizard = useRegenerateWizard({
    resumeId: resumeId || '',
    outputLanguage: contentLanguage,
    onSuccess: async () => {
      // Reload resume data after applying changes
      if (!resumeId) {
        return;
      }

      try {
        const data = await fetchResume(resumeId);
        // Update resume title for downloads
        setResumeTitle(data.title ?? null);
        if (data.processed_resume) {
          const processed = data.processed_resume as ResumeData;
          snapshotRef.current = {
            resumeData: processed,
            templateSettings: snapshotRef.current.templateSettings,
          };
          setResumeData(processed);
          setLastSavedData(processed);
          setHasUnsavedChanges(false);
          clearUndoHistory();
        }
      } catch (error) {
        console.error('Failed to reload resume after applying regenerated changes:', error);
        showNotification(t('builder.alerts.reloadFailed'), 'danger');
        throw error;
      }
    },
    onError: (errorMessage) => {
      console.error('Error during regeneration or applying regenerated changes:', errorMessage);

      if (/network|fetch/i.test(errorMessage) || errorMessage.includes('Failed to fetch')) {
        showNotification(t('builder.regenerate.errors.networkError'), 'danger');
        return;
      }

      if (/resume content changed|uniquely matched|please regenerate/i.test(errorMessage)) {
        showNotification(t('builder.regenerate.errors.resumeChanged'), 'danger');
        return;
      }

      if (/generate/i.test(errorMessage)) {
        showNotification(t('builder.regenerate.errors.generationFailed'), 'danger');
        return;
      }

      showNotification(t('builder.regenerate.errors.applyFailed'), 'danger');
    },
  });

  // Build regenerate items from resume data
  const experienceItemsForRegenerate: RegenerateItemInput[] = useMemo(() => {
    return (resumeData.workExperience || []).map((exp, idx) => ({
      item_id: `exp_${idx}`,
      item_type: 'experience' as const,
      title: exp.title ?? '',
      subtitle: exp.company || undefined,
      current_content: Array.isArray(exp.description) ? exp.description : [],
    }));
  }, [resumeData.workExperience]);

  const projectItemsForRegenerate: RegenerateItemInput[] = useMemo(() => {
    return (resumeData.personalProjects || []).map((proj, idx) => ({
      item_id: `proj_${idx}`,
      item_type: 'project' as const,
      title: proj.name ?? '',
      subtitle: proj.role || undefined,
      current_content: Array.isArray(proj.description) ? proj.description : [],
    }));
  }, [resumeData.personalProjects]);

  const skillsItemForRegenerate: RegenerateItemInput | null = useMemo(() => {
    const skills = resumeData.additional?.technicalSkills;
    if (skills && skills.length > 0) {
      return {
        item_id: 'skills',
        item_type: 'skills' as const,
        title: t('builder.regenerate.selectDialog.skills'),
        current_content: skills,
      };
    }
    return null;
  }, [resumeData.additional?.technicalSkills, t]);

  const summaryItemForRegenerate: RegenerateItemInput | null = useMemo(() => {
    const summary = resumeData.summary;
    if (summary && summary.trim()) {
      const lines = summary.split('\n').filter((line) => line.trim());
      if (lines.length > 0) {
        return {
          item_id: 'summary',
          item_type: 'summary' as const,
          title: t('builder.regenerate.selectDialog.summary'),
          current_content: lines,
        };
      }
    }
    return null;
  }, [resumeData.summary, t]);

  const localizedResumeDataForPreview = useMemo(
    () => withLocalizedDefaultSections(resumeData, t),
    [resumeData, t]
  );

  // Load saved template settings after hydration (a lazy useState initializer
  // would read localStorage during hydration and mismatch the SSR'd defaults).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) {
        setTemplateSettings(normalizeTemplateSettings(JSON.parse(saved)));
      }
    } catch {
      // fall through to defaults
    }
  }, []);

  // Save template settings to localStorage when they change
  useEffect(() => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(templateSettings));
  }, [templateSettings]);

  // Debounced per-resume persistence of template/design settings so each
  // resume keeps its own design when reopened from the builder.
  const templateSettingsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!resumeId || loadingState !== 'loaded') {
      return;
    }
    if (templateSettingsTimerRef.current) {
      clearTimeout(templateSettingsTimerRef.current);
    }
    templateSettingsTimerRef.current = setTimeout(() => {
      updateResumeTemplateSettings(
        resumeId,
        templateSettings as unknown as Record<string, unknown>
      ).catch((error) => {
        console.error('Failed to save template settings:', error);
      });
    }, 600);
    return () => {
      if (templateSettingsTimerRef.current) {
        clearTimeout(templateSettingsTimerRef.current);
        templateSettingsTimerRef.current = null;
      }
    };
  }, [resumeId, loadingState, templateSettings]);

  // Debounced per-resume persistence of the cover letter design. Only user edits
  // are saved (not the defaults/loaded values), so opening a resume never writes.
  useEffect(() => {
    if (!resumeId || loadingState !== 'loaded' || !coverLetterSettingsDirtyRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      updateCoverLetterSettings(resumeId, coverLetterSettings).catch((error) => {
        console.error('Failed to save cover letter settings:', error);
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [resumeId, loadingState, coverLetterSettings]);

  const handleCoverLetterSettingsChange = useCallback((next: CoverLetterSettings) => {
    coverLetterSettingsDirtyRef.current = true;
    setCoverLetterSettings(next);
  }, []);

  // Warn user before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    const loadResumeData = async () => {
      setLoadingState('loading');
      setIsMaster(false);
      clearUndoHistory();

      // Priority 1: Fetch from API if ID is in URL (most reliable)
      if (resumeId) {
        try {
          const data = await fetchResume(resumeId);
          // Track if this is a tailored resume (has parent_id)
          setIsTailoredResume(Boolean(data.parent_id));
          setIsMaster(Boolean(data.is_master));
          // Per-resume template/design settings (fall back to the global
          // localStorage settings already applied on mount when unset).
          if (data.template_settings) {
            setTemplateSettings(
              normalizeTemplateSettings(data.template_settings as Partial<TemplateSettings>)
            );
          }
          if (data.cover_letter_settings) {
            setCoverLetterSettings(normalizeCoverLetterSettings(data.cover_letter_settings));
          }
          // Store resume title for downloads
          setResumeTitle(data.title ?? null);
          // Load cover letter and outreach message if available
          if (data.cover_letter) {
            setCoverLetter(data.cover_letter);
          }
          if (data.outreach_message) {
            setOutreachMessage(data.outreach_message);
          }
          setInterviewPrep(data.interview_prep ?? null);
          setInterviewPrepError(null);
          // Prefer processed_resume if available
          if (data.processed_resume) {
            const processed = normalizeEntryIds(data.processed_resume as ResumeData);
            setResumeData(processed);
            setLastSavedData(processed);
            setLoadingState('loaded');
            return;
          }
          // Fallback to parsing raw content
          if (data.raw_resume?.content) {
            try {
              const parsed = normalizeEntryIds(JSON.parse(data.raw_resume.content) as ResumeData);
              setResumeData(parsed);
              setLastSavedData(parsed);
              setLoadingState('loaded');
              return;
            } catch {
              // Raw content is markdown, not JSON
            }
          }
        } catch (err) {
          console.error('Failed to load resume from API:', err);
        }
      }

      // Priority 2: Improved Data from Context (Tailor Flow)
      if (improvedPreview) {
        setIsTailoredResume(Boolean(improvedData?.data?.resume_id && improvedData.data.job_id));
        const previewData = normalizeEntryIds(improvedPreview as ResumeData);
        setResumeData(previewData);
        setLastSavedData(previewData);
        // Also load cover letter and outreach if present
        if (improvedCoverLetter) {
          setCoverLetter(improvedCoverLetter);
        }
        if (improvedOutreach) {
          setOutreachMessage(improvedOutreach);
        }
        setInterviewPrep(improvedInterviewPrep);
        setInterviewPrepError(null);
        // Persist to localStorage as backup
        localStorage.setItem(STORAGE_KEY, JSON.stringify(previewData));
        setLoadingState('loaded');
        return;
      }

      // Priority 3: Restore from localStorage (browser refresh recovery)
      const savedDraft = localStorage.getItem(STORAGE_KEY);
      if (savedDraft) {
        try {
          const parsed = normalizeEntryIds(JSON.parse(savedDraft) as ResumeData);
          setResumeData(parsed);
          setLastSavedData(parsed);
          setHasUnsavedChanges(true); // Mark as unsaved since it's a draft
          setLoadingState('loaded');
          return;
        } catch {
          localStorage.removeItem(STORAGE_KEY);
        }
      }

      // Fallback: Use initial data
      setLoadingState('loaded');
    };

    loadResumeData();
  }, [
    improvedData?.data?.job_id,
    improvedData?.data?.resume_id,
    improvedPreview,
    improvedCoverLetter,
    improvedOutreach,
    improvedInterviewPrep,
    resumeId,
    clearUndoHistory,
  ]);

  // Fetch job description when we have a tailored resume
  useEffect(() => {
    let cancelled = false;

    const loadJobDescription = async () => {
      if (isTailoredResume && resumeId) {
        setJobDescription(null);
        setJobKeywords(null);
        setJobContextStatus('loading');
        try {
          const data = await fetchJobDescription(resumeId);
          if (!cancelled) {
            setJobDescription(data.content);
            setJobKeywords(data.keywords?.length ? data.keywords : null);
            setJobContextStatus('available');
            if (!data.keywords?.length) {
              // Older job without extracted keywords: extract in the background so the
              // score doesn't fall back to treating every JD word as a keyword.
              fetchJobDescription(resumeId, { ensureKeywords: true })
                .then((full) => {
                  if (!cancelled && full.keywords?.length) setJobKeywords(full.keywords);
                })
                .catch(() => {});
            }
          }
        } catch (err) {
          // JD might not be available for older resumes
          if (!cancelled) {
            console.warn('Could not fetch job description:', err);
            setJobDescription(null);
            setJobKeywords(null);
            setJobContextStatus('missing');
          }
        }
      } else {
        // Clear job description when switching to non-tailored resume
        setJobDescription(null);
        setJobKeywords(null);
        setJobContextStatus('idle');
      }
    };

    loadJobDescription();
    return () => {
      cancelled = true;
    };
  }, [isTailoredResume, resumeId]);

  const handleUpdate = useCallback(
    (newData: ResumeData) => {
      pushUndo(snapshotRef.current);
      snapshotRef.current = {
        resumeData: newData,
        templateSettings: snapshotRef.current.templateSettings,
      };
      setResumeData(newData);
      setHasUnsavedChanges(true);
      // Auto-save draft to localStorage
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newData));
    },
    [pushUndo]
  );

  const handleRenameTitle = useCallback(
    async (next: string) => {
      const trimmed = next.trim();
      if (!trimmed || trimmed === resumeTitle || !resumeId) return;
      try {
        await renameResume(resumeId, trimmed);
        setResumeTitle(trimmed);
      } catch {
        // Keep old title on failure
      }
    },
    [resumeTitle, resumeId]
  );

  const [importDialog, setImportDialog] = useState<{
    open: boolean;
    sourceId: string | null;
    filter: ((item: ImportItem) => boolean) | null;
  }>({ open: false, sourceId: null, filter: null });
  const openImportDialog = useCallback(
    (sourceId: string | null, filter: ((item: ImportItem) => boolean) | null = null) =>
      setImportDialog({ open: true, sourceId, filter }),
    []
  );
  const handleImportItems = useCallback(
    (items: ImportItem[]) => {
      const { data, added, skipped } = mergeImport(snapshotRef.current.resumeData, items);
      if (added > 0) handleUpdate(data);
      return { added, skipped };
    },
    [handleUpdate]
  );

  const handleAddKeyword = useCallback(
    (keyword: string) => handleUpdate(addSkillKeyword(snapshotRef.current.resumeData, keyword)),
    [handleUpdate]
  );

  const handleAddSection = useCallback(
    (displayName: string, sectionType: Parameters<typeof addCustomSectionToData>[2]) =>
      handleUpdate(
        addCustomSectionToData(snapshotRef.current.resumeData, displayName, sectionType)
      ),
    [handleUpdate]
  );

  const handleSelectSection = useCallback((sectionId: string) => {
    setActiveSectionId(sectionId);
    setEditorMode('content');
  }, []);

  const handleSettingsChange = useCallback(
    (newSettings: TemplateSettings) => {
      pushUndo(snapshotRef.current);
      snapshotRef.current = {
        resumeData: snapshotRef.current.resumeData,
        templateSettings: newSettings,
      };
      setTemplateSettings(newSettings);
    },
    [pushUndo]
  );

  // --- Auto-save to the backend -----------------------------------------
  // Debounced on resumeData changes; PATCHes are serialized (latest-wins
  // queue) so rapid typing can't reorder writes on the server.
  const persistResume = useCallback(
    async (data: ResumeData) => {
      const updated = await updateResume(resumeId!, data);
      return (updated.processed_resume || data) as ResumeData;
    },
    [resumeId]
  );

  const handlePersisted = useCallback((nextData: ResumeData, savedSnapshot: ResumeData) => {
    const currentResume = snapshotRef.current.resumeData;
    // The server drops blank points. If that is the only difference, keep the
    // local state so a just-added empty point doesn't vanish while being typed.
    if (
      JSON.stringify(currentResume) === JSON.stringify(savedSnapshot) &&
      onlyBlankPointsPruned(savedSnapshot, nextData)
    ) {
      setLastSavedData(savedSnapshot);
      setHasUnsavedChanges(false);
      return;
    }
    setLastSavedData(nextData);
    if (JSON.stringify(currentResume) !== JSON.stringify(savedSnapshot)) {
      setHasUnsavedChanges(JSON.stringify(currentResume) !== JSON.stringify(nextData));
      return;
    }
    snapshotRef.current = {
      resumeData: nextData,
      templateSettings: snapshotRef.current.templateSettings,
    };
    setResumeData(nextData);
    setHasUnsavedChanges(false);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextData));
  }, []);

  const {
    status: autosaveStatus,
    flush: saveResume,
    cancelPending: cancelPendingAutosave,
  } = useResumeAutosave({
    enabled: Boolean(resumeId),
    loaded: loadingState === 'loaded',
    current: resumeData,
    lastSaved: lastSavedData,
    delayMs: AUTOSAVE_DELAY_MS,
    save: persistResume,
    onPersisted: handlePersisted,
  });

  const isSaving = autosaveStatus === 'saving';

  const handleSave = async () => {
    if (!resumeId) {
      showNotification(t('builder.alerts.saveNotAvailable'), 'warning');
      return;
    }
    cancelPendingAutosave();
    try {
      await saveResume(resumeData);
    } catch {
      showNotification(t('builder.alerts.saveFailed'), 'danger');
    }
  };

  const handleTranslate = async (target: Locale) => {
    setIsTranslating(true);
    setTranslateProgress(null);
    try {
      // Send the effective section list so headings are translated even when
      // the resume relies on the default (unsaved) section metadata.
      const source = { ...resumeData, sectionMeta: getSectionMeta(resumeData) };
      const translated = await translateResume(source, target, (done, total) =>
        setTranslateProgress({ done, total })
      );
      handleUpdate(translated);
      showNotification(t('builder.alerts.translateSuccess'), 'success');
    } catch {
      showNotification(t('builder.alerts.translateFailed'), 'danger');
    } finally {
      setIsTranslating(false);
      setTranslateProgress(null);
    }
  };

  const handleSaveAsMaster = async () => {
    if (!resumeId) {
      return;
    }
    setIsSavingAsMaster(true);
    try {
      // Flush any pending edits first so the promoted master holds the latest content.
      cancelPendingAutosave();
      if (JSON.stringify(resumeData) !== JSON.stringify(lastSavedData)) {
        await saveResume(resumeData);
      }
      const result = await saveResumeAsMaster(resumeId);
      setIsMaster(result.is_master);
      setShowSaveAsMasterDialog(false);
      showNotification(t('builder.alerts.saveAsMasterSuccess'), 'success');
    } catch {
      showNotification(t('builder.alerts.saveAsMasterFailed'), 'danger');
    } finally {
      setIsSavingAsMaster(false);
    }
  };

  const applySnapshot = (restored: BuilderSnapshot) => {
    cancelPendingAutosave();
    snapshotRef.current = restored;
    setResumeData(restored.resumeData);
    setTemplateSettings(restored.templateSettings);
    setHasUnsavedChanges(JSON.stringify(restored.resumeData) !== JSON.stringify(lastSavedData));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(restored.resumeData));
  };

  const handleUndo = () => {
    // Hand the current state to the history so Redo can bring it back.
    const restored = undoLastChange(snapshotRef.current);
    if (restored) {
      applySnapshot(restored);
    }
  };

  const handleRedo = () => {
    const restored = redoLastChange(snapshotRef.current);
    if (restored) {
      applySnapshot(restored);
    }
  };

  // Keyboard shortcuts. The handler reads the latest closures through a ref so
  // the listener is attached once.
  const shortcutRef = useRef({ undo: handleUndo, redo: handleRedo, save: handleSave });
  useEffect(() => {
    shortcutRef.current = { undo: handleUndo, redo: handleRedo, save: handleSave };
  });
  useEffect(() => {
    if (activeTab !== 'resume') {
      return;
    }
    const handleShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        void shortcutRef.current.save();
        return;
      }
      if (key !== 'z' && key !== 'y') {
        return;
      }
      // Inside a text field the browser's own undo/redo must keep working.
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      event.preventDefault();
      if (key === 'y' || event.shiftKey) {
        shortcutRef.current.redo();
      } else {
        shortcutRef.current.undo();
      }
    };
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, [activeTab]);

  const handleReset = () => {
    cancelPendingAutosave();
    pushUndo(snapshotRef.current, true);
    snapshotRef.current = {
      resumeData: lastSavedData,
      templateSettings: snapshotRef.current.templateSettings,
    };
    setResumeData(lastSavedData);
    setHasUnsavedChanges(false);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lastSavedData));
  };

  const getCompanyFromTitle = (title: string | null | undefined): string | null => {
    if (!title) return null;
    const atIdx = title.lastIndexOf(' @ ');
    return atIdx !== -1 ? title.substring(atIdx + 3).trim() : null;
  };

  const handleDownload = async () => {
    if (!resumeId) {
      showNotification(t('builder.alerts.downloadNotAvailable'), 'warning');
      return;
    }
    try {
      setIsDownloading(true);
      const blob = await downloadResumePdf(resumeId, templateSettings, uiLanguage);
      const company = getCompanyFromTitle(resumeTitle);
      const userName = resumeData.personalInfo?.name?.trim() || null;
      const filename = buildResumeFilename(userName, company, resumeId, 'resume');
      downloadBlobAsFile(blob, filename);
      showNotification(t('builder.alerts.downloadSuccess'), 'success');
    } catch (error) {
      console.error('Failed to download resume:', error);
      if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        const fallbackUrl = getResumePdfUrl(resumeId, templateSettings, uiLanguage);
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          showNotification(t('common.popupBlocked', { url: fallbackUrl }), 'warning');
        }
        return;
      }
      let errorMessage = t('builder.alerts.downloadFailed');
      if (error instanceof Error && error.message) {
        errorMessage = `${t('builder.alerts.downloadFailed')}: ${error.message}`;
      }
      showNotification(errorMessage, 'danger');
    } finally {
      setIsDownloading(false);
    }
  };

  // Cover letter handlers
  const handleSaveCoverLetter = async () => {
    if (!resumeId) return;
    try {
      setIsCoverLetterSaving(true);
      await updateCoverLetter(resumeId, coverLetter);
      showNotification(t('builder.alerts.coverLetterSaveSuccess'), 'success');
    } catch (error) {
      console.error('Failed to save cover letter:', error);
      showNotification(t('builder.alerts.coverLetterSaveFailed'), 'danger');
    } finally {
      setIsCoverLetterSaving(false);
    }
  };

  const handleDownloadCoverLetter = async () => {
    if (!resumeId) {
      showNotification(t('builder.alerts.coverLetterDownloadRequiresResume'), 'warning');
      return;
    }
    if (!coverLetter) {
      showNotification(t('builder.alerts.coverLetterMissing'), 'warning');
      return;
    }
    try {
      setIsDownloading(true);
      // The PDF renders from the stored settings: flush any pending design edits first.
      if (coverLetterSettingsDirtyRef.current) {
        await updateCoverLetterSettings(resumeId, coverLetterSettings);
      }
      const blob = await downloadCoverLetterPdf(resumeId, coverLetterSettings.pageSize, uiLanguage);
      const company = getCompanyFromTitle(resumeTitle);
      const userName = resumeData.personalInfo?.name?.trim() || null;
      const filename = buildResumeFilename(userName, company, resumeId, 'cover-letter');
      downloadBlobAsFile(blob, filename);
    } catch (error) {
      console.error('Failed to download cover letter:', error);
      if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        const fallbackUrl = getCoverLetterPdfUrl(
          resumeId,
          coverLetterSettings.pageSize,
          uiLanguage
        );
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          showNotification(t('common.popupBlocked', { url: fallbackUrl }), 'warning');
        }
        return;
      }
      const errorMessage = error instanceof Error ? error.message : t('common.unknown');
      showNotification(
        t('builder.alerts.coverLetterDownloadFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  // Outreach handlers
  const handleSaveOutreach = async () => {
    if (!resumeId) return;
    try {
      setIsOutreachSaving(true);
      await updateOutreachMessage(resumeId, outreachMessage);
      showNotification(t('builder.alerts.outreachSaveSuccess'), 'success');
    } catch (error) {
      console.error('Failed to save outreach message:', error);
      showNotification(t('builder.alerts.outreachSaveFailed'), 'danger');
    } finally {
      setIsOutreachSaving(false);
    }
  };

  const handleCopyOutreach = async () => {
    try {
      await navigator.clipboard.writeText(outreachMessage);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  };

  // On-demand generation handlers
  const flushPendingEdits = useCallback(async () => {
    cancelPendingAutosave();
    if (JSON.stringify(resumeData) !== JSON.stringify(lastSavedData)) {
      await saveResume(resumeData);
    }
  }, [cancelPendingAutosave, lastSavedData, resumeData, saveResume]);

  const doGenerateCoverLetter = async (instruction = '') => {
    if (!resumeId) return;
    try {
      await flushPendingEdits();
    } catch {
      showNotification(t('builder.alerts.saveFailed'), 'danger');
      return;
    }
    setIsGeneratingCoverLetter(true);
    setShowRegenerateDialog(null);
    try {
      const content = await generateCoverLetter(resumeId, instruction);
      setCoverLetter(content);
    } catch (error) {
      console.error('Failed to generate cover letter:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      showNotification(
        t('builder.alerts.coverLetterGenerateFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsGeneratingCoverLetter(false);
    }
  };

  const handleGenerateCoverLetter = () => {
    if (!resumeId) return;
    // If content exists, show confirmation dialog
    if (coverLetter) {
      setShowRegenerateDialog('cover-letter');
      return;
    }
    doGenerateCoverLetter();
  };

  const doGenerateOutreach = async (instruction = '') => {
    if (!resumeId) return;
    try {
      await flushPendingEdits();
    } catch {
      showNotification(t('builder.alerts.saveFailed'), 'danger');
      return;
    }
    setIsGeneratingOutreach(true);
    setShowRegenerateDialog(null);
    try {
      const content = await generateOutreachMessage(resumeId, instruction);
      setOutreachMessage(content);
    } catch (error) {
      console.error('Failed to generate outreach message:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      showNotification(
        t('builder.alerts.outreachGenerateFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsGeneratingOutreach(false);
    }
  };

  const handleGenerateOutreach = () => {
    if (!resumeId) return;
    // If content exists, show confirmation dialog
    if (outreachMessage) {
      setShowRegenerateDialog('outreach');
      return;
    }
    doGenerateOutreach();
  };

  const canGenerateInterviewPrep =
    Boolean(resumeId) && isTailoredResume && jobContextStatus === 'available';

  const interviewPrepUnavailableMessage = !resumeId
    ? t('interviewPrep.saveRequiredDescription')
    : jobContextStatus === 'loading'
      ? t('interviewPrep.loadingContextDescription')
      : jobContextStatus === 'missing'
        ? t('interviewPrep.missingContextDescription')
        : null;

  const doGenerateInterviewPrep = async (instruction = '') => {
    if (!canGenerateInterviewPrep || !resumeId) return;
    try {
      await flushPendingEdits();
    } catch {
      showNotification(t('builder.alerts.saveFailed'), 'danger');
      return;
    }
    setIsGeneratingInterviewPrep(true);
    setInterviewPrepError(null);
    setShowRegenerateDialog(null);
    try {
      const content = await generateInterviewPrep(resumeId, instruction);
      setInterviewPrep(content);
    } catch (error) {
      console.error('Failed to generate interview preparation:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      setInterviewPrepError(
        t('builder.alerts.interviewPrepGenerateFailed', { error: errorMessage })
      );
      showNotification(
        t('builder.alerts.interviewPrepGenerateFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsGeneratingInterviewPrep(false);
    }
  };

  const handleGenerateInterviewPrep = () => {
    if (!canGenerateInterviewPrep) return;
    if (interviewPrep) {
      setShowRegenerateDialog('interview-prep');
      return;
    }
    doGenerateInterviewPrep();
  };

  const regenerateDialogContentTitle =
    showRegenerateDialog === 'cover-letter'
      ? t('coverLetter.title')
      : showRegenerateDialog === 'outreach'
        ? t('outreach.title')
        : t('interviewPrep.title');

  const regenerateDialogConfirmLabel =
    showRegenerateDialog === 'cover-letter'
      ? t('coverLetter.regenerate')
      : showRegenerateDialog === 'outreach'
        ? t('outreach.regenerate')
        : t('interviewPrep.regenerate');

  const handleConfirmRegenerate = () => {
    if (showRegenerateDialog === 'cover-letter') {
      doGenerateCoverLetter(regenerateInstruction);
    } else if (showRegenerateDialog === 'outreach') {
      doGenerateOutreach(regenerateInstruction);
    } else if (showRegenerateDialog === 'interview-prep') {
      doGenerateInterviewPrep(regenerateInstruction);
    }
  };

  // --- Focus layout -----------------------------------------------------
  const isResumeDoc = activeTab === 'resume';
  const sectionIds = getAllSections(resumeData).map((s) => s.id);
  // Selection falls back to the first section when its id disappears (undo, regenerate).
  const effectiveSectionId =
    activeSectionId && sectionIds.includes(activeSectionId)
      ? activeSectionId
      : (sectionIds[0] ?? null);

  const saveState: 'unsaved' | 'saving' | 'saved' | 'error' =
    autosaveStatus === 'saving'
      ? 'saving'
      : autosaveStatus === 'error'
        ? 'error'
        : hasUnsavedChanges
          ? 'unsaved'
          : 'saved';

  const documents: Array<{ id: TabId; label: string; available: boolean }> = [
    { id: 'resume', label: t('builder.previewTabs.resume'), available: true },
    {
      id: 'cover-letter',
      label: t('builder.previewTabs.coverLetter'),
      available: Boolean(coverLetter),
    },
    {
      id: 'outreach',
      label: t('builder.previewTabs.outreach'),
      available: Boolean(outreachMessage),
    },
    {
      id: 'interview-prep',
      label: t('builder.previewTabs.interviewPrep'),
      available: isTailoredResume,
    },
    ...(jobDescription
      ? [{ id: 'jd-match' as TabId, label: t('builder.previewTabs.jdMatch'), available: true }]
      : []),
  ];

  const documentActions = (
    <>
      {activeTab === 'cover-letter' && coverLetter && (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={handleGenerateCoverLetter}
            disabled={isGeneratingCoverLetter}
          >
            {isGeneratingCoverLetter ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {t('coverLetter.regenerate')}
          </Button>
        </>
      )}
      {activeTab === 'outreach' && outreachMessage && (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={handleGenerateOutreach}
            disabled={isGeneratingOutreach}
          >
            {isGeneratingOutreach ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {t('outreach.regenerate')}
          </Button>
          <Button variant="success" size="sm" onClick={handleCopyOutreach}>
            {isCopied ? (
              <>
                <Check className="w-4 h-4" />
                {t('outreach.copied')}
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                {t('outreach.copyToClipboard')}
              </>
            )}
          </Button>
        </>
      )}
      {activeTab === 'interview-prep' && interviewPrep && (
        <Button
          variant="outline"
          size="sm"
          onClick={handleGenerateInterviewPrep}
          disabled={!canGenerateInterviewPrep || isGeneratingInterviewPrep}
        >
          {isGeneratingInterviewPrep ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          {t('interviewPrep.regenerate')}
        </Button>
      )}
    </>
  );

  return (
    <div className="flex min-h-screen w-full justify-center bg-secondary px-2 py-2 md:px-4 md:py-2">
      {/* Main container */}
      <div className="flex w-full max-w-[90%] flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-sw-lg md:max-w-[95%] lg:h-[calc(100vh-1rem)] xl:max-w-[1800px]">
        <BuilderTopBar
          title={resumeTitle}
          onTitleChange={handleRenameTitle}
          saveState={saveState}
          mode={editorMode}
          onModeChange={setEditorMode}
          showModeToggle={isResumeDoc || (activeTab === 'cover-letter' && Boolean(coverLetter))}
          activeDocument={activeTab}
          documents={documents}
          onSelectDocument={setActiveTab}
          onGenerateDocument={setActiveTab}
          onBack={() => router.push('/dashboard')}
          onDownload={activeTab === 'cover-letter' ? handleDownloadCoverLetter : handleDownload}
          isDownloading={isDownloading}
          hideDownload={activeTab !== 'resume' && activeTab !== 'cover-letter'}
          onTogglePreview={() => setShowPreview((v) => !v)}
          translate={{
            isTranslating,
            progress: translateProgress,
            disabled: loadingState !== 'loaded',
            onTranslate: (target) => void handleTranslate(target),
          }}
          overflow={{
            canUndo,
            canRedo,
            canReset: hasUnsavedChanges,
            canSave: Boolean(resumeId) && !isSaving,
            canSaveAsMaster: Boolean(resumeId) && !isMaster && loadingState === 'loaded',
            canRegenerate: Boolean(resumeId),
            onUndo: handleUndo,
            onRedo: handleRedo,
            onReset: handleReset,
            onSave: () => void handleSave(),
            onSaveAsMaster: () => setShowSaveAsMasterDialog(true),
            onRegenerate: () => regenerateWizard.startRegenerate(),
            onImportFromResume: resumeId ? () => openImportDialog(null) : undefined,
          }}
        />

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {isResumeDoc && (
            <SectionRail
              resumeData={resumeData}
              jobDescription={jobDescription}
              jobKeywords={jobKeywords}
              activeSectionId={effectiveSectionId}
              onSelect={handleSelectSection}
              onAddSection={handleAddSection}
            />
          )}

          {/* Editor */}
          <div className="no-print min-h-0 min-w-0 flex-1 overflow-y-auto bg-white p-6 md:p-8">
            <div className="mx-auto max-w-3xl space-y-6">
              {!isResumeDoc && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                  <h2 className="text-base font-semibold text-ink">
                    {activeTab === 'cover-letter' &&
                      (editorMode === 'design'
                        ? t('coverLetter.design.title')
                        : t('builder.leftPanel.coverLetterEditor'))}
                    {activeTab === 'outreach' && t('builder.leftPanel.outreachEditor')}
                    {activeTab === 'interview-prep' && t('builder.leftPanel.interviewPrep')}
                    {activeTab === 'jd-match' && t('builder.leftPanel.jdMatchAnalysis')}
                  </h2>
                  <div className="flex flex-wrap gap-2">{documentActions}</div>
                </div>
              )}

              {/* Resume editor: design and form stay mounted so their state survives mode switches */}
              {isResumeDoc && (
                <>
                  <div className={editorMode === 'design' ? '' : 'hidden'}>
                    <FormattingControls
                      settings={templateSettings}
                      onChange={handleSettingsChange}
                      resumeData={resumeData}
                      onResumeDataUpdate={handleUpdate}
                    />
                  </div>
                  <div className={editorMode === 'content' ? '' : 'hidden'}>
                    {isResumeEmpty(resumeData) ? (
                      <div className="mx-auto max-w-md py-16 text-center">
                        <h2 className="text-xl font-semibold text-ink">
                          {t('builder.redesign.editor.emptyTitle')}
                        </h2>
                        <p className="mt-2 text-sm text-ink-soft">
                          {t('builder.redesign.editor.emptyBody')}
                        </p>
                      </div>
                    ) : (
                      <ResumeForm
                        resumeData={resumeData}
                        onUpdate={handleUpdate}
                        outputLanguage={contentLanguage}
                        resumeId={resumeId ?? undefined}
                        activeSectionId={effectiveSectionId ?? undefined}
                        onImportFromResume={
                          resumeId ? (filter) => openImportDialog(null, filter) : undefined
                        }
                      />
                    )}
                  </div>
                  {editorMode === 'tailor' && (
                    <TailorPanel
                      resumeData={resumeData}
                      jobDescription={jobDescription}
                      jobKeywords={jobKeywords}
                      onAddKeyword={handleAddKeyword}
                      onGoToSection={handleSelectSection}
                      currentResumeId={resumeId}
                      onImportFrom={openImportDialog}
                      currentTitle={resumeTitle}
                      currentSettings={templateSettings}
                    />
                  )}
                </>
              )}

              {/* Cover Letter Editor */}
              {activeTab === 'cover-letter' &&
                (coverLetter ? (
                  editorMode === 'design' ? (
                    <CoverLetterDesignControls
                      settings={coverLetterSettings}
                      onChange={handleCoverLetterSettingsChange}
                    />
                  ) : (
                    <CoverLetterEditor
                      content={coverLetter}
                      onChange={setCoverLetter}
                      onSave={handleSaveCoverLetter}
                      isSaving={isCoverLetterSaving}
                    />
                  )
                ) : (
                  <GeneratePrompt
                    type="cover-letter"
                    isGenerating={isGeneratingCoverLetter}
                    onGenerate={handleGenerateCoverLetter}
                    isTailoredResume={isTailoredResume}
                  />
                ))}

              {/* Outreach Editor */}
              {activeTab === 'outreach' &&
                (outreachMessage ? (
                  <OutreachEditor
                    content={outreachMessage}
                    onChange={setOutreachMessage}
                    onSave={handleSaveOutreach}
                    isSaving={isOutreachSaving}
                  />
                ) : (
                  <GeneratePrompt
                    type="outreach"
                    isGenerating={isGeneratingOutreach}
                    onGenerate={handleGenerateOutreach}
                    isTailoredResume={isTailoredResume}
                  />
                ))}

              {/* Interview Prep Read-Only View */}
              {activeTab === 'interview-prep' && (
                <InterviewPrepView
                  interviewPrep={interviewPrep}
                  isGenerating={isGeneratingInterviewPrep}
                  error={interviewPrepError}
                  onGenerate={handleGenerateInterviewPrep}
                  isTailoredResume={isTailoredResume}
                  canGenerate={canGenerateInterviewPrep}
                  unavailableMessage={interviewPrepUnavailableMessage}
                  className="p-0"
                />
              )}

              {/* JD Match Info Panel */}
              {activeTab === 'jd-match' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-border bg-white p-5 shadow-sw-xs">
                    <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink">
                      {t('builder.jdMatch.aboutTitle')}
                    </h3>
                    <p className="text-sm leading-relaxed text-ink-soft">
                      {t('builder.jdMatch.aboutDescription')}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-border bg-white p-5 shadow-sw-xs">
                    <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink">
                      {t('builder.jdMatch.highlightedKeywordsTitle')}
                    </h3>
                    <p className="text-sm leading-relaxed text-ink-soft">
                      {(() => {
                        const template = t(
                          'builder.jdMatch.highlightedKeywordsDescriptionTemplate'
                        );
                        const parts = template.split('__COLOR__');
                        if (parts.length < 2) return template;
                        return (
                          <>
                            {parts[0]}
                            <mark className="bg-yellow-200 px-1">
                              {t('builder.jdMatch.highlightColor')}
                            </mark>
                            {parts.slice(1).join('__COLOR__')}
                          </>
                        );
                      })()}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-border bg-white p-5 shadow-sw-xs">
                    <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink">
                      {t('builder.jdMatch.tipsTitle')}
                    </h3>
                    <ul className="space-y-1 text-sm text-ink-soft list-disc list-inside">
                      <li>{t('builder.jdMatch.tips.items.addMissingKeywords')}</li>
                      <li>{t('builder.jdMatch.tips.items.focusTechnicalSkills')}</li>
                      <li>{t('builder.jdMatch.tips.items.matchActionVerbs')}</li>
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Preview */}
          <div
            className={`no-print min-h-0 flex-col border-border bg-white p-4 md:flex md:p-5 lg:w-[44%] lg:border-l ${
              showPreview ? 'flex' : 'hidden'
            }`}
          >
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-sw-sm">
              <div className="flex-1 overflow-y-auto">
                {/* Resume Preview */}
                {activeTab === 'resume' && (
                  <>
                    <div className="sticky top-0 z-10">
                      <ResumeStatsBar
                        resumeData={resumeData}
                        jobDescription={jobDescription}
                        jobKeywords={jobKeywords}
                        pageCount={previewPageCount}
                        pageTarget={pageTarget}
                        onPageTargetChange={handlePageTargetChange}
                        onOpenDesign={() => setEditorMode('design')}
                      />
                    </div>
                    <PaginatedPreview
                      resumeData={localizedResumeDataForPreview}
                      settings={templateSettings}
                      onPageCountChange={setPreviewPageCount}
                      onSectionClick={handleSelectSection}
                      activeSectionId={editorMode === 'content' ? effectiveSectionId : null}
                    />
                  </>
                )}

                {/* Cover Letter Preview */}
                {activeTab === 'cover-letter' &&
                  (coverLetter && resumeData.personalInfo ? (
                    <div className="p-6">
                      <CoverLetterPreview
                        content={coverLetter}
                        personalInfo={resumeData.personalInfo}
                        settings={coverLetterSettings}
                      />
                    </div>
                  ) : (
                    <GeneratePrompt
                      type="cover-letter"
                      isGenerating={isGeneratingCoverLetter}
                      onGenerate={handleGenerateCoverLetter}
                      isTailoredResume={isTailoredResume}
                    />
                  ))}

                {/* Outreach Preview */}
                {activeTab === 'outreach' &&
                  (outreachMessage ? (
                    <div className="p-6">
                      <OutreachPreview content={outreachMessage} />
                    </div>
                  ) : (
                    <GeneratePrompt
                      type="outreach"
                      isGenerating={isGeneratingOutreach}
                      onGenerate={handleGenerateOutreach}
                      isTailoredResume={isTailoredResume}
                    />
                  ))}

                {/* Interview Prep Preview */}
                {activeTab === 'interview-prep' && (
                  <InterviewPrepView
                    interviewPrep={interviewPrep}
                    isGenerating={isGeneratingInterviewPrep}
                    error={interviewPrepError}
                    onGenerate={handleGenerateInterviewPrep}
                    isTailoredResume={isTailoredResume}
                    canGenerate={canGenerateInterviewPrep}
                    unavailableMessage={interviewPrepUnavailableMessage}
                  />
                )}

                {/* JD Match Comparison */}
                {activeTab === 'jd-match' && jobDescription && (
                  <JDComparisonView jobDescription={jobDescription} resumeData={resumeData} />
                )}
              </div>
            </div>
          </div>
        </div>

        {isResumeDoc && (
          <MatchStrip
            resumeData={resumeData}
            jobDescription={jobDescription}
            jobKeywords={jobKeywords}
            onAddKeyword={handleAddKeyword}
          />
        )}
      </div>

      <ImportFromResumeDialog
        open={importDialog.open}
        onOpenChange={(open) => setImportDialog((s) => ({ ...s, open }))}
        currentResumeId={resumeId}
        initialResumeId={importDialog.sourceId}
        filter={importDialog.filter}
        onImport={handleImportItems}
      />

      {/* Regenerate Confirmation Dialog */}
      <ConfirmDialog
        open={showRegenerateDialog !== null}
        onOpenChange={(open) => !open && setShowRegenerateDialog(null)}
        title={t('builder.regenerateDialog.title', {
          title: regenerateDialogContentTitle,
        })}
        description={t('builder.regenerateDialog.description', {
          title: regenerateDialogContentTitle,
        })}
        confirmLabel={regenerateDialogConfirmLabel}
        cancelLabel={t('common.cancel')}
        variant="warning"
        onConfirm={handleConfirmRegenerate}
      >
        <div className="space-y-1.5">
          <label
            htmlFor="regenerate-instruction"
            className="block text-[11px] font-bold uppercase tracking-wider text-ink-soft"
          >
            {t('builder.regenerateDialog.instructionLabel')}
          </label>
          <Textarea
            id="regenerate-instruction"
            value={regenerateInstruction}
            onChange={(e) => setRegenerateInstruction(e.target.value)}
            placeholder={t('builder.regenerateDialog.instructionPlaceholder')}
            rows={3}
            className="resize-none"
          />
        </div>
      </ConfirmDialog>

      {/* Save as Master Confirmation Dialog */}
      <ConfirmDialog
        open={showSaveAsMasterDialog}
        onOpenChange={(open) => !open && setShowSaveAsMasterDialog(false)}
        title={t('builder.actions.saveAsMasterConfirmTitle')}
        description={t('builder.actions.saveAsMasterConfirmDescription')}
        confirmLabel={t('builder.actions.saveAsMasterConfirmLabel')}
        cancelLabel={t('common.cancel')}
        variant="success"
        confirmDisabled={isSavingAsMaster}
        onConfirm={handleSaveAsMaster}
      />

      {/* Notification Dialog (replaces native alert()) */}
      <ConfirmDialog
        open={notificationDialog !== null}
        onOpenChange={(open) => !open && setNotificationDialog(null)}
        title={notificationDialog?.title ?? ''}
        description={notificationDialog?.description ?? ''}
        confirmLabel={t('common.ok')}
        showCancelButton={false}
        variant={notificationDialog?.variant ?? 'default'}
        onConfirm={() => setNotificationDialog(null)}
      />

      {/* AI Regenerate Wizard */}
      <RegenerateWizard
        step={regenerateWizard.step}
        onStepChange={regenerateWizard.setStep}
        experienceItems={experienceItemsForRegenerate}
        projectItems={projectItemsForRegenerate}
        skillsItem={skillsItemForRegenerate}
        summaryItem={summaryItemForRegenerate}
        selectedItems={regenerateWizard.selectedItems}
        onSelectionChange={regenerateWizard.setSelectedItems}
        instruction={regenerateWizard.instruction}
        onInstructionChange={regenerateWizard.setInstruction}
        regeneratedItems={regenerateWizard.regeneratedItems}
        regenerateErrors={regenerateWizard.regenerateErrors}
        isGenerating={regenerateWizard.isGenerating}
        isApplying={regenerateWizard.isApplying}
        error={regenerateWizard.error}
        onGenerate={regenerateWizard.generate}
        onAccept={regenerateWizard.acceptChanges}
        onReject={regenerateWizard.rejectAndRegenerate}
        onClose={regenerateWizard.reset}
      />
    </div>
  );
};

export const ResumeBuilder = () => {
  const { t } = useTranslations();
  return (
    <Suspense fallback={<div>{t('common.loading')}</div>}>
      <ResumeBuilderContent />
    </Suspense>
  );
};
