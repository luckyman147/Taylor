import { describe, expect, it } from 'vitest';
import { getSectionStatus, isResumeEmpty } from '@/lib/utils/section-status';
import type { ResumeData, SectionMeta } from '@/components/dashboard/resume-component';

const meta = (key: string, isDefault = true, sectionType: SectionMeta['sectionType'] = 'text'): SectionMeta => ({
  id: key,
  key,
  displayName: key,
  sectionType,
  isDefault,
  isVisible: true,
  order: 0,
});

const resume = {
  personalInfo: { name: 'Dana', email: 'd@x.io' },
  summary: 'Backend engineer',
  workExperience: [
    { id: 1, title: 'Staff', description: ['Cut latency 38%', 'Mentored engineers'] },
  ],
  additional: { technicalSkills: ['Python'] },
} as ResumeData;

describe('getSectionStatus', () => {
  it('flags experience bullets without numbers', () => {
    expect(getSectionStatus(resume, meta('workExperience'))).toEqual({
      status: 'attention',
      attentionCount: 1,
    });
  });

  it('marks experience complete when every bullet has a number', () => {
    const r = { ...resume, workExperience: [{ id: 1, description: ['Cut p95 by 38%'] }] } as ResumeData;
    expect(getSectionStatus(r, meta('workExperience')).status).toBe('complete');
  });

  it('marks empty experience as empty', () => {
    const r = { ...resume, workExperience: [] } as ResumeData;
    expect(getSectionStatus(r, meta('workExperience')).status).toBe('empty');
  });

  it('counts missing job keywords for skills', () => {
    expect(getSectionStatus(resume, meta('skills'), 'kubernetes graphql')).toEqual({
      status: 'attention',
      attentionCount: 2,
    });
  });

  it('never flags skills without a job description', () => {
    expect(getSectionStatus(resume, meta('skills')).status).toBe('complete');
  });

  it('is complete for personal info with name and email, empty otherwise', () => {
    expect(getSectionStatus(resume, meta('personalInfo')).status).toBe('complete');
    const r = { ...resume, personalInfo: { name: 'Dana' } } as ResumeData;
    expect(getSectionStatus(r, meta('personalInfo')).status).toBe('empty');
  });

  it('handles summary and custom sections', () => {
    expect(getSectionStatus(resume, meta('summary')).status).toBe('complete');
    expect(getSectionStatus({ ...resume, summary: '' } as ResumeData, meta('summary')).status).toBe('empty');
    const r = { ...resume, customSections: { c1: { sectionType: 'text', text: 'Hi' } } } as ResumeData;
    expect(getSectionStatus(r, meta('c1', false)).status).toBe('complete');
    expect(getSectionStatus(r, meta('c2', false)).status).toBe('empty');
  });
});

describe('isResumeEmpty', () => {
  it('is true when every section is empty', () => {
    expect(isResumeEmpty({ personalInfo: {} } as ResumeData)).toBe(true);
    expect(isResumeEmpty({} as ResumeData)).toBe(true);
  });

  it('is false as soon as any section has content', () => {
    expect(isResumeEmpty({ personalInfo: {}, summary: 'Hi' } as ResumeData)).toBe(false);
    expect(
      isResumeEmpty({ personalInfo: {}, customSections: { c: { sectionType: 'text', text: 'x' } }, sectionMeta: [
        { id: 'c', key: 'c', displayName: 'C', sectionType: 'text', isDefault: false, isVisible: true, order: 0 },
      ] } as unknown as ResumeData)
    ).toBe(false);
  });
});
