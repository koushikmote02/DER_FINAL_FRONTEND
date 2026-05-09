import { useCallback, useEffect, useState } from 'react';

import { deleteProject, listProjects } from '../api';
import type { Project } from '../types';

export interface ProjectsState {
  data: ReadonlyArray<Project>;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
  /** Optimistic delete: drops from local list, then DELETEs. On failure,
   *  re-fetches from server to restore truth. */
  remove: (id: string) => Promise<void>;
}

/**
 * Project list with manual refresh. No global cache — list is small and
 * the route only mounts once per visit. Swap to tanstack-query later for
 * cross-route caching.
 */
export function useProjects(): ProjectsState {
  const [data, setData] = useState<ReadonlyArray<Project>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(async (signal?: AbortSignal): Promise<void> => {
    try {
      const list = await listProjects(signal);
      if (signal?.aborted) return;
      setData(list);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  const refresh = useCallback(() => load(), [load]);

  const remove = useCallback(
    async (id: string): Promise<void> => {
      const prev = data;
      setData(prev.filter((p) => p.id !== id));
      try {
        await deleteProject(id);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('[projects] delete failed', err);
        setData(prev);
        await load();
        throw err;
      }
    },
    [data, load],
  );

  return { data, loading, error, refresh, remove };
}
