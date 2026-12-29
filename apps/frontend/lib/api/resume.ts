import type {
  ImprovedResult,
  InterviewPrepData,
} from '@/components/common/resume_previewer_context';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { type TemplateSettings } from '@/lib/types/template-settings';
import {
  normalizeCoverLetterSettings,
  type CoverLetterSettings,
} from '@/lib/types/cover-letter-settings';
import { type Locale } from '@/i18n/config';
import { API_BASE, DEFAULT_TIMEOUT_MS, apiPost, apiPatch, apiDelete, apiFetch } from './client';

// Matches backend schemas/models.py ResumeData
interface ProcessedResume {
  personalInfo?: {
    name?: string;
    title?: string;
    email?: string;
    phone?: string;
    location?: string;
    website?: string | null;
    linkedin?: string | null;
    github?: string | null;
    contactDisplay?: Partial<
      Record<'email' | 'phone' | 'website' | 'linkedin' | 'github', 'full' | 'label'>
    >;
  };
  summary?: string;
  workExperience?: Array<{
    id: number;
    title?: string;
    company?: string;
    location?: string | null;
    years?: string;
    description?: string[];
    descriptionStyles?: ('bullet' | 'plain')[];
  }>;
  education?: Array<{
    id: number;
    institution?: string;
    degree?: string;
    years?: string;
    description?: string | null;
  }>;
  personalProjects?: Array<{
    id: number;
    name?: string;
    role?: string;
    years?: string;
    github?: string | null;
    website?: string | null;
    description?: string[];
    descriptionStyles?: ('bullet' | 'plain')[];
  }>;
  additional?: {
    technicalSkills?: string[];
    languages?: string[];
    certificationsTraining?: string[];
    awards?: string[];
    skillGroups?: { name: string; skills: string[] }[];
  };
}

interface ResumeResponse {
  request_id: string;
  data: {
    resume_id: string;
    raw_resume: {
      id: number | null;
      content: string;
      content_type: string;
      created_at: string;
      processing_status: 'pending' | 'processing' | 'ready' | 'failed';
    };
    processed_resume: ProcessedResume | null;
    cover_letter?: string | null;
    outreach_message?: string | null;
    interview_prep?: InterviewPrepData | null;
    parent_id?: string | null; // For determining if resume is tailored
    title?: string | null;
    is_master?: boolean;
    template_settings?: Record<string, unknown> | null;
    cover_letter_settings?: Record<string, unknown> | null;
  };
}

/** Response from resume upload endpoint */
export interface ResumeUploadResponse {
  message: string;
  request_id: string;
  resume_id: string;
  processing_status: 'pending' | 'processing' | 'ready' | 'failed';
  is_master: boolean;
}

interface ImproveResumeConfirmRequest {
  resume_id: string;
  job_id: string;
  improved_data: ResumeData;
  improvements: Array<{
    suggestion: string;
    lineNumber?: number | null;
  }>;
  rejected_changes?: Array<{
    field_path: string;
    change_type: string;
    original_value?: string | null;
    new_value?: string | null;
  }>;
}

function normalizeResumeId(resumeId: string): string {
  const normalized = resumeId.trim();
  if (!normalized) {
    throw new Error('Resume ID is required.');
  }
  return normalized;
}

export interface ResumeListItem {
  resume_id: string;
  filename: string | null;
  is_master: boolean;
  parent_id: string | null;
  processing_status: 'pending' | 'processing' | 'ready' | 'failed';
  created_at: string;
  updated_at: string;
  title?: string | null;
  // Leading chars of the associated job description (from the list endpoint)
  job_snippet?: string | null;
  // Alias of job_snippet set client-side for display
  jobSnippet?: string;
}

