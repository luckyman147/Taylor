import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BuilderTopBar } from '@/components/builder/builder-top-bar';

vi.mock('@/lib/i18n', () => ({ useTranslations: () => ({ t: (key: string) => key }) }));

const make = (over: Record<string, unknown> = {}) => {
  const props = {
    title: 'My resume',
    onTitleChange: vi.fn(),
    saveState: 'saved' as const,
    mode: 'content' as const,
    onModeChange: vi.fn(),
    showModeToggle: true,
    activeDocument: 'resume' as const,
    documents: [
      { id: 'resume' as const, label: 'Resume', available: true },
      { id: 'cover-letter' as const, label: 'Cover letter', available: false },
    ],
    onSelectDocument: vi.fn(),
    onGenerateDocument: vi.fn(),
    onBack: vi.fn(),
    onDownload: vi.fn(),
    onTogglePreview: vi.fn(),
    overflow: {
      canUndo: true,
      canRedo: true,
      canReset: true,
      canSave: true,
      canSaveAsMaster: true,
      canRegenerate: true,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      onReset: vi.fn(),
      onSave: vi.fn(),
      onSaveAsMaster: vi.fn(),
      onRegenerate: vi.fn(),
    },
    ...over,
  };
  render(<BuilderTopBar {...props} />);
  return props;
};

describe('BuilderTopBar', () => {
  it('calls onDownload from the primary button', () => {
    const p = make();
    fireEvent.click(screen.getByRole('button', { name: /builder.redesign.topbar.download/ }));
    expect(p.onDownload).toHaveBeenCalled();
  });

  it('runs an overflow action and closes the menu', () => {
    const p = make();
    fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.topbar.more' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /common.reset/ }));
    expect(p.overflow.onReset).toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('exposes undo, redo, AI regenerate, and save in the header', () => {
    const p = make();
    fireEvent.click(screen.getByRole('button', { name: 'builder.actions.undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'builder.actions.redo' }));
    fireEvent.click(screen.getByRole('button', { name: 'builder.regenerate.buttonLabel' }));
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    expect(p.overflow.onUndo).toHaveBeenCalled();
    expect(p.overflow.onRedo).toHaveBeenCalled();
    expect(p.overflow.onRegenerate).toHaveBeenCalled();
    expect(p.overflow.onSave).toHaveBeenCalled();
  });

  it('closes an open menu on Escape', () => {
    make();
    fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.topbar.more' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('offers Generate for unavailable documents without selecting them', () => {
    const p = make();
    fireEvent.click(screen.getByRole('button', { name: /builder.redesign.topbar.documents/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Cover letter/ }));
    expect(p.onGenerateDocument).toHaveBeenCalledWith('cover-letter');
    expect(p.onSelectDocument).not.toHaveBeenCalled();
  });

  it('switches mode and hides the toggle for non-resume documents', () => {
    const p = make();
    fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.topbar.modeTailor' }));
    expect(p.onModeChange).toHaveBeenCalledWith('tailor');
  });

  it('hides the mode toggle when showModeToggle is false', () => {
    make({ showModeToggle: false });
    expect(
      screen.queryByRole('button', { name: 'builder.redesign.topbar.modeTailor' })
    ).not.toBeInTheDocument();
  });

  it('hides Download when the document has none', () => {
    make({ hideDownload: true });
    expect(
      screen.queryByRole('button', { name: /builder.redesign.topbar.download/ })
    ).not.toBeInTheDocument();
  });

  it('disables Save as master when it is not allowed', () => {
    make({
      overflow: {
        canUndo: true,
        canRedo: true,
        canReset: true,
        canSave: true,
        canSaveAsMaster: false,
        canRegenerate: true,
        onUndo: vi.fn(),
        onRedo: vi.fn(),
        onReset: vi.fn(),
        onSave: vi.fn(),
        onSaveAsMaster: vi.fn(),
        onRegenerate: vi.fn(),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'builder.redesign.topbar.more' }));
    expect(
      screen.getByRole('menuitem', { name: 'builder.redesign.topbar.saveAsMaster' })
    ).toBeDisabled();
  });
});

describe('BuilderTopBar modes per document', () => {
  it('offers Content/Design/Tailor for the resume', () => {
    make();
    expect(screen.getByRole('button', { name: 'builder.editorModes.design' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'builder.redesign.topbar.modeTailor' })).toBeTruthy();
  });

  it('offers only Content/Design for the cover letter', () => {
    const p = make({ activeDocument: 'cover-letter' });
    expect(screen.queryByRole('button', { name: 'builder.redesign.topbar.modeTailor' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'builder.editorModes.design' }));
    expect(p.onModeChange).toHaveBeenCalledWith('design');
  });
});
