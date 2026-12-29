import type { ResumeFieldDiff } from '@/components/common/resume_previewer_context';

export type DiffFilterTab = 'all' | 'risk' | 'skills' | 'descriptions' | 'warnings';

export interface DiffSectionGroup {
  key: string;
  titleKey: string;
  items: ResumeFieldDiff[];
}

const SECTION_DEFS: Array<{ key: string; fieldType: string; titleKey: string }> = [
  { key: 'summary', fieldType: 'summary', titleKey: 'tailor.diffModal.summaryChanges' },
  { key: 'skills', fieldType: 'skill', titleKey: 'tailor.diffModal.skillChanges' },
  {
    key: 'descriptions',
    fieldType: 'description',
    titleKey: 'tailor.diffModal.descriptionChanges',
  },
  { key: 'experience', fieldType: 'experience', titleKey: 'tailor.diffModal.experienceChanges' },
  { key: 'projects', fieldType: 'project', titleKey: 'tailor.diffModal.projectChanges' },
  {
    key: 'certifications',
    fieldType: 'certification',
    titleKey: 'tailor.diffModal.certificationChanges',
  },
  { key: 'languages', fieldType: 'language', titleKey: 'tailor.diffModal.languageChanges' },
  { key: 'awards', fieldType: 'award', titleKey: 'tailor.diffModal.awardChanges' },
];

/** Whether the user can refuse this change (keep the original). Entry-level changes cannot be reverted. */
export function isRevertibleChange(change: ResumeFieldDiff): boolean {
  const p = change.field_path;
  return (
    p === 'summary' ||
    p === 'additional.technicalSkills' ||
    p === 'additional.certificationsTraining' ||
    p === 'additional.languages' ||
    p === 'additional.awards' ||
    /^workExperience\[\d+\]\.description$/.test(p) ||
    /^education\[\d+\]\.description$/.test(p)
  );
}

/** Returns true when a change is a high-risk addition. */
export function isHighRiskAdded(change: ResumeFieldDiff): boolean {
  return change.confidence === 'high' && change.change_type === 'added';
}

/** Filters and groups ResumeFieldDiff items into section groups for the active tab. */
export function buildFilteredSections(
  changes: ResumeFieldDiff[],
  filter: DiffFilterTab
): DiffSectionGroup[] {
  if (filter === 'warnings') return [];

  const filtered = changes.filter((c) => {
    if (filter === 'risk') return isHighRiskAdded(c);
    if (filter === 'skills') return c.field_type === 'skill';
    if (filter === 'descriptions') {
      return (
        c.field_type === 'summary' ||
        c.field_type === 'description' ||
        c.field_type === 'experience'
      );
    }
    return true;
  });

  return SECTION_DEFS.map((def) => ({
    key: def.key,
    titleKey: def.titleKey,
    items: filtered.filter((c) => c.field_type === def.fieldType),
  })).filter((sec) => sec.items.length > 0);
}

/** Computes counts for the left filter rail. */
export function computeDiffFilterCounts(changes: ResumeFieldDiff[]) {
  return {
    all: changes.length,
    risk: changes.filter(isHighRiskAdded).length,
    skills: changes.filter((c) => c.field_type === 'skill').length,
    descriptions: changes.filter(
      (c) =>
        c.field_type === 'summary' ||
        c.field_type === 'description' ||
        c.field_type === 'experience'
    ).length,
  };
}
