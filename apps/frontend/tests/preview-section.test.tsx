import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  ResumeSingleColumn,
  ResumeTwoColumn,
  ResumeModern,
  ResumeModernTwoColumn,
  ResumeLatex,
  ResumeClean,
  ResumeVivid,
} from '@/components/resume';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { getAllSections } from '@/lib/utils/section-helpers';
import { buildHeadingMap, resolveSectionId } from '@/lib/utils/preview-section';

vi.mock('@/lib/i18n', () => ({ useTranslations: () => ({ t: (k: string) => k }) }));

const data = {
  personalInfo: { name: 'Saurabh Rai', email: 'a@b.com' },
  summary: 'Developer advocate summary',
  workExperience: [
    { id: 1, title: 'DevRel Engineer', company: 'Apideck', years: '2025-Present', description: ['Lead client demos.'] },
  ],
  education: [{ id: 1, institution: 'MIT University', degree: 'BSc' }],
  additional: { technicalSkills: ['Python', 'TypeScript'] },
} as ResumeData;

const headings = {
  summary: 'resume.sections.summary',
  experience: 'resume.sections.experience',
  education: 'resume.sections.education',
  projects: 'resume.sections.projects',
  certifications: 'resume.sections.certifications',
  skills: 'resume.sections.skillsOnly',
  languages: 'resume.sections.languages',
  awards: 'resume.sections.awards',
  links: 'resume.sections.links',
};
const labels = {
  technicalSkills: 'resume.additionalLabels.technicalSkills',
  languages: 'resume.additionalLabels.languages',
  certifications: 'resume.additionalLabels.certifications',
  awards: 'resume.additionalLabels.awards',
};

const templates: Array<[string, React.ComponentType<{ data: ResumeData }>]> = [
  ['single-column', ResumeSingleColumn],
  ['two-column', ResumeTwoColumn],
  ['modern', ResumeModern],
  ['modern-two-column', ResumeModernTwoColumn],
  ['latex', ResumeLatex],
  ['clean', ResumeClean],
  ['vivid', ResumeVivid],
];

describe('resolveSectionId', () => {
  const map = buildHeadingMap(getAllSections(data), headings, labels);

  it.each(templates)('%s: maps clicks to header, experience, education and skills', (_n, Tpl) => {
    render(<Tpl data={data} />);
    expect(resolveSectionId(screen.getByText(/Saurabh/), map)).toBe('personalInfo');
    expect(resolveSectionId(screen.getByText('Apideck'), map)).toBe('workExperience');
    expect(resolveSectionId(screen.getByText('MIT University'), map)).toBe('education');
    expect(resolveSectionId(screen.getByText(/Python/), map)).toBe('skills');
  });

  it('returns null outside any section', () => {
    const el = document.createElement('div');
    expect(resolveSectionId(el, map)).toBeNull();
  });

  it('resolves a custom section by its display name', () => {
    const custom = [
      ...getAllSections(data),
      { id: 'custom_1', key: 'custom_1', displayName: 'Publications', sectionType: 'text', isDefault: false, isVisible: true, order: 99 },
    ] as never;
    const m = buildHeadingMap(custom, headings, labels);
    const host = document.createElement('div');
    host.innerHTML =
      '<div class="_resume-section_ab12"><h3 class="_resume-section-title_cd34">Publications</h3><p id="x">text</p></div>';
    expect(resolveSectionId(host.querySelector('#x') as Element, m)).toBe('custom_1');
  });
});
