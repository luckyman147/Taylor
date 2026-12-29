import type { ImprovedResult, ResumeFieldDiff } from '@/components/common/resume_previewer_context';
import type { ResumeData } from '@/components/dashboard/resume-component';

const SIGNAL_TERMS = [
  'Next.js',
  'TypeScript',
  'React',
  'PostgreSQL',
  'Python',
  'FastAPI',
  'Docker',
  'Playwright',
  'Vitest',
  'CI/CD',
  'Node.js',
  'Kubernetes',
  'GraphQL',
  'Redis',
  'AWS',
  'Tailwind',
];

/** Extracts known technical signal terms present in a job description. */
export function extractJdSignals(jd: string): string[] {
  if (!jd.trim()) return [];
  const lower = jd.toLowerCase();
  return SIGNAL_TERMS.filter((term) => lower.includes(term.toLowerCase()));
}

/** Extracts an image file from a clipboard or drag-and-drop DataTransfer. */
export function getImageFromDataTransfer(dt: DataTransfer | null | undefined): File | null {
  if (!dt) return null;
  for (const item of Array.from(dt.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      return item.getAsFile();
    }
  }
  return Array.from(dt.files ?? []).find((f) => f.type.startsWith('image/')) ?? null;
}

/** Builds and validates the confirm-improve payload from a preview result. */
export function buildTailorConfirmPayload(
  masterResumeId: string | null,
  result: ImprovedResult,
  rejected: ResumeFieldDiff[] = []
) {
  if (!masterResumeId) throw new Error('Master resume ID is missing.');
  const preview = result.data.resume_preview;
  if (!preview || typeof preview !== 'object' || Array.isArray(preview)) {
    throw new Error('Resume preview data is invalid.');
  }
  const rec = preview as unknown as Record<string, unknown>;
  if (
    !rec.personalInfo ||
    typeof rec.personalInfo !== 'object' ||
    Array.isArray(rec.personalInfo)
  ) {
    throw new Error('Resume preview data is invalid.');
  }
  return {
    resume_id: masterResumeId,
    job_id: result.data.job_id,
    improved_data: preview as ResumeData,
    improvements:
      result.data.improvements?.map((item) => ({
        suggestion: item.suggestion,
        lineNumber: typeof item.lineNumber === 'number' ? item.lineNumber : null,
      })) ?? [],
    rejected_changes: rejected.map((c) => ({
      field_path: c.field_path,
      change_type: c.change_type,
      original_value: c.original_value ?? null,
      new_value: c.new_value ?? null,
    })),
  };
}

/** Maps preview API errors to localized user-friendly error messages. */
export function mapPreviewError(err: unknown, t: (key: string) => string): string {
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  if (msg.includes('api key') || msg.includes('unauthorized') || msg.includes('401')) {
    return t('tailor.errors.apiKeyError');
  }
  if (msg.includes('rate limit') || msg.includes('429')) {
    return t('tailor.errors.rateLimit');
  }
  if (msg.includes('timed out') || msg.includes('timeout')) {
    return t('tailor.errors.timeout');
  }
  return t('tailor.errors.failedToPreview');
}
