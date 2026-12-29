'use client';

import { useEffect, useRef } from 'react';
import {
  buildTabTitle,
  renderFavicon,
  type TabStatus,
  type TabStatusLabels,
} from '@/lib/utils/tab-status';

const SPINNER_FRAME_MS = 150;
const SPINNER_FRAMES = 12;
const DEFAULT_ICON = '/favicon.ico';

interface SavedIcon {
  link: HTMLLinkElement;
  href: string;
  type: string;
}

function findIconLinks(): HTMLLinkElement[] {
  return Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
}

/**
 * Shows a status badge on the favicon and a prefix in the tab title while `status`
 * is not 'idle' (busy spinner, "input needed", "ready"). Everything is restored when
 * the status goes back to 'idle' or the component unmounts.
 */
export function useTabStatus(status: TabStatus, labels: TabStatusLabels): void {
  // Labels are rebuilt every render: keep the latest without re-running effects.
  const labelsRef = useRef(labels);
  labelsRef.current = labels;

  const { busy, input, ready } = labels;

  useEffect(() => {
    if (status === 'idle') return;

    const originalTitle = document.title;
    document.title = buildTabTitle(originalTitle, status, labelsRef.current);

    let links = findIconLinks();
    let created: HTMLLinkElement | null = null;
    if (links.length === 0) {
      created = document.createElement('link');
      created.rel = 'icon';
      document.head.appendChild(created);
      links = [created];
    }
    const saved: SavedIcon[] = links.map((link) => ({
      link,
      href: link.getAttribute('href') ?? '',
      type: link.getAttribute('type') ?? '',
    }));
    const iconUrl = saved.find((s) => s.href)?.href || DEFAULT_ICON;

    let cancelled = false;
    let frame = 0;
    let timer: ReturnType<typeof setInterval> | null = null;

    const paint = async () => {
      try {
        const href = await renderFavicon(iconUrl, status, frame / SPINNER_FRAMES);
        if (cancelled) return;
        for (const { link } of saved) {
          link.setAttribute('href', href);
          link.setAttribute('type', 'image/png');
        }
      } catch {
        // The favicon badge is best-effort; the title prefix still works.
      }
    };

    void paint();
    if (status === 'busy') {
      timer = setInterval(() => {
        frame = (frame + 1) % SPINNER_FRAMES;
        void paint();
      }, SPINNER_FRAME_MS);
    }

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      document.title = originalTitle;
      for (const { link, href, type } of saved) {
        if (href) link.setAttribute('href', href);
        else link.removeAttribute('href');
        if (type) link.setAttribute('type', type);
        else link.removeAttribute('type');
      }
      created?.remove();
    };
  }, [status, busy, input, ready]);
}
