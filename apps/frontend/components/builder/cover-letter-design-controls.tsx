'use client';

import React from 'react';
import { Dropdown, type DropdownOption } from '@/components/ui/dropdown';
import { useTranslations } from '@/lib/i18n';
import { ACCENT_COLOR_MAP, PAGE_SIZE_INFO, type PageSize } from '@/lib/types/template-settings';
import {
  COVER_LETTER_ACCENT_COLORS,
  COVER_LETTER_LIMITS,
  resolveCoverLetterAccent,
  type CoverLetterAccentColor,
  type CoverLetterDateAlign,
  type CoverLetterHeaderLayout,
  type CoverLetterHeaderRule,
  type CoverLetterMargins,
  type CoverLetterSettings,
  type CoverLetterSignatureStyle,
} from '@/lib/types/cover-letter-settings';
import {
  CollapsibleGroup,
  MarginSlider,
  OptionSelect,
  PercentSlider,
  PtStepper,
  SwitchRow,
} from './formatting-controls';

export interface CoverLetterDesignControlsProps {
  settings: CoverLetterSettings;
  onChange: (settings: CoverLetterSettings) => void;
}

const FONTS = ['serif', 'sans-serif', 'mono', 'times-roman'] as const;
const HEADER_LAYOUTS: CoverLetterHeaderLayout[] = ['classic', 'centered', 'right', 'minimal'];
const HEADER_RULES: CoverLetterHeaderRule[] = ['none', 'line', 'accent'];
const DATE_ALIGNS: CoverLetterDateAlign[] = ['left', 'right'];
const SIGNATURES: CoverLetterSignatureStyle[] = ['none', 'line', 'script'];

/**
 * Design section for the cover letter. Reuses the resume Design tab's controls
 * (`formatting-controls.tsx`) so both feel the same; the settings drive the
 * live preview and the exported PDF through the shared `CoverLetterSheet`.
 */
