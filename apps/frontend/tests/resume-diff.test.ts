import { describe, expect, it } from 'vitest';
import { changedSections } from '@/lib/utils/resume-diff';
import type { ResumeData } from '@/components/dashboard/resume-component';

const base: ResumeData = {
  summary: 'Backend dev',
  workExperience: [{ id: 1, title: 'Dev', company: 'Acme', description: ['Did stuff'] }],
  additional: { technicalSkills: ['Python'], languages: [] },
};

describe('changedSections', () => {
  it('is empty for identical content, ignoring ids and whitespace', () => {
    const other: ResumeData = {
      ...base,
      summary: ' Backend dev ',
      workExperience: [{ id: 99, title: 'Dev', company: 'Acme', description: ['Did stuff'] }],
    };
    expect(changedSections(base, other)).toEqual([]);
  });

  it('treats missing and empty sections as equal', () => {
    expect(changedSections({ summary: '' }, { education: [] })).toEqual([]);
  });

  it('reports changed sections in display order', () => {
    const other: ResumeData = {
      ...base,
      summary: 'Frontend dev',
      workExperience: [{ id: 1, title: 'Dev', company: 'Acme', description: ['Different'] }],
      additional: { technicalSkills: ['Python', 'Go'], awards: ['Best dev'] },
    };
    expect(changedSections(base, other)).toEqual(['summary', 'workExperience', 'skills', 'awards']);
  });
});
