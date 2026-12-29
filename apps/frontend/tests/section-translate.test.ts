import { describe, it, expect } from 'vitest';
import type { ResumeData, SectionMeta } from '@/components/dashboard/resume-component';
import { applySectionTexts, extractSectionTexts } from '@/lib/utils/section-translate';

const sec = (key: string): SectionMeta => ({
  id: key,
  key,
  displayName: key,
  sectionType: 'text',
  isDefault: true,
  isVisible: true,
  order: 0,
});

const data = {
  personalInfo: { name: 'Jane Doe', title: 'Engineer', location: 'Paris', email: 'a@b.c' },
  summary: 'Hello',
  education: [{ id: 1, institution: 'MIT', degree: 'BSc', years: '2020', description: 'Good' }],
  workExperience: [
    { id: 1, title: 'Dev', company: 'Acme', years: '2021', description: ['a', 'b'] },
  ],
  additional: { awards: ['Award'], languages: ['French'], technicalSkills: ['Python'] },
} as ResumeData;

describe('section-translate', () => {
  it('extracts only translatable fields, in order', () => {
    expect(extractSectionTexts(data, sec('personalInfo'))).toEqual(['Engineer', 'Paris']);
    expect(extractSectionTexts(data, sec('education'))).toEqual(['BSc', 'Good']);
    expect(extractSectionTexts(data, sec('workExperience'))).toEqual(['Dev', 'a', 'b']);
  });

  it('applies translations back without touching proper nouns or other sections', () => {
    const out = applySectionTexts(data, sec('education'), ['Licence', 'Bien']);
    expect(out.education![0]).toMatchObject({
      institution: 'MIT',
      years: '2020',
      degree: 'Licence',
      description: 'Bien',
    });
    expect(out.summary).toBe('Hello');
    expect(out.additional?.technicalSkills).toEqual(['Python']);
  });

  it('translates string-list sections and leaves name/email alone', () => {
    expect(applySectionTexts(data, sec('awards'), ['Prix']).additional?.awards).toEqual(['Prix']);
    const p = applySectionTexts(data, sec('personalInfo'), ['Ingénieur', 'Paris']).personalInfo;
    expect(p).toMatchObject({ name: 'Jane Doe', email: 'a@b.c', title: 'Ingénieur' });
  });
});
