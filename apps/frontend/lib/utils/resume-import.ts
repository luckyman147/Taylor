import type {
  CustomSection,
  Education,
  Experience,
  Project,
  ResumeData,
  SectionMeta,
} from '@/components/dashboard/resume-component';

type ListField = 'languages' | 'certificationsTraining' | 'awards';

export type ImportItem =
  | { id: string; kind: 'summary'; label: string; detail: string; summary: string }
  | { id: string; kind: 'experience'; label: string; detail: string; entry: Experience }
  | { id: string; kind: 'education'; label: string; detail: string; entry: Education }
  | { id: string; kind: 'project'; label: string; detail: string; entry: Project }
  | {
      id: string;
      kind: 'skills';
      label: string;
      detail: string;
      group: string | null;
      skills: string[];
    }
  | {
      id: string;
      kind: 'list';
      label: string;
      detail: string;
      field: ListField;
      values: string[];
    }
  | {
      id: string;
      kind: 'custom';
      label: string;
      detail: string;
      key: string;
      section: CustomSection;
      meta?: SectionMeta;
    };

export interface ImportResult {
  data: ResumeData;
  added: number;
  skipped: number;
}

const LIST_LABELS: Record<ListField, string> = {
  languages: 'Languages',
  certificationsTraining: 'Certifications',
  awards: 'Awards',
};

const norm = (s: string | undefined): string => (s ?? '').trim().toLowerCase();
const nextId = (items: Array<{ id: number }> | undefined): number =>
  (items ?? []).reduce((max, i) => Math.max(max, i.id ?? 0), 0) + 1;
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];

/** Lists what can be copied from a source resume. */
export function listImportable(source: ResumeData): ImportItem[] {
  const items: ImportItem[] = [];
  if (source.summary?.trim()) {
    items.push({
      id: 'summary',
      kind: 'summary',
      label: 'Summary',
      detail: source.summary.trim().slice(0, 120),
      summary: source.summary.trim(),
    });
  }
  (source.workExperience ?? []).forEach((entry, i) =>
    items.push({
      id: `experience-${i}`,
      kind: 'experience',
      label: [entry.title, entry.company].filter(Boolean).join(' · ') || 'Experience',
      detail: entry.years ?? '',
      entry,
    })
  );
  (source.personalProjects ?? []).forEach((entry, i) =>
    items.push({
      id: `project-${i}`,
      kind: 'project',
      label: entry.name || 'Project',
      detail: entry.role ?? entry.years ?? '',
      entry,
    })
  );
  (source.education ?? []).forEach((entry, i) =>
    items.push({
      id: `education-${i}`,
      kind: 'education',
      label: [entry.degree, entry.institution].filter(Boolean).join(' · ') || 'Education',
      detail: entry.years ?? '',
      entry,
    })
  );
  const additional = source.additional ?? {};
  const groups = (additional.skillGroups ?? []).filter((g) => strings(g.skills).length > 0);
  if (groups.length > 0) {
    groups.forEach((g, i) =>
      items.push({
        id: `skills-${i}`,
        kind: 'skills',
        label: `Skills: ${g.name}`,
        detail: strings(g.skills).join(', '),
        group: g.name,
        skills: strings(g.skills),
      })
    );
  } else if (strings(additional.technicalSkills).length > 0) {
    const skills = strings(additional.technicalSkills);
    items.push({
      id: 'skills-0',
      kind: 'skills',
      label: 'Skills',
      detail: skills.join(', '),
      group: null,
      skills,
    });
  }
  (Object.keys(LIST_LABELS) as ListField[]).forEach((field) => {
    const values = strings(additional[field]);
    if (values.length > 0) {
      items.push({
        id: `list-${field}`,
        kind: 'list',
        label: LIST_LABELS[field],
        detail: values.join(', '),
        field,
        values,
      });
    }
  });
  const meta = source.sectionMeta ?? [];
  Object.entries(source.customSections ?? {}).forEach(([key, section]) =>
    items.push({
      id: `custom-${key}`,
      kind: 'custom',
      label: meta.find((m) => m.key === key)?.displayName ?? key,
      detail: '',
      key,
      section,
      meta: meta.find((m) => m.key === key),
    })
  );
  return items;
}

