/**
 * Cover Letter Print Page
 *
 * Renders a cover letter for PDF generation. It loads the persisted
 * `cover_letter_settings` (same record the builder's Design section edits) and
 * renders the shared `CoverLetterSheet`, so the PDF matches the live preview.
 * The `pageSize` query param (from the PDF endpoint) overrides the stored size.
 */

import { API_BASE } from '@/lib/api/client';
import { translate } from '@/lib/i18n/server';
import { resolveLocale } from '@/lib/i18n/locale';
import { renderMarkdownHtml } from '@/lib/utils/markdown';
import { CoverLetterSheet } from '@/components/cover-letter/cover-letter-sheet';
import {
  normalizeCoverLetterSettings,
  type CoverLetterSettings,
} from '@/lib/types/cover-letter-settings';

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{
    pageSize?: string;
    lang?: string;
  }>;
};

interface PersonalInfo {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  linkedin?: string;
}

interface CoverLetterData {
  coverLetter: string;
  personalInfo: PersonalInfo;
  settings: CoverLetterSettings;
}

async function fetchCoverLetterData(resumeId: string): Promise<CoverLetterData> {
  const res = await fetch(`${API_BASE}/resumes?resume_id=${encodeURIComponent(resumeId)}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to load resume (status ${res.status}).`);
  }
  const payload = (await res.json()) as {
    data: {
      cover_letter?: string;
      cover_letter_settings?: unknown;
      processed_resume?: {
        personalInfo?: PersonalInfo;
      };
    };
  };

  return {
    coverLetter: payload.data.cover_letter || '',
    personalInfo: payload.data.processed_resume?.personalInfo || {},
    settings: normalizeCoverLetterSettings(payload.data.cover_letter_settings),
  };
}

export default async function PrintCoverLetterPage({ params, searchParams }: PageProps) {
  const resolvedParams = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;

  const locale = resolveLocale(resolvedSearchParams?.lang);

  const {
    coverLetter,
    personalInfo,
    settings: stored,
  } = await fetchCoverLetterData(resolvedParams.id);
  const requestedSize = resolvedSearchParams?.pageSize;
  const settings: CoverLetterSettings =
    requestedSize === 'A4' || requestedSize === 'LETTER'
      ? { ...stored, pageSize: requestedSize }
      : stored;

  const dateText = new Date().toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <CoverLetterSheet
      className="cover-letter-print"
      settings={settings}
      personalInfo={personalInfo}
      bodyHtml={renderMarkdownHtml(coverLetter)}
      dateText={dateText}
      nameFallback={translate(locale, 'resume.defaults.name')}
      emptyText={translate(locale, 'coverLetter.print.emptyContent')}
    />
  );
}
