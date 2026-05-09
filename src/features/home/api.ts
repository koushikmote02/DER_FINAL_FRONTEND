/**
 * Home feature — API layer.
 * Single place where every project endpoint lives; hooks call into here so
 * components stay free of fetch logic.
 */

import { api, apiUpload } from '@shared/lib/api';

import type { CreateProjectInput, Project, ProjectFile } from './types';

export function listProjects(signal?: AbortSignal): Promise<Project[]> {
  return api<Project[]>('/projects', { signal });
}

export function createProject(input: CreateProjectInput): Promise<Project> {
  return api<Project>('/projects', { method: 'POST', json: input });
}

/**
 * Bump `openedAt` to NOW on the server.
 * Backend convention: PATCH with empty body → server `SET opened_at = NOW()`.
 * Fire-and-forget — caller does not need to await.
 */
export function touchProject(id: string): Promise<Project> {
  return api<Project>(`/projects/${id}`, { method: 'PATCH', json: {} });
}

export function deleteProject(id: string): Promise<{ ok: boolean }> {
  return api<{ ok: boolean }>(`/projects/${id}`, { method: 'DELETE' });
}

export function uploadProjectFiles(
  projectId: string,
  files: File[],
): Promise<ProjectFile[]> {
  const fd = new FormData();
  for (const f of files) {
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
    fd.append('file', f, path && path.length > 0 ? path : f.name);
  }
  return apiUpload<ProjectFile[]>(`/projects/${projectId}/files`, fd);
}
