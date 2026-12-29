/**
 * Browser-side OCR for job-posting screenshots/photos (Tesseract.js).
 *
 * Everything is self-hosted under /tesseract/ (see scripts/copy-tesseract-assets.mjs):
 * no CDN requests, works offline, and the image never leaves the machine. Only the
 * extracted *text* is later sent to the configured LLM to be organized.
 */

import { preprocessImage } from '@/lib/utils/image-preprocess';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
/** Below this mean confidence (0-100) the user is told the image is hard to read. */
export const LOW_CONFIDENCE_THRESHOLD = 60;

const TESSERACT_BASE = '/tesseract';

// Keep in sync with LANGS in scripts/copy-tesseract-assets.mjs.
const OCR_LANGUAGE_CODES: Record<string, string> = {
  en: 'eng',
  fr: 'fra',
  es: 'spa',
  pt: 'por',
  'pt-BR': 'por',
  ja: 'jpn',
  ko: 'kor',
  zh: 'chi_sim',
};

export type ImageOcrErrorCode = 'unsupportedType' | 'tooLarge' | 'noText' | 'failed' | 'aborted';

export class ImageOcrError extends Error {
  constructor(
    public readonly code: ImageOcrErrorCode,
    message?: string
  ) {
    super(message ?? code);
    this.name = 'ImageOcrError';
  }
}

export interface OcrResult {
  text: string;
  /** Mean word confidence, 0-100. */
  confidence: number;
}

export interface OcrOptions {
  /** Tesseract language codes, e.g. ['eng', 'fra']. See `getOcrLanguages`. */
  langs?: string[];
  /** Overall progress 0-1 across both recognition passes. */
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

/** English plus the given app languages (deduplicated, unknown codes ignored). */
export function getOcrLanguages(...languages: Array<string | null | undefined>): string[] {
  const codes = new Set<string>(['eng']);
  for (const language of languages) {
    const code = language ? OCR_LANGUAGE_CODES[language] : undefined;
    if (code) codes.add(code);
  }
  return [...codes];
}

export function validateImageFile(file: File): void {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new ImageOcrError('unsupportedType');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageOcrError('tooLarge');
  }
}

/** Normalize OCR output: newlines, trailing spaces, symbol-only lines, blank runs. */
export function cleanOcrText(text: string): string {
  return (
    text
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/g, ''))
      // Drop symbol-only lines and 1-2 letter stray fragments ("ee", "oO"); keep numbers.
      .filter((line) => {
        const t = line.trim();
        if (t === '') return true;
        if (!/[\p{L}\p{N}]/u.test(t)) return false;
        return !(t.length <= 2 && !/\d/.test(t));
      })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

/**
 * First image in a paste/drop payload. Checks `files` first, then `items` because
 * some sources (screenshot tools, "Copy image" in a browser) only expose the image
 * through `items`.
 */
export function getImageFromDataTransfer(data: DataTransfer | null | undefined): File | null {
  if (!data) return null;
  const isImage = (f: File | null | undefined): f is File => !!f && f.type.startsWith('image/');
  const fromFiles = Array.from(data.files ?? []);
  const preferred =
    fromFiles.find((f) => (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(f.type)) ??
    fromFiles.find(isImage);
  if (preferred) return preferred;
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (isImage(file)) return file;
    }
  }
  return null;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ImageOcrError('aborted');
}

/**
 * Read the text of an image. Pass 1 uses grayscale + contrast; when Tesseract's
 * confidence is low, pass 2 retries with a binarized image and the better result wins.
 */
export async function extractTextFromImage(
  file: File,
  { langs = ['eng'], onProgress, signal }: OcrOptions = {}
): Promise<OcrResult> {
  validateImageFile(file);
  throwIfAborted(signal);

  // Progress window of the pass currently running, as fractions of the whole job.
  let window: [number, number] = [0, 0.7];
  const report = (p: number) => onProgress?.(window[0] + (window[1] - window[0]) * p);

  let worker: Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>> | null = null;
  try {
    const { createWorker } = await import('tesseract.js');
    worker = await createWorker(langs, 1, {
      workerPath: `${TESSERACT_BASE}/worker.min.js`,
      corePath: `${TESSERACT_BASE}/core`,
      langPath: `${TESSERACT_BASE}/lang`,
      workerBlobURL: false,
      gzip: true,
      logger: (m) => {
        if (m.status === 'recognizing text') report(m.progress);
      },
    });
    throwIfAborted(signal);

    const recognize = async (mode: 'enhance' | 'binarize'): Promise<OcrResult> => {
      const image = await preprocessImage(file, mode);
      throwIfAborted(signal);
      const { data } = await worker!.recognize(image);
      throwIfAborted(signal);
      return { text: cleanOcrText(data.text ?? ''), confidence: data.confidence ?? 0 };
    };

    let best = await recognize('enhance');
    if (best.confidence < LOW_CONFIDENCE_THRESHOLD) {
      window = [0.7, 1];
      const second = await recognize('binarize');
      if (second.text && second.confidence > best.confidence) best = second;
    }
    onProgress?.(1);

    if (!best.text) throw new ImageOcrError('noText');
    return best;
  } catch (err) {
    if (err instanceof ImageOcrError) throw err;
    throw new ImageOcrError('failed', err instanceof Error ? err.message : String(err));
  } finally {
    await worker?.terminate().catch(() => {});
  }
}
