'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import FileText from 'lucide-react/dist/esm/icons/file-text';

import Resume, { type ResumeData } from '@/components/dashboard/resume-component';
import { fetchResume, type ResumeListItem } from '@/lib/api/resume';
import { useTranslations } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { getPageDimensionsPx } from '@/lib/constants/page-dimensions';
import { normalizeTemplateSettings, type TemplateSettings } from '@/lib/types/template-settings';

interface PreviewCacheEntry {
  updatedAt: string;
  data: ResumeData | null;
  settings: Partial<TemplateSettings> | null;
}

const previewCache = new Map<string, PreviewCacheEntry>();

const STORAGE_PREFIX = 'rm:thumb:';
const MAX_CONCURRENT_FETCHES = 3;

/** Read a cached preview persisted across page loads (best-effort). */
function readStoredPreview(resumeId: string, updatedAt: string): PreviewCacheEntry | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + resumeId);
    if (!raw) return null;
    const entry = JSON.parse(raw) as PreviewCacheEntry;
    return entry.updatedAt === updatedAt && entry.data ? entry : null;
  } catch {
    return null;
  }
}

function writeStoredPreview(resumeId: string, entry: PreviewCacheEntry): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + resumeId, JSON.stringify(entry));
  } catch {
    // Quota exceeded or storage unavailable - the in-memory cache still works.
  }
}

// Small FIFO queue so a dashboard with many cards doesn't fire every request at once
// (which starves the request the user actually needs and slows the first paint).
let activeFetches = 0;
const fetchQueue: Array<() => void> = [];
const inflight = new Map<string, Promise<PreviewCacheEntry>>();

function pumpQueue(): void {
  while (activeFetches < MAX_CONCURRENT_FETCHES && fetchQueue.length > 0) {
    activeFetches += 1;
    fetchQueue.shift()!();
  }
}

function loadPreview(resumeId: string, updatedAt: string): Promise<PreviewCacheEntry> {
  const key = `${resumeId}:${updatedAt}`;
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = new Promise<PreviewCacheEntry>((resolve, reject) => {
    fetchQueue.push(() => {
      fetchResume(resumeId)
        .then((data) => {
          const entry: PreviewCacheEntry = {
            updatedAt,
            data: (data.processed_resume as ResumeData | null) ?? null,
            settings: (data.template_settings as Partial<TemplateSettings> | null) ?? null,
          };
          previewCache.set(resumeId, entry);
          writeStoredPreview(resumeId, entry);
          resolve(entry);
        })
        .catch(reject)
        .finally(() => {
          activeFetches -= 1;
          inflight.delete(key);
          pumpQueue();
        });
    });
    pumpQueue();
  });
  inflight.set(key, promise);
  return promise;
}

interface ResumeThumbnailProps {
  resumeId: string;
  updatedAt?: string;
  processingStatus?: ResumeListItem['processing_status'];
  width?: number;
  className?: string;
}

/**
 * Miniature, non-interactive rendering of a resume's first page.
 *
 * Used on dashboard cards so users can recognize a resume at a glance without
 * opening the detail page. Resume data is fetched lazily and cached per
 * `updated_at`, so returning from the builder refreshes only changed cards.
 */
export function ResumeThumbnail({
  resumeId,
  updatedAt = '',
  processingStatus,
  width = 128,
  className,
}: ResumeThumbnailProps) {
  const { t } = useTranslations();
  const [preview, setPreview] = useState<PreviewCacheEntry | null>(() => {
    const cached = previewCache.get(resumeId);
    return cached && cached.updatedAt === updatedAt ? cached : null;
  });
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const canPreview = !processingStatus || processingStatus === 'ready';

  // Only start loading once the card is (about to be) on screen.
  useEffect(() => {
    const node = containerRef.current;
    if (!node || visible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!canPreview || !visible) return;

    const cached = previewCache.get(resumeId);
    if (cached && cached.updatedAt === updatedAt) {
      setPreview(cached);
      return;
    }

    const stored = readStoredPreview(resumeId, updatedAt);
    if (stored) {
      previewCache.set(resumeId, stored);
      setPreview(stored);
      return;
    }

    let cancelled = false;
    setFailed(false);

    loadPreview(resumeId, updatedAt)
      .then((entry) => {
        if (!cancelled) setPreview(entry);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [resumeId, updatedAt, canPreview, visible]);

  const settings = useMemo(
    () => normalizeTemplateSettings(preview?.settings ?? undefined),
    [preview?.settings]
  );
  const page = useMemo(() => getPageDimensionsPx(settings.pageSize), [settings.pageSize]);

  const additionalSectionLabels = useMemo(
    () => ({
      technicalSkills: t('resume.additionalLabels.technicalSkills'),
      languages: t('resume.additionalLabels.languages'),
      certifications: t('resume.additionalLabels.certifications'),
      awards: t('resume.additionalLabels.awards'),
    }),
    [t]
  );
  const sectionHeadings = useMemo(
    () => ({
      summary: t('resume.sections.summary'),
      experience: t('resume.sections.experience'),
      education: t('resume.sections.education'),
      projects: t('resume.sections.projects'),
      certifications: t('resume.sections.certifications'),
      skills: t('resume.sections.skillsOnly'),
      languages: t('resume.sections.languages'),
      awards: t('resume.sections.awards'),
      links: t('resume.sections.links'),
    }),
    [t]
  );
  const fallbackLabels = useMemo(() => ({ name: t('resume.defaults.name') }), [t]);

  const scale = width / page.width;
  const height = Math.round(page.height * scale);
  const showResume = canPreview && !failed && preview?.data;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={cn(
        'relative shrink-0 overflow-hidden rounded-md border border-ink/15 bg-white',
        'shadow-[0_1px_2px_rgba(15,23,42,0.10)] transition-shadow group-hover:shadow-[0_4px_14px_rgba(15,23,42,0.14)]',
        className
      )}
      style={{ width, height }}
    >
      {showResume ? (
        <div
          style={{
            width: page.width,
            height: page.height,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            pointerEvents: 'none',
          }}
        >
          <Resume
            resumeData={preview.data as ResumeData}
            settings={settings}
            additionalSectionLabels={additionalSectionLabels}
            sectionHeadings={sectionHeadings}
            fallbackLabels={fallbackLabels}
          />
        </div>
      ) : (
        <div
          className={cn(
            'flex h-full w-full flex-col items-center justify-center gap-2 text-steel-grey',
            canPreview && !failed && 'animate-pulse bg-paper-tint'
          )}
        >
          <FileText className="h-5 w-5" />
        </div>
      )}
    </div>
  );
}