async function postImprove(
  endpoint: string,
  payload: Record<string, unknown>
): Promise<ImprovedResult> {
  let response: Response;
  try {
    // Use the configurable request timeout so NEXT_PUBLIC_REQUEST_TIMEOUT_MS
    // actually applies to the long-running improve/preview/confirm calls (#776).
    response = await apiPost(endpoint, payload, DEFAULT_TIMEOUT_MS);
  } catch (networkError) {
    console.error(`Network error during ${endpoint}:`, networkError);
    throw networkError;
  }

  const text = await response.text();
  if (!response.ok) {
    console.error('Improve failed response body:', text);
    throw new Error(`Improve failed with status ${response.status}: ${text}`);
  }

  try {
    return JSON.parse(text) as ImprovedResult;
  } catch (parseError) {
    console.error('Failed to parse improve response:', parseError, 'Raw response:', text);
    throw parseError;
  }
}

/** Uploads job descriptions and returns a job_id */
export async function uploadJobDescriptions(
  descriptions: string[],
  resumeId: string
): Promise<string> {
  const res = await apiPost('/jobs/upload', {
    job_descriptions: descriptions,
    resume_id: resumeId,
  });
  if (!res.ok) throw new Error(`Upload failed with status ${res.status}`);
  const data = await res.json();
  return data.job_id[0];
}

/** Error from `formatJobDescription`; `status` 400 means "not a job posting". */
export class FormatJobDescriptionError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'FormatJobDescriptionError';
  }
}

/** Organizes raw OCR text of a job-posting image into a clean job description. */
export async function formatJobDescription(text: string): Promise<string> {
  const res = await apiPost('/jobs/format-description', { text }, 90_000);
  if (!res.ok) {
    throw new FormatJobDescriptionError(res.status, `Formatting failed with status ${res.status}`);
  }
  const data = (await res.json()) as { text?: string };
  if (!data.text) throw new FormatJobDescriptionError(500, 'Empty response');
  return data.text;
}

/** A JD-matched career project offered before tailoring (pick from these). */
export interface ProjectSuggestion {
  name: string;
  role: string;
  years: string;
  github: string | null;
  website: string | null;
  score: number;
  already_in_resume: boolean;
  description: string[];
}

export interface ProjectSuggestionsData {
  projects: ProjectSuggestion[];
  warnings: string[];
}

/**
 * Fetches JD-matched career projects (with drafted bullets) so the user can
 * choose which projects replace the resume's Projects section before tailoring.
 */
