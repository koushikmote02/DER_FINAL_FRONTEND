/**
 * Backend-backed review log. Each mutation is optimistic: state updates
 * synchronously (with a temp id when creating) and the API call reconciles
 * in the background. On failure, the local state is rolled back.
 *
 * Mutator return values:
 *   addCitation/addNote → Promise<entry>  (entry is real after resolve)
 *   setCitationDecision/attachRef/updateNote/remove* → Promise<void>
 *
 * Components can `await` to chain operations on a freshly-created entry.
 * Internally, mutators that take an `id` resolve temp-ids to real-ids by
 * awaiting the create promise.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  createCitation,
  createNoteApi,
  deleteCitationApi,
  deleteNoteApi,
  listReviewLog,
  patchCitation,
  patchNoteApi,
} from '../api';
import { createLogger } from '@shared/lib/logger';
import type {
  AttachedRef,
  CitationEntry,
  CitationLineRect,
  Decision,
  NoteEntry,
  ReviewEntry,
} from '../types';

const log = createLogger('review', '#7a5af0');

interface AddCitationInput {
  fileId: string;
  fileName: string;
  page: number | null;
  sourceText: string;
  sourceY: number;
  sourceH: number;
  rects: CitationLineRect[];
}

interface AddNoteInput {
  fileId: string;
  fileName: string;
  page: number | null;
  sourceY: number;
  sourceH: number;
  text: string;
}

export interface Counts {
  approve: number;
  reject: number;
  hold: number;
  pending: number;
  notes: number;
  total: number;
}

interface ReviewLogValue {
  citations: ReadonlyArray<CitationEntry>;
  notes: ReadonlyArray<NoteEntry>;
  log: ReadonlyArray<ReviewEntry>;
  counts: Counts;
  loading: boolean;
  error: Error | null;
  addCitation: (input: AddCitationInput) => Promise<CitationEntry>;
  setCitationDecision: (id: string, decision: Decision | null) => Promise<void>;
  attachRef: (citationId: string, ref: AttachedRef) => Promise<void>;
  removeCitation: (id: string) => Promise<void>;
  addNote: (input: AddNoteInput) => Promise<NoteEntry>;
  updateNote: (id: string, patch: Partial<Pick<NoteEntry, 'text'>>) => Promise<void>;
  removeNote: (id: string) => Promise<void>;
  findCitation: (fileId: string, sourceText: string) => CitationEntry | undefined;
  /** Force a re-fetch from backend. */
  refresh: () => Promise<void>;
}

const ReviewLogContext = createContext<ReviewLogValue | null>(null);

