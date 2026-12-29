'use client';

import React, { useState } from 'react';
import { Languages, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { translatePoints } from '@/lib/api/enrichment';
import { useTranslations } from '@/lib/i18n';

const LANGUAGES: { code: string; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'pt', label: 'Português' },
  { code: 'zh', label: '中文' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
];

const CHUNK_SIZE = 40;

interface TranslatePointsButtonProps {
  /** Current description points (HTML strings) of the entry. */
  points: string[];
  /** Called with translated points (same length/order as `points`). */
  onTranslated: (points: string[]) => void;
}

const selectClass =
  'h-7 rounded-md border border-ink bg-white px-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary';

export const TranslatePointsButton: React.FC<TranslatePointsButtonProps> = ({
  points,
  onTranslated,
}) => {
  const { t } = useTranslations();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('en');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasContent = points.some((p) => p && p.replace(/<[^>]*>/g, '').trim());

  const handleTranslate = async () => {
    setLoading(true);
    setError(null);
    try {
      // Backend caps each request at 50 points; translate long lists in chunks.
      const result: string[] = [];
      for (let i = 0; i < points.length; i += CHUNK_SIZE) {
        const part = await translatePoints({
          points: points.slice(i, i + CHUNK_SIZE),
          source_language: source || null,
          target_language: target,
        });
        result.push(...part);
      }
      onTranslated(result);
      setOpen(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : t('builder.genericItemForm.actions.translateError')
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        disabled={!hasContent || loading}
        className="h-6 text-xs text-primary hover:text-blue-800 hover:bg-primary/5"
        aria-expanded={open}
      >
        <Languages className="w-3 h-3 mr-1" /> {t('builder.genericItemForm.actions.translate')}
      </Button>
      {open && (
        <div className="flex flex-wrap items-center justify-end gap-2 rounded-lg border border-[#e6e3dc] bg-paper-tint p-2">
          <label className="flex items-center gap-1 text-xs text-steel-grey">
            {t('builder.genericItemForm.actions.translateFrom')}
            <select
              className={selectClass}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              disabled={loading}
            >
              <option value="">{t('builder.genericItemForm.actions.autoDetect')}</option>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 text-xs text-steel-grey">
            {t('builder.genericItemForm.actions.translateTo')}
            <select
              className={selectClass}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              disabled={loading}
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <Button
            size="sm"
            onClick={handleTranslate}
            disabled={loading || source === target}
            className="h-7 text-xs"
          >
            {loading ? (
              <>
                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                {t('builder.genericItemForm.actions.translating')}
              </>
            ) : (
              t('builder.genericItemForm.actions.translateApply')
            )}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
};
