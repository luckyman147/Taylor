import type { ResumeData } from '@/components/dashboard/resume-component';
import { calculateMatchStats, extractKeywords } from '@/lib/utils/keyword-matcher';
import { extractResumeText } from '@/lib/utils/resume-stats';

export interface KeywordGaps {
  matched: string[];
  missing: string[];
}

/** Job-description keywords the resume covers and those it lacks (sorted). */
export function getKeywordGaps(resume: ResumeData, jobDescription?: string | null): KeywordGaps {
  if (!jobDescription || !jobDescription.trim()) return { matched: [], missing: [] };
  const jdKeywords = extractKeywords(jobDescription);
  const { matchedKeywords } = calculateMatchStats(extractResumeText(resume), jdKeywords);
  const matched = [...matchedKeywords].sort();
  const missing = [...jdKeywords].filter((k) => !matchedKeywords.has(k)).sort();
  return { matched, missing };
}

/** Appends a technical skill (case-insensitive dedupe) without mutating `resume`. */
export function addSkillKeyword(resume: ResumeData, keyword: string): ResumeData {
  const skills = resume.additional?.technicalSkills ?? [];
  if (skills.some((s) => s.toLowerCase() === keyword.toLowerCase())) return resume;
  return {
    ...resume,
    additional: { ...(resume.additional ?? {}), technicalSkills: [...skills, keyword] },
  };
}