const TEMP_PREFIX = 'tmp_';
function uid(): string {
  return `${TEMP_PREFIX}${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}
function isTemp(id: string): boolean {
  return id.startsWith(TEMP_PREFIX);
}

function buildCounts(citations: ReadonlyArray<CitationEntry>, notes: ReadonlyArray<NoteEntry>): Counts {
  let approve = 0;
  let reject = 0;
  let hold = 0;
  let pending = 0;
  for (const c of citations) {
    if (c.decision === 'approve') approve += 1;
    else if (c.decision === 'reject') reject += 1;
    else if (c.decision === 'hold') hold += 1;
    else pending += 1;
  }
  return {
    approve,
    reject,
    hold,
    pending,
    notes: notes.length,
    total: approve + reject + hold + pending + notes.length,
  };
}

interface ProviderProps {
  projectId: string | undefined;
  children: ReactNode;
}

export function ReviewLogProvider({ projectId, children }: ProviderProps): JSX.Element {
  const [citations, setCitations] = useState<CitationEntry[]>([]);
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(projectId));
  const [error, setError] = useState<Error | null>(null);

  const citationsRef = useRef(citations);
  citationsRef.current = citations;
  const notesRef = useRef(notes);
  notesRef.current = notes;

  /** temp-id → promise that resolves to the real id once the create POST returns. */
  const tempToReal = useRef(new Map<string, Promise<string>>());

  const resolveId = useCallback(async (id: string): Promise<string> => {
    if (!isTemp(id)) return id;
    const promise = tempToReal.current.get(id);
    if (!promise) return id;
    return promise;
  }, []);

  // Initial load
  useEffect(() => {
    if (!projectId) {
      setCitations([]);
      setNotes([]);
      setLoading(false);
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    listReviewLog(projectId, ctrl.signal)
      .then((entries) => {
        if (ctrl.signal.aborted) return;
        const cs: CitationEntry[] = [];
        const ns: NoteEntry[] = [];
        for (const e of entries) {
          if (e.kind === 'citation') cs.push(e);
          else ns.push(e);
        }
        setCitations(cs);
        setNotes(ns);
        setError(null);
        log.info(`hydrated project ${projectId} → ${cs.length} citations, ${ns.length} notes`);
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        const e = err instanceof Error ? err : new Error(String(err));
        setError(e);
        log.error('hydrate failed', err);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [projectId]);

  const refresh = useCallback(async (): Promise<void> => {
    if (!projectId) return;
    try {
      const entries = await listReviewLog(projectId);
      const cs: CitationEntry[] = [];
      const ns: NoteEntry[] = [];
      for (const e of entries) {
        if (e.kind === 'citation') cs.push(e);
        else ns.push(e);
      }
      setCitations(cs);
      setNotes(ns);
    } catch (err) {
      log.error('refresh failed', err);
    }
  }, [projectId]);

  const addCitation = useCallback(
    async (input: AddCitationInput): Promise<CitationEntry> => {
      if (!projectId) throw new Error('No active project');
      const tempId = uid();
      const now = new Date().toISOString();
      const optimistic: CitationEntry = {
        kind: 'citation',
        id: tempId,
        fileId: input.fileId,
        fileName: input.fileName,
        page: input.page,
        sourceText: input.sourceText,
        sourceY: input.sourceY,
        sourceH: input.sourceH,
        rects: input.rects,
        decision: null,
        refs: [],
        createdAt: now,
        updatedAt: now,
      };
      setCitations((prev) => [...prev, optimistic]);

      const promise = (async (): Promise<string> => {
        try {
          const real = await createCitation(projectId, {
            fileId: input.fileId,
            page: input.page,
            sourceText: input.sourceText,
            sourceY: input.sourceY,
            sourceH: input.sourceH,
            rects: input.rects,
          });
          setCitations((prev) => prev.map((c) => (c.id === tempId ? real : c)));
          tempToReal.current.delete(tempId);
          return real.id;
        } catch (err) {
          setCitations((prev) => prev.filter((c) => c.id !== tempId));
          tempToReal.current.delete(tempId);
          log.error('addCitation failed', err);
          throw err;
        }
      })();
      tempToReal.current.set(tempId, promise);
      // Return an entry whose .id may be temporary; consumers using it for
      // chained mutators go through resolveId() to wait for real id.
      return optimistic;
    },
    [projectId],
  );

  const setCitationDecision = useCallback(
    async (id: string, decision: Decision | null): Promise<void> => {
      const realId = await resolveId(id);
      // Use functional setState to read the latest citation list — avoids the
      // race where citationsRef hasn't flushed yet after a fresh addCitation.
      let originalDecision: Decision | null | undefined;
      let currentRefs: AttachedRef[] = [];
      setCitations((prev) => {
        const found = prev.find((c) => c.id === realId);
        if (!found) return prev;
        originalDecision = found.decision;
        currentRefs = found.refs;
        return prev.map((c) =>
          c.id === realId
            ? { ...c, decision, updatedAt: new Date().toISOString() }
            : c,
        );
      });
      if (originalDecision === undefined) return;
      try {
        // Send refs alongside decision so backends that whole-row-replace on
        // PATCH (rather than column-merge) don't blank out attached refs.
        const updated = await patchCitation(realId, { decision, refs: currentRefs });
        setCitations((prev) =>
          prev.map((c) =>
            c.id === realId
              ? {
                  ...c,
                  decision: updated.decision,
                  refs: updated.refs && updated.refs.length > 0 ? updated.refs : c.refs,
                  updatedAt: updated.updatedAt,
                }
              : c,
          ),
        );
      } catch (err) {
        setCitations((prev) =>
          prev.map((c) => (c.id === realId ? { ...c, decision: originalDecision ?? null } : c)),
        );
        log.error('setCitationDecision failed', err);
        throw err;
      }
    },
    [resolveId],
  );

  const attachRef = useCallback(
    async (citationId: string, ref: AttachedRef): Promise<void> => {
      const realId = await resolveId(citationId);
      let computedRefs: AttachedRef[] | null = null;
      let currentDecision: Decision | null = null;
      setCitations((prev) => {
        const found = prev.find((c) => c.id === realId);
        if (!found) return prev;
        computedRefs = [...found.refs, ref];
        currentDecision = found.decision;
        return prev.map((c) =>
          c.id === realId
            ? { ...c, refs: computedRefs as AttachedRef[], updatedAt: new Date().toISOString() }
            : c,
        );
      });
      if (!computedRefs) return;
      try {
        // Send decision alongside refs so backends that whole-row-replace on
        // PATCH don't blank out the existing decision.
        const updated = await patchCitation(realId, {
          refs: computedRefs,
          decision: currentDecision,
        });
        setCitations((prev) =>
          prev.map((c) =>
            c.id === realId
              ? {
                  ...c,
                  refs: updated.refs && updated.refs.length > 0 ? updated.refs : (computedRefs as AttachedRef[]),
                  decision: updated.decision ?? c.decision,
                  updatedAt: updated.updatedAt,
                }
              : c,
          ),
        );
      } catch (err) {
        setCitations((prev) =>
          prev.map((c) =>
            c.id === realId ? { ...c, refs: c.refs.filter((r) => r !== ref) } : c,
          ),
        );
        log.error('attachRef failed', err);
        throw err;
      }
    },
    [resolveId],
  );

  const removeCitation = useCallback(
    async (id: string): Promise<void> => {
      const realId = await resolveId(id);
      let removed: CitationEntry | undefined;
      setCitations((prev) => {
        removed = prev.find((c) => c.id === realId);
        if (!removed) return prev;
        return prev.filter((c) => c.id !== realId);
      });
      if (!removed) return;
      const original = removed;
      try {
        await deleteCitationApi(realId);
      } catch (err) {
        setCitations((prev) => [...prev, original]);
        log.error('removeCitation failed', err);
        throw err;
      }
    },
    [resolveId],
  );

  const addNote = useCallback(
    async (input: AddNoteInput): Promise<NoteEntry> => {
      if (!projectId) throw new Error('No active project');
      const tempId = uid();
      const now = new Date().toISOString();
      const optimistic: NoteEntry = {
        kind: 'note',
        id: tempId,
        fileId: input.fileId,
        fileName: input.fileName,
        page: input.page,
        sourceY: input.sourceY,
        sourceH: input.sourceH,
        text: input.text,
        createdAt: now,
        updatedAt: now,
      };
      setNotes((prev) => [...prev, optimistic]);

      const promise = (async (): Promise<string> => {
        try {
          const real = await createNoteApi(projectId, {
            fileId: input.fileId,
            page: input.page,
            sourceY: input.sourceY,
            sourceH: input.sourceH,
            text: input.text,
          });
          setNotes((prev) => prev.map((n) => (n.id === tempId ? real : n)));
          tempToReal.current.delete(tempId);
          return real.id;
        } catch (err) {
          setNotes((prev) => prev.filter((n) => n.id !== tempId));
          tempToReal.current.delete(tempId);
          log.error('addNote failed', err);
          throw err;
        }
      })();
      tempToReal.current.set(tempId, promise);
      return optimistic;
    },
    [projectId],
  );

  const updateNote = useCallback(
    async (id: string, patch: Partial<Pick<NoteEntry, 'text'>>): Promise<void> => {
      const realId = await resolveId(id);
      const original = notesRef.current.find((n) => n.id === realId);
      if (!original) return;
      const next = { ...original, ...patch, updatedAt: new Date().toISOString() };
      setNotes((prev) => prev.map((n) => (n.id === realId ? next : n)));
      try {
        if (patch.text !== undefined) {
          const updated = await patchNoteApi(realId, { text: patch.text });
          setNotes((prev) => prev.map((n) => (n.id === realId ? updated : n)));
        }
      } catch (err) {
        setNotes((prev) => prev.map((n) => (n.id === realId ? original : n)));
        log.error('updateNote failed', err);
        throw err;
      }
    },
    [resolveId],
  );

  const removeNote = useCallback(
    async (id: string): Promise<void> => {
      const realId = await resolveId(id);
      const original = notesRef.current.find((n) => n.id === realId);
      if (!original) return;
      setNotes((prev) => prev.filter((n) => n.id !== realId));
      try {
        await deleteNoteApi(realId);
      } catch (err) {
        setNotes((prev) => [...prev, original]);
        log.error('removeNote failed', err);
        throw err;
      }
    },
    [resolveId],
  );

  const findCitation = useCallback(
    (fileId: string, sourceText: string): CitationEntry | undefined =>
      citationsRef.current.find((c) => c.fileId === fileId && c.sourceText === sourceText),
    [],
  );

  const merged = useMemo<ReadonlyArray<ReviewEntry>>(() => {
    const out: ReviewEntry[] = [...citations, ...notes];
    out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return out;
  }, [citations, notes]);

  const counts = useMemo(() => buildCounts(citations, notes), [citations, notes]);

  const value = useMemo<ReviewLogValue>(
    () => ({
      citations,
      notes,
      log: merged,
      counts,
      loading,
      error,
      addCitation,
      setCitationDecision,
      attachRef,
      removeCitation,
      addNote,
      updateNote,
      removeNote,
      findCitation,
      refresh,
    }),
    [
      citations,
      notes,
      merged,
      counts,
      loading,
      error,
      addCitation,
      setCitationDecision,
      attachRef,
      removeCitation,
      addNote,
      updateNote,
      removeNote,
      findCitation,
      refresh,
    ],
  );

  return <ReviewLogContext.Provider value={value}>{children}</ReviewLogContext.Provider>;
}

export function useReviewLog(): ReviewLogValue {
  const ctx = useContext(ReviewLogContext);
  if (!ctx) {
    throw new Error('useReviewLog must be used within a <ReviewLogProvider>');
  }
  return ctx;
}
