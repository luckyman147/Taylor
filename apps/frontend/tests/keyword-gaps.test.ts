import { describe, expect, it } from 'vitest';
import { addSkillKeyword, getKeywordGaps } from '@/lib/utils/keyword-gaps';
import type { ResumeData } from '@/components/dashboard/resume-component';

const base: ResumeData = {
  personalInfo: { name: 'Dana', email: 'd@x.io' },
  additional: { technicalSkills: ['Python'] },
} as ResumeData;

describe('getKeywordGaps', () => {
  it('returns empty arrays without a job description', () => {
    expect(getKeywordGaps(base, null)).toEqual({ matched: [], missing: [] });
    expect(getKeywordGaps(base, '   ')).toEqual({ matched: [], missing: [] });
  });

  it('splits job keywords into matched and missing, sorted', () => {
    const gaps = getKeywordGaps(base, 'Kubernetes and Python and GraphQL');
    expect(gaps.matched).toEqual(['python']);
    expect(gaps.missing).toEqual(['graphql', 'kubernetes']);
  });
});

describe('getKeywordGaps with curated keywords', () => {
  const jd = 'We are looking for a friendly engineer who can ensure quality across teams.';

  it('scores only the curated list, not every JD word', () => {
    const gaps = getKeywordGaps(base, jd, ['Python', 'Kubernetes']);
    expect(gaps.matched).toEqual(['Python']);
    expect(gaps.missing).toEqual(['Kubernetes']);
  });

  it('matches multi-word and punctuated keywords', () => {
    const resume = {
      summary: 'Built machine learning pipelines with Node.js and CI/CD.',
    } as ResumeData;
    const gaps = getKeywordGaps(resume, jd, ['machine learning', 'node.js', 'ci/cd', 'rust']);
    expect(gaps.matched.sort()).toEqual(['ci/cd', 'machine learning', 'node.js']);
    expect(gaps.missing).toEqual(['rust']);
  });

  it('falls back to the every-word heuristic without curated keywords', () => {
    expect(getKeywordGaps(base, jd, null).missing).toContain('friendly');
  });
});

describe('French job descriptions (heuristic fallback)', () => {
  const jd = 'Nous recherchons un développeur accompagné pour des missions avec React dans une équipe.';

  it('keeps accented words whole and drops French filler', () => {
    const { missing, matched } = getKeywordGaps({} as ResumeData, jd, null);
    const all = [...missing, ...matched];
    expect(all).toContain('developpeur');
    expect(all).toContain('accompagne');
    expect(all).toContain('react');
    for (const junk of ['avec', 'dans', 'des', 'une', 'acc', 'ais']) {
      expect(all).not.toContain(junk);
    }
  });

  it('matches accented resume text against accent-free keywords', () => {
    const resume = { summary: 'Développeur mobile' } as ResumeData;
    expect(getKeywordGaps(resume, jd, ['développeur']).matched).toEqual(['développeur']);
  });
});

describe('addSkillKeyword with skill groups', () => {
  const grouped = {
    additional: { technicalSkills: ['Python'], skillGroups: [{ name: 'Langs', skills: ['Go'] }] },
  } as ResumeData;

  it('adds to the last group because groups take render priority', () => {
    const next = addSkillKeyword(grouped, 'Kubernetes');
    expect(next.additional?.skillGroups?.[0].skills).toEqual(['Go', 'Kubernetes']);
    expect(grouped.additional?.skillGroups?.[0].skills).toEqual(['Go']);
  });

  it('dedupes against skills inside groups', () => {
    expect(addSkillKeyword(grouped, 'go')).toBe(grouped);
  });
});

describe('addSkillKeyword', () => {
  it('appends a skill without mutating the input', () => {
    const next = addSkillKeyword(base, 'Kubernetes');
    expect(next.additional?.technicalSkills).toEqual(['Python', 'Kubernetes']);
    expect(base.additional?.technicalSkills).toEqual(['Python']);
    expect(next).not.toBe(base);
  });

  it('ignores case-insensitive duplicates', () => {
    expect(addSkillKeyword(base, 'python').additional?.technicalSkills).toEqual(['Python']);
  });

  it('creates additional when it is missing', () => {
    const next = addSkillKeyword({ personalInfo: {} } as ResumeData, 'Go');
    expect(next.additional?.technicalSkills).toEqual(['Go']);
  });
});
