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

/** Backend-proxied AC PDF URL for direct PDF.js / embed consumption.
 *  When `opts.asOf` (YYYY-MM-DD) is set the backend serves the AC revision in
 *  force on that date instead of the latest. */
export function acPdfUrl(
  ac: string,
  token: string | null,
  opts?: { asOf?: string },
): string {
  const t = token ? `&token=${encodeURIComponent(token)}` : '';
  const a = opts?.asOf ? `&as_of=${encodeURIComponent(opts.asOf)}` : '';
  return `${BASE_URL}/forms/find?ac=${encodeURIComponent(ac)}${a}${t}`;
}

/**
 * One change-level edition of an AC, as listed by the FAA detail page.
 * `highChange` is the highest change number folded in (the "1 thru N" N), not
 * a calendar year — the FAA doesn't stamp years on the detail page, so the UI
 * must surface "changes 1 thru N", never "20NN edition".
 */
export interface AcEdition {
  /** e.g. "AC 27-1B with changes 1 thru 9 included". */
  label: string;
  highChange: number | null;
  /** True for the most-recent edition (first in the returned list). */
  latest: boolean;
  /** Backend proxy path (`/api/forms/find?ac=...&edition=...`). Reconstruct
   *  the embed URL via `acEditionPdfUrl` rather than using this directly — it
   *  bakes in `/api` and would miss a `VITE_API_URL` cross-origin override. */
  url: string;
  /** Raw faa.gov PDF URL for this edition. */
  sourceUrl: string;
}

/**
 * Result of {@link fetchAcEditions}. `editions` is the newest-first list; the
 * top-level point-in-time fields are present only when `as_of` was passed and
 * the backend resolved (or attempted to resolve) a historical revision:
 *  - `asOf`        — the date echoed back (the requested as-of).
 *  - `revision`    — the AC revision in force on that date (e.g. "AC 27-1B Chg 9").
 *  - `date`        — the publication/effective date of that revision.
 *  - `asOfResolved`— false when the backend fell back to the latest edition
 *                    because no historical revision matched the date.
 */
export interface AcEditionsResult {
  editions: AcEdition[];
  asOf?: string;
  revision?: string;
  date?: string;
  asOfResolved?: boolean;
}

/**
 * List the change-level editions the FAA keeps for an AC, newest first. Many
 * ACs return a single edition (no back-editions) — callers should hide the
 * picker unless `length > 1`. `ac` is the same value passed to `acPdfUrl`
 * (`reg.code ?? reg.name`).
 *
 * When `opts.asOf` (YYYY-MM-DD) is set the backend resolves the revision in
 * force on that date and echoes point-in-time metadata at the top level (see
 * {@link AcEditionsResult}). Signature is `(ac, opts?, signal?)` so existing
 * two-arg `fetchAcEditions(ac, signal)` call sites must move the signal to the
 * third slot.
 */
export async function fetchAcEditions(
  ac: string,
  opts?: { asOf?: string },
  signal?: AbortSignal,
): Promise<AcEditionsResult> {
  const a = opts?.asOf ? `&as_of=${encodeURIComponent(opts.asOf)}` : '';
  return api<AcEditionsResult>(`/forms/editions?ac=${encodeURIComponent(ac)}${a}`, { signal });
}

/**
 * Backend-proxied PDF URL for a specific AC edition. Built from `BASE_URL` +
 * the edition's raw faa.gov `sourceUrl` (the `edition` param), so it honors a
 * `VITE_API_URL` override the same way `acPdfUrl` does. Token in query for
 * `<embed>` parity; PdfCanvas also sends it as a header.
 */
export function acEditionPdfUrl(
  ac: string,
  edition: AcEdition,
  token: string | null,
  opts?: { asOf?: string },
): string {
  const t = token ? `&token=${encodeURIComponent(token)}` : '';
  const a = opts?.asOf ? `&as_of=${encodeURIComponent(opts.asOf)}` : '';
  return `${BASE_URL}/forms/find?ac=${encodeURIComponent(ac)}&edition=${encodeURIComponent(
    edition.sourceUrl,
  )}${a}${t}`;
}

/**
 * Backend-cached CFR Part PDF endpoint. Pass either a part code (`"25"`) or
 * a section citation (`"25.1309"`); backend infers the part from the
 * section. Title defaults to 14 (FAA aviation). Token in query because
 * `<embed>` cannot send Authorization headers; PDF.js can but the same URL
 * works for both.
 *
 * When `opts.date` (YYYY-MM-DD) is set the backend serves the historical
 * point-in-time edition that was in force on that date instead of the latest.
 */
