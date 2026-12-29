import type { ResumeData } from '@/components/dashboard/resume-component';
import { calculateMatchStats, getJobKeywordSet } from '@/lib/utils/keyword-matcher';

/**
 * Instant, client-side resume metrics for the builder: word count and an
 * "ATS estimate".
 *
 * The estimate mirrors the job-independent parts of the backend scorer in
 * apps/backend/app/services/ats.py (section completeness, quantification,
 * action verbs) using the same word lists and weights. KEEP THE LISTS BELOW IN
 * SYNC WITH THAT FILE. It adds a keyword match when a job description is
 * available. It is an estimate: the backend's post-tailoring score also uses
 * the refiner's keyword % and skills coverage, so numbers can differ.
 */

// Same weights as ats.py `_WEIGHTS`, minus skills coverage (needs the JD's
// extracted skill list, which the client doesn't have).
const WEIGHTS = {
  keywordMatch: 0.3,
  sectionCompleteness: 0.15,
  quantification: 0.2,
  actionVerbs: 0.15,
} as const;

// ats.py `_QUANTIFICATION_PATTERNS`
const QUANTIFICATION_PATTERNS: RegExp[] = [
  /\d+%/,
  /\$\s*\d+/,
  /\d+\s*(?:years?|months?|hours?|days?|weeks?)/,
  /\d+\s*(?:people|users|customers|members|clients|employees|team)/,
  /\d+\s*(?:projects?|features?|endpoints?|apis?|services?|modules?)/,
  /\d+\s*(?:transactions?|orders?|tickets?|requests?|incidents?)/,
  /\d+\s*(?:percent|percentage|point|times|fold|x\b)/,
  /(?:reduced|increased|decreased|improved|grew|saved|cut|boosted|accelerated)\s.*\d+/,
  /\d+[.,]\d+/,
  /\b(?:1st|2nd|3rd|\d+th)\b/,
  /\d+\+/,
];

// ats.py `_ACTION_VERBS`
const ACTION_VERBS = new Set<string>([
  'led',
  'managed',
  'directed',
  'supervised',
  'oversaw',
  'coordinated',
  'guided',
  'mentored',
  'trained',
  'coached',
  'facilitated',
  'chaired',
  'headed',
  'spearheaded',
  'orchestrated',
  'administered',
  'governed',
  'achieved',
  'attained',
  'exceeded',
  'surpassed',
  'outperformed',
  'delivered',
  'accomplished',
  'secured',
  'earned',
  'won',
  'captured',
  'built',
  'created',
  'developed',
  'designed',
  'architected',
  'engineered',
  'constructed',
  'established',
  'founded',
  'initiated',
  'launched',
  'implemented',
  'introduced',
  'pioneered',
  'devised',
  'formulated',
  'improved',
  'enhanced',
  'optimized',
  'streamlined',
  'refined',
  'modernized',
  'upgraded',
  'revamped',
  'transformed',
  'restructured',
  'simplified',
  'standardized',
  'automated',
  'accelerated',
  'boosted',
  'reduced',
  'decreased',
  'lowered',
  'minimized',
  'eliminated',
  'cut',
  'trimmed',
  'consolidated',
  'rationalized',
  'analyzed',
  'evaluated',
  'assessed',
  'audited',
  'investigated',
  'researched',
  'surveyed',
  'reviewed',
  'examined',
  'diagnosed',
  'profiled',
  'benchmarked',
  'measured',
  'quantified',
  'mapped',
  'presented',
  'communicated',
  'collaborated',
  'partnered',
  'negotiated',
  'influenced',
  'persuaded',
  'advocated',
  'lobbied',
  'mediated',
  'reported',
  'documented',
  'authored',
  'published',
  'articulated',
  'integrated',
  'migrated',
  'deployed',
  'configured',
  'debugged',
  'troubleshot',
  'resolved',
  'patched',
  'refactored',
  'programmed',
  'scripted',
  'coded',
  'compiled',
  'tested',
  'tuned',
  'scaled',
  'budgeted',
  'forecasted',
  'projected',
  'priced',
  'valued',
  'allocated',
  'distributed',
  'handled',
  'processed',
  'solved',
  'addressed',
  'tackled',
  'approached',
  'mitigated',
  'remedied',
  'rectified',
  'corrected',
  'fixed',
]);

export interface ResumeStats {
  words: number;
  bulletCount: number;
  quantifiedBullets: number;
  actionVerbBullets: number;
  /** 0-100 each; `keywordMatch` is null without a job description. */
  scores: {
    sectionCompleteness: number;
    quantification: number;
    actionVerbs: number;
    keywordMatch: number | null;
  };
  /** 0-100 estimate, weights renormalized over the parts that are available. */
  overall: number;
}

/** Rich-text fields may hold HTML; reduce to plain text. */
function toPlainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * All visible text of the resume, with markup removed. Fields are listed
 * explicitly: a generic walk would also count layout data (`descriptionStyles`,
 * section metadata) and the avatar data URL as words.
 */
