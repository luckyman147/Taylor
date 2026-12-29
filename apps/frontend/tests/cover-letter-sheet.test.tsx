import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CoverLetterSheet } from '@/components/cover-letter/cover-letter-sheet';
import {
  DEFAULT_COVER_LETTER_SETTINGS,
  type CoverLetterSettings,
} from '@/lib/types/cover-letter-settings';

const info = { name: 'Jane Doe', email: 'jane@example.com', phone: '123' };

function renderSheet(over: Partial<CoverLetterSettings> = {}, bodyHtml = '<p>Hello</p>') {
  const settings = { ...DEFAULT_COVER_LETTER_SETTINGS, ...over };
  const view = render(
    <CoverLetterSheet
      settings={settings}
      personalInfo={info}
      bodyHtml={bodyHtml}
      dateText="January 1, 2026"
      nameFallback="Your Name"
      emptyText="Nothing yet"
      className="cover-letter-print"
    />
  );
  return view.container.firstElementChild as HTMLElement;
}

describe('CoverLetterSheet', () => {
  it('sizes the page and margins from settings', () => {
    const root = renderSheet({
      pageSize: 'LETTER',
      margins: { top: 10, right: 12, bottom: 14, left: 16 },
    });
    expect(root.style.width).toBe('215.9mm');
    expect(root.style.padding).toBe('10mm 12mm 14mm 16mm');
    expect(root.classList.contains('cover-letter-print')).toBe(true);
  });

  it('applies font size, line height, and font family', () => {
    const root = renderSheet({ fontSize: 13, lineHeight: 180, bodyFont: 'mono' });
    expect(root.style.fontSize).toBe('13pt');
    expect(root.style.lineHeight).toBe('1.8');
    expect(root.style.fontFamily).toContain('mono');
  });

  it('reflects header layout and alignment', () => {
    renderSheet({ headerLayout: 'centered' });
    const header = screen.getByTestId('cover-letter-header');
    expect(header.getAttribute('data-layout')).toBe('centered');
    expect(header.style.textAlign).toBe('center');
  });

  it('supports the accent header rule colour', () => {
    renderSheet({ headerRule: 'accent', accentColor: 'blue' });
    const header = screen.getByTestId('cover-letter-header');
    expect(header.style.borderBottom).toContain('2.5px solid');
    expect(screen.getByRole('heading', { level: 1 }).style.color).toBe('rgb(29, 78, 216)');
  });

  it('can hide the date and align it right', () => {
    const { unmount } = render(
      <CoverLetterSheet
        settings={{ ...DEFAULT_COVER_LETTER_SETTINGS, showDate: false }}
        personalInfo={info}
        bodyHtml="<p>x</p>"
        dateText="D"
        nameFallback="n"
      />
    );
    expect(screen.queryByTestId('cover-letter-date')).toBeNull();
    unmount();
    renderSheet({ dateAlign: 'right' });
    expect(screen.getByTestId('cover-letter-date').style.textAlign).toBe('right');
  });

  it('renders the signature only when enabled and a body exists', () => {
    const { unmount } = render(
      <CoverLetterSheet
        settings={DEFAULT_COVER_LETTER_SETTINGS}
        personalInfo={info}
        bodyHtml="<p>x</p>"
        dateText="D"
        nameFallback="n"
      />
    );
    expect(screen.queryByTestId('cover-letter-signature')).toBeNull();
    unmount();
    renderSheet({ signatureStyle: 'script' });
    expect(screen.getByTestId('cover-letter-signature').textContent).toBe('Jane Doe');
  });

  it('shows the empty text and no signature without a body', () => {
    renderSheet({ signatureStyle: 'line' }, '');
    expect(screen.getByText('Nothing yet')).toBeTruthy();
    expect(screen.queryByTestId('cover-letter-signature')).toBeNull();
  });

  it('falls back to the localized name', () => {
    render(
      <CoverLetterSheet
        settings={DEFAULT_COVER_LETTER_SETTINGS}
        personalInfo={{}}
        bodyHtml="<p>x</p>"
        nameFallback="Your Name"
      />
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your Name');
  });
});
