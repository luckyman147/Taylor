/**
 * Image preprocessing to improve OCR on screenshots and phone photos.
 *
 * The pixel helpers are pure (they work on plain gray arrays) so they can be unit
 * tested without a canvas; only `preprocessImage` touches the DOM.
 */

export type PreprocessMode = 'enhance' | 'binarize';

const MIN_WIDTH = 1200;
const MAX_SIDE = 3000;
const MAX_UPSCALE = 3;
/** Mean luminance (0-1) below which an image is treated as dark-mode and inverted. */
const DARK_MEAN_THRESHOLD = 0.45;

/** Scale factor so small images are enlarged and huge ones are shrunk. */
export function computeScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1;
  const longest = Math.max(width, height);
  if (longest > MAX_SIDE) return MAX_SIDE / longest;
  if (width < MIN_WIDTH) return Math.min(MAX_UPSCALE, MIN_WIDTH / width);
  return 1;
}

/** RGBA pixel data to one luminance byte per pixel (Rec. 601 weights). */
export function toGrayscale(rgba: ArrayLike<number>): Uint8ClampedArray {
  const gray = new Uint8ClampedArray(Math.floor(rgba.length / 4));
  for (let i = 0; i < gray.length; i++) {
    const o = i * 4;
    gray[i] = Math.round(0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]);
  }
  return gray;
}

/** Mean luminance in the 0-1 range. */
export function meanLuminance(gray: ArrayLike<number>): number {
  if (gray.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i];
  return sum / gray.length / 255;
}

export function isDarkImage(gray: ArrayLike<number>): boolean {
  return meanLuminance(gray) < DARK_MEAN_THRESHOLD;
}

export function invertGray(gray: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = 255 - gray[i];
  return out;
}

/** Linear contrast stretch between the 1st and 99th percentile. */
export function stretchContrast(gray: Uint8ClampedArray): Uint8ClampedArray {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const clip = gray.length * 0.01;
  let low = 0;
  let high = 255;
  for (let acc = 0; low < 255; low++) {
    acc += hist[low];
    if (acc > clip) break;
  }
  for (let acc = 0; high > 0; high--) {
    acc += hist[high];
    if (acc > clip) break;
  }
  const out = new Uint8ClampedArray(gray.length);
  if (high <= low) {
    out.set(gray);
    return out;
  }
  const range = high - low;
  for (let i = 0; i < gray.length; i++) {
    out[i] = Math.round(((gray[i] - low) / range) * 255);
  }
  return out;
}

/** Otsu's method: threshold that best separates dark text from light background. */
export function otsuThreshold(gray: ArrayLike<number>): number {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];

  let sumBack = 0;
  let weightBack = 0;
  let best = 0;
  let bestVariance = -1;
  for (let t = 0; t < 256; t++) {
    weightBack += hist[t];
    if (weightBack === 0) continue;
    const weightFront = total - weightBack;
    if (weightFront === 0) break;
    sumBack += t * hist[t];
    const meanBack = sumBack / weightBack;
    const meanFront = (sumAll - sumBack) / weightFront;
    const variance = weightBack * weightFront * (meanBack - meanFront) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      best = t;
    }
  }
  return best;
}

export function binarizeGray(gray: Uint8ClampedArray, threshold: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = gray[i] > threshold ? 255 : 0;
  return out;
}

/**
 * Full pixel pipeline on gray data: invert dark-mode images, stretch contrast,
 * and optionally binarize.
 */
export function enhanceGray(gray: Uint8ClampedArray, mode: PreprocessMode): Uint8ClampedArray {
  let out = isDarkImage(gray) ? invertGray(gray) : gray;
  out = stretchContrast(out);
  if (mode === 'binarize') out = binarizeGray(out, otsuThreshold(out));
  return out;
}

function grayToRgba(gray: Uint8ClampedArray): Uint8ClampedArray<ArrayBuffer> {
  const rgba = new Uint8ClampedArray(gray.length * 4);
  for (let i = 0; i < gray.length; i++) {
    const o = i * 4;
    rgba[o] = rgba[o + 1] = rgba[o + 2] = gray[i];
    rgba[o + 3] = 255;
  }
  return rgba;
}

/** Decode, rescale, enhance and re-encode an image file as a PNG blob for OCR. */
export async function preprocessImage(file: Blob, mode: PreprocessMode): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = computeScale(bitmap.width, bitmap.height);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    // White background so transparent PNG screenshots don't turn black.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    const source = ctx.getImageData(0, 0, width, height);
    const enhanced = enhanceGray(toGrayscale(source.data), mode);
    ctx.putImageData(new ImageData(grayToRgba(enhanced), width, height), 0, 0);

    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed'))),
        'image/png'
      )
    );
  } finally {
    bitmap.close();
  }
}