export function extractResumeText(resume: ResumeData): string {
  const parts: Array<string | undefined> = [];
  const info = resume.personalInfo;
  if (info) {
    parts.push(info.name, info.title, info.location);
  }
  parts.push(resume.summary);
  for (const e of resume.workExperience ?? []) {
    parts.push(e.title, e.company, e.location, ...(e.description ?? []));
  }
  for (const e of resume.education ?? []) {
    parts.push(e.institution, e.degree, e.description);
  }
  for (const p of resume.personalProjects ?? []) {
    parts.push(p.name, p.role, ...(p.description ?? []));
  }
  const additional = resume.additional;
  if (additional) {
    parts.push(
      ...(additional.technicalSkills ?? []),
      ...(additional.languages ?? []),
      ...(additional.certificationsTraining ?? []),
      ...(additional.awards ?? [])
    );
    for (const group of additional.skillGroups ?? []) {
      parts.push(group.name, ...group.skills);
    }
  }
  for (const section of Object.values(resume.customSections ?? {})) {
    parts.push(section.text, ...(section.strings ?? []));
    for (const item of section.items ?? []) {
      parts.push(item.title, item.subtitle, item.location, ...(item.description ?? []));
    }
  }
  return parts
    .filter((p): p is string => typeof p === 'string')
    .map(toPlainText)
    .filter(Boolean)
    .join(' ');
}

/** Bullet texts from experience, projects and custom item sections (as ats.py). */
export function extractBullets(resume: ResumeData): string[] {
  const bullets: string[] = [];
  const add = (descriptions?: string[]) => {
    for (const d of descriptions ?? []) {
      if (typeof d !== 'string') continue;
      const text = toPlainText(d);
      if (text) bullets.push(text);
    }
  };
  resume.workExperience?.forEach((e) => add(e.description));
  resume.personalProjects?.forEach((p) => add(p.description));
  Object.values(resume.customSections ?? {}).forEach((section) => {
    section.items?.forEach((item) => add(item.description));
  });
  return bullets;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function pct(part: number, total: number): number {
  return total > 0 ? Math.min(100, (part / total) * 100) : 0;
}

function isQuantified(bullet: string): boolean {
  const lower = bullet.toLowerCase();
  return QUANTIFICATION_PATTERNS.some((pattern) => pattern.test(lower));
}

function startsWithActionVerb(bullet: string): boolean {
  const cleaned = bullet.replace(/^[\s•\-*→▸▹◦○►]+/, '').trim();
  const first =
    cleaned
      .split(/\s+/)[0]
      ?.toLowerCase()
      .replace(/[.,;:]+$/, '') ?? '';
  return ACTION_VERBS.has(first);
}

function sectionCompleteness(resume: ResumeData): number {
  const hasSkills =
    (resume.additional?.technicalSkills?.length ?? 0) > 0 ||
    (resume.additional?.skillGroups?.some((g) => g.skills.length > 0) ?? false);
  const found = [
    Boolean(resume.summary?.trim()),
    (resume.workExperience?.length ?? 0) > 0,
    (resume.education?.length ?? 0) > 0,
    hasSkills,
  ].filter(Boolean).length;
  return pct(found, 4);
}

export function computeResumeStats(
  resume: ResumeData,
  jobDescription?: string | null,
  jobKeywords?: readonly string[] | null
): ResumeStats {
  const text = extractResumeText(resume);
  const bullets = extractBullets(resume);
  const quantifiedBullets = bullets.filter(isQuantified).length;
  const actionVerbBullets = bullets.filter(startsWithActionVerb).length;

  const scores = {
    sectionCompleteness: sectionCompleteness(resume),
    quantification: pct(quantifiedBullets, bullets.length),
    actionVerbs: pct(actionVerbBullets, bullets.length),
    keywordMatch: null as number | null,
  };

  const jdKeywords = getJobKeywordSet(jobDescription, jobKeywords);
  if (jdKeywords.size > 0) {
    scores.keywordMatch = calculateMatchStats(text, jdKeywords).matchPercentage;
  }

  let weighted =
    scores.sectionCompleteness * WEIGHTS.sectionCompleteness +
    scores.quantification * WEIGHTS.quantification +
    scores.actionVerbs * WEIGHTS.actionVerbs;
  let weightSum = WEIGHTS.sectionCompleteness + WEIGHTS.quantification + WEIGHTS.actionVerbs;
  if (scores.keywordMatch !== null) {
    weighted += scores.keywordMatch * WEIGHTS.keywordMatch;
    weightSum += WEIGHTS.keywordMatch;
  }

  return {
    words: countWords(text),
    bulletCount: bullets.length,
    quantifiedBullets,
    actionVerbBullets,
    scores,
    overall: Math.round((weighted / weightSum) * 10) / 10,
  };
}