export async function fetchProjectsSuggestions(
  resumeId: string,
  jobId: string
): Promise<ProjectSuggestionsData> {
  const res = await apiPost(
    '/resumes/improve/projects-suggestions',
    { resume_id: resumeId, job_id: jobId },
    DEFAULT_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch project suggestions (status ${res.status})`);
  }
  const payload = (await res.json()) as { request_id: string; data: ProjectSuggestionsData };
  return payload.data;
}

/** Improves the resume and returns the full preview object */
export async function improveResume(
  resumeId: string,
  jobId: string,
  promptId?: string,
  selectedProjects?: string[],
  keepProjects?: boolean
): Promise<ImprovedResult> {
  return postImprove('/resumes/improve', {
    resume_id: resumeId,
    job_id: jobId,
    prompt_id: promptId ?? null,
    selected_projects: selectedProjects ?? null,
    keep_projects: keepProjects ?? true,
  });
}

/** Previews the resume improvement without saving */
export async function previewImproveResume(
  resumeId: string,
  jobId: string,
  promptId?: string,
  selectedProjects?: string[],
  keepProjects?: boolean
): Promise<ImprovedResult> {
  return postImprove('/resumes/improve/preview', {
    resume_id: resumeId,
    job_id: jobId,
    prompt_id: promptId ?? null,
    selected_projects: selectedProjects ?? null,
    keep_projects: keepProjects ?? true,
  });
}

/** Confirms and saves a tailored resume */
export async function confirmImproveResume(
  payload: ImproveResumeConfirmRequest
): Promise<ImprovedResult> {
  return postImprove('/resumes/improve/confirm', payload as unknown as Record<string, unknown>);
}

/** Fetches a raw resume record for previewing the original upload */
export async function fetchResume(resumeId: string): Promise<ResumeResponse['data']> {
  const res = await apiFetch(`/resumes?resume_id=${encodeURIComponent(resumeId)}`);
  if (!res.ok) {
    throw new Error(`Failed to load resume (status ${res.status}).`);
  }
  const payload = (await res.json()) as ResumeResponse;
  // Support both raw_resume content (initial) and processed_resume (if available)
  // The viewer/builder logic should prioritize processed data if present
  return payload.data;
}

export async function fetchResumeList(includeMaster = false): Promise<ResumeListItem[]> {
  const res = await apiFetch(`/resumes/list?include_master=${includeMaster ? 'true' : 'false'}`);
  if (!res.ok) {
    throw new Error(`Failed to load resumes list (status ${res.status}).`);
  }
  const payload = (await res.json()) as { data: ResumeListItem[] };
  return payload.data;
}

export async function updateResume(
  resumeId: string,
  resumeData: ProcessedResume
): Promise<ResumeResponse['data']> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}`, resumeData);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update resume (status ${res.status}): ${text}`);
  }
  const payload = (await res.json()) as ResumeResponse;
  return payload.data;
}

/** Translates a resume (content + section headings) without saving it. */
export async function translateResume(
  resume: ResumeData,
  targetLanguage: Locale,
  onProgress?: (done: number, total: number) => void
): Promise<ResumeData> {
  const res = await apiPost(
    '/resumes/translate',
    { resume, target_language: targetLanguage },
    300_000
  );
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.detail ?? `Failed to translate resume (status ${res.status}).`);
  }
  // NDJSON stream: progress events, then a single result (or error) event.
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: ResumeData | null = null;
  const handleLine = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as
      | { type: 'progress'; done: number; total: number }
      | { type: 'result'; data: ResumeData }
      | { type: 'error'; detail?: string };
    if (event.type === 'progress') onProgress?.(event.done, event.total);
    else if (event.type === 'result') result = event.data;
    else throw new Error(event.detail ?? 'Translation failed.');
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    lines.forEach(handleLine);
  }
  handleLine(buffer);
  if (!result) throw new Error('Translation ended without a result.');
  return result;
}

/** Promotes a resume to master (base for future tailoring). */
export async function saveResumeAsMaster(
  resumeId: string
): Promise<{ resume_id: string; is_master: boolean }> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/save-as-master`, {});
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.detail ?? `Failed to save as master (status ${res.status}).`);
  }
  const payload = (await res.json()) as { resume_id: string; is_master: boolean };
  return payload;
}

