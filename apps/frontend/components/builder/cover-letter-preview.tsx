'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useTranslations } from '@/lib/i18n';
import { renderMarkdownHtml } from '@/lib/utils/markdown';
import { PAGE_DIMENSIONS, mmToPx } from '@/lib/constants/page-dimensions';
import { CoverLetterSheet } from '@/components/cover-letter/cover-letter-sheet';
import {
  DEFAULT_COVER_LETTER_SETTINGS,
  type CoverLetterSettings,
} from '@/lib/types/cover-letter-settings';

export interface CoverLetterPersonalInfo {
  name?: string;
  title?: string;
  email?: string;
  phone?: string;
  location?: string;
  website?: string;
  linkedin?: string;
  github?: string;
}

export interface CoverLetterPreviewProps {
  /** Cover letter content */
  content: string;
  /** Personal info for header */
  personalInfo: CoverLetterPersonalInfo;
  /** Design settings (the same ones the PDF is rendered with) */
  settings?: CoverLetterSettings;
  /** Additional class names */
  className?: string;
}

/**
 * Live cover letter preview. Renders the exact `CoverLetterSheet` the PDF uses,
 * at true paper size, scaled down to fit the available width.
 */
export function CoverLetterPreview({
  content,
  personalInfo,
  settings = DEFAULT_COVER_LETTER_SETTINGS,
  className,
}: CoverLetterPreviewProps) {
  const { t, locale } = useTranslations();
  // The date is locale/timezone-dependent, so rendering it during SSR would
  // mismatch hydration. Compute it only after the component is mounted.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const dateText = mounted
    ? new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(new Date())
    : '';

  const containerRef = React.useRef<HTMLDivElement>(null);
  const sheetRef = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(1);
  const [sheetHeight, setSheetHeight] = React.useState<number | null>(null);
  const dims = PAGE_DIMENSIONS[settings.pageSize];
  const pageWidthPx = mmToPx(dims.width);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const available = container.clientWidth;
      if (available > 0) setScale(Math.min(1, available / pageWidthPx));
      if (sheetRef.current) setSheetHeight(sheetRef.current.offsetHeight);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    if (sheetRef.current) observer.observe(sheetRef.current);
    return () => observer.disconnect();
  }, [pageWidthPx]);

  const bodyHtml = React.useMemo(() => renderMarkdownHtml(content || ''), [content]);

  return (
    <div
      ref={containerRef}
      data-testid="cover-letter-preview"
      className={cn(
        'overflow-hidden rounded-2xl border border-[#e6e3dc] bg-white shadow-sw-xs',
        className
      )}
    >
      <div
        style={{
          width: '100%',
          height: sheetHeight ? sheetHeight * scale : undefined,
          overflow: 'hidden',
        }}
      >
        <div
          ref={sheetRef}
          style={{
            width: pageWidthPx,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <CoverLetterSheet
            settings={settings}
            personalInfo={personalInfo}
            bodyHtml={bodyHtml}
            dateText={dateText}
            nameFallback={t('coverLetter.preview.defaultName')}
            emptyText={t('coverLetter.preview.emptyTitle')}
          />
        </div>
      </div>
    </div>
  );
}
