import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COVER_LETTER_SETTINGS,
  normalizeCoverLetterSettings,
  resolveCoverLetterAccent,
} from '@/lib/types/cover-letter-settings';

describe('normalizeCoverLetterSettings', () => {
  it('returns defaults for empty / invalid input', () => {
    expect(normalizeCoverLetterSettings(undefined)).toEqual(DEFAULT_COVER_LETTER_SETTINGS);
    expect(normalizeCoverLetterSettings(null)).toEqual(DEFAULT_COVER_LETTER_SETTINGS);
    expect(normalizeCoverLetterSettings('nope')).toEqual(DEFAULT_COVER_LETTER_SETTINGS);
  });

  it('keeps valid values and fills the rest', () => {
    const s = normalizeCoverLetterSettings({
      pageSize: 'LETTER',
      headerLayout: 'centered',
      fontSize: 12,
      margins: { top: 15 },
    });
    expect(s.pageSize).toBe('LETTER');
    expect(s.headerLayout).toBe('centered');
    expect(s.fontSize).toBe(12);
    expect(s.margins).toEqual({ top: 15, right: 25, bottom: 25, left: 25 });
  });

  it('clamps numbers and rejects unknown enums', () => {
    const s = normalizeCoverLetterSettings({
      fontSize: 99,
      lineHeight: 5,
      margins: { left: 1, right: 500 },
      headerFont: 'comic',
      signatureStyle: 'x',
    });
    expect(s.fontSize).toBe(16);
    expect(s.lineHeight).toBe(100);
    expect(s.margins.left).toBe(10);
    expect(s.margins.right).toBe(40);
    expect(s.headerFont).toBe('serif');
    expect(s.signatureStyle).toBe('none');
  });

  it('only accepts #rrggbb custom accent colours', () => {
    expect(normalizeCoverLetterSettings({ customAccentColor: 'red; x:y' }).customAccentColor).toBe(
      null
    );
    const ok = normalizeCoverLetterSettings({ customAccentColor: '#12ab34' });
    expect(ok.customAccentColor).toBe('#12ab34');
    expect(resolveCoverLetterAccent(ok)).toBe('#12ab34');
  });

  it('resolves preset accents', () => {
    expect(resolveCoverLetterAccent(DEFAULT_COVER_LETTER_SETTINGS)).toBe('#000000');
    expect(
      resolveCoverLetterAccent({ ...DEFAULT_COVER_LETTER_SETTINGS, accentColor: 'blue' })
    ).toBe('#1D4ED8');
  });
});
