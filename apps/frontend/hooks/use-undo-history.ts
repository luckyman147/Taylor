'use client';

import { useCallback, useRef, useState } from 'react';

interface UseUndoHistoryOptions {
  limit?: number;
  coalesceMs?: number;
}

export function useUndoHistory<T>({ limit = 50, coalesceMs = 800 }: UseUndoHistoryOptions = {}) {
  const stackRef = useRef<T[]>([]);
  const redoStackRef = useRef<T[]>([]);
  const lastPushAtRef = useRef(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const trim = useCallback(
    (stack: T[]) => {
      if (stack.length > limit) {
        stack.shift();
      }
    },
    [limit]
  );

  const clearRedo = useCallback(() => {
    if (redoStackRef.current.length > 0) {
      redoStackRef.current = [];
    }
    setCanRedo(false);
  }, []);

  const push = useCallback(
    (snapshot: T, immediate = false) => {
      const now = Date.now();
      if (!immediate && stackRef.current.length > 0 && now - lastPushAtRef.current < coalesceMs) {
        // A coalesced edit is still a new edit: the redo branch is gone.
        clearRedo();
        return;
      }

      stackRef.current.push(structuredClone(snapshot));
      trim(stackRef.current);
      lastPushAtRef.current = now;
      setCanUndo(true);
      clearRedo();
    },
    [coalesceMs, trim, clearRedo]
  );

  /**
   * Pop the latest snapshot. Pass the state being replaced as `current` so it
   * can be re-applied with `redo`.
   */
  const undo = useCallback(
    (current?: T): T | null => {
      const snapshot = stackRef.current.pop();
      lastPushAtRef.current = 0;
      setCanUndo(stackRef.current.length > 0);
      if (snapshot === undefined) {
        return null;
      }
      if (current !== undefined) {
        redoStackRef.current.push(structuredClone(current));
        trim(redoStackRef.current);
        setCanRedo(true);
      }
      return snapshot;
    },
    [trim]
  );

  /** Re-apply the most recently undone state; `current` becomes undoable again. */
  const redo = useCallback(
    (current: T): T | null => {
      const snapshot = redoStackRef.current.pop();
      setCanRedo(redoStackRef.current.length > 0);
      if (snapshot === undefined) {
        return null;
      }
      stackRef.current.push(structuredClone(current));
      trim(stackRef.current);
      lastPushAtRef.current = 0;
      setCanUndo(true);
      return snapshot;
    },
    [trim]
  );

  const clear = useCallback(() => {
    stackRef.current = [];
    redoStackRef.current = [];
    lastPushAtRef.current = 0;
    setCanUndo(false);
    setCanRedo(false);
  }, []);

  return { push, undo, redo, clear, canUndo, canRedo };
}