/** Persists a resume's template/design settings (stored per-resume). */
export async function updateResumeTemplateSettings(
  resumeId: string,
  templateSettings: Record<string, unknown>
): Promise<{ resume_id: string; template_settings: Record<string, unknown> }> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/template-settings`, {
    template_settings: templateSettings,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.detail ?? `Failed to save template settings (status ${res.status}).`);
  }
  return (await res.json()) as { resume_id: string; template_settings: Record<string, unknown> };
}

export function getResumePdfUrl(
  resumeId: string,
  settings?: TemplateSettings,
  locale?: Locale
): string {
  const normalizedId = normalizeResumeId(resumeId);
  const params = new URLSearchParams();

  if (settings) {
    params.set('template', settings.template);
    params.set('pageSize', settings.pageSize);
    params.set('marginTop', String(settings.margins.top));
    params.set('marginBottom', String(settings.margins.bottom));
    params.set('marginLeft', String(settings.margins.left));
    params.set('marginRight', String(settings.margins.right));
    params.set('marginUnit', settings.marginUnit);
    params.set('sectionSpacing', String(settings.spacing.section));
    params.set('itemSpacing', String(settings.spacing.item));
    params.set('lineHeight', String(settings.lineHeight));
    params.set('listLineHeight', String(settings.listLineHeight));
    params.set('dateFormat', settings.dateFormat);
    params.set('headerAlign', settings.alignment.header);
    params.set('dateAlign', settings.alignment.date);
    params.set('locationAlign', settings.alignment.location);
    params.set('skillsLayout', settings.skillsLayout);
    params.set('fontSize', String(settings.fontSize.base));
    params.set('headerScale', String(settings.fontSize.headerScale));
    params.set('headerFont', settings.fontSize.headerFont);
    params.set('bodyFont', settings.fontSize.bodyFont);
    params.set('compactMode', String(settings.compactMode));
    params.set('showContactIcons', String(settings.showContactIcons));
    params.set('showContactSeparators', String(settings.showContactSeparators));
    params.set('accentColor', settings.accentColor);
    if (settings.customAccentColor) {
      params.set('customAccentColor', settings.customAccentColor);
    }
    params.set('workShowBy', settings.workExperience.showBy);
    params.set('workDatesBy', settings.workExperience.datesBy);
    params.set('workLocationBy', settings.workExperience.locationBy);
    params.set('educationShowBy', settings.education.showBy);
    params.set('educationLayout', settings.education.layout);
    params.set('bulletMarker', settings.advanced.bulletMarker);
    params.set('listSeparator', settings.advanced.listSeparator);
    params.set('sizeFullName', String(settings.advanced.textSizes.fullName));
    params.set('sizePrimaryHeading', String(settings.advanced.textSizes.primaryHeading));
    params.set('sizeSecondaryHeading', String(settings.advanced.textSizes.secondaryHeading));
    params.set('sizeSectionTitle', String(settings.advanced.textSizes.sectionTitle));
    params.set('sizeBodyCopy', String(settings.advanced.textSizes.bodyCopy));
    params.set('sizeMinorCopy', String(settings.advanced.textSizes.minorCopy));
    params.set('weightFullName', settings.advanced.textWeights.fullName);
    params.set('weightPrimaryHeading', settings.advanced.textWeights.primaryHeading);
    params.set('weightSecondaryHeading', settings.advanced.textWeights.secondaryHeading);
    params.set('weightSectionTitle', settings.advanced.textWeights.sectionTitle);
    params.set('weightBodyCopy', settings.advanced.textWeights.bodyCopy);
    params.set('weightMinorCopy', settings.advanced.textWeights.minorCopy);
    params.set('transformFullName', settings.advanced.textTransforms.fullName);
    params.set('transformPrimaryHeading', settings.advanced.textTransforms.primaryHeading);
    params.set('transformSecondaryHeading', settings.advanced.textTransforms.secondaryHeading);
    params.set('transformSectionTitle', settings.advanced.textTransforms.sectionTitle);
    params.set('transformBodyCopy', settings.advanced.textTransforms.bodyCopy);
    params.set('transformMinorCopy', settings.advanced.textTransforms.minorCopy);
    params.set('vspaceBetweenSections', String(settings.advanced.verticalSpacing.betweenSections));
    params.set('vspaceTitlesContent', String(settings.advanced.verticalSpacing.titlesContent));
    params.set(
      'vspacePrimarySecondary',
      String(settings.advanced.verticalSpacing.primarySecondaryHeadings)
    );
    params.set('vspaceContentBlocks', String(settings.advanced.verticalSpacing.contentBlocks));
    params.set('vspaceListItems', String(settings.advanced.verticalSpacing.listItems));
    const borderWidth = (b: { enabled: boolean; thickness: number }) =>
      b.enabled ? String(b.thickness) : '0';
    params.set('borderAboveHeader', borderWidth(settings.advanced.borders.aboveHeader));
    params.set('borderBelowHeader', borderWidth(settings.advanced.borders.belowHeader));
    params.set('borderSectionTitles', borderWidth(settings.advanced.borders.sectionTitles));
    params.set('avatarShow', String(settings.avatar.show));
    params.set('avatarShape', settings.avatar.shape);
    params.set('avatarSize', settings.avatar.size);
    params.set('avatarBorder', String(settings.avatar.border));
    params.set('avatarPosition', settings.avatar.position);
    params.set('avatarInfoGap', String(settings.avatar.infoGap));
  } else {
    params.set('template', 'swiss-single');
    params.set('pageSize', 'A4');
  }
  if (locale) {
    params.set('lang', locale);
  }

  return `${API_BASE}/resumes/${encodeURIComponent(normalizedId)}/pdf?${params.toString()}`;
}

export async function downloadResumePdf(
  resumeId: string,
  settings?: TemplateSettings,
  locale?: Locale
): Promise<Blob> {
  const url = getResumePdfUrl(resumeId, settings, locale);
  const res = await apiFetch(url);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to download resume (status ${res.status}): ${text}`);
  }
  return await res.blob();
}

