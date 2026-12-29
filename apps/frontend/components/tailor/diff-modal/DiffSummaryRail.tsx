'use client';

import React from 'react';
import type { ResumeDiffSummary } from '@/components/common/resume_previewer_context';
import type { DiffFilterTab } from '@/lib/utils/diff-preview-helpers';

interface DiffSummaryRailProps {
  t: (key: string) => string;
  filter: DiffFilterTab;
  onSelectFilter: (tab: DiffFilterTab) => void;
  counts: { all: number; risk: number; skills: number; descriptions: number };
  warningsCount: number;
  summary: ResumeDiffSummary;
}

/** Left filter & compact summary rail for the 2-Pane Diff Review Studio. */
export function DiffSummaryRail({
  t,
  filter,
  onSelectFilter,
  counts,
  warningsCount,
  summary,
}: DiffSummaryRailProps): React.ReactElement {
  const tabs: Array<{ id: DiffFilterTab; label: string; count: number; dot?: string }> = [
    { id: 'all', label: 'All Changes', count: counts.all },
    { id: 'risk', label: 'High Risk Only', count: counts.risk, dot: 'bg-destructive' },
    { id: 'skills', label: 'Skills', count: counts.skills },
    { id: 'descriptions', label: 'Descriptions', count: counts.descriptions },
    ...(warningsCount > 0
      ? [
          {
            id: 'warnings' as DiffFilterTab,
            label: 'Refinement Warnings',
            count: warningsCount,
            dot: 'bg-warning',
          },
        ]
      : []),
  ];

  const stats = [
    {
      label: t('tailor.diffModal.skillsAdded'),
      val: `+${summary.skills_added}`,
      show: summary.skills_added > 0,
      dot: 'bg-success',
      text: 'text-success',
    },
    {
      label: t('tailor.diffModal.skillsRemoved'),
      val: `-${summary.skills_removed}`,
      show: summary.skills_removed > 0,
      dot: 'bg-warning',
      text: 'text-warning',
    },
    {
      label: t('tailor.diffModal.certificationsAdded'),
      val: `+${summary.certifications_added}`,
      show: summary.certifications_added > 0,
      dot: 'bg-primary',
      text: 'text-primary',
    },
    {
      label: t('tailor.diffModal.descriptionsModified'),
      val: `${summary.descriptions_modified}`,
      show: summary.descriptions_modified > 0,
      dot: 'bg-primary',
      text: 'text-primary',
    },
    {
      label: t('tailor.diffModal.highRiskChanges'),
      val: `${summary.high_risk_changes}`,
      show: summary.high_risk_changes > 0,
      dot: 'bg-destructive',
      text: 'text-destructive',
    },
  ].filter((s) => s.show);

  return (
    <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-border bg-secondary/35 p-5 overflow-y-auto flex flex-col gap-5">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-2.5">
          Filter View
        </div>
        <div className="space-y-1.5">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectFilter(tab.id)}
                className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-white'
                    : 'border border-border bg-background text-ink hover:border-primary/50'
                }`}
              >
                <span className="flex items-center gap-2">
                  {tab.dot && !active && <span className={`w-2 h-2 rounded-full ${tab.dot}`} />}
                  {tab.label}
                </span>
                <span className="tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {stats.length > 0 && (
        <div className="rounded-xl border border-border bg-background p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-ink-soft pb-2.5 border-b border-border">
            {t('tailor.diffModal.summary')}
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            {stats.map((s) => (
              <div key={s.label} className="flex items-center justify-between gap-2">
                <dt className="text-ink-soft flex items-center gap-2 truncate">
                  <span className={`w-1.5 h-1.5 shrink-0 ${s.dot}`} />
                  <span className="truncate">{s.label}</span>
                </dt>
                <dd className={`font-bold tabular-nums shrink-0 ${s.text}`}>{s.val}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </aside>
  );
}
