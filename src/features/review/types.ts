import type { FileKind } from '@shared/index';

export type { FileKind };

/**
 * UI status palette key. Matches backend `decision` enum exactly.
 * `note` is a UI palette entry only — never a decision value on a citation.
 */
export type ReviewStatusKey = 'approved' | 'rejected' | 'hold' | 'note';

export interface ReviewStatus {
  label: string;
  color: string;
  soft: string;
  symbol: string;
}

/** Backend `decision` column values. `null` = pending review. */
export type Decision = 'approve' | 'reject' | 'hold';

export interface ReviewFile {
  id: string;
  name: string;
  url: string;
  kind: FileKind;
  flagged: number;
}

export interface ReviewClause {
  ref: string;
  text: string;
}

export interface ReviewForm {
  id: string;
  code: string;
  title: string;
  loaded: boolean;
  clauses: ReviewClause[];
}

/** Legacy snapshot annotation type used by ExportPreview placeholder. */
export interface ReviewAnnotation {
  id: string;
  fileId: string;
  page: number;
  status: ReviewStatusKey;
  note: string;
  clause: string;
  y: number;
  h: number;
  time: string;
}

export interface ReviewVersion {
  v: string;
  label: string;
  author: string;
  when: string;
  changes: number;
  current?: boolean;
}

/** A reference quote attached to a CitationEntry from a regulation PDF. */
export interface AttachedRef {
  text: string;
  fromName: string;
  fromId?: string;
  page?: number;
}

/** Per-line highlight band on the source PDF. */
export interface CitationLineRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A user-recorded review action: highlight + decision + attached refs. */
export interface CitationEntry {
  kind: 'citation';
  id: string;
  fileId: string;
  fileName: string;
  page: number | null;
  sourceText: string;
  sourceY: number;
  sourceH: number;
  rects: CitationLineRect[];
  decision: Decision | null;
  refs: AttachedRef[];
  createdAt: string;
  updatedAt: string;
}

/** Note anchored to a highlighted span in a document. Renders in the right
 *  margin of the PDF and scrolls with the document — visible only when the
 *  anchored text is in viewport. */
export interface NoteEntry {
  kind: 'note';
  id: string;
  fileId: string;
  fileName: string;
  page: number | null;
  sourceY: number;
  sourceH: number;
  text: string;
  createdAt: string;
  updatedAt: string;
}

/** Anything the tracker can show. */
export type ReviewEntry = CitationEntry | NoteEntry;

/** In-flight selection that has been pinned but not yet decided / cited. */
export interface PendingSelection {
  fileId: string;
  fileName: string;
  page: number | null;
  text: string;
  sourceY: number;
  sourceH: number;
  rects: CitationLineRect[];
  rect: DOMRect;
}

export interface DraftNote {
  fileId: string;
  fileName: string;
  page: number | null;
  sourceY: number;
  sourceH: number;
  text: string;
}

export interface UserRegulation {
  id: string;
  name: string;
  url: string;
  /** Short identifier (e.g. "27-1B", "8130-9", "25.1309"). Optional for
   *  backwards-compat with the older /regulations upload payload. */
  code?: string;
  /** Where the reg came from. */
  source?: 'ac' | 'faa-form' | 'fr-doc' | 'cfr-section' | 'cfr-part' | 'regulations-doc' | 'upload';
  /** Original source URL (FAA/govinfo/eCFR/etc.). */
  sourceUrl?: string;
  /** True when the backend has cached the PDF bytes locally and `url` points
   *  at `/api/regulations/<id>/file`. */
  cached?: boolean;
  /** ISO timestamp of project attach. */
  addedAt?: string;
  /** Set to `true` on the response of the attach endpoint. */
  attached?: boolean;
}
