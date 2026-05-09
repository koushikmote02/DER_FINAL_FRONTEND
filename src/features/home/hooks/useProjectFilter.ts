import { useMemo, useState } from 'react';

import type { Project, ProjectTag } from '../types';

export type Filter = 'all' | ProjectTag;

export interface ProjectFilterApi {
  query: string;
  setQuery: (v: string) => void;
  filter: Filter;
  setFilter: (v: Filter) => void;
  filtered: ReadonlyArray<Project>;
}

export function useProjectFilter(projects: ReadonlyArray<Project>): ProjectFilterApi {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const filtered = useMemo(() => {
    let r = projects;
    if (filter !== 'all') r = r.filter((p) => p.tag === filter);
    const q = query.trim().toLowerCase();
    if (q) r = r.filter((p) => p.name.toLowerCase().includes(q));
    return r;
  }, [projects, filter, query]);

  return { query, setQuery, filter, setFilter, filtered };
}
