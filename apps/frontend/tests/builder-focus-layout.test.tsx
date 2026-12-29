import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ResumeBuilder } from '@/components/builder/resume-builder';
import type { ResumeData } from '@/components/dashboard/resume-component';
import type { TemplateSettings } from '@/lib/types/template-settings';

const nav = vi.hoisted(() => ({ tab: null as string | null }));

// Stable identity, like Next's hook: a fresh object per render would re-run the tab effect.
const searchParams = vi.hoisted(() => ({
  get: (k: string): string | null => (k === 'tab' ? nav.tab : null),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => searchParams,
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
  PaginatedPreview: ({
    onSectionClick,
    activeSectionId,
  }: {
    onSectionClick?: (id: string) => void;
    activeSectionId?: string | null;
  }) => (
    <div data-testid="preview" data-active={activeSectionId ?? ''}>
      <button type="button" onClick={() => onSectionClick?.('workExperience')}>
        jump-experience
      </button>
    </div>
  ),
}));

vi.mock('@/components/builder/resume-form', () => ({
  ResumeForm: ({
    resumeData,
    onUpdate,
    activeSectionId,
  }: {
    resumeData: ResumeData;
    onUpdate: (data: ResumeData) => void;
    activeSectionId?: string;
  }) => (
    <div data-testid="form" data-active={activeSectionId ?? ''}>
      <textarea
        aria-label="summary"
        value={resumeData.summary ?? ''}
        onChange={(event) => onUpdate({ ...resumeData, summary: event.target.value })}
      />
    </div>
  ),
}));

vi.mock('@/components/builder/formatting-controls', () => ({
  FormattingControls: ({ settings }: { settings: TemplateSettings }) => (
    <div data-testid="design">{settings.pageSize}</div>
  ),
}));

vi.mock('@/components/builder/regenerate-wizard', () => ({
  RegenerateWizard: () => null,
}));

const isHidden = (el: HTMLElement) => el.closest('.hidden') !== null;

describe('ResumeBuilder focus layout', () => {
  beforeEach(() => {
    localStorage.clear();
    nav.tab = null;
  });

  it('renders the section rail and the job match strip', () => {
    render(<ResumeBuilder />);
    expect(
      screen.getByRole('navigation', { name: 'builder.redesign.rail.title' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'builder.redesign.match.title' })
    ).toBeInTheDocument();
  });

  it('shows one section at a time and follows the rail selection', () => {
    render(<ResumeBuilder />);
    fireEvent.click(screen.getByRole('button', { name: /Experience/ }));
    expect(screen.getByTestId('form')).toHaveAttribute('data-active', 'workExperience');
  });

  it('selects a section when its block is clicked in the preview', () => {
    render(<ResumeBuilder />);
    fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.topbar.modeTailor' }));
    fireEvent.click(screen.getByRole('button', { name: 'jump-experience' }));
    expect(screen.getByTestId('form')).toHaveAttribute('data-active', 'workExperience');
    expect(isHidden(screen.getByTestId('form'))).toBe(false);
    expect(screen.getByTestId('preview')).toHaveAttribute('data-active', 'workExperience');
  });

  it('switches between content, design and tailor modes', () => {
    render(<ResumeBuilder />);
    expect(isHidden(screen.getByTestId('design'))).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'builder.editorModes.design' }));
    expect(isHidden(screen.getByTestId('design'))).toBe(false);
    expect(isHidden(screen.getByTestId('form'))).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.topbar.modeTailor' }));
    expect(screen.getByText('builder.redesign.tailor.title')).toBeInTheDocument();
    expect(isHidden(screen.getByTestId('form'))).toBe(true);
    expect(isHidden(screen.getByTestId('design'))).toBe(true);
  });

  it('drops the old BUILDER heading and edit-mode caption', () => {
    render(<ResumeBuilder />);
    expect(screen.queryByText('nav.builder')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/builder\.editMode|builder\.createAndPreview/)
    ).not.toBeInTheDocument();
  });

  it('keeps cover letter reachable by deep link, without the mode toggle', () => {
    nav.tab = 'cover-letter';
    render(<ResumeBuilder />);
    expect(
      screen.queryByRole('button', { name: 'builder.redesign.topbar.modeTailor' })
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('form')).not.toBeInTheDocument();
  });

  it('lists unavailable documents with a Generate action in the Documents menu', () => {
    render(<ResumeBuilder />);
    fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.topbar.documents' }));
    const letter = screen.getByRole('menuitem', { name: /builder\.previewTabs\.coverLetter/ });
    expect(letter).toHaveTextContent('builder.redesign.topbar.generate');
    fireEvent.click(letter);
    expect(screen.queryByTestId('form')).not.toBeInTheDocument();
  });

  it('shows the empty state for a resume without any content', () => {
    localStorage.setItem(
      'resume_builder_draft',
      JSON.stringify({ personalInfo: {}, workExperience: [], education: [], personalProjects: [] })
    );
    render(<ResumeBuilder />);
    expect(screen.getByText('builder.redesign.editor.emptyTitle')).toBeInTheDocument();
  });
});
