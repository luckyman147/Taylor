'use client';

import React, { useDeferredValue, useMemo, useState } from 'react';
import { EyeOff, Plus } from 'lucide-react';
import type { ResumeData, SectionType } from '@/components/dashboard/resume-component';
import { AddSectionDialog } from '@/components/builder/add-section-dialog';
import { getSectionIconElement } from '@/components/builder/section-header';
import { getAllSections } from '@/lib/utils/section-helpers';
import { getSectionStatus, type SectionStatus } from '@/lib/utils/section-status';
import { useTranslations } from '@/lib/i18n';

interface SectionRailProps {
  resumeData: ResumeData;
  jobDescription?: string | null;
  activeSectionId: string | null;
  onSelect: (sectionId: string) => void;
  onAddSection: (displayName: string, sectionType: SectionType) => void;
}

const DOT: Record<SectionStatus, string> = {
  complete: 'bg-success',
  attention: 'bg-warning',
  empty: 'bg-border',
};

export function SectionRail({
  resumeData,
  jobDescription,
  activeSectionId,
  onSelect,
  onAddSection,
}: SectionRailProps) {
  const { t } = useTranslations();
  const [addOpen, setAddOpen] = useState(false);

  // Deferred so typing never waits on the status pass.
  const deferredResume = useDeferredValue(resumeData);
  const rows = useMemo(
    () =>
      getAllSections(deferredResume).map((section) => ({
        section,
        ...getSectionStatus(deferredResume, section, jobDescription),
      })),
    [deferredResume, jobDescription]
  );
  // Progress counts visible sections only: hidden optional ones are not part of the resume.
  const counted = rows.filter((r) => r.section.isVisible);
  const done = counted.filter((r) => r.status === 'complete').length;

  return (
    <nav
      aria-label={t('builder.redesign.rail.title')}
      className="no-print flex w-full flex-col gap-1 overflow-y-auto border-border bg-secondary/40 p-2 lg:w-52 lg:border-r lg:p-3"
    >
      <h3 className="hidden px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-steel-grey lg:block">
        {t('builder.redesign.rail.title')}
      </h3>
      {rows.map(({ section, status, attentionCount }) => {
        const active = section.id === activeSectionId;
        return (
          <button
            key={section.id}
            type="button"
            onClick={() => onSelect(section.id)}
            aria-current={active ? 'true' : undefined}
            className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
              active
                ? 'bg-white font-medium text-ink shadow-sm ring-1 ring-border'
                : 'text-ink-soft hover:bg-white/70'
            }`}
          >
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${DOT[status]}`} />
            <span aria-hidden="true" className="hidden text-steel-grey xl:inline">
              {getSectionIconElement(section, 'h-3.5 w-3.5')}
            </span>
            <span className="truncate">{section.displayName}</span>
            {!section.isVisible && (
              <span className="ml-auto flex items-center gap-1 text-[11px] text-steel-grey">
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                {t('builder.redesign.rail.hidden')}
              </span>
            )}
            {section.isVisible && attentionCount > 0 && (
              <span className="ml-auto text-[11px] font-semibold text-warning">
                {attentionCount}
              </span>
            )}
            {!section.isVisible && attentionCount > 0 && (
              <span className="text-[11px] font-semibold text-warning">{attentionCount}</span>
            )}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => setAddOpen(true)}
        className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-ink-soft hover:bg-white/70"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        {t('builder.redesign.rail.addSection')}
      </button>
      <AddSectionDialog open={addOpen} onOpenChange={setAddOpen} onAdd={onAddSection} />
      <div className="mt-3 px-2 text-xs text-ink-soft">
        <span>{t('builder.redesign.rail.progress', { done, total: counted.length })}</span>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-success transition-all"
            style={{ width: `${counted.length ? (done / counted.length) * 100 : 0}%` }}
          />
        </div>
      </div>
    </nav>
  );
}
