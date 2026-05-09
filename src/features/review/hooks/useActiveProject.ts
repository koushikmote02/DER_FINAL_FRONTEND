import { useEffect, useState } from 'react';

import { detectFileKind } from '@shared/index';
import type { ProjectDetail } from '@shared/index';
import { api, fileUrl } from '@shared/lib/api';

import type { ReviewFile } from '../types';

export interface ActiveProjectState {
  files: ReadonlyArray<ReviewFile>;
  projectName: string | null;
  activeFileId: string;
  loading: boolean;
  error: Error | null;
}

/**
 * Fetches `GET /api/projects/:id` and adapts the file list for the workspace.
 * `fileUrl(id)` returns a token-stamped URL the PDF/DOCX viewers fetch directly.
 * Returns empty file list while loading or on error so the workspace renders
 * with a placeholder rather than crashing.
 */
export function useActiveProject(projectId: string | undefined): ActiveProjectState {
  const [files, setFiles] = useState<ReadonlyArray<ReviewFile>>([]);
  const [projectName, setProjectName] = useState<string | null>(null);
  const [activeFileId, setActiveFileId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(Boolean(projectId));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!projectId) {
      setFiles([]);
      setProjectName(null);
      setActiveFileId('');
      setLoading(false);
      setError(new Error('Missing project id'));
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    (async (): Promise<void> => {
      try {
        const detail = await api<ProjectDetail>(`/projects/${projectId}`, {
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        const resolved: ReviewFile[] = (detail.files ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          url: fileUrl(f.id),
          kind: detectFileKind(f.name) ?? f.kind ?? 'file',
          flagged: f.flagged ?? 0,
        }));
        const firstRenderable = resolved.find((f) => f.kind !== 'file') ?? resolved[0];
        setFiles(resolved);
        setProjectName(detail.name);
        setActiveFileId(firstRenderable?.id ?? '');
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    })();
    return (): void => ctrl.abort();
  }, [projectId]);

  return { files, projectName, activeFileId, loading, error };
}
