'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import Resume, { type ResumeData } from '@/components/dashboard/resume-component';
import { fetchResume } from '@/lib/api/resume';
import { normalizeTemplateSettings, type TemplateSettings } from '@/lib/types/template-settings';
import { changedSections } from '@/lib/utils/resume-diff';
import { useTranslations } from '@/lib/i18n';

interface SideBySideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The resume open in the builder (shown on the right, with unsaved edits). */
  current: { title: string; data: ResumeData; settings?: Partial<TemplateSettings> };
  /** The resume to compare against (shown on the left). */
  otherResumeId: string | null;
  otherTitle?: string;
}

const SECTION_LABEL_KEYS: Record<string, string> = {
  summary: 'resume.sections.summary',
  workExperience: 'resume.sections.experience',
  education: 'resume.sections.education',
  personalProjects: 'resume.sections.projects',
  skills: 'resume.sections.skills',
  certifications: 'resume.sections.certifications',
  languages: 'resume.sections.languages',
  awards: 'resume.sections.awards',
  customSections: 'builder.redesign.sideBySide.custom',
};

function Column({
  title,
  data,
  settings,
}: {
  title: string;
  data: ResumeData;
  settings?: Partial<TemplateSettings>;
}) {
  const normalized = useMemo(() => normalizeTemplateSettings(settings), [settings]);
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-xl border border-border bg-secondary/40">
      <h3 className="truncate border-b border-border px-3 py-2 text-sm font-semibold text-ink">
        {title}
      </h3>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {/* zoom shrinks the page-sized resume to fit half the dialog */}
        <div className="bg-white shadow-sw-sm" style={{ zoom: 0.55 }}>
          <Resume resumeData={data} template={normalized.template} settings={normalized} />
        </div>
      </div>
    </section>
  );
}

export function SideBySideDialog({
  open,
  onOpenChange,
  current,
  otherResumeId,
  otherTitle,
}: SideBySideDialogProps) {
  const { t } = useTranslations();
  const [other, setOther] = useState<{
    data: ResumeData;
    settings?: Partial<TemplateSettings>;
  } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open || !otherResumeId) return;
    let cancelled = false;
    setOther(null);
    setError(false);
    fetchResume(otherResumeId)
      .then((res) => {
        if (cancelled) return;
        if (!res.processed_resume) {
          setError(true);
          return;
        }
        setOther({
          data: res.processed_resume as ResumeData,
          settings: (res.template_settings ?? undefined) as Partial<TemplateSettings> | undefined,
        });
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, otherResumeId]);

  const changed = useMemo(
    () => (other ? changedSections(other.data, current.data) : []),
    [other, current.data]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92vh] max-w-[96vw] flex-col gap-3 p-6">
        <DialogTitle>{t('builder.redesign.sideBySide.title')}</DialogTitle>
        <DialogDescription>
          {other
            ? changed.length === 0
              ? t('builder.redesign.sideBySide.identical')
              : t('builder.redesign.sideBySide.differences').replace(
                  '{sections}',
                  changed.map((k) => t(SECTION_LABEL_KEYS[k])).join(', ')
                )
            : t('builder.redesign.sideBySide.body')}
        </DialogDescription>

        {error && <p className="text-sm text-warning">{t('builder.redesign.sideBySide.failed')}</p>}
        {!other && !error && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}

        {other && (
          <div className="flex min-h-0 flex-1 gap-3">
            <Column
              title={otherTitle ?? t('builder.redesign.sideBySide.other')}
              data={other.data}
              settings={other.settings}
            />
            <Column
              title={`${current.title} (${t('builder.redesign.sideBySide.current')})`}
              data={current.data}
              settings={current.settings}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
