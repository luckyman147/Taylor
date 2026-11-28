import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ResumeForm } from '@/components/builder/resume-form';
import type { ResumeData } from '@/components/dashboard/resume-component';

vi.mock('@/lib/i18n', () => ({ useTranslations: () => ({ t: (key: string) => key }) }));

const { stub } = vi.hoisted(() => ({
  stub: (name: string) => () => <div data-testid={`form-${name}`} />,
}));
vi.mock('@/components/builder/forms/personal-info-form', () => ({ PersonalInfoForm: stub('personalInfo') }));
vi.mock('@/components/builder/forms/summary-form', () => ({ SummaryForm: stub('summary') }));
vi.mock('@/components/builder/forms/experience-form', () => ({ ExperienceForm: stub('workExperience') }));
vi.mock('@/components/builder/forms/education-form', () => ({ EducationForm: stub('education') }));
vi.mock('@/components/builder/forms/projects-form', () => ({ ProjectsForm: stub('personalProjects') }));
vi.mock('@/components/builder/forms/certifications-form', () => ({ CertificationsForm: stub('certifications') }));
vi.mock('@/components/builder/forms/awards-form', () => ({ AwardsForm: stub('awards') }));
vi.mock('@/components/builder/forms/skills-form', () => ({ SkillsForm: stub('skills') }));
vi.mock('@/components/builder/forms/languages-form', () => ({ LanguagesForm: stub('languages') }));

const data = {
  personalInfo: { name: 'Dana', email: 'd@x.io' },
  summary: 'Hi',
  workExperience: [{ id: 1, title: 'Staff' }],
} as ResumeData;

describe('ResumeForm focused mode', () => {
  it('renders only the active section, expanded', () => {
    render(<ResumeForm resumeData={data} onUpdate={() => {}} outputLanguage="en" activeSectionId="summary" />);
    expect(screen.getByTestId('form-summary')).toBeInTheDocument();
    expect(screen.queryByTestId('form-workExperience')).not.toBeInTheDocument();
  });

  it('falls back to the first section when the id matches nothing', () => {
    render(<ResumeForm resumeData={data} onUpdate={() => {}} outputLanguage="en" activeSectionId="nope" />);
    expect(screen.getByTestId('form-personalInfo')).toBeInTheDocument();
    expect(screen.queryByTestId('form-summary')).not.toBeInTheDocument();
  });

  it('keeps the accordion list when no section is focused', () => {
    render(<ResumeForm resumeData={data} onUpdate={() => {}} outputLanguage="en" />);
    expect(screen.queryByTestId('form-summary')).not.toBeInTheDocument(); // collapsed by default
    expect(screen.getAllByRole('button', { expanded: false }).length).toBeGreaterThan(3);
  });
});
