/**
 * The backend drops blank `description` rows when a resume is saved. The builder
 * auto-saves and used to replace its state with the server copy, which made a
 * freshly added (still empty) point vanish ~1.5s after clicking "Add point".
 * These helpers let the builder detect "the server only pruned blank rows" and
 * keep the local state instead.
 */

const isBlankPoint = (value: unknown): boolean =>
  typeof value !== 'string' ||
  value
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim() === '';

/** Deep copy with blank `description` rows (and their aligned styles) removed. */
export function stripBlankPoints<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => stripBlankPoints(entry)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(source)) {
      next[key] = stripBlankPoints(entry);
    }
    if (Array.isArray(source.description)) {
      const keep = source.description.map((row) => !isBlankPoint(row));
      next.description = source.description.filter((_, i) => keep[i]);
      if (Array.isArray(source.descriptionStyles)) {
        next.descriptionStyles = source.descriptionStyles.filter((_, i) => keep[i]);
      }
    }
    return next as T;
  }
  return value;
}

/** True when `canonical` is just `saved` with its blank description rows pruned. */
export function onlyBlankPointsPruned(saved: unknown, canonical: unknown): boolean {
  return JSON.stringify(stripBlankPoints(saved)) === JSON.stringify(canonical);
}
