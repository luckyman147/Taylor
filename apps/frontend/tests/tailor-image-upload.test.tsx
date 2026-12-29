import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const extractTextFromImage = vi.fn();
const formatJobDescription = vi.fn();
const uploadJobDescriptions = vi.fn();

// Stable identity: the page re-runs its master-resume loader whenever `router` changes.
const router = { push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${Object.values(params).join('/')}` : key,
  }),
}));
vi.mock('@/lib/context/language-context', () => ({
  useLanguage: () => ({ uiLanguage: 'fr', contentLanguage: 'fr' }),
}));
vi.mock('@/lib/context/status-cache', () => ({
  useStatusCache: () => ({
    status: { llm_configured: true },
    isLoading: false,
    incrementJobs: vi.fn(),
    incrementImprovements: vi.fn(),
    incrementResumes: vi.fn(),
  }),
}));
vi.mock('@/components/common/resume_previewer_context', () => ({
  useResumePreview: () => ({ setImprovedData: vi.fn() }),
}));
vi.mock('@/lib/api/config', () => ({
  fetchPromptConfig: vi
    .fn()
    .mockResolvedValue({ prompt_options: [], default_prompt_id: 'keywords' }),
}));
vi.mock('@/lib/api/job-scraper', () => ({ markScrapedJobApplied: vi.fn() }));
vi.mock('@/lib/api/job-intel', () => ({ fetchShouldApply: vi.fn() }));
vi.mock('@/lib/api/resume', () => {
  class FormatJobDescriptionError extends Error {
    constructor(
      public readonly status: number,
      message: string
    ) {
      super(message);
    }
  }
  return {
    FormatJobDescriptionError,
    uploadJobDescriptions: (...a: unknown[]) => uploadJobDescriptions(...a),
    previewImproveResume: vi.fn(),
    confirmImproveResume: vi.fn(),
    fetchProjectsSuggestions: vi.fn().mockResolvedValue({ projects: [] }),
    fetchResumeList: vi.fn().mockResolvedValue([{ resume_id: 'master-1', is_master: true }]),
    formatJobDescription: (...a: unknown[]) => formatJobDescription(...a),
  };
});
vi.mock('@/lib/utils/image-ocr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils/image-ocr')>()),
  extractTextFromImage: (...a: unknown[]) => extractTextFromImage(...a),
}));
vi.mock('@/components/common/SidebarNav', () => ({ default: () => null }));
vi.mock('@/components/tailor/diff-preview-modal', () => ({ DiffPreviewModal: () => null }));
vi.mock('@/components/tailor/projects-picker-modal', () => ({ ProjectsPickerModal: () => null }));
vi.mock('@/components/tailor/ats-score-card', () => ({ ATSScoreCard: () => null }));
vi.mock('@/components/tailor/ai-connection-card', () => ({ AIConnectionCard: () => null }));
vi.mock('@/components/ui/dropdown', () => ({ Dropdown: () => null }));

import TailorPage from '@/app/(default)/tailor/page';
import { ImageOcrError } from '@/lib/utils/image-ocr';

const png = () => new File([new Uint8Array(10)], 'jd.png', { type: 'image/png' });
const ORGANIZED =
  'Senior Engineer\n\nRequirements\n- Python 3+ years and many more words to pass length.';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function renderPage() {
  render(<TailorPage />);
  await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument());
  // wait for the master resume to load (Generate needs it)
  await waitFor(() => expect(localStorage.getItem('master_resume_id')).toBe('master-1'));
}

const upload = (file: File) =>
  fireEvent.change(screen.getByTestId('jd-image-input'), { target: { files: [file] } });
const generateButton = () => screen.getByRole('button', { name: /tailor\.generateTailored/ });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('Tailor page: job description from image', () => {
  it('fills the textarea with the organized text and passes the OCR languages', async () => {
    extractTextFromImage.mockResolvedValue({ text: 'raw ocr words', confidence: 90 });
    formatJobDescription.mockResolvedValue(ORGANIZED);
    await renderPage();

    upload(png());

    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(ORGANIZED));
    expect(formatJobDescription).toHaveBeenCalledWith('raw ocr words');
    expect(extractTextFromImage.mock.calls[0][1].langs).toEqual(['eng', 'fra']);
  });

  it('appends to existing text instead of replacing it', async () => {
    extractTextFromImage.mockResolvedValue({ text: 'raw', confidence: 90 });
    formatJobDescription.mockResolvedValue('Organized part');
    await renderPage();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Already typed' } });

    upload(png());

    await waitFor(() =>
      expect(screen.getByRole('textbox')).toHaveValue('Already typed\n\nOrganized part')
    );
  });

  it('blocks submitting until reading AND organizing have finished', async () => {
    const ocr = deferred<{ text: string; confidence: number }>();
    const format = deferred<string>();
    extractTextFromImage.mockReturnValue(ocr.promise);
    formatJobDescription.mockReturnValue(format.promise);
    uploadJobDescriptions.mockResolvedValue('job-1');
    await renderPage();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x'.repeat(80) } });
    await waitFor(() => expect(generateButton()).toBeEnabled());

    upload(png());
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('tailor.image.reading')
    );
    expect(screen.getByRole('textbox')).toHaveAttribute('readonly');
    const busyButton = screen
      .getAllByRole('button')
      .find(
        (b) =>
          b.hasAttribute('disabled') &&
          /image\./.test(b.textContent ?? '') &&
          b.className.includes('w-full')
      );
    expect(busyButton).toBeDefined();
    fireEvent.click(busyButton!);
    expect(uploadJobDescriptions).not.toHaveBeenCalled();

    ocr.resolve({ text: 'raw', confidence: 90 });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('tailor.image.organizing')
    );
    expect(uploadJobDescriptions).not.toHaveBeenCalled();

    format.resolve(ORGANIZED);
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    await waitFor(() => expect(generateButton()).toBeEnabled());
    expect(screen.getByRole('textbox')).not.toHaveAttribute('readonly');
  });

  it('falls back to the raw OCR text with a notice when organizing fails', async () => {
    extractTextFromImage.mockResolvedValue({ text: 'raw fallback text', confidence: 90 });
    formatJobDescription.mockRejectedValue(new Error('llm down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderPage();

    upload(png());

    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('raw fallback text'));
    expect(screen.getByText('tailor.image.organizeFailed')).toBeInTheDocument();
  });

  it('does not fill the textarea when the image is not a job posting', async () => {
    const { FormatJobDescriptionError } = await import('@/lib/api/resume');
    extractTextFromImage.mockResolvedValue({ text: 'cat photo caption', confidence: 90 });
    formatJobDescription.mockRejectedValue(new FormatJobDescriptionError(400, 'no jd'));
    await renderPage();

    upload(png());

    await waitFor(() => expect(screen.getByText('tailor.image.notJobPosting')).toBeInTheDocument());
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  it('warns when the image was hard to read', async () => {
    extractTextFromImage.mockResolvedValue({ text: 'blurry', confidence: 30 });
    formatJobDescription.mockResolvedValue(ORGANIZED);
    await renderPage();

    upload(png());

    await waitFor(() => expect(screen.getByText('tailor.image.lowConfidence')).toBeInTheDocument());
  });

  it.each([
    ['unsupportedType', 'tailor.image.unsupportedType'],
    ['tooLarge', 'tailor.image.tooLarge'],
    ['noText', 'tailor.image.noText'],
    ['failed', 'tailor.image.ocrFailed'],
  ])('shows the translated message for OCR error %s', async (code, key) => {
    extractTextFromImage.mockRejectedValue(new ImageOcrError(code as never));
    await renderPage();

    upload(png());

    await waitFor(() => expect(screen.getByText(key)).toBeInTheDocument());
    expect(formatJobDescription).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('accepts a pasted image anywhere on the page, without focusing the textarea', async () => {
    extractTextFromImage.mockResolvedValue({ text: 'raw', confidence: 90 });
    formatJobDescription.mockResolvedValue('Pasted organized');
    await renderPage();

    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { files: [], items: [{ kind: 'file', type: 'image/png', getAsFile: () => png() }] },
    });
    document.body.dispatchEvent(event);

    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('Pasted organized'));
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves plain-text paste alone', async () => {
    await renderPage();
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { files: [], items: [] } });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(extractTextFromImage).not.toHaveBeenCalled();
  });

  it('ignores the result of a superseded upload', async () => {
    const first = deferred<{ text: string; confidence: number }>();
    extractTextFromImage
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ text: 'second', confidence: 90 });
    formatJobDescription.mockImplementation(async (t: string) => `organized ${t}`);
    await renderPage();

    upload(png());
    // The upload button is disabled while busy, so a second image arrives by paste.
    const textbox = screen.getByRole('textbox');
    fireEvent.paste(textbox, { clipboardData: { files: [png()] } });

    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('organized second'));
    first.resolve({ text: 'first', confidence: 90 });
    await new Promise((r) => setTimeout(r, 30));
    expect(formatJobDescription).toHaveBeenCalledTimes(1); // the stale job never reached formatting
    expect(screen.getByRole('textbox')).toHaveValue('organized second');
  });
});
