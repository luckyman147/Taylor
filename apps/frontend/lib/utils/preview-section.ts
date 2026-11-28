import type {
  AdditionalSectionLabels,
  ResumeSectionHeadings,
  SectionMeta,
} from '@/components/dashboard/resume-component';

/** Heading text (lowercased) to section id, for locating a clicked preview block. */
export type HeadingMap = Map<string, string>;

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

const HEADING_TO_SECTION: Array<[keyof ResumeSectionHeadings, string]> = [
  ['summary', 'summary'],
  ['experience', 'workExperience'],
  ['education', 'education'],
  ['projects', 'personalProjects'],
  ['certifications', 'certifications'],
  ['skills', 'skills'],
  ['languages', 'languages'],
  ['awards', 'awards'],
];

const LABEL_TO_SECTION: Array<[keyof AdditionalSectionLabels, string]> = [
  ['technicalSkills', 'skills'],
  ['languages', 'languages'],
  ['certifications', 'certifications'],
  ['awards', 'awards'],
];

/**
 * Templates title each block with the localized heading, or the section's display
 * name. Display names win on conflict so renamed sections still resolve.
 */
export function buildHeadingMap(
  sections: SectionMeta[],
  headings: Partial<ResumeSectionHeadings>,
  additionalLabels: Partial<AdditionalSectionLabels> = {}
): HeadingMap {
  const map: HeadingMap = new Map();
  for (const [key, id] of HEADING_TO_SECTION) {
    const text = headings[key];
    if (text) map.set(norm(text), id);
  }
  for (const [key, id] of LABEL_TO_SECTION) {
    const text = additionalLabels[key];
    if (text && !map.has(norm(text))) map.set(norm(text), id);
  }
  for (const section of sections) {
    if (section.displayName) map.set(norm(section.displayName), section.id);
  }
  return map;
}

// CSS-module class names are hashed (`_resume-section_ab12`); match the base name only.
const BLOCK = /(^|[\s_])resume-section(_|\s|$)/;
const HEADER = /(^|[\s_])resume-header(_|\s|$)/;
// Templates name the title class differently (resume-section-title, sectionTitle, ...),
// but every one renders it as a heading directly inside the block.
const TITLE = ':scope > h2, :scope > h3';

/** Section id for an element inside a rendered resume, or null. */
export function resolveSectionId(target: Element, headingMap: HeadingMap): string | null {
  for (let el: Element | null = target; el; el = el.parentElement) {
    const cls = typeof el.className === 'string' ? el.className : '';
    if (el.tagName === 'HEADER' || HEADER.test(cls)) return 'personalInfo';
    if (BLOCK.test(cls)) {
      const title = el.querySelector(TITLE);
      const id = title ? headingMap.get(norm(title.textContent ?? '')) : undefined;
      if (id) return id;
    }
  }
  return null;
}

/** Every rendered section block under `root`, with the section id it resolves to. */
export function findSectionBlocks(
  root: Element,
  headingMap: HeadingMap
): Array<{ el: Element; sectionId: string }> {
  const out: Array<{ el: Element; sectionId: string }> = [];
  root.querySelectorAll('*').forEach((el) => {
    const cls = typeof el.className === 'string' ? el.className : '';
    if (el.tagName === 'HEADER' || HEADER.test(cls)) {
      out.push({ el, sectionId: 'personalInfo' });
    } else if (BLOCK.test(cls)) {
      const title = el.querySelector(TITLE);
      const id = title ? headingMap.get(norm(title.textContent ?? '')) : undefined;
      if (id) out.push({ el, sectionId: id });
    }
  });
  return out;
}
