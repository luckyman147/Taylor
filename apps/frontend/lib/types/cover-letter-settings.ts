/**
 * Cover Letter Settings
 *
 * Design settings for a resume's cover letter. They drive both the live preview
 * in the builder and the `/print/cover-letter/[id]` page used for the PDF, so
 * the two stay identical (see `components/cover-letter/cover-letter-sheet.tsx`).
 *
 * Persisted per resume (`PATCH /resumes/{id}/cover-letter-settings`), mirroring
 * how `TemplateSettings` is stored. The backend re-validates the same bounds in
 * `CoverLetterSettings` (apps/backend/app/schemas/models.py) - keep both in sync.
 */

import {
  ACCENT_COLOR_MAP,
  BODY_FONT_MAP,
  HEADER_FONT_MAP,
  type BodyFontFamily,
  type HeaderFontFamily,
  type PageSize,
} from '@/lib/types/template-settings';

export type CoverLetterAccentColor = 'blue' | 'green' | 'orange' | 'red' | 'black';
export type CoverLetterHeaderLayout = 'classic' | 'centered' | 'right' | 'minimal';
export type CoverLetterHeaderRule = 'none' | 'line' | 'accent';
export type CoverLetterDateAlign = 'left' | 'right';
export type CoverLetterSignatureStyle = 'none' | 'line' | 'script';

export interface CoverLetterMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CoverLetterSettings {
  pageSize: PageSize;
  margins: CoverLetterMargins; // mm
  headerFont: HeaderFontFamily;
  bodyFont: BodyFontFamily;
  fontSize: number; // pt
  lineHeight: number; // percent (100-200)
  paragraphSpacing: number; // mm between blocks
  accentColor: CoverLetterAccentColor;
  customAccentColor: string | null; // #rrggbb
  headerLayout: CoverLetterHeaderLayout;
  headerRule: CoverLetterHeaderRule;
  showDate: boolean;
  dateAlign: CoverLetterDateAlign;
  signatureStyle: CoverLetterSignatureStyle;
}

export const COVER_LETTER_LIMITS = {
  margin: { min: 10, max: 40 },
  fontSize: { min: 8, max: 16 },
  lineHeight: { min: 100, max: 200 },
  paragraphSpacing: { min: 0, max: 10 },
} as const;

export const DEFAULT_COVER_LETTER_SETTINGS: CoverLetterSettings = {
  pageSize: 'A4',
  margins: { top: 25, right: 25, bottom: 25, left: 25 },
  headerFont: 'serif',
  bodyFont: 'serif',
  fontSize: 11,
  lineHeight: 160,
  paragraphSpacing: 3,
  accentColor: 'black',
  customAccentColor: null,
  headerLayout: 'classic',
  headerRule: 'line',
  showDate: true,
  dateAlign: 'left',
  signatureStyle: 'none',
};

export const COVER_LETTER_ACCENT_COLORS: CoverLetterAccentColor[] = [
  'black',
  'blue',
  'green',
  'orange',
  'red',
];

const FONT_FAMILIES = ['serif', 'sans-serif', 'mono', 'times-roman'] as const;
const HEADER_LAYOUTS: CoverLetterHeaderLayout[] = ['classic', 'centered', 'right', 'minimal'];
const HEADER_RULES: CoverLetterHeaderRule[] = ['none', 'line', 'accent'];
const DATE_ALIGNS: CoverLetterDateAlign[] = ['left', 'right'];
const SIGNATURE_STYLES: CoverLetterSignatureStyle[] = ['none', 'line', 'script'];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Fill defaults and clamp/validate every field. Safe for untrusted input
 * (persisted JSON, older shapes), so the sheet never renders arbitrary values.
 */
export function normalizeCoverLetterSettings(raw?: unknown): CoverLetterSettings {
  const d = DEFAULT_COVER_LETTER_SETTINGS;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const m = (r.margins && typeof r.margins === 'object' ? r.margins : {}) as Record<
    string,
    unknown
  >;
  const { min, max } = COVER_LETTER_LIMITS.margin;
  return {
    pageSize: pick(r.pageSize, ['A4', 'LETTER'] as const, d.pageSize),
    margins: {
      top: clampNumber(m.top, min, max, d.margins.top),
      right: clampNumber(m.right, min, max, d.margins.right),
      bottom: clampNumber(m.bottom, min, max, d.margins.bottom),
      left: clampNumber(m.left, min, max, d.margins.left),
    },
    headerFont: pick(r.headerFont, FONT_FAMILIES, d.headerFont),
    bodyFont: pick(r.bodyFont, FONT_FAMILIES, d.bodyFont),
    fontSize: clampNumber(
      r.fontSize,
      COVER_LETTER_LIMITS.fontSize.min,
      COVER_LETTER_LIMITS.fontSize.max,
      d.fontSize
    ),
    lineHeight: Math.round(
      clampNumber(
        r.lineHeight,
        COVER_LETTER_LIMITS.lineHeight.min,
        COVER_LETTER_LIMITS.lineHeight.max,
        d.lineHeight
      )
    ),
    paragraphSpacing: clampNumber(
      r.paragraphSpacing,
      COVER_LETTER_LIMITS.paragraphSpacing.min,
      COVER_LETTER_LIMITS.paragraphSpacing.max,
      d.paragraphSpacing
    ),
    accentColor: pick(r.accentColor, COVER_LETTER_ACCENT_COLORS, d.accentColor),
    customAccentColor:
      typeof r.customAccentColor === 'string' && HEX_COLOR.test(r.customAccentColor)
        ? r.customAccentColor
        : null,
    headerLayout: pick(r.headerLayout, HEADER_LAYOUTS, d.headerLayout),
    headerRule: pick(r.headerRule, HEADER_RULES, d.headerRule),
    showDate: typeof r.showDate === 'boolean' ? r.showDate : d.showDate,
    dateAlign: pick(r.dateAlign, DATE_ALIGNS, d.dateAlign),
    signatureStyle: pick(r.signatureStyle, SIGNATURE_STYLES, d.signatureStyle),
  };
}

/** Resolve the accent colour (custom hex wins over the preset). */
export function resolveCoverLetterAccent(settings: CoverLetterSettings): string {
  if (settings.customAccentColor) return settings.customAccentColor;
  if (settings.accentColor === 'black') return '#000000';
  return ACCENT_COLOR_MAP[settings.accentColor].primary;
}

export function coverLetterFontFamily(font: BodyFontFamily | HeaderFontFamily, header = false) {
  return header ? HEADER_FONT_MAP[font] : BODY_FONT_MAP[font];
}
