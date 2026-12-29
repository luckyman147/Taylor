'use client';

import { useEffect, useRef, useState } from 'react';
import { formatJobDescription, FormatJobDescriptionError } from '@/lib/api/resume';
import {
  extractTextFromImage,
  getOcrLanguages,
  ImageOcrError,
  LOW_CONFIDENCE_THRESHOLD,
} from '@/lib/utils/image-ocr';
import { getImageFromDataTransfer } from '@/lib/utils/tailor-helpers';

export type TailorImageStatus = 'idle' | 'reading' | 'organizing';

interface UseTailorOcrParams {
  uiLanguage: string;
  contentLanguage: string;
  isLoading: boolean;
  t: (key: string, vars?: Record<string, string | number>) => string;
  onAppendText: (text: string) => void;
  onError: (msg: string | null) => void;
}

/** Handles browser OCR extraction + LLM tidying for job-posting screenshots. */
export function useTailorOcr(params: UseTailorOcrParams) {
  const [imageStatus, setImageStatus] = useState<TailorImageStatus>('idle');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [imageNotice, setImageNotice] = useState<string | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const jobRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      jobRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  const processImageFile = async (file: File) => {
    const job = ++jobRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const isStale = () => job !== jobRef.current;

    params.onError(null);
    setImageNotice(null);
    setOcrProgress(0);
    setImageStatus('reading');
    try {
      const ocr = await extractTextFromImage(file, {
        langs: getOcrLanguages(params.uiLanguage, params.contentLanguage),
        onProgress: (p) => !isStale() && setOcrProgress(p),
        signal: controller.signal,
      });
      if (isStale()) return;
      setImageStatus('organizing');
      let organized = ocr.text;
      let notice: string | null = null;
      try {
        organized = await formatJobDescription(ocr.text);
      } catch (err) {
        if (isStale()) return;
        if (err instanceof FormatJobDescriptionError && err.status === 400) {
          params.onError(params.t('tailor.image.notJobPosting'));
          return;
        }
        notice = params.t('tailor.image.organizeFailed');
      }
      if (isStale()) return;
      if (!notice && ocr.confidence < LOW_CONFIDENCE_THRESHOLD) {
        notice = params.t('tailor.image.lowConfidence');
      }
      params.onAppendText(organized);
      setImageNotice(notice);
    } catch (err) {
      if (isStale()) return;
      if (err instanceof ImageOcrError) {
        if (err.code === 'aborted') return;
        const map: Record<string, string> = {
          unsupportedType: params.t('tailor.image.unsupportedType'),
          tooLarge: params.t('tailor.image.tooLarge'),
          noText: params.t('tailor.image.noText'),
        };
        params.onError(map[err.code] ?? params.t('tailor.image.ocrFailed'));
      } else {
        params.onError(params.t('tailor.image.ocrFailed'));
      }
    } finally {
      if (!isStale()) {
        setImageStatus('idle');
        setOcrProgress(0);
      }
    }
  };

  const pasteRef = useRef<(file: File) => void>(() => {});
  useEffect(() => {
    pasteRef.current = (file) => {
      if (!params.isLoading) void processImageFile(file);
    };
  });

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = getImageFromDataTransfer(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      pasteRef.current(file);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);

  return {
    imageStatus,
    isImageBusy: imageStatus !== 'idle',
    ocrProgress,
    imageNotice,
    isDraggingImage,
    setIsDraggingImage,
    processImageFile,
    handleImageInputChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file && !params.isLoading) void processImageFile(file);
    },
    handleDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (Array.from(e.dataTransfer?.types ?? []).includes('Files')) {
        e.preventDefault();
        setIsDraggingImage(true);
      }
    },
    handleDrop: (e: React.DragEvent<HTMLElement>) => {
      setIsDraggingImage(false);
      const file = getImageFromDataTransfer(e.dataTransfer);
      if (!file) return;
      e.preventDefault();
      if (!params.isLoading) void processImageFile(file);
    },
  };
}
