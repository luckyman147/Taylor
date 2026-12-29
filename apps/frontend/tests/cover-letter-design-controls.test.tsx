import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CoverLetterDesignControls } from '@/components/builder/cover-letter-design-controls';
import { DEFAULT_COVER_LETTER_SETTINGS } from '@/lib/types/cover-letter-settings';

vi.mock('@/lib/i18n', () => ({ useTranslations: () => ({ t: (key: string) => key }) }));

describe('CoverLetterDesignControls', () => {
  it('changes page size', () => {
    const onChange = vi.fn();
    render(
      <CoverLetterDesignControls settings={DEFAULT_COVER_LETTER_SETTINGS} onChange={onChange} />
    );
    fireEvent.click(screen.getByRole('button', { name: /builder.pageSize.usLetter/ }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_COVER_LETTER_SETTINGS, pageSize: 'LETTER' });
  });

  it('changes header layout, date alignment and signature', () => {
    const onChange = vi.fn();
    render(
      <CoverLetterDesignControls settings={DEFAULT_COVER_LETTER_SETTINGS} onChange={onChange} />
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'coverLetter.design.headerLayouts.centered' })
    );
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_COVER_LETTER_SETTINGS,
      headerLayout: 'centered',
    });
    fireEvent.click(screen.getByRole('button', { name: 'coverLetter.design.dateAligns.right' }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_COVER_LETTER_SETTINGS,
      dateAlign: 'right',
    });
    fireEvent.click(screen.getByRole('button', { name: 'coverLetter.design.signatures.script' }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_COVER_LETTER_SETTINGS,
      signatureStyle: 'script',
    });
  });

  it('hides date alignment when the date is off', () => {
    render(
      <CoverLetterDesignControls
        settings={{ ...DEFAULT_COVER_LETTER_SETTINGS, showDate: false }}
        onChange={vi.fn()}
      />
    );
    expect(screen.queryByText('coverLetter.design.dateAlign')).toBeNull();
  });

  it('picks an accent colour and clears the custom one', () => {
    const onChange = vi.fn();
    render(
      <CoverLetterDesignControls
        settings={{ ...DEFAULT_COVER_LETTER_SETTINGS, customAccentColor: '#123456' }}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'builder.formatting.accentColors.green' }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_COVER_LETTER_SETTINGS,
      accentColor: 'green',
      customAccentColor: null,
    });
  });
});
