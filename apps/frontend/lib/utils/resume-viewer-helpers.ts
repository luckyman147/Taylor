import {
  DEFAULT_TEMPLATE_SETTINGS,
  normalizeTemplateSettings,
  type TemplateSettings,
} from '@/lib/types/template-settings';
import { listCompanies } from '@/lib/api/companies';
import type { ResumeData } from '@/components/dashboard/resume-component';
import type { ResumeResponse } from '@/lib/api/resume';

export type ViewerProcessingStatus = 'pending' | 'processing' | 'ready' | 'failed';

/** Reads template settings from localStorage with safe fallback. */
export function loadLocalTemplateSettings(): TemplateSettings {
  try {
    const saved = localStorage.getItem('resume_builder_settings');
    if (saved) {
      return normalizeTemplateSettings(JSON.parse(saved) as Partial<TemplateSettings>);
    }
  } catch {
    // Ignore localStorage errors
  }
  return DEFAULT_TEMPLATE_SETTINGS;
}

/** Resolves structured ResumeData or a localized error key from a fetched resume. */
export function resolveResumeContent(
  data: ResumeResponse,
  status: ViewerProcessingStatus,
  t: (key: string) => string
): { resumeData: ResumeData | null; error: string | null } {
  if (data.processed_resume) {
    return { resumeData: data.processed_resume as ResumeData, error: null };
  }
  if (status === 'failed') {
    return { resumeData: null, error: t('resumeViewer.errors.processingFailed') };
  }
  if (status === 'processing') {
    return { resumeData: null, error: t('resumeViewer.errors.stillProcessing') };
  }
  if (data.raw_resume?.content) {
    try {
      return { resumeData: JSON.parse(data.raw_resume.content) as ResumeData, error: null };
    } catch {
      return { resumeData: null, error: t('resumeViewer.errors.notProcessedYet') };
    }
  }
  return { resumeData: null, error: t('resumeViewer.errors.noDataAvailable') };
}

/** Checks whether a JD's extracted company should trigger the approval dialog. */
export async function shouldPromptCompanyApproval(
  resumeId: string,
  companyName: string
): Promise<boolean> {
  if (localStorage.getItem(`company_approval_dismissed_${resumeId}`) === 'true') {
    return false;
  }
  try {
    const { companies } = await listCompanies();
    return !companies.some((c) => c.name.toLowerCase() === companyName.toLowerCase());
  } catch {
    return true;
  }
}