function addMissing(target: string[], values: string[]): { list: string[]; added: number } {
  const seen = new Set(target.map(norm));
  const list = [...target];
  let added = 0;
  for (const v of values) {
    if (!seen.has(norm(v))) {
      seen.add(norm(v));
      list.push(v);
      added++;
    }
  }
  return { list, added };
}

/** Returns a new resume with the chosen items inserted. Never mutates its inputs. */
export function mergeImport(current: ResumeData, items: ImportItem[]): ImportResult {
  const data: ResumeData = structuredClone(current);
  let added = 0;
  let skipped = 0;

  for (const item of items) {
    switch (item.kind) {
      case 'summary':
        if (norm(data.summary) === norm(item.summary)) skipped++;
        else {
          data.summary = item.summary;
          added++;
        }
        break;
      case 'experience': {
        const list = data.workExperience ?? [];
        const dup = list.some(
          (e) =>
            norm(e.title) === norm(item.entry.title) && norm(e.company) === norm(item.entry.company)
        );
        if (dup) skipped++;
        else {
          data.workExperience = [...list, { ...structuredClone(item.entry), id: nextId(list) }];
          added++;
        }
        break;
      }
      case 'education': {
        const list = data.education ?? [];
        const dup = list.some(
          (e) =>
            norm(e.institution) === norm(item.entry.institution) &&
            norm(e.degree) === norm(item.entry.degree)
        );
        if (dup) skipped++;
        else {
          data.education = [...list, { ...structuredClone(item.entry), id: nextId(list) }];
          added++;
        }
        break;
      }
      case 'project': {
        const list = data.personalProjects ?? [];
        if (list.some((p) => norm(p.name) === norm(item.entry.name))) skipped++;
        else {
          data.personalProjects = [...list, { ...structuredClone(item.entry), id: nextId(list) }];
          added++;
        }
        break;
      }
      case 'skills': {
        const additional = (data.additional ??= {});
        const flat = addMissing(strings(additional.technicalSkills), item.skills);
        if (flat.added === 0) {
          skipped++;
          break;
        }
        additional.technicalSkills = flat.list;
        if (additional.skillGroups && additional.skillGroups.length > 0) {
          const name = item.group ?? 'Other';
          const group = additional.skillGroups.find((g) => norm(g.name) === norm(name));
          if (group) group.skills = addMissing(group.skills, item.skills).list;
          else additional.skillGroups.push({ name, skills: [...item.skills] });
        }
        added++;
        break;
      }
      case 'list': {
        const additional = (data.additional ??= {});
        const res = addMissing(strings(additional[item.field]), item.values);
        if (res.added === 0) skipped++;
        else {
          additional[item.field] = res.list;
          added++;
        }
        break;
      }
      case 'custom': {
        const sections = (data.customSections ??= {});
        if (sections[item.key]) {
          skipped++;
          break;
        }
        sections[item.key] = structuredClone(item.section);
        if (item.meta) {
          const metas = (data.sectionMeta ??= []);
          const order = metas.reduce((max, m) => Math.max(max, m.order ?? 0), 0) + 1;
          metas.push({ ...item.meta, order });
        }
        added++;
        break;
      }
    }
  }
  return { data, added, skipped };
}

/** Which importable items belong to a builder section (null: nothing to import). */
export function sectionImportFilter(
  sectionKey: string,
  isCustom: boolean
): ((item: ImportItem) => boolean) | null {
  if (isCustom) return (i) => i.kind === 'custom' && i.key === sectionKey;
  switch (sectionKey) {
    case 'summary':
      return (i) => i.kind === 'summary';
    case 'workExperience':
      return (i) => i.kind === 'experience';
    case 'education':
      return (i) => i.kind === 'education';
    case 'personalProjects':
      return (i) => i.kind === 'project';
    case 'skills':
      return (i) => i.kind === 'skills';
    case 'certifications':
      return (i) => i.kind === 'list' && i.field === 'certificationsTraining';
    case 'awards':
      return (i) => i.kind === 'list' && i.field === 'awards';
    case 'languages':
      return (i) => i.kind === 'list' && i.field === 'languages';
    default:
      return null;
  }
}
