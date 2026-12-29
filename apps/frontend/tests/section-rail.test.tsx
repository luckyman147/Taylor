import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SectionRail } from '@/components/builder/section-rail';
import type { ResumeData } from '@/components/dashboard/resume-component';

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${Object.values(params).join('/')}` : key,
  }),
}));

const data = {
  personalInfo: { name: 'Dana', email: 'd@x.io' },
  summary: 'Hi',
  workExperience: [{ id: 1, title: 'Staff', description: ['Mentored engineers'] }],
  sectionMeta: [
    {
      id: 'personalInfo',
      key: 'personalInfo',
      displayName: 'Contact',
      sectionType: 'personalInfo',
      isDefault: true,
      isVisible: true,
      order: 0,
    },
    {
      id: 'summary',
      key: 'summary',
      displayName: 'Summary',
      sectionType: 'text',
      isDefault: true,
      isVisible: true,
      order: 1,
    },
    {
      id: 'education',
      key: 'education',
      displayName: 'Education',
      sectionType: 'itemList',
      isDefault: true,
      isVisible: true,
      order: 3,
    },
    {
      id: 'workExperience',
      key: 'workExperience',
      displayName: 'Experience',
      sectionType: 'itemList',
      isDefault: true,
      isVisible: false,
      order: 2,
    },
  ],
} as ResumeData;

const renderRail = (active: string | null = 'summary', onSelect = vi.fn()) =>
  render(
    <SectionRail
      resumeData={data}
      jobDescription={null}
      activeSectionId={active}
      onSelect={onSelect}
      onAddSection={vi.fn()}
    />
  );

describe('SectionRail', () => {
  it('selects a section on click', () => {
    const onSelect = vi.fn();
    renderRail('summary', onSelect);
    fireEvent.click(screen.getByRole('button', { name: /Experience/ }));
    expect(onSelect).toHaveBeenCalledWith('workExperience');
  });

  it('marks only the active section with aria-current', () => {
    renderRail('summary');
    expect(screen.getByRole('button', { name: /Summary/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: /Contact/ })).not.toHaveAttribute('aria-current');
  });

  it('shows a hidden marker for hidden sections and an attention count', () => {
    renderRail();
    const exp = screen.getByRole('button', { name: /Experience/ });
    expect(exp).toHaveAccessibleName(/builder\.redesign\.rail\.hidden/);
    expect(exp).toHaveTextContent('1');
  });

  it('reports progress as completed visible sections out of visible total', () => {
    renderRail();
    expect(screen.getByText('2/3')).toBeInTheDocument();
    expect(screen.getByTitle('builder.redesign.rail.progress:2/3')).toBeInTheDocument();
  });

  it('renders as a navigation landmark', () => {
    renderRail();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
  });
});