/** Deletes a resume by ID */
export async function deleteResume(resumeId: string): Promise<void> {
  const res = await apiDelete(`/resumes/${encodeURIComponent(resumeId)}`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to delete resume (status ${res.status}): ${text}`);
  }
}

/** Creates a standalone copy of a resume */
export async function copyResume(
  resumeId: string
): Promise<{ resume_id: string; is_master: boolean }> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/copy`, {});
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to copy resume (status ${res.status}): ${text}`);
  }
  return res.json();
}

/** Persists a resume's cover letter design settings (stored per-resume). */
export async function updateCoverLetterSettings(
  resumeId: string,
  settings: CoverLetterSettings
): Promise<CoverLetterSettings> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/cover-letter-settings`, {
    cover_letter_settings: settings,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = typeof body?.detail === 'string' ? body.detail : undefined;
    throw new Error(detail ?? `Failed to save cover letter settings (status ${res.status}).`);
  }
  const data = (await res.json()) as { cover_letter_settings: unknown };
  return normalizeCoverLetterSettings(data.cover_letter_settings);
}

/** Updates the cover letter for a resume */
export async function updateCoverLetter(resumeId: string, content: string): Promise<void> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/cover-letter`, { content });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update cover letter (status ${res.status}): ${text}`);
  }
}

/** Updates the outreach message for a resume */
export async function updateOutreachMessage(resumeId: string, content: string): Promise<void> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/outreach-message`, {
    content,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update outreach message (status ${res.status}): ${text}`);
  }
}

/** Renames a resume by updating its title */
export async function renameResume(resumeId: string, title: string): Promise<void> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/title`, { title });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to rename resume (status ${res.status}): ${text}`);
  }
}

/** Downloads cover letter as PDF */
export function getCoverLetterPdfUrl(
  resumeId: string,
  pageSize: 'A4' | 'LETTER' = 'A4',
  locale?: Locale
): string {
  const normalizedId = normalizeResumeId(resumeId);
  const params = new URLSearchParams({ pageSize });
  if (locale) {
    params.set('lang', locale);
  }
  return `${API_BASE}/resumes/${encodeURIComponent(normalizedId)}/cover-letter/pdf?${params.toString()}`;
}

export async function downloadCoverLetterPdf(
  resumeId: string,
  pageSize: 'A4' | 'LETTER' = 'A4',
  locale?: Locale
): Promise<Blob> {
  const url = getCoverLetterPdfUrl(resumeId, pageSize, locale);
  const res = await apiFetch(url);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to download cover letter (status ${res.status}): ${text}`);
  }
  return await res.blob();
}

/** Generates a cover letter on-demand for a tailored resume */
export async function generateCoverLetter(resumeId: string, instruction?: string): Promise<string> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/generate-cover-letter`, {
    instruction,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to generate cover letter (status ${res.status}): ${text}`);
  }
  const data = await res.json();
  return data.content;
}

/** Generates an outreach message on-demand for a tailored resume */
export async function generateOutreachMessage(
  resumeId: string,
  instruction?: string
): Promise<string> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/generate-outreach`, {
    instruction,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to generate outreach message (status ${res.status}): ${text}`);
  }
  const data = await res.json();
  return data.content;
}

/** Generates interview preparation on-demand for a tailored resume */
export async function generateInterviewPrep(
  resumeId: string,
  instruction?: string
): Promise<InterviewPrepData> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/generate-interview-prep`, {
    instruction,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to generate interview preparation (status ${res.status}): ${text}`);
  }
  const data = (await res.json()) as { interview_prep: InterviewPrepData };
  return data.interview_prep;
}

/** Retries AI processing for a failed resume */
export async function retryProcessing(resumeId: string): Promise<ResumeUploadResponse> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/retry-processing`, {});
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to retry processing (status ${res.status}): ${text}`);
  }
  return res.json();
}

/** Fetches the job description used to tailor a resume */
export async function fetchJobDescription(
  resumeId: string,
  options?: { ensureKeywords?: boolean }
): Promise<{
  job_id: string;
  content: string;
  company: string;
  role: string;
  website: string;
  industry: string;
  /** LLM-extracted JD keywords (required + preferred + general); empty for older jobs. */
  keywords?: string[];
}> {
  const query = options?.ensureKeywords ? '?ensure_keywords=true' : '';
  const res = await apiFetch(`/resumes/${encodeURIComponent(resumeId)}/job-description${query}`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to fetch job description (status ${res.status}): ${text}`);
  }
  return res.json();
}

