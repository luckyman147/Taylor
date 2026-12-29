import type { ResumeData } from '@/components/dashboard/resume-component';
import { calculateMatchStats, getJobKeywordSet } from '@/lib/utils/keyword-matcher';
import { extractResumeText } from '@/lib/utils/resume-stats';

export interface KeywordGaps {
  matched: string[];
  missing: string[];
}

/**
 * Job-description keywords the resume covers and those it lacks (sorted).
 * `jobKeywords` is the backend's curated list; without it every JD word counts.
 */
export function getKeywordGaps(
  resume: ResumeData,
  jobDescription?: string | null,
  jobKeywords?: readonly string[] | null
): KeywordGaps {
  const jdKeywords = getJobKeywordSet(jobDescription, jobKeywords);
  if (jdKeywords.size === 0) return { matched: [], missing: [] };
  const { matchedKeywords } = calculateMatchStats(extractResumeText(resume), jdKeywords);
  // Show curated keywords with their original casing ("Kubernetes", not "kubernetes").
  const labels = new Map((jobKeywords ?? []).map((k) => [k.trim().toLowerCase(), k.trim()]));
  const label = (k: string) => labels.get(k) ?? k;
  const matched = [...matchedKeywords].sort().map(label);
  const missing = [...jdKeywords]
    .filter((k) => !matchedKeywords.has(k))
    .sort()
    .map(label);
  return { matched, missing };
}

/** Every skill string currently on the resume, flat list and groups. */
function allSkills(resume: ResumeData): string[] {
  const additional = resume.additional;
  return [
    ...(additional?.technicalSkills ?? []),
    ...(additional?.skillGroups ?? []).flatMap((g) => g.skills ?? []),
  ].filter((s): s is string => typeof s === 'string');
}

/**
 * Appends a skill (case-insensitive dedupe) without mutating `resume`.
 *
 * When the resume has `skillGroups` they take render priority over
 * `technicalSkills` in every template, so the keyword goes into the last group;
 * otherwise adding to `technicalSkills` would change nothing visible.
 */
export function addSkillKeyword(resume: ResumeData, keyword: string): ResumeData {
  const trimmed = keyword.trim();
  if (!trimmed) return resume;
  if (allSkills(resume).some((s) => s.toLowerCase() === trimmed.toLowerCase())) return resume;

  const additional = resume.additional ?? {};
  const groups = additional.skillGroups ?? [];
  if (groups.length > 0) {
    const last = groups.length - 1;
    return {
      ...resume,
      additional: {
        ...additional,
        skillGroups: groups.map((g, i) =>
          i === last ? { ...g, skills: [...(g.skills ?? []), trimmed] } : g
        ),
      },
    };
  }
  return {
    ...resume,
    additional: { ...additional, technicalSkills: [...(additional.technicalSkills ?? []), trimmed] },
  };
}
