import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TailorPanel } from '@/components/builder/tailor-panel';
import type { ResumeData } from '@/components/dashboard/resume-component';

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${Object.values(params).join('/')}` : key,
  }),
}));

const resume = {
  personalInfo: { name: 'Dana', email: 'd@x.io' },
  summary: 'Friendly person',
  workExperience: [{ id: 1, title: 'Staff', description: ['Mentored engineers'] }],
  additional: { technicalSkills: ['Python'] },
} as ResumeData;

const noop = () => {};

describe('TailorPanel', () => {
  it('asks for a job description when there is none', () => {
    render(
      <TailorPanel
        resumeData={resume}
        jobDescription={null}
        onAddKeyword={noop}
        onGoToSection={noop}
      />
    );
    expect(screen.getByText('builder.redesign.tailor.noJob')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('lists fixes and routes their actions', () => {
    const onAdd = vi.fn();
    const onGo = vi.fn();
    render(
      <TailorPanel
        resumeData={resume}
        jobDescription="Kubernetes Python platform"
        onAddKeyword={onAdd}
        onGoToSection={onGo}
      />
    );
    expect(screen.getByText(/builder.redesign.tailor.fixNumbers:1/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /tailor\.goTo:.*Experience/i }));
    expect(onGo).toHaveBeenCalledWith('workExperience');
    fireEvent.click(
      screen.getByRole('button', { name: 'builder.redesign.match.addKeyword:kubernetes' })
    );
    expect(onAdd).toHaveBeenCalledWith('kubernetes');
  });

  it('shows at most three fixes', () => {
    render(
      <TailorPanel
        resumeData={resume}
        jobDescription="Kubernetes Python platform"
        onAddKeyword={noop}
        onGoToSection={noop}
      />
    );
    expect(screen.getAllByRole('listitem').length).toBeLessThanOrEqual(3);
  });

  it('says the match is strong when nothing needs fixing', () => {
    const good = {
      ...resume,
      summary: 'Python platform engineer',
      workExperience: [{ id: 1, title: 'Staff', description: ['Cut p95 by 38%'] }],
    } as ResumeData;
    render(
      <TailorPanel
        resumeData={good}
        jobDescription="Python"
        onAddKeyword={noop}
        onGoToSection={noop}
      />
    );
    expect(screen.getByText('builder.redesign.match.strong')).toBeInTheDocument();
  });
});