// --- Recruiter Recommendations (feedback loop) ---

export interface RecruiterRecommendation {
  id: string;
  title: string;
  detail: string;
  impact: string;
  change: {
    path: string;
    action: 'update' | 'add' | 'remove';
    before?: string;
    after?: string;
  };
}

export interface RecommendationsResponse {
  recommendations: RecruiterRecommendation[];
  preview_hash: string;
}

export interface RegenerateResponse {
  recommendations: RecruiterRecommendation[];
  rejected_ids: string[];
}

export interface ApplyRecommendationResponse {
  preview_hash: string;
  diff_summary: import('@/components/common/resume_previewer_context').ResumeDiffSummary;
  detailed_changes: import('@/components/common/resume_previewer_context').ResumeFieldDiff[];
  ats_score?: import('@/components/common/resume_previewer_context').ATSScore;
}

export async function fetchRecruiterRecommendations(
  resumeId: string,
  jobId: string,
  promptId: string,
  previewHash: string
): Promise<RecommendationsResponse> {
  const res = await apiPost('/resumes/improve/recommendations', {
    resume_id: resumeId,
    job_id: jobId,
    prompt_id: promptId,
    preview_hash: previewHash,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to fetch recommendations (status ${res.status}): ${text}`);
  }
  return res.json();
}

export async function regenerateRecommendations(
  resumeId: string,
  jobId: string,
  promptId: string,
  previewHash: string,
  rejectedIds: string[]
): Promise<RegenerateResponse> {
  const res = await apiPost('/resumes/improve/regenerate', {
    resume_id: resumeId,
    job_id: jobId,
    prompt_id: promptId,
    preview_hash: previewHash,
    rejected_ids: rejectedIds,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to regenerate recommendations (status ${res.status}): ${text}`);
  }
  return res.json();
}

export async function applyRecommendation(
  resumeId: string,
  jobId: string,
  recommendationId: string,
  previewHash: string
): Promise<ApplyRecommendationResponse> {
  const res = await apiPost('/resumes/improve/apply', {
    resume_id: resumeId,
    job_id: jobId,
    recommendation_id: recommendationId,
    preview_hash: previewHash,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to apply recommendation (status ${res.status}): ${text}`);
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// Batch upload & bulk export
// ---------------------------------------------------------------------------

export interface BatchUploadResultItem {
  filename: string;
  resume_id: string | null;
  processing_status: 'ready' | 'failed';
  error: string | null;
}

/** Export ready resumes as a ZIP of PDFs. */
export async function exportAllResumesPdf(
  filter: 'all' | 'masters' | 'tailored' = 'all'
): Promise<Blob> {
  const res = await apiFetch(`/resumes/export/all-pdf?filter=${filter}`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to export resumes (status ${res.status}): ${text}`);
  }
  return res.blob();
}

/** Upload multiple resume files at once. */
export async function uploadResumesBatch(files: File[]): Promise<BatchUploadResultItem[]> {
  const formData = new FormData();
  files.forEach((f) => formData.append('files', f));
  const res = await apiFetch('/resumes/upload/batch', {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to upload resumes (status ${res.status}): ${text}`);
  }
  return res.json();
}
