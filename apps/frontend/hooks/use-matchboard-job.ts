'use client';

import { useState, useCallback } from 'react';
import {
  MATCHBOARD_JOBS,
  type MatchboardJob,
  type MatchboardJobKey,
} from '@/components/home/data/matchboard-jobs';

export interface UseMatchboardJobResult {
  jobs: MatchboardJob[];
  activeKey: MatchboardJobKey;
  activeJob: MatchboardJob;
  selectJob: (key: MatchboardJobKey) => void;
}

/** Manages the active job target selection for the welcome Matchboard preview. */
export function useMatchboardJob(initialKey: MatchboardJobKey = 'stravos'): UseMatchboardJobResult {
  const [activeKey, setActiveKey] = useState<MatchboardJobKey>(initialKey);

  const selectJob = useCallback((key: MatchboardJobKey) => {
    setActiveKey(key);
  }, []);

  const activeJob = MATCHBOARD_JOBS.find((job) => job.key === activeKey) ?? MATCHBOARD_JOBS[0];

  return {
    jobs: MATCHBOARD_JOBS,
    activeKey,
    activeJob,
    selectJob,
  };
}
