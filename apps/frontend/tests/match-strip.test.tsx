import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MatchStrip } from '@/components/builder/match-strip';
import type { ResumeData } from '@/components/dashboard/resume-component';

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${Object.values(params).join('/')}` : key,
  }),
}));

const resume = {
  personalInfo: { name: 'Dana', email: 'd@x.io' },
  summary: 'Backend engineer',
  additional: { technicalSkills: ['Python'] },
} as ResumeData;

describe('MatchStrip', () => {
  it('offers missing job keywords as buttons that report the keyword', () => {
    const onAdd = vi.fn();
    render(<MatchStrip resumeData={resume} jobDescription="Kubernetes Python" onAddKeyword={onAdd} />);
    fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.match.addKeyword:kubernetes' }));
    expect(onAdd).toHaveBeenCalledWith('kubernetes');
    expect(screen.queryByRole('button', { name: /addKeyword:python/ })).not.toBeInTheDocument();
  });

  it('shows the no-job prompt and no keyword buttons without a job description', () => {
    render(<MatchStrip resumeData={resume} jobDescription={null} onAddKeyword={vi.fn()} />);
    expect(screen.getByText('builder.redesign.match.noJob')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /addKeyword/ })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('toggles the sub-score details', () => {
    render(<MatchStrip resumeData={resume} jobDescription="Kubernetes" onAddKeyword={vi.fn()} />);
    const toggle = screen.getByRole('button', { name: 'builder.redesign.match.details' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('builder.redesign.match.keywords')).toBeInTheDocument();
  });

  it('says the match is strong when nothing is missing', () => {
    render(<MatchStrip resumeData={resume} jobDescription="Python" onAddKeyword={vi.fn()} />);
    expect(screen.getByText('builder.redesign.match.strong')).toBeInTheDocument();
  });
});
