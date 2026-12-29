import { beforeEach, describe, expect, it, vi } from 'vitest';

const recognize = vi.fn();
const terminate = vi.fn().mockResolvedValue(undefined);
const createWorker = vi.fn();
const preprocessImage = vi.fn();

vi.mock('tesseract.js', () => ({ createWorker: (...args: unknown[]) => createWorker(...args) }));
vi.mock('@/lib/utils/image-preprocess', () => ({
  preprocessImage: (...args: unknown[]) => preprocessImage(...args),
}));

import {
  ImageOcrError,
  cleanOcrText,
  extractTextFromImage,
  getImageFromDataTransfer,
  getOcrLanguages,
  validateImageFile,
} from '@/lib/utils/image-ocr';

const png = (size = 100) => new File([new Uint8Array(size)], 'jd.png', { type: 'image/png' });

beforeEach(() => {
  vi.clearAllMocks();
  createWorker.mockResolvedValue({ recognize, terminate });
  preprocessImage.mockImplementation(async (_f: File, mode: string) => new Blob([mode]));
});

describe('getOcrLanguages', () => {
  it('always includes English and adds the content language', () => {
    expect(getOcrLanguages('en')).toEqual(['eng']);
    expect(getOcrLanguages('fr')).toEqual(['eng', 'fra']);
    expect(getOcrLanguages('pt-BR')).toEqual(['eng', 'por']);
    expect(getOcrLanguages('zh')).toEqual(['eng', 'chi_sim']);
    expect(getOcrLanguages('xx')).toEqual(['eng']);
    expect(getOcrLanguages(null)).toEqual(['eng']);
    expect(getOcrLanguages('fr', 'es', 'fr')).toEqual(['eng', 'fra', 'spa']);
  });
});

describe('validateImageFile', () => {
  it('rejects unsupported types and oversized files', () => {
    const gif = new File(['x'], 'a.gif', { type: 'image/gif' });
    expect(() => validateImageFile(gif)).toThrowError(
      expect.objectContaining({ code: 'unsupportedType' })
    );
    expect(() => validateImageFile(png(11 * 1024 * 1024))).toThrowError(
      expect.objectContaining({ code: 'tooLarge' })
    );
    expect(() => validateImageFile(png())).not.toThrow();
  });
});

describe('cleanOcrText', () => {
  it('drops stray 1-2 letter fragments but keeps short numeric lines', () => {
    expect(cleanOcrText('Dev\nee\noO\n3\nReact')).toBe('Dev\n3\nReact');
  });

  it('normalizes newlines, drops symbol-only lines and collapses blank runs', () => {
    const raw = 'Senior Dev  \r\n\r\n\r\n\r\n|||\n— — —\nRequirements\r- Python';
    expect(cleanOcrText(raw)).toBe('Senior Dev\n\nRequirements\n- Python');
  });
});

describe('extractTextFromImage', () => {
  it('uses self-hosted assets and the requested languages', async () => {
    recognize.mockResolvedValue({ data: { text: 'Hello world job', confidence: 90 } });
    await extractTextFromImage(png(), { langs: ['eng', 'fra'] });
    const [langs, oem, options] = createWorker.mock.calls[0];
    expect(langs).toEqual(['eng', 'fra']);
    expect(oem).toBe(1);
    expect(options).toMatchObject({
      workerPath: '/tesseract/worker.min.js',
      corePath: '/tesseract/core',
      langPath: '/tesseract/lang',
      workerBlobURL: false,
    });
  });

  it('runs a single pass when confidence is good, and terminates the worker', async () => {
    recognize.mockResolvedValue({ data: { text: 'Great text here', confidence: 88 } });
    const onProgress = vi.fn();
    const result = await extractTextFromImage(png(), { onProgress });
    expect(result).toEqual({ text: 'Great text here', confidence: 88 });
    expect(recognize).toHaveBeenCalledTimes(1);
    expect(preprocessImage).toHaveBeenCalledWith(expect.any(File), 'enhance');
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenLastCalledWith(1);
  });

  it('retries binarized on low confidence and keeps the better result', async () => {
    recognize
      .mockResolvedValueOnce({ data: { text: 'g@rb4ge txt', confidence: 35 } })
      .mockResolvedValueOnce({ data: { text: 'clean text', confidence: 72 } });
    const result = await extractTextFromImage(png());
    expect(result).toEqual({ text: 'clean text', confidence: 72 });
    expect(preprocessImage).toHaveBeenNthCalledWith(2, expect.any(File), 'binarize');
  });

  it('keeps the first result when the retry is not better', async () => {
    recognize
      .mockResolvedValueOnce({ data: { text: 'first try', confidence: 50 } })
      .mockResolvedValueOnce({ data: { text: 'second try', confidence: 40 } });
    expect((await extractTextFromImage(png())).text).toBe('first try');
  });

  it('throws noText for blank images and still terminates', async () => {
    recognize.mockResolvedValue({ data: { text: ' \n | \n', confidence: 90 } });
    await expect(extractTextFromImage(png())).rejects.toMatchObject({ code: 'noText' });
    expect(terminate).toHaveBeenCalled();
  });

  it('wraps engine failures and still terminates the worker', async () => {
    recognize.mockRejectedValue(new Error('wasm exploded'));
    const err = await extractTextFromImage(png()).catch((e) => e);
    expect(err).toBeInstanceOf(ImageOcrError);
    expect(err.code).toBe('failed');
    expect(terminate).toHaveBeenCalled();
  });

  it('rejects invalid files before starting a worker', async () => {
    const gif = new File(['x'], 'a.gif', { type: 'image/gif' });
    await expect(extractTextFromImage(gif)).rejects.toMatchObject({ code: 'unsupportedType' });
    expect(createWorker).not.toHaveBeenCalled();
  });

  it('aborts between steps', async () => {
    const controller = new AbortController();
    recognize.mockImplementation(async () => {
      controller.abort();
      return { data: { text: 'late', confidence: 90 } };
    });
    await expect(extractTextFromImage(png(), { signal: controller.signal })).rejects.toMatchObject({
      code: 'aborted',
    });
    expect(terminate).toHaveBeenCalled();
  });
});

describe('getImageFromDataTransfer', () => {
  const dt = (parts: { files?: File[]; items?: unknown[] }) =>
    ({ files: parts.files ?? [], items: parts.items ?? [] }) as unknown as DataTransfer;

  it('prefers an accepted image in files', () => {
    const gif = new File(['x'], 'a.gif', { type: 'image/gif' });
    const file = png();
    expect(getImageFromDataTransfer(dt({ files: [gif, file] }))).toBe(file);
  });

  it('falls back to any image/* file, then to clipboard items', () => {
    const gif = new File(['x'], 'a.gif', { type: 'image/gif' });
    expect(getImageFromDataTransfer(dt({ files: [gif] }))).toBe(gif);

    const fromItem = png();
    const items = [
      { kind: 'string', type: 'text/plain', getAsFile: () => null },
      { kind: 'file', type: 'image/png', getAsFile: () => fromItem },
    ];
    expect(getImageFromDataTransfer(dt({ items }))).toBe(fromItem);
  });

  it('returns null for text-only or empty payloads', () => {
    expect(getImageFromDataTransfer(null)).toBeNull();
    expect(getImageFromDataTransfer(dt({}))).toBeNull();
    const doc = new File(['x'], 'a.pdf', { type: 'application/pdf' });
    expect(getImageFromDataTransfer(dt({ files: [doc] }))).toBeNull();
  });
});
