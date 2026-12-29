/**
 * Browser-tab status indicator: a small badge drawn over the favicon plus a title
 * prefix, so progress is visible while the user is on another tab.
 */

export type TabStatus = 'idle' | 'busy' | 'input' | 'ready';

export interface TabStatusLabels {
  busy: string;
  input: string;
  ready: string;
}

const EMOJI: Record<Exclude<TabStatus, 'idle'>, string> = {
  busy: '⏳',
  input: '✋',
  ready: '✅',
};

/** "⏳ Tailoring… · Taylor" (the original title is returned for `idle`). */
export function buildTabTitle(
  originalTitle: string,
  status: TabStatus,
  labels: TabStatusLabels
): string {
  if (status === 'idle') return originalTitle;
  const prefix = `${EMOJI[status]} ${labels[status]}`;
  return originalTitle ? `${prefix} · ${originalTitle}` : prefix;
}

const SIZE = 64;
const BADGE_COLORS = { busy: '#1d4ed8', input: '#d97706', ready: '#16a34a' } as const;

/** Draws the badge (bottom-right) for a status on a SIZE x SIZE canvas context. */
export function drawBadge(
  ctx: CanvasRenderingContext2D,
  status: Exclude<TabStatus, 'idle'>,
  phase = 0
): void {
  const cx = SIZE - 21;
  const cy = SIZE - 21;
  const r = 19;

  // White ring so the badge reads on any favicon.
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  if (status === 'busy') {
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#dbe4f5';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = BADGE_COLORS.busy;
    ctx.beginPath();
    const start = phase * Math.PI * 2;
    ctx.arc(cx, cy, r - 5, start, start + Math.PI * 1.1);
    ctx.stroke();
    return;
  }

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = BADGE_COLORS[status];
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 6;
  if (status === 'ready') {
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 1);
    ctx.lineTo(cx - 2, cy + 7);
    ctx.lineTo(cx + 9, cy - 7);
    ctx.stroke();
  } else {
    // "!" for "your input is needed"
    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy + 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + 9, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  let pending = imageCache.get(url);
  if (!pending) {
    pending = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Could not load ${url}`));
      img.src = url;
    });
    imageCache.set(url, pending);
    pending.catch(() => imageCache.delete(url));
  }
  return pending;
}

/** The favicon at `iconUrl` with the status badge drawn on it, as a PNG data URL. */
export async function renderFavicon(
  iconUrl: string,
  status: Exclude<TabStatus, 'idle'>,
  phase = 0
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  try {
    ctx.drawImage(await loadImage(iconUrl), 0, 0, SIZE, SIZE);
  } catch {
    // No readable favicon: the badge alone is still a useful indicator.
  }
  drawBadge(ctx, status, phase);
  return canvas.toDataURL('image/png');
}
