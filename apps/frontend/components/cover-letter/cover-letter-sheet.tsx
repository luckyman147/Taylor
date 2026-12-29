/**
 * CoverLetterSheet
 *
 * The single renderer for a styled cover letter page. Used by BOTH the live
 * preview in the builder and the `/print/cover-letter/[id]` page that headless
 * Chromium turns into a PDF, so what the user sees is what they export.
 *
 * Pure (no hooks, no 'use client'): importable from server and client
 * components. Everything locale/time dependent (date text, fallbacks) is passed
 * in by the caller.
 */

import type { CSSProperties } from 'react';
import { PAGE_DIMENSIONS } from '@/lib/constants/page-dimensions';
import {
  coverLetterFontFamily,
  resolveCoverLetterAccent,
  type CoverLetterSettings,
} from '@/lib/types/cover-letter-settings';

export interface CoverLetterSheetPersonalInfo {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  linkedin?: string;
}

export interface CoverLetterSheetProps {
  settings: CoverLetterSettings;
  personalInfo: CoverLetterSheetPersonalInfo;
  /** Sanitized HTML produced by `renderMarkdownHtml`. */
  bodyHtml: string;
  /** Pre-formatted date; omitted/empty hides the date block. */
  dateText?: string;
  nameFallback: string;
  /** Shown instead of the body when the letter is empty. */
  emptyText?: string;
  /** Extra class on the root. The print page passes `cover-letter-print`, which the PDF renderer selects. */
  className?: string;
}

const SCRIPT_FONT =
  '"Snell Roundhand", "Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive';

/** Scoped CSS for the markdown body so spacing/size follow the settings. */
const BODY_CSS = `
.cl-body > * { margin: 0; }
.cl-body > * + * { margin-top: var(--cl-gap); }
.cl-body h1, .cl-body h2, .cl-body h3, .cl-body h4 { font-weight: 700; line-height: 1.25; color: var(--cl-heading); }
.cl-body h1 { font-size: 1.5em; } .cl-body h2 { font-size: 1.3em; }
.cl-body h3 { font-size: 1.15em; } .cl-body h4 { font-size: 1em; text-transform: uppercase; letter-spacing: .04em; }
.cl-body ul, .cl-body ol { padding-left: 1.4em; }
.cl-body ul { list-style: disc; } .cl-body ol { list-style: decimal; }
.cl-body li + li { margin-top: calc(var(--cl-gap) / 3); }
.cl-body a { color: var(--cl-accent); text-decoration: underline; }
.cl-body blockquote { border-left: 2px solid var(--cl-accent); padding-left: 1em; font-style: italic; }
.cl-body hr { border: 0; border-top: 1px solid #cfcfcf; }
.cl-body code { font-family: ui-monospace, Consolas, monospace; font-size: .9em; }
.cl-body table { width: 100%; border-collapse: collapse; }
.cl-body th, .cl-body td { border: 1px solid #cfcfcf; padding: 2mm; text-align: left; }
`;

export function CoverLetterSheet({
  settings,
  personalInfo,
  bodyHtml,
  dateText,
  nameFallback,
  emptyText,
  className,
}: CoverLetterSheetProps) {
  const dims = PAGE_DIMENSIONS[settings.pageSize];
  const accent = resolveCoverLetterAccent(settings);
  const { margins } = settings;
  const name = personalInfo.name || nameFallback;
  const hasBody = bodyHtml.trim().length > 0;

  const align =
    settings.headerLayout === 'centered'
      ? 'center'
      : settings.headerLayout === 'right'
        ? 'right'
        : 'left';
  const justify = align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start';
  const contacts = [
    personalInfo.email,
    personalInfo.phone,
    personalInfo.location,
    personalInfo.linkedin,
  ].filter((v): v is string => Boolean(v));
  const minimal = settings.headerLayout === 'minimal';

  const rule =
    settings.headerRule === 'none'
      ? 'none'
      : settings.headerRule === 'accent'
        ? `2.5px solid ${accent}`
        : '1px solid #000';

  const rootStyle: CSSProperties & Record<string, string | number> = {
    width: `${dims.width}mm`,
    minHeight: `${dims.height}mm`,
    padding: `${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm`,
    boxSizing: 'border-box',
    fontFamily: coverLetterFontFamily(settings.bodyFont),
    fontSize: `${settings.fontSize}pt`,
    lineHeight: settings.lineHeight / 100,
    color: '#000000',
    backgroundColor: '#ffffff',
    '--cl-gap': `${settings.paragraphSpacing}mm`,
    '--cl-accent': accent,
    '--cl-heading': '#000000',
  };

  return (
    <div className={`bg-white ${className ?? ''}`.trim()} style={rootStyle}>
      <style>{BODY_CSS}</style>

      <header
        data-testid="cover-letter-header"
        data-layout={settings.headerLayout}
        style={{
          marginBottom: '8mm',
          paddingBottom: settings.headerRule === 'none' ? 0 : '4mm',
          borderBottom: rule,
          textAlign: align,
          fontFamily: coverLetterFontFamily(settings.headerFont, true),
        }}
      >
        <h1
          style={{
            fontSize: minimal ? '1.3em' : '1.7em',
            fontWeight: 700,
            margin: 0,
            lineHeight: 1.2,
            letterSpacing: '-0.02em',
            color: accent,
          }}
        >
          {name}
        </h1>
        {contacts.length > 0 && (
          <div
            style={{
              marginTop: '2mm',
              fontSize: '0.82em',
              color: '#555555',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: justify,
              columnGap: minimal ? '2.5mm' : '4mm',
              rowGap: '1mm',
              lineHeight: 1.4,
            }}
          >
            {contacts.map((c, i) => (
              <span key={c}>
                {minimal && i > 0 ? '· ' : ''}
                {c}
              </span>
            ))}
          </div>
        )}
      </header>

      {settings.showDate && dateText ? (
        <div
          data-testid="cover-letter-date"
          style={{
            marginBottom: '8mm',
            fontSize: '0.92em',
            color: '#555555',
            textAlign: settings.dateAlign,
          }}
        >
          {dateText}
        </div>
      ) : null}

      <div style={{ lineHeight: 'inherit' }}>
        {hasBody ? (
          <div className="cl-body" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
        ) : (
          <p style={{ color: '#999999' }}>{emptyText}</p>
        )}
      </div>

      {hasBody && settings.signatureStyle !== 'none' && (
        <div data-testid="cover-letter-signature" style={{ marginTop: '12mm' }}>
          {settings.signatureStyle === 'script' ? (
            <div
              style={{
                fontFamily: SCRIPT_FONT,
                fontSize: '2em',
                lineHeight: 1.2,
                color: accent,
              }}
            >
              {name}
            </div>
          ) : (
            <div style={{ width: '60mm', borderTop: '1px solid #000', paddingTop: '1.5mm' }}>
              {name}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