export function cfrPdfUrl(
  ident: string,
  token: string | null,
  title: number = 14,
  opts?: { date?: string },
): string {
  const t = token ? `&token=${encodeURIComponent(token)}` : '';
  const d = opts?.date ? `&date=${encodeURIComponent(opts.date)}` : '';
  const key = ident.includes('.') ? 'section' : 'part';
  return `${BASE_URL}/external/cfr/pdf?title=${title}&${key}=${encodeURIComponent(ident)}${d}${t}`;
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
  /** AC point-in-time extras, present when `as_of` was passed to the search.
   *  `revision` is the AC revision in force on the as-of date; `revisionDate`
   *  its effective date. `asOfResolved` is false when the backend fell back to
   *  the latest revision because nothing matched the date. `asOf` echoes the
   *  requested date. */
  revision?: string;
  revisionDate?: string;
  asOfResolved?: boolean;
  asOf?: string;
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

/** Backend-proxied DRS document PDF URL (streams via `/api/external/drs/file`).
 *  Token in query so a new tab / `<embed>` can authenticate. */
export function drsFileUrl(guid: string, token: string | null): string {
  const t = token ? `&token=${encodeURIComponent(token)}` : '';
  return `${BASE_URL}/external/drs/file?guid=${encodeURIComponent(guid)}${t}`;
}

/** One DRS (Dynamic Regulatory System) search hit, normalized by the backend. */
export interface DrsDoc {
  guid: string;
  documentNumber: string;
  title: string;
  docType: string;
  status: string;
  publishedDate: string;
  effectiveDate: string;
  cfrPart: string;
  mime: string;
  fileUrl: string;
}

/** One AI-selected search result: the backend ran the unified hits (DRS +
 *  Federal Register + Regulations.gov) through Groq, which picked the 3-5 most
 *  relevant to the query. `kind` decides how the UI opens it; `aiReason` is the
 *  model's one-line justification. DRS picks carry `guid`/`mime` (preview in
 *  app); FR/regulations picks carry `url` (open the source). */
export interface AiRankedItem {
  kind: 'drs' | 'fr' | 'regulations';
  title: string;
  subtitle?: string;
  aiReason: string;
  guid?: string;
  mime?: string;
  url?: string;
}

/** How the query-understanding layer read the query. */
export type SearchedAs = 'exact' | 'phrase' | 'part_number';

/** One validated citation from the robust pipeline (backend `search` module).
 *  Unlike {@link AiRankedItem} (an unverified re-rank of keyword hits), every
 *  routed result was resolved against its live source — invented ids are
 *  dropped. `url` is the in-app openable route; `matchedVia` says how it was
 *  found (`exact` id, `llm_router` NL→citation, `source_search` keyword
 *  fallback, or `mirror` part-number lookup). */
export interface RoutedResult {
  docId: string;
  docType: string;
  label: string;
  url?: string;
  sourceUrl?: string;
  matchedVia: 'exact' | 'llm_router' | 'source_search' | 'mirror';
  confidence?: number;
}

/** A graceful-degradation note carried on a still-200 response. */
export interface SearchDegradation {
  reason: string;
  message: string;
}

/** One typeahead suggestion from `/search/suggest`. */
export interface Suggestion {
  docId: string;
  docType: string;
  label: string;
  score: number;
}

export interface UnifiedSearchResponse {
  q: string;
  detected: UnifiedSearchDetected;
  top: UnifiedSearchTop | null;
  /** Broad intent classification (present on every response). */
  routing?: { searchedAs: SearchedAs };
  results: {
    cfr: UnifiedCfrHit | null;
    federalRegister: { count: number; results: FrSearchResult[]; description?: string };
    regulations: { data: RegSearchResult[] };
    /** DRS search slice — present when the backend reached DRS (folded into the
     *  single unified search bar). */
    drs?: { total: number; documents: DrsDoc[] };
    /** Groq AI top picks across all sources — empty/absent when AI is off or
     *  returned nothing. Rendered as the top "AI picks" group. */
    aiRanked?: AiRankedItem[];
    /** Validated NL→citation matches (present for phrase queries). Higher-signal
     *  than `aiRanked` — each was resolved live before display. */
    routed?: RoutedResult[];
  };
  /** LLM candidates that failed the hallucination guard (surfaced for phrase
   *  queries; usually empty). */
  droppedCandidates?: string[];
  /** Non-fatal degradations (e.g. AI routing unavailable → keyword fallback). */
  degradations?: SearchDegradation[];
}

/** Robust-pipeline response (`GET /api/search/route`). */
export interface SearchNlResponse {
  query: string;
  searchedAs: SearchedAs;
  results: RoutedResult[];
  droppedCandidates?: string[];
  degradations?: SearchDegradation[];
}

export function searchUnified(
  q: string,
  signal?: AbortSignal,
  limit: number = 10,
  opts?: { asOf?: string; mode?: SearchedAs },
): Promise<UnifiedSearchResponse> {
  const a = opts?.asOf ? `&as_of=${encodeURIComponent(opts.asOf)}` : '';
  const m = opts?.mode ? `&mode=${encodeURIComponent(opts.mode)}` : '';
  return api<UnifiedSearchResponse>(
    `/search?q=${encodeURIComponent(q)}&limit=${limit}${a}${m}`,
    { signal },
  );
}

// ── Robust query-understanding endpoints (ported from DER_Search) ───────────────

/**
 * Robust search pipeline: classify → (exact resolve | part lookup | Groq
 * citation-routing → hallucination guard → keyword fallback). Returns only
 * live-validated results. `mode` forces `exact`/`phrase` routing.
 */
export function searchRoute(
  q: string,
  opts?: { mode?: SearchedAs },
  signal?: AbortSignal,
): Promise<SearchNlResponse> {
  const m = opts?.mode ? `&mode=${encodeURIComponent(opts.mode)}` : '';
  return api<SearchNlResponse>(`/search/route?q=${encodeURIComponent(q)}${m}`, { signal });
}

/**
 * Typeahead suggestions for the search bar. Combines the identifier patterns, a
 * curated common-id list, and the DB regulations catalog. Always resolves (empty
 * list when nothing matches) — never throws for emptiness.
 */
export async function fetchSuggestions(q: string, signal?: AbortSignal): Promise<Suggestion[]> {
  const r = await api<{ query: string; suggestions: Suggestion[] }>(
    `/search/suggest?q=${encodeURIComponent(q)}`,
    { signal },
  );
  return r.suggestions;
}
