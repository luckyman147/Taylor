import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ProjectsPickerModal } from '@/components/tailor/projects-picker-modal';
import type { ProjectSuggestion } from '@/lib/api/resume';

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock('@/components/tailor/job-dna-panel', () => ({
  JobDnaPanel: () => null,
}));
vi.mock('@/components/tailor/red-flags-panel', () => ({
  RedFlagsPanel: () => null,
}));
vi.mock('@/components/tailor/hiring-probability-panel', () => ({
  HiringProbabilityPanel: () => null,
}));

function suggestion(name: string, score: number): ProjectSuggestion {
  return {
    name,
    role: 'Developer',
    years: '2024',
    github: null,
    website: null,
    score,
    already_in_resume: false,
    description: [`Worked on ${name}`],
  };
}

const suggestions = [
  suggestion('Project A', 9),
  suggestion('Project B', 7),
  suggestion('Project C', 5),
];

function renderPicker() {
  const props = {
    isOpen: true,
    isFetching: false,
    isTailoring: false,
    suggestions,
    jobId: null,
    onClose: vi.fn(),
    onTailor: vi.fn(),
    onKeepCurrent: vi.fn(),
  };
  render(<ProjectsPickerModal {...props} />);
  return props;
}

describe('ProjectsPickerModal project modes', () => {
  it('keeps the current projects by default', () => {
    const props = renderPicker();

    fireEvent.click(
      screen.getByRole('button', { name: 'tailor.projectsPicker.tailorWithCurrent' })
    );

    expect(props.onKeepCurrent).toHaveBeenCalledTimes(1);
    expect(props.onTailor).not.toHaveBeenCalled();
  });

  it('replaces only after choosing projects explicitly', () => {
    const props = renderPicker();

    fireEvent.click(screen.getByRole('radio', { name: /modeChoose/ }));
    fireEvent.click(screen.getByRole('button', { name: /Project A/ }));
    fireEvent.click(
      screen.getByRole('button', { name: 'tailor.projectsPicker.tailorWithSelection' })
    );

    expect(props.onTailor).toHaveBeenCalledWith(['Project A']);
    expect(props.onKeepCurrent).not.toHaveBeenCalled();
  });

  it('keeps the current projects when keep mode is selected', () => {
    const props = renderPicker();

    fireEvent.click(screen.getByRole('radio', { name: /modeKeep/ }));
    fireEvent.click(
      screen.getByRole('button', { name: 'tailor.projectsPicker.tailorWithCurrent' })
    );

    expect(props.onKeepCurrent).toHaveBeenCalledTimes(1);
    expect(props.onTailor).not.toHaveBeenCalled();
  });
});

describe('ProjectsPickerModal unmatched projects', () => {
  const withUnmatched = [
    suggestion('Matched One', 8),
    suggestion('Other One', 0),
    suggestion('Other Two', 0),
  ];

  function renderWith(list: ProjectSuggestion[]) {
    const props = {
      isOpen: true,
      isFetching: false,
      isTailoring: false,
      suggestions: list,
      jobId: null,
      onClose: vi.fn(),
      onTailor: vi.fn(),
      onKeepCurrent: vi.fn(),
    };
    render(<ProjectsPickerModal {...props} />);
    fireEvent.click(screen.getByRole('radio', { name: /modeChoose/ }));
    return props;
  }

  it('lists best matches and the user’s other projects under separate headings', () => {
    renderWith(withUnmatched);
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual([
      'tailor.projectsPicker.bestMatches',
      'tailor.projectsPicker.otherProjects',
    ]);
    // Only the matched project shows a match score chip.
    expect(screen.getAllByText(/tailor\.projectsPicker\.matchScore/)).toHaveLength(1);
  });

  it('lets the user choose a project that does not match the job', () => {
    const props = renderWith(withUnmatched);
    fireEvent.click(screen.getByRole('button', { name: /Other Two/ }));
    fireEvent.click(screen.getByRole('button', { name: /Matched One/ }));
    fireEvent.click(
      screen.getByRole('button', { name: 'tailor.projectsPicker.tailorWithSelection' })
    );
    expect(props.onTailor).toHaveBeenCalledWith(['Other Two', 'Matched One']);
  });

  it('explains when nothing matches but still offers every project', () => {
    renderWith([suggestion('Lonely', 0)]);
    expect(screen.getByText('tailor.projectsPicker.noMatches')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lonely/ })).toBeInTheDocument();
    expect(screen.queryByText('tailor.projectsPicker.bestMatches')).not.toBeInTheDocument();
  });
});

describe('ProjectsPickerModal search', () => {
  const list: ProjectSuggestion[] = [
    { ...suggestion('Docker Dashboard', 8), role: 'Développeur' },
    suggestion('Chess Engine', 0),
    { ...suggestion('Zumba Planner', 0), description: ['Schedules dance classes'] },
  ];

  function renderSearch() {
    const props = {
      isOpen: true,
      isFetching: false,
      isTailoring: false,
      suggestions: list,
      jobId: null,
      onClose: vi.fn(),
      onTailor: vi.fn(),
      onKeepCurrent: vi.fn(),
    };
    render(<ProjectsPickerModal {...props} />);
    fireEvent.click(screen.getByRole('radio', { name: /modeChoose/ }));
    const input = screen.getByRole('searchbox');
    const type = (value: string) => fireEvent.change(input, { target: { value } });
    return { props, type, input };
  }

  it('filters projects by name, role and description (case and accent insensitive)', () => {
    const { type } = renderSearch();
    type('chess');
    expect(screen.getByRole('button', { name: /Chess Engine/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Docker Dashboard/ })).not.toBeInTheDocument();

    type('developpeur'); // matches the role "Développeur"
    expect(screen.getByRole('button', { name: /Docker Dashboard/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Chess Engine/ })).not.toBeInTheDocument();

    type('DANCE classes'); // every word must match, anywhere in the project
    expect(screen.getByRole('button', { name: /Zumba Planner/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Chess Engine/ })).not.toBeInTheDocument();
  });

  it('hides empty group headings and shows a message when nothing matches', () => {
    const { type } = renderSearch();
    type('chess');
    expect(screen.queryByText('tailor.projectsPicker.bestMatches')).not.toBeInTheDocument();
    expect(screen.getByText('tailor.projectsPicker.otherProjects')).toBeInTheDocument();

    type('nothing-like-this');
    expect(screen.getByText('tailor.projectsPicker.noSearchResults')).toBeInTheDocument();
    expect(screen.queryByText('tailor.projectsPicker.noMatches')).not.toBeInTheDocument();
  });

  it('keeps selections made before filtering, and clears with the X button', () => {
    const { props, type } = renderSearch();
    fireEvent.click(screen.getByRole('button', { name: /Docker Dashboard/ }));
    type('chess');
    fireEvent.click(screen.getByRole('button', { name: /Chess Engine/ }));

    fireEvent.click(screen.getByRole('button', { name: 'tailor.projectsPicker.clearSearch' }));
    expect(screen.getByRole('button', { name: /Zumba Planner/ })).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('');

    fireEvent.click(
      screen.getByRole('button', { name: 'tailor.projectsPicker.tailorWithSelection' })
    );
    expect(props.onTailor).toHaveBeenCalledWith(['Docker Dashboard', 'Chess Engine']);
  });
});
