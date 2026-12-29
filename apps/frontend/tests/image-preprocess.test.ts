import { describe, expect, it } from 'vitest';
import {
  binarizeGray,
  computeScale,
  enhanceGray,
  invertGray,
  isDarkImage,
  meanLuminance,
  otsuThreshold,
  stretchContrast,
  toGrayscale,
} from '@/lib/utils/image-preprocess';

const gray = (...values: number[]) => Uint8ClampedArray.from(values);

describe('computeScale', () => {
  it('upscales small images (capped at 3x)', () => {
    expect(computeScale(600, 400)).toBeCloseTo(2);
    expect(computeScale(200, 100)).toBe(3);
  });

  it('keeps medium images and shrinks huge ones', () => {
    expect(computeScale(1500, 900)).toBe(1);
    expect(computeScale(6000, 3000)).toBeCloseTo(0.5);
  });

  it('is safe for degenerate sizes', () => {
    expect(computeScale(0, 0)).toBe(1);
  });
});

describe('grayscale and luminance', () => {
  it('converts RGBA to luminance', () => {
    const out = toGrayscale([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]);
    expect(out[0]).toBe(255);
    expect(out[1]).toBe(0);
    expect(out[2]).toBe(76); // 0.299 * 255
  });

  it('detects dark-mode images', () => {
    expect(meanLuminance(gray(0, 0, 255, 0))).toBeCloseTo(0.25);
    expect(isDarkImage(gray(10, 20, 30, 240))).toBe(true);
    expect(isDarkImage(gray(250, 240, 230, 20))).toBe(false);
  });

  it('inverts', () => {
    expect([...invertGray(gray(0, 100, 255))]).toEqual([255, 155, 0]);
  });
});

describe('contrast and thresholding', () => {
  it('stretches a narrow range to the full range', () => {
    const narrow = new Uint8ClampedArray(1000).map((_, i) => 100 + (i % 2 ? 20 : 0));
    const out = stretchContrast(narrow);
    expect(Math.min(...out)).toBe(0);
    expect(Math.max(...out)).toBe(255);
  });

  it('leaves a flat image unchanged', () => {
    expect([...stretchContrast(gray(90, 90, 90))]).toEqual([90, 90, 90]);
  });

  it('finds a threshold between two clusters', () => {
    const data = new Uint8ClampedArray(200).map((_, i) => (i < 100 ? 30 : 220));
    const t = otsuThreshold(data);
    expect(t).toBeGreaterThanOrEqual(30);
    expect(t).toBeLessThan(220);
    expect([...new Set(binarizeGray(data, t))].sort()).toEqual([0, 255]);
  });
});

describe('enhanceGray', () => {
  it('inverts dark images so text ends up dark on a light background', () => {
    // dark background (20) with light "text" (230)
    const dark = new Uint8ClampedArray(100).map((_, i) => (i % 10 === 0 ? 230 : 20));
    const out = enhanceGray(dark, 'enhance');
    const background = out[1];
    const text = out[0];
    expect(background).toBeGreaterThan(text);
  });

  it('binarize mode only emits black and white', () => {
    const noisy = new Uint8ClampedArray(300).map((_, i) => (i * 37) % 256);
    expect([...new Set(enhanceGray(noisy, 'binarize'))].every((v) => v === 0 || v === 255)).toBe(
      true
    );
  });
});