export function CoverLetterDesignControls({ settings, onChange }: CoverLetterDesignControlsProps) {
  const { t } = useTranslations();
  const set = <K extends keyof CoverLetterSettings>(key: K, value: CoverLetterSettings[K]) =>
    onChange({ ...settings, [key]: value });
  const setMargin = (side: keyof CoverLetterMargins, value: number) =>
    onChange({ ...settings, margins: { ...settings.margins, [side]: value } });

  const fontLabel = (font: (typeof FONTS)[number]) => {
    if (font === 'sans-serif') return t('builder.formatting.fontNames.sans');
    if (font === 'serif') return t('builder.formatting.fontNames.serif');
    if (font === 'times-roman') return t('builder.formatting.fontNames.timesRoman');
    return t('builder.formatting.fontNames.mono');
  };
  const fontOptions: DropdownOption[] = FONTS.map((f) => ({ id: f, label: fontLabel(f) }));
  const accentLabel = (c: CoverLetterAccentColor) =>
    c === 'black' ? t('coverLetter.design.accentBlack') : t(`builder.formatting.accentColors.${c}`);
  const accentSwatch = (c: CoverLetterAccentColor) =>
    c === 'black' ? '#000000' : ACCENT_COLOR_MAP[c].primary;
  const { margin } = COVER_LETTER_LIMITS;

  return (
    <div
      data-testid="cover-letter-design-controls"
      className="overflow-hidden rounded-2xl border border-[#e6e3dc] bg-white shadow-sw-xs"
    >
      <div className="space-y-6 p-4 md:p-5">
        <CollapsibleGroup title={t('builder.designGroups.pageSetup')}>
          <div className="flex gap-2">
            {(Object.keys(PAGE_SIZE_INFO) as PageSize[]).map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={settings.pageSize === size}
                onClick={() => set('pageSize', size)}
                className={`flex-1 rounded-xl border px-3 py-2 text-xs transition-all ${
                  settings.pageSize === size
                    ? 'border-primary bg-primary/5 text-primary shadow-sw-xs ring-1 ring-primary'
                    : 'border-[#e6e3dc] bg-white text-ink-soft hover:border-primary hover:bg-paper-tint'
                }`}
                title={PAGE_SIZE_INFO[size].dimensions}
              >
                <div className="font-bold">
                  {size === 'A4' ? 'A4' : t('builder.pageSize.usLetter')}
                </div>
                <div className="text-[9px] opacity-70">{PAGE_SIZE_INFO[size].dimensions}</div>
              </button>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
              <MarginSlider
                key={side}
                label={t(`builder.formatting.margin.${side}`)}
                value={settings.margins[side]}
                min={margin.min}
                max={margin.max}
                onChange={(v) => setMargin(side, v)}
              />
            ))}
          </div>
        </CollapsibleGroup>

        <CollapsibleGroup title={t('builder.designGroups.styling')}>
          <CollapsibleGroup variant="subheading" title={t('builder.formatting.typography')}>
            <div className="space-y-3">
              <Dropdown
                options={fontOptions}
                value={settings.headerFont}
                onChange={(v) => set('headerFont', v as CoverLetterSettings['headerFont'])}
                label={t('builder.formatting.headerFontFamily')}
              />
              <Dropdown
                options={fontOptions}
                value={settings.bodyFont}
                onChange={(v) => set('bodyFont', v as CoverLetterSettings['bodyFont'])}
                label={t('builder.formatting.bodyFontFamily')}
              />
              <PtStepper
                label={t('builder.formatting.fontSize')}
                value={settings.fontSize}
                min={COVER_LETTER_LIMITS.fontSize.min}
                max={COVER_LETTER_LIMITS.fontSize.max}
                step={0.5}
                onChange={(v) => set('fontSize', v)}
              />
            </div>
          </CollapsibleGroup>

          <CollapsibleGroup variant="subheading" title={t('builder.designGroups.heightsPaddings')}>
            <div className="space-y-3">
              <PercentSlider
                label={t('builder.formatting.lineHeight')}
                value={settings.lineHeight}
                onChange={(v) => set('lineHeight', v)}
              />
              <PtStepper
                label={t('coverLetter.design.paragraphSpacing')}
                unit="mm"
                value={settings.paragraphSpacing}
                min={COVER_LETTER_LIMITS.paragraphSpacing.min}
                max={COVER_LETTER_LIMITS.paragraphSpacing.max}
                step={0.5}
                onChange={(v) => set('paragraphSpacing', v)}
              />
            </div>
          </CollapsibleGroup>

          <CollapsibleGroup variant="subheading" title={t('builder.formatting.accentColor')}>
            <div className="flex flex-wrap gap-2">
              {COVER_LETTER_ACCENT_COLORS.map((color) => {
                const active = settings.accentColor === color && !settings.customAccentColor;
                return (
                  <button
                    key={color}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({ ...settings, accentColor: color, customAccentColor: null })
                    }
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-all ${
                      active
                        ? 'border-primary bg-primary/5 shadow-sw-xs ring-1 ring-primary'
                        : 'border-[#e6e3dc] bg-white hover:bg-paper-tint'
                    }`}
                  >
                    <span
                      className="h-4 w-4 rounded-full border border-steel-grey"
                      style={{ backgroundColor: accentSwatch(color) }}
                    />
                    <span>{accentLabel(color)}</span>
                  </button>
                );
              })}
              <label
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-all ${
                  settings.customAccentColor
                    ? 'border-primary bg-primary/5 shadow-sw-xs ring-1 ring-primary'
                    : 'border-[#e6e3dc] bg-white hover:bg-paper-tint'
                }`}
              >
                <input
                  type="color"
                  value={settings.customAccentColor || resolveCoverLetterAccent(settings)}
                  onChange={(e) => set('customAccentColor', e.target.value)}
                  className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span>{t('builder.formatting.accentColors.custom')}</span>
              </label>
            </div>
          </CollapsibleGroup>
        </CollapsibleGroup>

        <CollapsibleGroup title={t('coverLetter.design.layoutGroup')}>
          <div className="space-y-4">
            <OptionSelect
              label={t('coverLetter.design.headerLayout')}
              value={settings.headerLayout}
              options={HEADER_LAYOUTS}
              optionLabel={(o) => t(`coverLetter.design.headerLayouts.${o}`)}
              onChange={(v) => set('headerLayout', v as CoverLetterHeaderLayout)}
            />
            <OptionSelect
              label={t('coverLetter.design.headerRule')}
              value={settings.headerRule}
              options={HEADER_RULES}
              optionLabel={(o) => t(`coverLetter.design.headerRules.${o}`)}
              onChange={(v) => set('headerRule', v as CoverLetterHeaderRule)}
            />
            <SwitchRow
              checked={settings.showDate}
              onChange={() => set('showDate', !settings.showDate)}
              label={t('coverLetter.design.showDate')}
            />
            {settings.showDate && (
              <OptionSelect
                label={t('coverLetter.design.dateAlign')}
                value={settings.dateAlign}
                options={DATE_ALIGNS}
                optionLabel={(o) => t(`coverLetter.design.dateAligns.${o}`)}
                onChange={(v) => set('dateAlign', v as CoverLetterDateAlign)}
              />
            )}
            <div>
              <OptionSelect
                label={t('coverLetter.design.signature')}
                value={settings.signatureStyle}
                options={SIGNATURES}
                optionLabel={(o) => t(`coverLetter.design.signatures.${o}`)}
                onChange={(v) => set('signatureStyle', v as CoverLetterSignatureStyle)}
              />
              <p className="mt-1.5 text-[11px] text-steel-grey">
                {t('coverLetter.design.signatureHint')}
              </p>
            </div>
          </div>
        </CollapsibleGroup>
      </div>
    </div>
  );
}
