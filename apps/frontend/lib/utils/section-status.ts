import type { ResumeData, SectionMeta } from '@/components/dashboard/resume-component';
import { getKeywordGaps } from '@/lib/utils/keyword-gaps';
import { getAllSections } from '@/lib/utils/section-helpers';

export type SectionStatus = 'complete' | 'attention' | 'empty';

export interface SectionStatusResult {
  status: SectionStatus;
  attentionCount: number;
}

const has = (v: string | undefined | null) => Boolean(v && v.trim());
const result = (status: SectionStatus, attentionCount = 0): SectionStatusResult => ({
  status,
  attentionCount,
});

function bulletsWithoutNumbers(items: Array<{ description?: string[] }>): number {
  let n = 0;
  for (const item of items) {
    for (const bullet of item.description ?? []) {
      if (has(bullet) && !/\d/.test(bullet)) n++;
    }
  }
  return n;
}

/** Status dot and attention count for one section in the builder rail. */
export function getSectionStatus(
  resume: ResumeData,
  section: SectionMeta,
  jobDescription?: string | null,
  jobKeywords?: readonly string[] | null
): SectionStatusResult {
  if (!section.isDefault) {
    const c = resume.customSections?.[section.key];
    const filled = Boolean(has(c?.text) || c?.items?.length || c?.strings?.length);
    return result(filled ? 'complete' : 'empty');
  }
  switch (section.key) {
    case 'personalInfo':
      return result(
        has(resume.personalInfo?.name) && has(resume.personalInfo?.email) ? 'complete' : 'empty'
      );
    case 'summary':
      return result(has(resume.summary) ? 'complete' : 'empty');
    case 'workExperience':
    case 'personalProjects': {
      const items =
        (section.key === 'workExperience' ? resume.workExperience : resume.personalProjects) ?? [];
      if (items.length === 0) return result('empty');
      const n = bulletsWithoutNumbers(items);
      return n > 0 ? result('attention', n) : result('complete');
    }
    case 'education':
      return result(resume.education?.length ? 'complete' : 'empty');
    case 'certifications':
      return result(resume.additional?.certificationsTraining?.length ? 'complete' : 'empty');
    case 'awards':
      return result(resume.additional?.awards?.length ? 'complete' : 'empty');
    case 'languages':
      return result(resume.additional?.languages?.length ? 'complete' : 'empty');
    case 'skills': {
      const hasSkills =
        Boolean(resume.additional?.technicalSkills?.length) ||
        Boolean(resume.additional?.skillGroups?.length);
      if (!hasSkills) return result('empty');
      const n = getKeywordGaps(resume, jobDescription, jobKeywords).missing.length;
      return n > 0 ? result('attention', n) : result('complete');
    }
    default:
      return result('empty');
  }
}

/** True when the resume has no content in any section (drives the empty state). */
export function isResumeEmpty(resume: ResumeData): boolean {
  const info = resume.personalInfo as Record<string, unknown> | undefined;
  const hasInfo = Object.values(info ?? {}).some((v) => typeof v === 'string' && has(v));
  if (hasInfo) return false;
  return getAllSections(resume).every(
    (section) => getSectionStatus(resume, section).status === 'empty'
  );
}
