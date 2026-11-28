import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PaginatedPreview } from '@/components/preview/paginated-preview';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { DEFAULT_TEMPLATE_SETTINGS } from '@/lib/types/template-settings';

vi.mock('@/lib/i18n', () => ({ useTranslations: () => ({ t: (k: string) => k }) }));
vi.mock('@/components/preview/use-pagination', () => ({
  usePagination: () => ({
    pages: [{ pageNumber: 1, contentOffset: 0, contentEnd: 1000 }],
    totalContentHeight: 1000,
    isCalculating: false,
  }),
}));

const data = {
  personalInfo: { name: 'Saurabh Rai', email: 'a@b.com' },
  workExperience: [
    { id: 1, title: 'DevRel Engineer', company: 'Apideck', description: ['Lead client demos.'] },
  ],
  additional: { technicalSkills: ['Python'] },
} as ResumeData;

// The hidden measurement copy and the visible page both render the resume;
// the visible one is inside the page container, the last match.
const lastByText = (re: RegExp | string) => {
  const all = screen.getAllByText(re);
  return all[all.length - 1];
};

describe('PaginatedPreview section selection', () => {
  it('reports the section of a clicked block', () => {
    const onSectionClick = vi.fn();
    render(
      <PaginatedPreview
        resumeData={data}
        settings={DEFAULT_TEMPLATE_SETTINGS}
        onSectionClick={onSectionClick}
      />
    );
    fireEvent.click(lastByText('Apideck'));
    expect(onSectionClick).toHaveBeenCalledWith('workExperience');
  });

  it('highlights the active section block', () => {
    const { container } = render(
      <PaginatedPreview
        resumeData={data}
        settings={DEFAULT_TEMPLATE_SETTINGS}
        activeSectionId="workExperience"
      />
    );
    const active = container.querySelectorAll('[data-section-active="true"]');
    expect(active.length).toBeGreaterThan(0);
    expect(active[0]).toHaveTextContent('Apideck');
  });

  it('does not highlight anything without an active section', () => {
    const { container } = render(
      <PaginatedPreview resumeData={data} settings={DEFAULT_TEMPLATE_SETTINGS} />
    );
    expect(container.querySelector('[data-section-active]')).toBeNull();
  });
});
