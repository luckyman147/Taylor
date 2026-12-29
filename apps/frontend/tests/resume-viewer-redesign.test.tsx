import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ResumeViewerPage from '@/app/(default)/resumes/[id]/page';
import { fetchResume, fetchJobDescription, renameResume, copyResume } from '@/lib/api/resume';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ id: 'resume-123' }),
}));
vi.mock('@/lib/i18n', () => ({ useTranslations: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/context/status-cache', () => ({
  useStatusCache: () => ({ decrementResumes: vi.fn(), setHasMasterResume: vi.fn() }),
}));
vi.mock('@/lib/context/language-context', () => ({
  useLanguage: () => ({ uiLanguage: 'en' }),
}));
vi.mock('@/components/enrichment/enrichment-modal', () => ({ EnrichmentModal: () => null }));
vi.mock('@/components/dashboard/resume-component', () => ({
  default: () => <div data-testid="resume-paper" />,
}));
vi.mock('@/lib/api/companies', () => ({
  listCompanies: vi.fn().mockResolvedValue({ companies: [] }),
}));
vi.mock('@/lib/api/resume', () => ({
  fetchResume: vi.fn(),
  fetchJobDescription: vi.fn(),
  deleteResume: vi.fn(),
  retryProcessing: vi.fn(),
  renameResume: vi.fn(),
  copyResume: vi.fn(),
  downloadResumePdf: vi.fn(),
  getResumePdfUrl: vi.fn(),
}));

const mockedFetchResume = vi.mocked(fetchResume);
const mockedFetchJd = vi.mocked(fetchJobDescription);
const mockedRename = vi.mocked(renameResume);
const mockedCopy = vi.mocked(copyResume);

describe('ResumeViewerPage — Studio Desk + Inspector Rail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('renders tailored resume with Inspector Rail, JD toggle, and inline rename', async () => {
    mockedFetchResume.mockResolvedValue({
      title: 'Full-Stack @ Stravos',
      parent_id: 'master-1',
      is_master: false,
      raw_resume: { processing_status: 'ready' },
      processed_resume: { personalInfo: { name: 'Iyed' } },
    } as never);
    mockedFetchJd.mockResolvedValue({ content: 'Need Next.js and TypeScript.' } as never);
    mockedRename.mockResolvedValue({} as never);

    render(<ResumeViewerPage />);

    expect(await screen.findByTestId('resume-paper')).toBeInTheDocument();
    expect(screen.getByText('Document Overview')).toBeInTheDocument();
    expect(screen.getByText('Need Next.js and TypeScript.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /interviewPrep\.title/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show full JD/i }));
    expect(screen.getByRole('button', { name: /Collapse JD/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Full-Stack @ Stravos/i }));
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Staff Full-Stack @ Stravos' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(mockedRename).toHaveBeenCalledWith('resume-123', 'Staff Full-Stack @ Stravos');
    });
  });

  it('renders master resume without JD card and supports Make a Copy', async () => {
    mockedFetchResume.mockResolvedValue({
      title: 'Master Resume',
      is_master: true,
      raw_resume: { processing_status: 'ready' },
      processed_resume: { personalInfo: { name: 'Iyed' } },
    } as never);
    mockedCopy.mockResolvedValue({ resume_id: 'copy-999' } as never);

    render(<ResumeViewerPage />);

    expect(
      await screen.findByRole('button', { name: /resumeViewer\.enhanceResume/i })
    ).toBeInTheDocument();
    expect(screen.queryByText('Tailored For · Job Context')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Make a Copy/i }));
    await waitFor(() => {
      expect(mockedCopy).toHaveBeenCalledWith('resume-123');
      expect(push).toHaveBeenCalledWith('/resumes/copy-999');
    });
  });
});
