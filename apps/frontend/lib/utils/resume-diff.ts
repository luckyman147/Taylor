import type { ResumeData } from '@/components/dashboard/resume-component';

export type DiffSectionKey =
  | 'summary'
  | 'workExperience'
  | 'education'
  | 'personalProjects'
  | 'skills'
  | 'certifications'
  | 'languages'
  | 'awards'
  | 'customSections';

/** Order the sections are reported in. */
const KEYS: DiffSectionKey[] = [
  'summary',
  'workExperience',
  'education',
  'personalProjects',
  'skills',
  'certifications',
  'languages',
  'awards',
  'customSections',
];

const norm = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, val) => {
    if (typeof val === 'string') return val.trim();
    // Entry ids are bookkeeping, not content: ignore them.
    if (val && typeof val === 'object' && !Array.isArray(val) && 'id' in val) {
      const { id: _id, ...rest } = val as Record<string, unknown>;
      void _id;
      return rest;
    }
    return val;
  });

const emptyish = (v: unknown): boolean =>
  v == null || v === '' || (Array.isArray(v) && v.length === 0);

function pick(data: ResumeData, key: DiffSectionKey): unknown {
  switch (key) {
    case 'skills':
      return { flat: data.additional?.technicalSkills, groups: data.additional?.skillGroups };
    case 'certifications':
      return data.additional?.certificationsTraining;
    case 'languages':
      return data.additional?.languages;
    case 'awards':
      return data.additional?.awards;
    default:
      return data[key];
  }
}

/** Sections whose content differs between two resumes (ids and whitespace ignored). */
export function changedSections(a: ResumeData, b: ResumeData): DiffSectionKey[] {
  return KEYS.filter((key) => {
    const x = pick(a, key);
    const y = pick(b, key);
    if (emptyish(x) && emptyish(y)) return false;
    return norm(x) !== norm(y);
  });
}
