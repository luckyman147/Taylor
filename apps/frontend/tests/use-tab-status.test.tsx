import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { buildTabTitle } from '@/lib/utils/tab-status';

const renderFavicon = vi.fn();
vi.mock('@/lib/utils/tab-status', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils/tab-status')>()),
  renderFavicon: (...args: unknown[]) => renderFavicon(...args),
}));

import { useTabStatus } from '@/hooks/use-tab-status';
import type { TabStatus } from '@/lib/utils/tab-status';

const labels = { busy: 'Tailoring…', input: 'Input needed', ready: 'CV ready' };

describe('buildTabTitle', () => {
  it('prefixes the status and keeps the original title', () => {
    expect(buildTabTitle('Taylor', 'busy', labels)).toBe('⏳ Tailoring… · Taylor');
    expect(buildTabTitle('Taylor', 'input', labels)).toBe('✋ Input needed · Taylor');
    expect(buildTabTitle('Taylor', 'ready', labels)).toBe('✅ CV ready · Taylor');
  });

  it('returns the original title when idle and handles an empty title', () => {
    expect(buildTabTitle('Taylor', 'idle', labels)).toBe('Taylor');
    expect(buildTabTitle('', 'ready', labels)).toBe('✅ CV ready');
  });
});

describe('useTabStatus', () => {
  let link: HTMLLinkElement;

  beforeEach(() => {
    vi.useFakeTimers();
    renderFavicon.mockImplementation(
      async (_url: string, status: string, phase: number) =>
        `data:image/png;base64,${status}-${phase}`
    );
    document.title = 'Taylor';
    link = document.createElement('link');
    link.rel = 'icon';
    link.setAttribute('href', '/favicon.ico');
    document.head.appendChild(link);
  });

  afterEach(() => {
    link.remove();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

  it('does nothing while idle', async () => {
    renderHook(() => useTabStatus('idle', labels));
    await flush();
    expect(document.title).toBe('Taylor');
    expect(link.getAttribute('href')).toBe('/favicon.ico');
    expect(renderFavicon).not.toHaveBeenCalled();
  });

  it('badges the favicon and title while busy, then restores both', async () => {
    const { rerender, unmount } = renderHook(
      ({ status }: { status: TabStatus }) => useTabStatus(status, labels),
      { initialProps: { status: 'busy' as TabStatus } }
    );
    await flush();
    expect(document.title).toBe('⏳ Tailoring… · Taylor');
    expect(renderFavicon).toHaveBeenCalledWith('/favicon.ico', 'busy', 0);
    expect(link.getAttribute('href')).toBe('data:image/png;base64,busy-0');
    expect(link.getAttribute('type')).toBe('image/png');

    rerender({ status: 'idle' });
    await flush();
    expect(document.title).toBe('Taylor');
    expect(link.getAttribute('href')).toBe('/favicon.ico');
    expect(link.hasAttribute('type')).toBe(false);

    rerender({ status: 'ready' });
    await flush();
    expect(document.title).toBe('✅ CV ready · Taylor');
    unmount();
    expect(document.title).toBe('Taylor');
    expect(link.getAttribute('href')).toBe('/favicon.ico');
  });

  it('animates the spinner only while busy', async () => {
    const { rerender } = renderHook(
      ({ status }: { status: TabStatus }) => useTabStatus(status, labels),
      { initialProps: { status: 'busy' as TabStatus } }
    );
    await flush();
    await act(async () => void (await vi.advanceTimersByTimeAsync(300)));
    const phases = renderFavicon.mock.calls.map((c) => c[2] as number);
    expect(phases.length).toBeGreaterThanOrEqual(3);
    expect(new Set(phases).size).toBeGreaterThan(1); // rotates

    rerender({ status: 'ready' });
    await flush();
    const callsAfterReady = renderFavicon.mock.calls.length;
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(renderFavicon.mock.calls.length).toBe(callsAfterReady); // static badge
  });

  it('creates and removes an icon link when the page has none', async () => {
    link.remove();
    const { unmount } = renderHook(() => useTabStatus('input', labels));
    await flush();
    const created = document.head.querySelector('link[rel="icon"]');
    expect(created?.getAttribute('href')).toBe('data:image/png;base64,input-0');
    expect(renderFavicon).toHaveBeenCalledWith('/favicon.ico', 'input', 0);
    unmount();
    expect(document.head.querySelector('link[rel="icon"]')).toBeNull();
    document.head.appendChild(link); // for afterEach cleanup
  });

  it('keeps the title prefix when the favicon cannot be rendered', async () => {
    renderFavicon.mockRejectedValue(new Error('no canvas'));
    renderHook(() => useTabStatus('busy', labels));
    await flush();
    expect(document.title).toBe('⏳ Tailoring… · Taylor');
    expect(link.getAttribute('href')).toBe('/favicon.ico');
  });
});
