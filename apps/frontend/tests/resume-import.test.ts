import { describe, expect, it } from 'vitest';
import { listImportable, mergeImport } from '@/lib/utils/resume-import';
import type { ResumeData } from '@/components/dashboard/resume-component';

const source: ResumeData = {
  summary: 'Backend dev',
  workExperience: [
    { id: 1, title: 'Dev', company: 'Acme', description: ['Did stuff'] },
    { id: 2, title: 'Lead', company: 'Beta' },
  ],
  personalProjects: [{ id: 1, name: 'Matcher', description: ['AI resume tool'] }],
  additional: {
    technicalSkills: ['Python', 'Go'],
    skillGroups: [{ name: 'Languages', skills: ['Python', 'Go'] }],
    certificationsTraining: ['AWS SAA'],
  },
};

const current: ResumeData = {
  summary: '',
  workExperience: [{ id: 5, title: 'Dev', company: 'Acme' }],
  personalProjects: [],
  additional: {
    technicalSkills: ['Python'],
    skillGroups: [{ name: 'Backend', skills: ['Python'] }],
  },
};

describe('resume import', () => {
  it('lists summary, entries, skills groups and lists', () => {
    const ids = listImportable(source).map((i) => i.id);
    expect(ids).toEqual([
      'summary',
      'experience-0',
      'experience-1',
      'project-0',
      'skills-0',
      'list-certificationsTraining',
    ]);
  });

  it('inserts with fresh ids, skips duplicates and never mutates inputs', () => {
    const before = structuredClone(current);
    const items = listImportable(source);
    const { data, added, skipped } = mergeImport(current, items);

    expect(current).toEqual(before);
    expect(data.summary).toBe('Backend dev');
    // Dev @ Acme already exists -> skipped; Lead @ Beta added with a new id
    expect(data.workExperience?.map((e) => [e.id, e.title])).toEqual([
      [5, 'Dev'],
      [6, 'Lead'],
    ]);
    expect(data.personalProjects?.[0]).toMatchObject({ id: 1, name: 'Matcher' });
    expect(data.additional?.technicalSkills).toEqual(['Python', 'Go']);
    expect(data.additional?.skillGroups?.map((g) => g.name)).toEqual(['Backend', 'Languages']);
    expect(data.additional?.certificationsTraining).toEqual(['AWS SAA']);
    expect(skipped).toBe(1);
    expect(added).toBe(items.length - 1);
  });

  it('inserting the same item twice does not duplicate it', () => {
    const items = listImportable(source).filter((i) => i.kind === 'project');
    const once = mergeImport(current, items).data;
    const twice = mergeImport(once, items);
    expect(twice.data.personalProjects).toHaveLength(1);
    expect(twice.skipped).toBe(1);
  });
});
