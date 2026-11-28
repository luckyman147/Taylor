'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  Eye,
  Loader2,
  MoreVertical,
} from 'lucide-react';
import { useTranslations } from '@/lib/i18n';

export type EditorMode = 'content' | 'design' | 'tailor';
export type DocumentTab = 'resume' | 'cover-letter' | 'outreach' | 'interview-prep' | 'jd-match';
export type SaveState = 'unsaved' | 'saving' | 'saved' | 'error';

interface OverflowActions {
  canUndo: boolean;
  canRedo: boolean;
  canReset: boolean;
  canSave: boolean;
  canSaveAsMaster: boolean;
  canRegenerate: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onSave: () => void;
  onSaveAsMaster: () => void;
  onRegenerate: () => void;
}

interface BuilderTopBarProps {
  title: string | null;
  onTitleChange: (title: string) => void;
  saveState: SaveState;
  mode: EditorMode;
  onModeChange: (mode: EditorMode) => void;
  /** Content/Design/Tailor only applies to the resume document. */
  showModeToggle: boolean;
  activeDocument: DocumentTab;
  documents: Array<{ id: DocumentTab; label: string; available: boolean }>;
  onSelectDocument: (id: DocumentTab) => void;
  onGenerateDocument: (id: DocumentTab) => void;
  onBack: () => void;
  onDownload: () => void;
  isDownloading?: boolean;
  /** Documents without a download (interview prep, JD match) hide the button. */
  hideDownload?: boolean;
  overflow: OverflowActions;
  onTogglePreview: () => void;
}

type OpenMenu = 'documents' | 'more' | null;

const MENU_ITEM =
  'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40';

export function BuilderTopBar({
  title,
  onTitleChange,
  saveState,
  mode,
  onModeChange,
  showModeToggle,
  activeDocument,
  documents,
  onSelectDocument,
  onGenerateDocument,
  onBack,
  onDownload,
  isDownloading,
  hideDownload,
  overflow,
  onTogglePreview,
}: BuilderTopBarProps) {
  const { t } = useTranslations();
  const [open, setOpen] = useState<OpenMenu>(null);
  const [draftTitle, setDraftTitle] = useState(title ?? '');
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => setDraftTitle(title ?? ''), [title]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
    };
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const commitTitle = () => {
    const next = draftTitle.trim();
    if (next && next !== title) onTitleChange(next);
    else setDraftTitle(title ?? '');
  };

  const run = (fn: () => void) => () => {
    setOpen(null);
    fn();
  };

  const modes: Array<{ id: EditorMode; label: string }> = [
    { id: 'content', label: t('builder.editorModes.content') },
    { id: 'design', label: t('builder.editorModes.design') },
    { id: 'tailor', label: t('builder.redesign.topbar.modeTailor') },
  ];
  const activeDoc = documents.find((d) => d.id === activeDocument);

  return (
    <header
      ref={rootRef}
      className="no-print relative flex flex-wrap items-center gap-2 border-b border-border bg-white px-4 py-2.5"
    >
      <button
        type="button"
        onClick={onBack}
        aria-label={t('nav.backToDashboard')}
        className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-secondary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      </button>

      {title !== null && (
        <input
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setDraftTitle(title ?? '');
          }}
          aria-label="Resume title"
          className="w-40 min-w-0 truncate rounded-md bg-transparent px-1.5 py-1 font-medium text-ink hover:bg-secondary focus:bg-secondary focus:outline-none md:w-64"
        />
      )}

      <span
        role="status"
        className={`inline-flex items-center gap-1 whitespace-nowrap text-xs ${
          saveState === 'error'
            ? 'text-destructive'
            : saveState === 'unsaved'
              ? 'text-warning'
              : 'text-success'
        }`}
      >
        {saveState === 'saving' && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
        {saveState === 'saved' && <Check className="h-3 w-3" aria-hidden="true" />}
        {(saveState === 'unsaved' || saveState === 'error') && (
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        )}
        {saveState === 'saving' && t('common.saving')}
        {saveState === 'saved' && t('builder.redesign.topbar.saved')}
        {saveState === 'unsaved' && t('builder.unsavedDraft')}
        {saveState === 'error' && t('builder.alerts.saveFailed')}
      </span>

      <span className="flex-1" />

      {showModeToggle && (
        <div
          role="group"
          className="inline-flex rounded-xl border border-border bg-secondary p-0.5"
        >
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              onClick={() => onModeChange(m.id)}
              className={`rounded-lg px-3 py-1 text-sm ${
                mode === m.id ? 'bg-white text-ink shadow-sm ring-1 ring-border' : 'text-ink-soft'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={onTogglePreview}
        aria-label={t('builder.redesign.topbar.preview')}
        className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-secondary md:hidden"
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open === 'documents'}
        aria-label={t('builder.redesign.topbar.documents')}
        onClick={() => setOpen(open === 'documents' ? null : 'documents')}
        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3 py-1.5 text-sm hover:bg-secondary"
      >
        {activeDoc?.label ?? t('builder.redesign.topbar.documents')}
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {!hideDownload && (
        <button
          type="button"
          onClick={onDownload}
          disabled={isDownloading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
        >
          {isDownloading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{t('builder.redesign.topbar.download')}</span>
        </button>
      )}

      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open === 'more'}
        aria-label={t('builder.redesign.topbar.more')}
        onClick={() => setOpen(open === 'more' ? null : 'more')}
        className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-secondary"
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
      </button>

      {open === 'documents' && (
        <div
          role="menu"
          className="absolute right-24 top-12 z-30 min-w-56 rounded-xl border border-border bg-white p-1.5 shadow-sw-lg"
        >
          {documents.map((d) => (
            <button
              key={d.id}
              type="button"
              role="menuitem"
              onClick={run(() => (d.available ? onSelectDocument(d.id) : onGenerateDocument(d.id)))}
              className={MENU_ITEM}
            >
              {d.label}
              {!d.available && (
                <span className="ml-auto rounded-full border border-border px-2 text-[11px] text-primary">
                  {t('builder.redesign.topbar.generate')}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {open === 'more' && (
        <div
          role="menu"
          className="absolute right-3 top-12 z-30 min-w-56 rounded-xl border border-border bg-white p-1.5 shadow-sw-lg"
        >
          <button
            type="button"
            role="menuitem"
            disabled={!overflow.canUndo}
            onClick={run(overflow.onUndo)}
            className={MENU_ITEM}
          >
            {t('builder.actions.undo')}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!overflow.canRedo}
            onClick={run(overflow.onRedo)}
            className={MENU_ITEM}
          >
            {t('builder.actions.redo')}
          </button>
          <hr className="my-1 border-border" />
          <button
            type="button"
            role="menuitem"
            disabled={!overflow.canRegenerate}
            onClick={run(overflow.onRegenerate)}
            className={MENU_ITEM}
          >
            {t('builder.regenerate.buttonLabel')}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!overflow.canSave}
            onClick={run(overflow.onSave)}
            className={MENU_ITEM}
          >
            {t('common.save')}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!overflow.canSaveAsMaster}
            onClick={run(overflow.onSaveAsMaster)}
            className={MENU_ITEM}
          >
            {t('builder.redesign.topbar.saveAsMaster')}
          </button>
          <hr className="my-1 border-border" />
          <button
            type="button"
            role="menuitem"
            disabled={!overflow.canReset}
            onClick={run(overflow.onReset)}
            className={`${MENU_ITEM} text-destructive`}
          >
            {t('common.reset')}
          </button>
        </div>
      )}
    </header>
  );
}
