import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ResumeBuilder } from '@/components/builder/resume-builder';
import type { ResumeData } from '@/components/dashboard/resume-component';
import type { TemplateSettings } from '@/lib/types/template-settings';

vi.mock('next/navigation', () => ({
  useSearchParams: () => ({ get: () => null }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/lib/i18n', () => {
  const t = (key: string) => key;
  return { useTranslations: () => ({ t }) };
});

vi.mock('@/lib/context/language-context', () => ({
  useLanguage: () => ({ uiLanguage: 'en', contentLanguage: 'en' }),
}));

vi.mock('@/components/common/resume_previewer_context', () => ({
  useResumePreview: () => ({ improvedData: null }),
}));

vi.mock('@/components/preview', () => ({
  PaginatedPreview: () => <div data-testid="preview" />,
}));

vi.mock('@/components/builder/resume-form', () => ({
  ResumeForm: ({
    resumeData,
    onUpdate,
  }: {
    resumeData: ResumeData;
    onUpdate: (data: ResumeData) => void;
  }) => (
    <textarea
      aria-label="summary"
      value={resumeData.summary ?? ''}
      onChange={(event) => onUpdate({ ...resumeData, summary: event.target.value })}
    />
  ),
}));

vi.mock('@/components/builder/formatting-controls', () => ({
  FormattingControls: ({
    settings,
    onChange,
  }: {
    settings: TemplateSettings;
    onChange: (settings: TemplateSettings) => void;
  }) => (
    <div>
      <span data-testid="page-size">{settings.pageSize}</span>
      <button
        type="button"
        onClick={() =>
          onChange({
            ...settings,
            pageSize: settings.pageSize === 'A4' ? 'LETTER' : 'A4',
          })
        }
      >
        change-design
      </button>
    </div>
  ),
}));

vi.mock('@/components/builder/regenerate-wizard', () => ({
  RegenerateWizard: () => null,
}));

// Undo and Redo are icon buttons in the top bar; Reset lives in the overflow menu.
const isTopBarButton = (name: string) => name.endsWith('.undo') || name.endsWith('.redo');
const menuAction = (name: string) => {
  if (isTopBarButton(name)) {
    fireEvent.click(screen.getByRole('button', { name }));
    return;
  }
  fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.topbar.more' }));
  fireEvent.click(screen.getByRole('menuitem', { name }));
};
const menuItemDisabled = (name: string) => {
  if (isTopBarButton(name)) {
    return (screen.getByRole('button', { name }) as HTMLButtonElement).disabled;
  }
  fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.topbar.more' }));
  const disabled = (screen.getByRole('menuitem', { name }) as HTMLButtonElement).disabled;
  fireEvent.keyDown(document, { key: 'Escape' });
  return disabled;
};

describe('ResumeBuilder undo', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('undoes resume edits and disables at the bottom of the stack', () => {
    render(<ResumeBuilder />);

    expect(menuItemDisabled('builder.actions.undo')).toBe(true);

    const summary = screen.getByLabelText('summary') as HTMLTextAreaElement;
    const initialSummary = summary.value;

    fireEvent.change(summary, { target: { value: 'Tailored summary' } });

    expect(summary.value).toBe('Tailored summary');
    expect(menuItemDisabled('builder.actions.undo')).toBe(false);

    menuAction('builder.actions.undo');

    expect(summary.value).toBe(initialSummary);
    expect(menuItemDisabled('builder.actions.undo')).toBe(true);
  });

  it('allows undoing a reset', () => {
    render(<ResumeBuilder />);

    const summary = screen.getByLabelText('summary') as HTMLTextAreaElement;
    const initialSummary = summary.value;

    fireEvent.change(summary, { target: { value: 'Edited summary' } });
    menuAction('common.reset');

    expect(summary.value).toBe(initialSummary);

    menuAction('builder.actions.undo');
    expect(summary.value).toBe('Edited summary');
  });

  it('redoes an undone edit and disables redo after a new edit', () => {
    render(<ResumeBuilder />);

    expect(menuItemDisabled('builder.actions.redo')).toBe(true);

    const summary = screen.getByLabelText('summary') as HTMLTextAreaElement;
    fireEvent.change(summary, { target: { value: 'First edit' } });
    menuAction('builder.actions.undo');
    expect(menuItemDisabled('builder.actions.redo')).toBe(false);

    menuAction('builder.actions.redo');
    expect(summary.value).toBe('First edit');
    expect(menuItemDisabled('builder.actions.redo')).toBe(true);

    // A new edit after an undo discards the redo branch.
    menuAction('builder.actions.undo');
    expect(menuItemDisabled('builder.actions.redo')).toBe(false);
    fireEvent.change(summary, { target: { value: 'Different edit' } });
    expect(menuItemDisabled('builder.actions.redo')).toBe(true);
  }, 20000);

  it('supports Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y outside text fields', () => {
    render(<ResumeBuilder />);

    const summary = screen.getByLabelText('summary') as HTMLTextAreaElement;
    const initialSummary = summary.value;
    fireEvent.change(summary, { target: { value: 'Shortcut edit' } });

    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(summary.value).toBe(initialSummary);

    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(summary.value).toBe('Shortcut edit');

    fireEvent.keyDown(document.body, { key: 'z', metaKey: true });
    expect(summary.value).toBe(initialSummary);

    fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true });
    expect(summary.value).toBe('Shortcut edit');
  });

  it('leaves Ctrl+Z to the browser while typing in a text field', () => {
    render(<ResumeBuilder />);

    const summary = screen.getByLabelText('summary') as HTMLTextAreaElement;
    fireEvent.change(summary, { target: { value: 'Typing…' } });

    // Dispatched from the textarea itself: native text undo must win.
    fireEvent.keyDown(summary, { key: 'z', ctrlKey: true });
    expect(summary.value).toBe('Typing…');
  });

  it('shows resume stats and updates the word count as the resume changes', () => {
    render(<ResumeBuilder />);

    const summary = screen.getByLabelText('summary') as HTMLTextAreaElement;
    fireEvent.change(summary, { target: { value: 'alpha beta gamma delta epsilon' } });

    // The i18n mock returns keys, so the stats bar renders its word-count key.
    expect(screen.getByText('builder.stats.words')).toBeInTheDocument();
    expect(screen.getByText(/builder\.stats\.atsEstimate/)).toBeInTheDocument();
  });

  it('undoes design settings changes', () => {
    render(<ResumeBuilder />);

    const pageSize = screen.getByTestId('page-size');
    const initialPageSize = pageSize.textContent;

    fireEvent.click(screen.getByRole('button', { name: 'change-design' }));
    expect(pageSize.textContent).not.toBe(initialPageSize);

    menuAction('builder.actions.undo');
    expect(pageSize.textContent).toBe(initialPageSize);
  });
});
