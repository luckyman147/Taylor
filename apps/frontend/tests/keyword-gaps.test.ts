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
