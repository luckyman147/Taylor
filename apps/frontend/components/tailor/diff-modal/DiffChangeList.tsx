'use client';

import React from 'react';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import type { ResumeFieldDiff } from '@/components/common/resume_previewer_context';
import {
  isHighRiskAdded,
  isRevertibleChange,
  type DiffFilterTab,
  type DiffSectionGroup,
} from '@/lib/utils/diff-preview-helpers';

interface DiffChangeListProps {
  t: (key: string) => string;
  filter: DiffFilterTab;
  highRiskCount: number;
  sections: DiffSectionGroup[];
  expanded: Set<string>;
  warnings?: string[];
  errorMessage?: string;
  onToggleSection: (key: string) => void;
  /** Changes the user refused (keep the original). */
  refused: Set<ResumeFieldDiff>;
  onToggleRefused: (change: ResumeFieldDiff) => void;
  onInspectRisk: () => void;
}

/** Scrollable diff feed displaying immediate Before/After cards and warnings. */
export function DiffChangeList(p: DiffChangeListProps): React.ReactElement {
  const { t } = p;
  return (
    <main className="md:col-span-8 p-6 overflow-y-auto space-y-4 bg-background">
      {p.errorMessage && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-destructive font-medium">
          {p.errorMessage}
        </div>
      )}

      {p.highRiskCount > 0 && p.filter !== 'warnings' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
            <span>
              <strong>{t('tailor.diffModal.warningTitle')}</strong> —{' '}
              {t('tailor.diffModal.warningMessage')}
            </span>
          </div>
          {p.filter !== 'risk' && (
            <button
              type="button"
              onClick={p.onInspectRisk}
              className="text-[11px] font-bold uppercase tracking-wider text-warning hover:underline shrink-0 cursor-pointer"
            >
              Inspect
            </button>
          )}
        </div>
      )}

      {p.sections.map((sec) => {
        const isOpen = p.expanded.has(sec.key);
        return (
          <div
            key={sec.key}
            className="rounded-xl border border-border bg-background overflow-hidden"
          >
            <button
              type="button"
              onClick={() => p.onToggleSection(sec.key)}
              className="w-full flex items-center justify-between px-4 py-3 bg-secondary/35 hover:bg-secondary/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink">
                {isOpen ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
                {t(sec.titleKey)} ({sec.items.length})
              </span>
            </button>
            {isOpen && (
              <div className="p-4 space-y-3 border-t border-border">
                {sec.items.map((item, idx) => (
                  <DiffChangeRow
                    key={`${sec.key}-${idx}`}
                    t={t}
                    change={item}
                    isRefused={p.refused.has(item)}
                    onToggleRefused={() => p.onToggleRefused(item)}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}

      {p.warnings && p.warnings.length > 0 && (p.filter === 'all' || p.filter === 'warnings') && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-warning mb-2">
            Refinement Warnings ({p.warnings.length})
          </div>
          <ul className="space-y-1 text-xs text-amber-900 list-disc pl-4">
            {p.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </main>
  );
}

function DiffChangeRow({
  t,
  change,
  isRefused,
  onToggleRefused,
}: {
  t: (key: string) => string;
  change: ResumeFieldDiff;
  isRefused: boolean;
  onToggleRefused: () => void;
}): React.ReactElement {
  const highRisk = isHighRiskAdded(change);
  const revertible = isRevertibleChange(change);
  const choiceClass = (active: boolean) =>
    `rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
      active
        ? 'border-primary bg-primary text-white'
        : 'border-border bg-background text-ink-soft hover:bg-secondary/60'
    }`;
  return (
    <div
      className={`rounded-xl border p-3.5 text-xs ${
        highRisk ? 'border-red-200 bg-red-50/25' : 'border-border bg-background'
      } ${isRefused ? 'opacity-80' : ''}`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
          {change.field_path}
        </span>
        {highRisk ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase text-destructive">
            <AlertTriangle className="w-3 h-3" />
            High Risk
          </span>
        ) : (
          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">
            {change.change_type}
          </span>
        )}
      </div>
      {change.original_value && (
        <div className="rounded-lg bg-secondary/60 px-3 py-2 text-ink-soft line-through decoration-destructive/60 mb-1.5">
          {change.original_value}
        </div>
      )}
      {change.new_value && (
        <div
          className={`rounded-lg border px-3 py-2 ${
            isRefused
              ? 'bg-secondary/60 border-border text-ink-soft line-through'
              : 'bg-emerald-50/70 border-emerald-200 text-ink font-medium'
          }`}
        >
          {change.new_value}
        </div>
      )}
      {revertible && (
        <div className="mt-2.5 flex items-center gap-2" role="group">
          <button
            type="button"
            aria-pressed={!isRefused}
            onClick={() => isRefused && onToggleRefused()}
            className={choiceClass(!isRefused)}
          >
            {t('tailor.diffModal.useNew')}
          </button>
          <button
            type="button"
            aria-pressed={isRefused}
            onClick={() => !isRefused && onToggleRefused()}
            className={choiceClass(isRefused)}
          >
            {t('tailor.diffModal.keepOriginal')}
          </button>
        </div>
      )}
    </div>
  );
}
