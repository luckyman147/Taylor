import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TailorPage from '@/app/(default)/tailor/page';
import { fetchResumeList } from '@/lib/api/resume';
import { fetchPromptConfig } from '@/lib/api/config';

const push = vi.fn();
const mockRouter = { push };
let mockLlmConfigured = true;

vi.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
vi.mock('@/lib/i18n', () => ({ useTranslations: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/context/language-context', () => ({
  useLanguage: () => ({ uiLanguage: 'en', contentLanguage: 'en' }),
}));
vi.mock('@/components/common/resume_previewer_context', () => ({
  useResumePreview: () => ({ setImprovedData: vi.fn() }),
}));
vi.mock('@/lib/context/status-cache', () => ({
  useStatusCache: () => ({
    status: { llm_configured: mockLlmConfigured },
    isLoading: false,
    incrementJobs: vi.fn(),
    incrementImprovements: vi.fn(),
    incrementResumes: vi.fn(),
  }),
}));
vi.mock('@/lib/api/resume', () => ({
  fetchResumeList: vi.fn(),
  uploadJobDescriptions: vi.fn(),
  previewImproveResume: vi.fn(),
  confirmImproveResume: vi.fn(),
  fetchProjectsSuggestions: vi.fn(),
  formatJobDescription: vi.fn(),
  FormatJobDescriptionError: class extends Error {},
}));
vi.mock('@/lib/api/config', () => ({
  fetchPromptConfig: vi.fn(),
  fetchLlmConfig: vi.fn().mockResolvedValue({ provider: 'gemini', model: 'gemini-3.5-flash-lite' }),
  testLlmConnection: vi.fn().mockResolvedValue({ healthy: true }),
}));
vi.mock('@/lib/api/job-scraper', () => ({ markScrapedJobApplied: vi.fn() }));
vi.mock('@/lib/api/job-intel', () => ({ fetchShouldApply: vi.fn() }));

const mockedFetchMasters = vi.mocked(fetchResumeList);
const mockedFetchPrompts = vi.mocked(fetchPromptConfig);

describe('TailorPage — Tailoring Workbench', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockLlmConfigured = true;
    mockedFetchMasters.mockResolvedValue([
      { resume_id: 'm1', title: 'Master CV', filename: 'master.pdf', is_master: true },
    ] as never);
    mockedFetchPrompts.mockResolvedValue({
      default_prompt_id: 'keywords',
      prompt_options: [
        { id: 'nudge', label: 'Nudge', description: 'Light' },
        { id: 'keywords', label: 'Keywords', description: 'Balanced' },
        { id: 'full', label: 'Full', description: 'Deep' },
      ],
    } as never);
  });

  it('renders workbench header, config rail, JD studio, and detects live signals', async () => {
    render(<TailorPage />);

    expect(await screen.findByText('01 · Master Resume')).toBeInTheDocument();
    expect(screen.getByText('02 · Tailoring Intensity')).toBeInTheDocument();
    expect(screen.getByText('03 · Detected JD Signals')).toBeInTheDocument();

    const generateBtn = screen.getByRole('button', { name: /tailor\.generateTailored/i });
    expect(generateBtn).toBeDisabled();

    const textarea = screen.getByPlaceholderText('tailor.jobDescriptionPlaceholder');
    fireEvent.change(textarea, {
      target: {
        value:
          'We need a Senior Engineer skilled in Next.js, TypeScript, and PostgreSQL for our core platform.',
      },
    });

    expect(await screen.findByText('Master CV')).toBeInTheDocument();
    expect(screen.getByText('Next.js')).toBeInTheDocument();
    expect(screen.getByText('TypeScript')).toBeInTheDocument();
    expect(screen.getByText('PostgreSQL')).toBeInTheDocument();
    await waitFor(() => expect(generateBtn).not.toBeDisabled());
  });

  it('shows setup warning banner when LLM is not configured', async () => {
    mockLlmConfigured = false;
    render(<TailorPage />);

    expect(await screen.findByText('tailor.setupRequiredTitle')).toBeInTheDocument();
  });
});
