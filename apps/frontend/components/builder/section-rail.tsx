'use client';

import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ChevronsLeft, ChevronsRight, EyeOff, Plus } from 'lucide-react';
import type { ResumeData, SectionType } from '@/components/dashboard/resume-component';
import { AddSectionDialog } from '@/components/builder/add-section-dialog';
import { getSectionIconElement } from '@/components/builder/section-header';
import { getAllSections } from '@/lib/utils/section-helpers';
import { getSectionStatus, type SectionStatus } from '@/lib/utils/section-status';
import { useTranslations } from '@/lib/i18n';

interface SectionRailProps {
  resumeData: ResumeData;
  jobDescription?: string | null;
  jobKeywords?: readonly string[] | null;
  activeSectionId: string | null;
  onSelect: (sectionId: string) => void;
  onAddSection: (displayName: string, sectionType: SectionType) => void;
}

const EXPANDED_KEY = 'builder-section-rail-expanded';

const DOT: Record<SectionStatus, string> = {
  complete: 'bg-success',
  attention: 'bg-warning',
  empty: 'bg-border',
};

export function SectionRail({
  resumeData,
  jobDescription,
  jobKeywords,
  activeSectionId,
  onSelect,
  onAddSection,
}: SectionRailProps) {
  const { t } = useTranslations();
  const [addOpen, setAddOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  // Remember the choice per browser; storage can be unavailable, so never depend on it.
  useEffect(() => {
    try {
      setExpanded(localStorage.getItem(EXPANDED_KEY) === '1');
    } catch {
      /* ignore */
    }
  }, []);
  const toggleExpanded = () =>
    setExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(EXPANDED_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });

  // Deferred so typing never waits on the status pass.
  const deferredResume = useDeferredValue(resumeData);
  const rows = useMemo(
    () =>
      getAllSections(deferredResume).map((section) => ({
        section,
        ...getSectionStatus(deferredResume, section, jobDescription, jobKeywords),
      })),
    [deferredResume, jobDescription, jobKeywords]
  );
  // Progress counts visible sections only: hidden optional ones are not part of the resume.
  const counted = rows.filter((r) => r.section.isVisible);
  const done = counted.filter((r) => r.status === 'complete').length;

  return (
    <nav
      aria-label={t('builder.redesign.rail.title')}
      className={`no-print flex w-full flex-row items-center gap-1 overflow-x-auto border-border bg-secondary/40 p-2 transition-[width] lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden lg:border-r ${
        expanded ? 'lg:w-52 lg:items-stretch' : 'lg:w-14'
      }`}
    >
      <button
        type="button"
        onClick={toggleExpanded}
        aria-expanded={expanded}
        aria-label={
          expanded ? t('builder.redesign.rail.collapse') : t('builder.redesign.rail.expand')
        }
        title={expanded ? t('builder.redesign.rail.collapse') : t('builder.redesign.rail.expand')}
        className={`hidden h-10 shrink-0 items-center rounded-lg text-ink-soft hover:bg-white/70 lg:flex ${
          expanded ? 'w-full justify-between px-2.5' : 'w-10 justify-center'
        }`}
      >
        {expanded && (
          <span className="text-[11px] font-bold uppercase tracking-wider text-steel-grey">
            {t('builder.redesign.rail.title')}
          </span>
        )}
        {expanded ? (
          <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
        ) : (
          <ChevronsRight className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
      {rows.map(({ section, status, attentionCount }) => {
        const active = section.id === activeSectionId;
        const hint = section.isVisible
          ? section.displayName
          : `${section.displayName} (${t('builder.redesign.rail.hidden')})`;
        return (
          <button
            key={section.id}
            type="button"
            onClick={() => onSelect(section.id)}
            aria-current={active ? 'true' : undefined}
            aria-label={hint}
            title={hint}
            className={`relative flex h-10 shrink-0 items-center rounded-lg transition-colors ${
              expanded
                ? 'w-10 justify-center lg:w-full lg:justify-start lg:gap-2.5 lg:px-2.5'
                : 'w-10 justify-center'
            } ${
              active
                ? 'bg-white text-ink shadow-sm ring-1 ring-border'
                : 'text-ink-soft hover:bg-white/70'
            } ${section.isVisible ? '' : 'opacity-50'}`}
          >
            {getSectionIconElement(section, 'h-4 w-4 shrink-0')}
            {expanded && (
              <span className="hidden min-w-0 truncate text-left text-sm lg:inline">
                {section.displayName}
              </span>
            )}
            <span
              aria-hidden="true"
              className={`absolute right-1 top-1 h-2 w-2 rounded-full ${DOT[status]}`}
            />
            {attentionCount > 0 && (
              <span className="absolute -bottom-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-warning px-1 text-[10px] font-semibold leading-4 text-white">
                {attentionCount}
              </span>
            )}
            {!section.isVisible && (
              <EyeOff
                className="absolute -left-0.5 -top-0.5 h-3 w-3 text-steel-grey"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => setAddOpen(true)}
        aria-label={t('builder.redesign.rail.addSection')}
        title={t('builder.redesign.rail.addSection')}
        className={`flex h-10 shrink-0 items-center rounded-lg text-ink-soft hover:bg-white/70 ${
          expanded
            ? 'w-10 justify-center lg:w-full lg:justify-start lg:gap-2.5 lg:px-2.5'
            : 'w-10 justify-center'
        }`}
      >
        <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
        {expanded && (
          <span className="hidden text-sm lg:inline">{t('builder.redesign.rail.addSection')}</span>
        )}
      </button>
      <AddSectionDialog open={addOpen} onOpenChange={setAddOpen} onAdd={onAddSection} />
      <div
        className="mt-2 hidden w-full flex-col items-center gap-1 text-[10px] text-ink-soft lg:flex"
        title={t('builder.redesign.rail.progress', { done, total: counted.length })}
      >
        <span>
          {done}/{counted.length}
        </span>
        <div className="h-1.5 w-8 overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-success transition-all"
            style={{ width: `${counted.length ? (done / counted.length) * 100 : 0}%` }}
          />
        </div>
      </div>
    </nav>
  );
}
