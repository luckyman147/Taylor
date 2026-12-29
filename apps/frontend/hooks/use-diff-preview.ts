'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ResumeFieldDiff } from '@/components/common/resume_previewer_context';
import {
  buildFilteredSections,
  computeDiffFilterCounts,
  type DiffFilterTab,
} from '@/lib/utils/diff-preview-helpers';

const INITIAL_EXPANDED = [
  'summary',
  'skills',
  'descriptions',
  'experience',
  'projects',
  'certifications',
  'languages',
  'awards',
];

/** Manages filter tabs, collapsible sections, and confirming timer for DiffPreviewModal. */
export function useDiffPreview(
  detailedChanges: ResumeFieldDiff[] | undefined,
  isConfirming: boolean
) {
  const [filter, setFilter] = useState<DiffFilterTab>('all');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(INITIAL_EXPANDED));
  const [elapsed, setElapsed] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (isConfirming) {
      setElapsed(0);
      intervalRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      setElapsed(0);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isConfirming]);

  const toggleSection = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const sections = useMemo(
    () => buildFilteredSections(detailedChanges ?? [], filter),
    [detailedChanges, filter]
  );

  const counts = useMemo(() => computeDiffFilterCounts(detailedChanges ?? []), [detailedChanges]);

  return {
    filter,
    setFilter,
    expanded,
    toggleSection,
    sections,
    counts,
    elapsed,
  };
}
