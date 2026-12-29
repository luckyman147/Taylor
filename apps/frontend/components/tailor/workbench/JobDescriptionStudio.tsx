'use client';

import React, { useRef } from 'react';
import { AlertTriangle, ImageUp, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ACCEPTED_IMAGE_TYPES } from '@/lib/utils/image-ocr';
import type { TailorImageStatus } from '@/hooks/use-tailor-ocr';

interface JobDescriptionStudioProps {
  t: (key: string, vars?: Record<string, string | number>) => string;
  jobDescription: string;
  onChangeJd: (val: string) => void;
  isLoading: boolean;
  statusLoading: boolean;
  mastersLoading: boolean;
  isLlmConfigured: boolean;
  hasMaster: boolean;
  elapsed: number;
  error: string | null;
  ocr: {
    imageStatus: TailorImageStatus;
    isImageBusy: boolean;
    ocrProgress: number;
    imageNotice: string | null;
    isDraggingImage: boolean;
    setIsDraggingImage: (v: boolean) => void;
    handleImageInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    handleDragOver: (e: React.DragEvent<HTMLElement>) => void;
    handleDrop: (e: React.DragEvent<HTMLElement>) => void;
  };
  onGenerate: () => void;
}

/** Right-hand Job Description Studio with OCR upload, alerts, and Generate CTA. */
export function JobDescriptionStudio(props: JobDescriptionStudioProps): React.ReactElement {
  const { t, ocr } = props;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const disabled =
    props.isLoading ||
    ocr.isImageBusy ||
    props.statusLoading ||
    props.mastersLoading ||
    !props.hasMaster ||
    !props.jobDescription.trim() ||
    !props.isLlmConfigured;

  return (
    <section className="lg:col-span-8 rounded-xl border border-border bg-background shadow-sw-card flex flex-col overflow-hidden">
      <div className="px-6 py-4 border-b border-border bg-secondary/35 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-bold uppercase tracking-wider text-ink">
          {t('tailor.pasteJobDescription')}
        </span>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(',')}
            className="hidden"
            data-testid="jd-image-input"
            onChange={ocr.handleImageInputChange}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={props.isLoading || ocr.isImageBusy}
          >
            {ocr.isImageBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ImageUp className="h-3.5 w-3.5" />
            )}
            {t('tailor.image.uploadImage')}
          </Button>
          {props.jobDescription && (
            <button
              type="button"
              onClick={() => props.onChangeJd('')}
              className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-soft hover:text-destructive cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="p-6">
        <div className="relative">
          <Textarea
            placeholder={t('tailor.jobDescriptionPlaceholder')}
            className={`min-h-[420px] w-full resize-y rounded-xl border bg-background p-4 text-sm text-ink placeholder:text-steel-grey focus:border-primary focus:ring-0 ${
              ocr.isDraggingImage ? 'border-primary ring-2 ring-primary/30' : 'border-border'
            }`}
            value={props.jobDescription}
            onChange={(e) => props.onChangeJd(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}
            onDragOver={ocr.handleDragOver}
            onDragLeave={() => ocr.setIsDraggingImage(false)}
            onDrop={ocr.handleDrop}
            readOnly={ocr.isImageBusy}
            disabled={props.isLoading}
          />
          {ocr.isImageBusy && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-white/85 text-sm text-ink">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span>
                {ocr.imageStatus === 'reading'
                  ? t('tailor.image.reading', { progress: Math.round(ocr.ocrProgress * 100) })
                  : t('tailor.image.organizing')}
              </span>
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-steel-grey">{t('tailor.image.hint')}</p>

        {ocr.imageNotice && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#f0dfae] bg-[#fdf8e8] p-3.5 text-sm text-[#7a5b00]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {ocr.imageNotice}
          </div>
        )}
        {props.error && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#eec2c2] bg-[#fdf3f2] p-3.5 text-sm text-red-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            {props.error}
          </div>
        )}
      </div>

      <div className="px-6 py-4 border-t border-border bg-secondary/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
          <span className="text-primary">1. Extract Signals</span>
          <span>-&gt;</span>
          <span>2. Pick Projects</span>
          <span>-&gt;</span>
          <span>3. Review Diff</span>
        </div>
        <Button size="lg" onClick={props.onGenerate} disabled={disabled} className="rounded-xl">
          {props.isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('common.processing')} {props.elapsed > 0 ? `${props.elapsed}s` : ''}
            </>
          ) : !props.isLlmConfigured && !props.statusLoading ? (
            t('tailor.configureApiKeyFirst')
          ) : (
            t('tailor.generateTailored')
          )}
        </Button>
      </div>
    </section>
  );
}
