'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { fetchResume, fetchResumeList, type ResumeListItem } from '@/lib/api/resume';
import { listImportable, type ImportItem, type ImportResult } from '@/lib/utils/resume-import';
import { useTranslations } from '@/lib/i18n';

interface ImportFromResumeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentResumeId?: string | null;
  /** Resume to preselect (e.g. the winner of a comparison). */
  initialResumeId?: string | null;
  /** Limits the listed items (e.g. to one builder section). */
  filter?: ((item: ImportItem) => boolean) | null;
  /** Receives the chosen items and returns the merge counts. */
  onImport: (items: ImportItem[]) => Pick<ImportResult, 'added' | 'skipped'>;
}

const label = (r: ResumeListItem): string => r.title || r.filename || r.resume_id;

export function ImportFromResumeDialog({
  open,
  onOpenChange,
  currentResumeId,
  initialResumeId,
  filter,
  onImport,
}: ImportFromResumeDialogProps) {
  const { t } = useTranslations();
  const [resumes, setResumes] = useState<ResumeListItem[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [allItems, setItems] = useState<ImportItem[]>([]);
  const items = useMemo(() => (filter ? allItems.filter(filter) : allItems), [allItems, filter]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState(false);
  const [outcome, setOutcome] = useState<{ added: number; skipped: number } | null>(null);

  // Reset and load the resume list each time the dialog opens (fresh data).
  useEffect(() => {
    if (!open) return;
    setSourceId(initialResumeId ?? null);
    setItems([]);
    setSelected(new Set());
    setError(false);
    setOutcome(null);
    setListLoading(true);
    let cancelled = false;
    fetchResumeList(true)
      .then((list) => {
        if (!cancelled) setResumes(list.filter((r) => r.resume_id !== currentResumeId));
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setListLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, currentResumeId, initialResumeId]);

  useEffect(() => {
    if (!sourceId) return;
    let cancelled = false;
    setItemsLoading(true);
    setError(false);
    fetchResume(sourceId)
      .then((data) => {
        if (cancelled) return;
        const list = data.processed_resume
          ? listImportable(data.processed_resume as ResumeData)
          : [];
        setItems(list);
        setSelected(new Set());
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setItemsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceId]);

  const chosen = useMemo(() => items.filter((i) => selected.has(i.id)), [items, selected]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg space-y-4 p-6">
        <DialogHeader className="pr-6">
          <DialogTitle>{t('builder.redesign.import.title')}</DialogTitle>
          <DialogDescription>{t('builder.redesign.import.body')}</DialogDescription>
        </DialogHeader>

        {outcome ? (
          <div className="space-y-4">
            <p className="text-sm text-ink">
              {t('builder.redesign.import.inserted')
                .replace('{added}', String(outcome.added))
                .replace('{skipped}', String(outcome.skipped))}
            </p>
            <div className="flex justify-end">
              <Button onClick={() => onOpenChange(false)}>
                {t('builder.redesign.import.done')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {listLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : resumes.length === 0 ? (
              <p className="text-sm text-ink-soft">{t('builder.redesign.import.noResumes')}</p>
            ) : (
              <select
                value={sourceId ?? ''}
                onChange={(e) => setSourceId(e.target.value || null)}
                aria-label={t('builder.redesign.import.pick')}
                className="w-full rounded-lg border border-border bg-white px-2 py-1.5 text-sm"
              >
                <option value="">{t('builder.redesign.import.pick')}</option>
                {resumes.map((r) => (
                  <option
                    key={r.resume_id}
                    value={r.resume_id}
                    disabled={r.processing_status !== 'ready'}
                  >
                    {label(r)}
                    {r.is_master ? ' (master)' : ''}
                  </option>
                ))}
              </select>
            )}

            {error && <p className="text-sm text-warning">{t('builder.redesign.import.failed')}</p>}
            {itemsLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {sourceId && !itemsLoading && !error && items.length === 0 && (
              <p className="text-sm text-ink-soft">{t('builder.redesign.import.empty')}</p>
            )}

            {items.length > 0 && (
              <>
                <div className="flex justify-between text-xs">
                  <button
                    type="button"
                    className="text-primary hover:underline"
                    onClick={() =>
                      setSelected(
                        selected.size === items.length ? new Set() : new Set(items.map((i) => i.id))
                      )
                    }
                  >
                    {t('builder.redesign.import.selectAll')}
                  </button>
                  <span className="text-ink-soft">{selected.size}</span>
                </div>
                <ul className="max-h-72 space-y-1.5 overflow-y-auto">
                  {items.map((item) => (
                    <li key={item.id}>
                      <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border p-2 text-sm hover:bg-secondary/50">
                        <input
                          type="checkbox"
                          checked={selected.has(item.id)}
                          onChange={() => toggle(item.id)}
                          className="mt-1"
                        />
                        <span className="min-w-0">
                          <span className="block font-medium text-ink">{item.label}</span>
                          {item.detail && (
                            <span className="block truncate text-xs text-ink-soft">
                              {item.detail}
                            </span>
                          )}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button disabled={chosen.length === 0} onClick={() => setOutcome(onImport(chosen))}>
                {t('builder.redesign.import.insert').replace('{count}', String(chosen.length))}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
