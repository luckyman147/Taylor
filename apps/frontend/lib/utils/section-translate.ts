import type { ResumeData, SectionMeta } from '@/components/dashboard/resume-component';

/**
 * Section-level translation helpers.
 *
 * `extractSectionTexts` flattens every translatable string of a section into a
 * list; `applySectionTexts` writes a same-length translated list back. Names,
 * companies, institutions, URLs, dates and skills are deliberately left out:
 * they are proper nouns / identifiers that must not change.
 */

type Mapper = (s: string) => string;

/** Walk a section's translatable strings in a stable order, optionally replacing each. */
function walk(data: ResumeData, section: SectionMeta, map: Mapper): ResumeData {
  const str = (v: string | undefined): string | undefined => (v === undefined ? v : map(v));
  const arr = (v: string[] | undefined): string[] | undefined => v?.map(map);

  switch (section.key) {
    case 'personalInfo': {
      const p = data.personalInfo;
      if (!p) return data;
      return { ...data, personalInfo: { ...p, title: str(p.title), location: str(p.location) } };
    }
    case 'summary':
      return { ...data, summary: str(data.summary) };
    case 'workExperience':
      return {
        ...data,
        workExperience: data.workExperience?.map((e) => ({
          ...e,
          title: str(e.title),
          location: str(e.location),
          description: arr(e.description),
        })),
      };
    case 'education':
      return {
        ...data,
        education: data.education?.map((e) => ({
          ...e,
          degree: str(e.degree),
          description: str(e.description),
        })),
      };
    case 'personalProjects':
      return {
        ...data,
        personalProjects: data.personalProjects?.map((p) => ({
          ...p,
          role: str(p.role),
          description: arr(p.description),
        })),
      };
    case 'certifications':
      return data.additional
        ? {
            ...data,
            additional: {
              ...data.additional,
              certificationsTraining: arr(data.additional.certificationsTraining),
            },
          }
        : data;
    case 'awards':
      return data.additional
        ? { ...data, additional: { ...data.additional, awards: arr(data.additional.awards) } }
        : data;
    case 'languages':
      return data.additional
        ? { ...data, additional: { ...data.additional, languages: arr(data.additional.languages) } }
        : data;
    default: {
      const custom = data.customSections?.[section.key];
      if (!custom) return data;
      return {
        ...data,
        customSections: {
          ...data.customSections,
          [section.key]: {
            ...custom,
            text: str(custom.text),
            strings: arr(custom.strings),
            items: custom.items?.map((i) => ({
              ...i,
              title: str(i.title),
              subtitle: str(i.subtitle),
              location: str(i.location),
              description: arr(i.description),
            })),
          },
        },
      };
    }
  }
}

export function extractSectionTexts(data: ResumeData, section: SectionMeta): string[] {
  const out: string[] = [];
  walk(data, section, (s) => {
    out.push(s);
    return s;
  });
  return out;
}

export function applySectionTexts(
  data: ResumeData,
  section: SectionMeta,
  texts: string[]
): ResumeData {
  let i = 0;
  const next = walk(data, section, (s) => (i < texts.length ? texts[i++] : (i++, s)));
  return next;
}
