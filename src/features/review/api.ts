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

// ── Project-attached regulations ──────────────────────────────────────────────
// Backend persists any search top hit (AC / FAA form / FR doc / eCFR section /
// regulations.gov doc) into the global `regulations` catalog and links it to
// the project via a junction row. The reference drawer's tab list is sourced
// from `listProjectRegulations`.

export type AttachRegulationKind =
  | 'ac'
  | 'faa-form'
  | 'fr-doc'
  | 'cfr-section'
  | 'cfr-part'
  | 'regulations-doc';

export interface AttachRegulationInput {
  kind: AttachRegulationKind;
  /** AC number, form code, FR doc number, CFR citation, etc. */
  identifier: string;
  title?: string;
  sourceUrl?: string;
}

export function attachProjectRegulation(
  projectId: string,
  input: AttachRegulationInput,
): Promise<UserRegulation> {
  return api<UserRegulation>(`/projects/${projectId}/regulations/attach`, {
    method: 'POST',
    json: input,
  });
}

export function listProjectRegulations(
  projectId: string,
  signal?: AbortSignal,
): Promise<UserRegulation[]> {
  return api<UserRegulation[]>(`/projects/${projectId}/regulations`, { signal });
}

export function detachProjectRegulation(
  projectId: string,
  regulationId: string,
): Promise<{ ok: boolean }> {
  return api<{ ok: boolean }>(`/projects/${projectId}/regulations/${regulationId}`, {
    method: 'DELETE',
  });
}

// ── External search ────────────────────────────────────────────────────────────

/** Backend-proxied AC PDF URL for direct PDF.js / embed consumption. */
export function acPdfUrl(ac: string, token: string | null): string {
  const t = token ? `&token=${encodeURIComponent(token)}` : '';
  return `${BASE_URL}/forms/find?ac=${encodeURIComponent(ac)}${t}`;
}

/**
 * Backend-cached CFR Part PDF endpoint. Pass either a part code (`"25"`) or
 * a section citation (`"25.1309"`); backend infers the part from the
 * section. Title defaults to 14 (FAA aviation). Token in query because
 * `<embed>` cannot send Authorization headers; PDF.js can but the same URL
 * works for both.
 */
export function cfrPdfUrl(
  ident: string,
  token: string | null,
  title: number = 14,
): string {
  const t = token ? `&token=${encodeURIComponent(token)}` : '';
  const key = ident.includes('.') ? 'section' : 'part';
  return `${BASE_URL}/external/cfr/pdf?title=${title}&${key}=${encodeURIComponent(ident)}${t}`;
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

// ── Unified search ────────────────────────────────────────────────────────────
// Backend dispatches to AC find / FAA forms / FR doc / regulations.gov doc /
// eCFR section/part / full-text and returns an enriched `top` with content
// data ready to render (cache hits, direct PDF urls, abstracts, etc.).

export type UnifiedSearchDetected =
  | 'cfr-section'
  | 'cfr-part'
  | 'ac-number'
  | 'faa-form'
  | 'fr-doc-number'
  | 'regulations-doc-id'
  | 'fulltext'
  | 'empty';

/** Enriched top hit. Discriminated by `kind`; fields are best-effort optional
 *  so the renderer can fall back gracefully. */
export interface UnifiedSearchTop {
  kind: string;
  label: string;
  url: string;
  /** Where to fetch the source PDF when not cached (e.g. FAA AC catalog page). */
  metaUrl?: string;
  /** Public HTML landing page (Federal Register, regulations.gov, etc.). */
  htmlUrl?: string;
  /** AC-specific: 'hit' when backend already cached the PDF; URL is the
   *  proxied `/regulations/<id>/file`. 'miss' when only the source URL was
   *  resolved and the user will hit the FAA host directly via `url`. */
  cache?: 'hit' | 'miss';
  /** FAA form-specific: false → backend couldn't resolve a direct PDF and
   *  `catalogUrl` should be opened in a new tab instead. */
  exists?: boolean;
  catalogUrl?: string;
  /** AC-specific extras the backend may surface alongside `url`. */
  documentId?: number;
  /** FR-doc extras. */
  pdfUrl?: string;
  publicationDate?: string;
  abstract?: string;
  /** regulations.gov doc extras. */
  docType?: string;
  subtype?: string;
  postedDate?: string;
}

export interface UnifiedCfrHit {
  title: number;
  section: string;
  part: string;
  url: string;
  label: string;
  date?: string;
  ecfrXmlUrl?: string;
  /** Backend-cached CFR Part PDF endpoint (e.g.
   *  `/api/external/cfr/pdf?title=14&part=25`). Present once the lazy
   *  govinfo cache is warm. Accepts `&token=<jwt>` since iframes / embeds
   *  can't send Authorization headers. */
  pdfUrl?: string;
}

export interface UnifiedSearchResponse {
  q: string;
  detected: UnifiedSearchDetected;
  top: UnifiedSearchTop | null;
  results: {
    cfr: UnifiedCfrHit | null;
    federalRegister: { count: number; results: FrSearchResult[]; description?: string };
    regulations: { data: RegSearchResult[] };
  };
}

export function searchUnified(
  q: string,
  signal?: AbortSignal,
  limit: number = 10,
): Promise<UnifiedSearchResponse> {
  return api<UnifiedSearchResponse>(
    `/search?q=${encodeURIComponent(q)}&limit=${limit}`,
    { signal },
  );
}
