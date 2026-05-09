/**
 * Review feature — API layer.
 * Single place where every citation/note/regulation/log endpoint lives.
 */

import { api, apiUpload, BASE_URL } from '@shared/lib/api';

import type {
  AttachedRef,
  CitationEntry,
  Decision,
  NoteEntry,
  ReviewEntry,
  UserRegulation,
} from './types';

// ── Log ────────────────────────────────────────────────────────────────────────

export function listReviewLog(projectId: string, signal?: AbortSignal): Promise<ReviewEntry[]> {
  return api<ReviewEntry[]>(`/projects/${projectId}/log`, { signal });
}

// ── Citations ──────────────────────────────────────────────────────────────────

export interface CreateCitationInput {
  fileId: string;
  page: number | null;
  sourceText: string;
  sourceY: number;
  sourceH: number;
  rects: ReadonlyArray<{ x: number; y: number; w: number; h: number }>;
}

export interface PatchCitationInput {
  decision?: Decision | null;
  refs?: AttachedRef[];
}

export function createCitation(
  projectId: string,
  input: CreateCitationInput,
): Promise<CitationEntry> {
  return api<CitationEntry>(`/projects/${projectId}/citations`, { method: 'POST', json: input });
}

export function patchCitation(
  citationId: string,
  patch: PatchCitationInput,
): Promise<CitationEntry> {
  return api<CitationEntry>(`/citations/${citationId}`, { method: 'PATCH', json: patch });
}

export function deleteCitationApi(citationId: string): Promise<{ ok: boolean }> {
  return api<{ ok: boolean }>(`/citations/${citationId}`, { method: 'DELETE' });
}

// ── Notes ──────────────────────────────────────────────────────────────────────

export interface CreateNoteInput {
  fileId: string;
  page: number | null;
  sourceY: number;
  sourceH: number;
  text: string;
}

export function createNoteApi(projectId: string, input: CreateNoteInput): Promise<NoteEntry> {
  return api<NoteEntry>(`/projects/${projectId}/notes`, { method: 'POST', json: input });
}

export function patchNoteApi(noteId: string, patch: { text: string }): Promise<NoteEntry> {
  return api<NoteEntry>(`/notes/${noteId}`, { method: 'PATCH', json: patch });
}

export function deleteNoteApi(noteId: string): Promise<{ ok: boolean }> {
  return api<{ ok: boolean }>(`/notes/${noteId}`, { method: 'DELETE' });
}

// ── Regulations ────────────────────────────────────────────────────────────────

export function listRegulations(signal?: AbortSignal): Promise<UserRegulation[]> {
  return api<UserRegulation[]>(`/regulations`, { signal });
}

/**
 * Backend returns an array (multipart upload may carry many files); we accept
 * a single File and take the first returned item.
 */
export async function uploadRegulation(file: File): Promise<UserRegulation> {
  const fd = new FormData();
  fd.append('file', file, file.name);
  const result = await apiUpload<UserRegulation[] | UserRegulation>(`/regulations`, fd);
  if (Array.isArray(result)) {
    if (!result[0]) throw new Error('Regulation upload returned empty array');
    return result[0];
  }
  return result;
}

export function deleteRegulationApi(id: string): Promise<{ ok: boolean }> {
  return api<{ ok: boolean }>(`/regulations/${id}`, { method: 'DELETE' });
}

// ── External search (AC / FR / regulations.gov) ────────────────────────────────

export interface FindAcMeta {
  ac: string;
  key: string;
  documentId: number;
  url: string;
}

export function findAcMeta(ac: string, signal?: AbortSignal): Promise<FindAcMeta> {
  return api<FindAcMeta>(`/forms/find?ac=${encodeURIComponent(ac)}&meta=1`, { signal });
}

/** Backend-proxied AC PDF URL for direct PDF.js / embed consumption. */
export function acPdfUrl(ac: string, token: string | null): string {
  const t = token ? `&token=${encodeURIComponent(token)}` : '';
  return `${BASE_URL}/forms/find?ac=${encodeURIComponent(ac)}${t}`;
}

export interface FrSearchResult {
  document_number: string;
  title: string;
  type: string;
  publication_date: string;
  html_url: string;
  pdf_url?: string | null;
  abstract?: string | null;
}

export interface FrSearchResponse {
  count: number;
  total_pages: number;
  results: FrSearchResult[];
}

export function searchFederalRegister(
  q: string,
  signal?: AbortSignal,
): Promise<FrSearchResponse> {
  return api<FrSearchResponse>(
    `/external/federal-register?q=${encodeURIComponent(q)}&per_page=10`,
    { signal },
  );
}

export interface RegSearchResult {
  id: string;
  type: string;
  attributes: {
    title: string;
    documentType: string;
    agencyId: string;
    postedDate: string;
  };
  links: { self: string };
}

export interface RegSearchResponse {
  data: RegSearchResult[];
  meta?: { totalElements?: number };
}

export function searchRegulationsGov(
  q: string,
  signal?: AbortSignal,
): Promise<RegSearchResponse> {
  return api<RegSearchResponse>(
    `/external/regulations/documents?q=${encodeURIComponent(q)}&page_size=10`,
    { signal },
  );
}
