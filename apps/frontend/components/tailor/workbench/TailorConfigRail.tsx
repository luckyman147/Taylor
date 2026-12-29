'use client';

import React from 'react';
import { Dropdown } from '@/components/ui/dropdown';
import type { ResumeListItem } from '@/lib/api/resume';
import type { PromptOption } from '@/lib/api/config';

interface TailorConfigRailProps {
  t: (key: string, vars?: Record<string, string | number>) => string;
  mastersLoading: boolean;
  masterResumes: ResumeListItem[];
  masterResumeId: string | null;
  onSelectMaster: (id: string) => void;
  promptOptions: PromptOption[];
  selectedPromptId: string;
  promptLoading: boolean;
  onSelectPrompt: (id: string) => void;
  isLoading: boolean;
  charCount: number;
  signals: string[];
}

/** Left source & strategy rail: Master Resume dropdown, Intensity dropdown, and JD signals. */
export function TailorConfigRail(props: TailorConfigRailProps): React.ReactElement {
  const { t } = props;
  const fallbackPrompts = ['nudge', 'keywords', 'full'].map((id) => ({
    id,
    label: t(`tailor.promptOptions.${id}.label`),
    description: t(`tailor.promptOptions.${id}.description`),
  }));
  const intensityOptions =
    props.promptOptions.length > 0
      ? props.promptOptions.map((o) => ({
          id: o.id,
          label: t(`tailor.promptOptions.${o.id}.label`),
          description: t(`tailor.promptOptions.${o.id}.description`),
        }))
      : fallbackPrompts;

  return (
    <aside className="lg:col-span-4 flex flex-col gap-4">
      <div className="rounded-xl border border-border bg-background p-5 shadow-sw-xs">
        <div className="flex items-center justify-between pb-3 mb-3.5 border-b border-border">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
            01 · Master Resume
          </span>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase text-success">
            <span className="w-1.5 h-1.5 bg-success inline-block" />
            Ready
          </span>
        </div>
        {!props.mastersLoading && props.masterResumes.length > 0 && (
          <Dropdown
            options={props.masterResumes.map((m) => ({
              id: m.resume_id,
              label: m.title || m.filename || t('dashboard.masterResume'),
              description: m.filename || t('tailor.resumePromptDescription'),
            }))}
            value={props.masterResumeId ?? ''}
            onChange={props.onSelectMaster}
            label={t('tailor.selectResume')}
            description={t('tailor.resumePromptDescription')}
            disabled={props.isLoading}
          />
        )}
      </div>

      <div className="rounded-xl border border-border bg-background p-5 shadow-sw-xs">
        <div className="pb-3 mb-3.5 border-b border-border">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
            02 · Tailoring Intensity
          </span>
        </div>
        <Dropdown
          options={intensityOptions}
          value={props.selectedPromptId}
          onChange={props.onSelectPrompt}
          label={t('tailor.promptLabel')}
          description={t('tailor.promptDescription')}
          disabled={props.isLoading || props.promptLoading}
        />
      </div>

      <div className="rounded-xl border border-border bg-background p-5 shadow-sw-xs">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
            03 · Detected JD Signals
          </span>
          <span className="text-[11px] font-bold text-ink-soft tabular-nums">
            {props.charCount} chars
          </span>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {props.signals.length === 0 ? (
            <span className="text-xs text-ink-soft">
              Paste a job description to detect key technical signals.
            </span>
          ) : (
            props.signals.map((sig) => (
              <span
                key={sig}
                className="px-2.5 py-1 rounded-lg bg-primary/10 text-[11px] font-semibold text-primary"
              >
                {sig}
              </span>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
