import { Fragment, useEffect, useRef, useState } from 'react';

import { getToken } from '@shared/lib/api';
import type { ThemeTokens } from '@shared/index';

import {
  acEditionPdfUrl,
  acPdfUrl,
  cfrPdfUrl,
  drsFileUrl,
  fetchAcEditions,
  fetchSuggestions,
  searchUnified,
  type AcEdition,
  type AttachRegulationInput,
  type AttachRegulationKind,
  type RoutedResult,
  type Suggestion,
  type UnifiedSearchResponse,
} from '../api';
import type { AttachedRef, UserRegulation } from '../types';

import { DatePicker } from './DatePicker';
import { PdfCanvas } from './PdfCanvas';

interface RequestedReg {
  id?: string;
  scrollText?: string;
  nonce: number;
}

interface Props {
  open: boolean;
  T: ThemeTokens;
  sourceText?: string;
  regulations: ReadonlyArray<UserRegulation>;
  onClose: () => void;
  onAttach: (ref: AttachedRef) => void | Promise<void>;
  /** Upload a regulation file to the backend; resolves with the persisted record. */
  onAddRegulation: (file: File) => Promise<UserRegulation>;
  onWidthChange?: (w: number) => void;
  requestedReg: RequestedReg | null;
  /** Distance from the right viewport edge in workspace px. Defaults to 14.
   *  Marginalia bumps this when TrackerPanel is open so the drawer doesn't
   *  overlap the tracker. */
  rightOffset?: number;
  /** Cap the expanded width. Marginalia clamps this when tracker is open so
   *  PDF + drawer + tracker can all share the workspace without overlap. */
  maxWidth?: number;
  /** When true, the drawer is always expanded — no rail/hover-peek collapse.
   *  PDF + drawer + tracker share the workspace as side-by-side columns. */
  alwaysExpanded?: boolean;
  /** Force exact width (overrides internal drag state). Use to lock the
   *  drawer to a percentage of the viewport (e.g. 40%). */
  forceWidth?: number;
  /** Attach a search top-hit to the project. Parent (Marginalia) refetches
   *  the project regulation list on success so a new tab appears. */
  onAttachReg?: (input: AttachRegulationInput) => Promise<UserRegulation | null>;
  /** Detach an attached regulation from the project. Parent removes the
   *  reg from `regulations` on success so the tab disappears. */
  onDetachReg?: (regulationId: string) => Promise<void>;
}

interface RefSelection {
  text: string;
}

export function CitationDrawer({
  open,
  T,
  sourceText,
  regulations,
  onClose,
  onAttach,
  onAddRegulation,
  onWidthChange,
  requestedReg,
  rightOffset: _rightOffset = 14,
  maxWidth = 900,
  alwaysExpanded = false,
  forceWidth,
  onAttachReg,
  onDetachReg,
}: Props): JSX.Element {
  const [activeId, setActiveId] = useState<string | null>(regulations[0]?.id ?? null);
  const [refSelection, setRefSelection] = useState<RefSelection | null>(null);
  const [hoverPeek, setHoverPeek] = useState(false);
  const [width, setWidth] = useState(560);
  const [dragging, setDragging] = useState(false);
  const [scrollToText, setScrollToText] = useState<{ text: string; nonce: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<UnifiedSearchResponse | null>(null);

  // Typeahead suggestions (`/api/search/suggest`). Fetched debounced as the user
  // types; the dropdown shows while the input is focused and no results panel is
  // open. Clicking a suggestion fills the input and runs the search.
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const suggestAbort = useRef<AbortController | null>(null);

  // "As of" certification-basis date (YYYY-MM-DD). When non-empty, every
  // reg fetch (unified search, CFR PDF, AC PDF/editions) requests the
  // point-in-time / historical edition in force on that date instead of the
  // latest. Empty string = unset = latest (behavior unchanged).
  const [asOf, setAsOf] = useState('');
  // DRS document opened in the in-panel viewer overlay (renders PDF or HTML
  // inline instead of downloading / opening a new tab).
  const [drsPreview, setDrsPreview] = useState<{
    guid: string;
    url: string;
    title: string;
    mime: string;
  } | null>(null);
  const [drsIframeReady, setDrsIframeReady] = useState(false);

  const [attaching, setAttaching] = useState(false);
  const [detachingId, setDetachingId] = useState<string | null>(null);

  // Drawer-local zoom for the PDF viewer. Independent of Marginalia's
  // main-canvas zoom — sticky across tab switches so a user-chosen scale
  // (e.g. "150%") carries over to the next citation. Range 0.5–2.0, step 0.1.
  const [zoom, setZoom] = useState(1);
  const drawerFrameRef = useRef<HTMLDivElement | null>(null);
  // Measured intrinsic height of the PDF frame in CSS px (unscaled). The
  // sizing wrapper reserves `framePaintHeight * zoom` of vertical layout box
  // so the outer scroll wrapper sees the true scaled extent. Same pattern as
  // Marginalia's main canvas. 800px is a sensible pre-measure default; the
  // ResizeObserver below updates it on first paint and any subsequent reflow
  // (tab swap, PDF.js late page renders, etc.).
  const [framePaintHeight, setFramePaintHeight] = useState<number>(800);

  // AC back-edition picker. `editions` is lazily fetched the first time an AC
  // tab activates; null while unfetched/failed. `editionUrl` is the proxy URL
  // of a user-chosen back-edition (null = newest, the `acPdfUrl` default).
  // Both reset on every tab switch so a back-edition chosen on one AC can't
  // leak onto the next.
  const [editions, setEditions] = useState<AcEdition[] | null>(null);
  const [editionUrl, setEditionUrl] = useState<string | null>(null);
  // Point-in-time metadata echoed by the editions endpoint when `asOf` is set:
  // the resolved AC `revision` in force on the date, and `resolved=false` when
  // the backend fell back to latest. null when not in as-of mode / unfetched.
  const [acAsOfInfo, setAcAsOfInfo] = useState<
    { revision?: string; date?: string; resolved?: boolean } | null
  >(null);

  /** Backend labels cached ACs `faa-catalog` (the catalog the URL resolved
   *  against) rather than the documented `ac`. Treat both the same — match
   *  via `string` so the untyped `faa-catalog` label doesn't trip TS. */
  const isAcSource = (s?: string): boolean => s === 'ac' || s === 'faa-catalog';

  /** Map the unified-search detected/kind values to the attach endpoint's
   *  `kind` enum. Returns null when there's nothing to attach (eCFR HTML,
   *  fulltext, empty). */
  const toAttachKind = (
    top: UnifiedSearchResponse['top'],
    detected: UnifiedSearchResponse['detected'],
  ): AttachRegulationKind | null => {
    if (!top) return null;
    if (top.kind === 'ac' || detected === 'ac-number') return 'ac';
    if (top.kind === 'faa-form' || detected === 'faa-form') return 'faa-form';
    if (top.kind === 'fr-doc' || detected === 'fr-doc-number') return 'fr-doc';
    if (detected === 'regulations-doc-id') return 'regulations-doc';
    if (detected === 'cfr-section') return 'cfr-section';
    if (detected === 'cfr-part') return 'cfr-part';
    return null;
  };

  /** Attach a top hit to the project. Parent appends the returned reg to
   *  the tabs list. Returns true when something was attached. */
  const attachFromTop = async (
    top: NonNullable<UnifiedSearchResponse['top']>,
    detected: UnifiedSearchResponse['detected'],
  ): Promise<boolean> => {
    if (!onAttachReg) return false;
    const kind = toAttachKind(top, detected);
    if (!kind) return false;
    setAttaching(true);
    try {
      const reg = await onAttachReg({
        kind,
        identifier: top.label,
        title: top.label,
        sourceUrl: top.htmlUrl ?? top.url,
      });
      if (reg) {
        setActiveId(reg.id);
        return true;
      }
      return false;
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Attach failed');
      return false;
    } finally {
      setAttaching(false);
    }
  };

  /** Manual attach from the results-dropdown banner. Used when auto-attach
   *  didn't fire (e.g. backend returned no top, or onAttachReg wasn't ready). */
  const attachTop = async (): Promise<void> => {
    if (!results || !results.top || attaching) return;
    const ok = await attachFromTop(results.top, results.detected);
    if (ok) {
      setResults(null);
      setQuery('');
    }
  };

  const runSearch = async (raw: string): Promise<void> => {
    const q = raw.trim();
    if (!q || searching) return;
    setSearching(true);
    setSearchError(null);
    setResults(null);
    setShowSuggest(false);
    setSuggestions([]);
    try {
      const data = await searchUnified(q, undefined, 10, asOf ? { asOf } : undefined);
      // Auto-attach when the backend resolved an attachable top hit. No
      // click needed — search → see PDF. Backend dedupes so re-searching
      // the same form doesn't create dupes.
      if (data.top && toAttachKind(data.top, data.detected)) {
        const ok = await attachFromTop(data.top, data.detected);
        if (ok) {
          setQuery('');
          return;
        }
      }
      setResults(data);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setSearching(false);
    }
  };

  // Debounced typeahead: fetch suggestions as the query changes (≥2 chars).
  // Aborts the prior in-flight request; failures (abort/network) are silent.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || results) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      suggestAbort.current?.abort();
      const ctrl = new AbortController();
      suggestAbort.current = ctrl;
      fetchSuggestions(q, ctrl.signal)
        .then(setSuggestions)
        .catch(() => {
          /* abort / network — leave prior suggestions */
        });
    }, 180);
    return (): void => clearTimeout(t);
  }, [query, results]);

  useEffect(() => {
    if (!requestedReg) return;
    if (requestedReg.id) setActiveId(requestedReg.id);
    if (requestedReg.scrollText) {
      setScrollToText({ text: requestedReg.scrollText, nonce: requestedReg.nonce });
    }
  }, [requestedReg]);

  const expanded = alwaysExpanded || open || hoverPeek;

  // Pick a default once the regulation list hydrates. Don't snap an already-
  // chosen activeId back to the first reg — when a search loads an external
  // PDF the parent's `setExtraRegs` is one tick behind our local `setActiveId`,
  // and snapping here would race-erase the new selection.
  useEffect(() => {
    if (regulations.length && !activeId) {
      setActiveId(regulations[0]!.id);
    }
  }, [regulations, activeId]);

  useEffect(() => {
    if (!open) setRefSelection(null);
  }, [open]);

  // Sync internal width with parent-controlled forceWidth so the inner PDF
  // re-renders at the new column width when the parent resizes.
  useEffect(() => {
    if (forceWidth !== undefined && forceWidth !== width) {
      setWidth(forceWidth);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceWidth]);

  const asideRef = useRef<HTMLElement | null>(null);

  // Tab strip uses a visible 8px scrollbar (styled in globals.css via the
  // `.tab-row-scroll` class) — sufficient affordance, no chevrons needed.
  const tabRowRef = useRef<HTMLDivElement | null>(null);

  // Observe the PDF frame's intrinsic height so the sizing wrapper around
  // the scaled visual matches the painted extent. Re-runs when the active
  // regulation or the inner pdfW changes (both swap the rendered document).
  useEffect(() => {
    const frame = drawerFrameRef.current;
    if (!frame) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const h = entry.target instanceof HTMLElement
          ? entry.target.offsetHeight
          : entry.contentRect.height;
        if (h > 0) setFramePaintHeight(h);
      }
    });
    ro.observe(frame);
    if (frame.offsetHeight > 0) setFramePaintHeight(frame.offsetHeight);
    return (): void => ro.disconnect();
  }, [activeId, width]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent): void => {
      const rect = asideRef.current?.getBoundingClientRect();
      if (!rect) return;
      const w = Math.max(280, Math.min(maxWidth, rect.right - e.clientX));
      setWidth(w);
      onWidthChange?.(w);
    };
    const onUp = (): void => setDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return (): void => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging, maxWidth, onWidthChange]);

  const active = regulations.find((r) => r.id === activeId) ?? null;

  // Lazy-fetch the AC's back-editions when an AC tab activates; reset the
  // picker on every tab switch. Non-AC tabs clear both and skip the fetch.
  // The abort guard drops a stale in-flight list when the user switches tabs
  // before it resolves. A failed/empty fetch leaves `editions` null → no
  // picker, default-latest behavior preserved.
  useEffect(() => {
    setEditionUrl(null);
    setEditions(null);
    setAcAsOfInfo(null);
    if (!active || !isAcSource(active.source)) return;
    const ac = active.code ?? active.name;
    const ctrl = new AbortController();
    fetchAcEditions(ac, asOf ? { asOf } : undefined, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        setEditions(res.editions);
        if (asOf) {
          setAcAsOfInfo({
            revision: res.revision,
            date: res.date,
            resolved: res.asOfResolved,
          });
        }
      })
      .catch(() => {
        /* network/abort — leave picker hidden, fall back to latest */
      });
    return (): void => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, asOf]);

  // When a cert-basis date is active, the date resolves which AC revision is
  // shown — drop any manually-picked back-edition so it can't override the
  // date-resolved file. (The picker itself is hidden while `asOf` is set.)
  useEffect(() => {
    if (asOf) setEditionUrl(null);
  }, [asOf]);

  // Close the DRS preview overlay on Escape.
  useEffect(() => {
    if (!drsPreview) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setDrsPreview(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drsPreview]);

  const [uploading, setUploading] = useState(false);
  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploading(true);
    try {
      const reg = await onAddRegulation(file);
      setActiveId(reg.id);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[regulations] upload failed', err);
      window.alert(`Could not upload regulation: ${err instanceof Error ? err.message : err}`);
    } finally {
      setUploading(false);
    }
  };

  const railWidth = 32;
  const effectiveWidth = forceWidth ?? Math.min(width, maxWidth);
  // Width is driven by parent layout (aside fills 100%); kept for clarity.
  const _drawerWidth = expanded ? effectiveWidth : railWidth;
  void _drawerWidth;

  return (
    <Fragment>
      <aside
        ref={asideRef}
        onMouseEnter={() => setHoverPeek(true)}
        onMouseLeave={() => setHoverPeek(false)}
        style={{
          width: '100%',
          height: '100%',
          background: T.surface,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
          {!expanded && (
            <div
              style={{
                width: railWidth,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                paddingTop: 18,
                gap: 14,
              }}
            >
              <div
                style={{
                  writingMode: 'vertical-rl',
                  transform: 'rotate(180deg)',
                  fontFamily: T.mono,
                  fontSize: 9,
                  letterSpacing: '.32em',
                  color: T.muted,
                  textTransform: 'uppercase',
                  marginTop: 8,
                }}
              >
                References · {regulations.length}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  marginTop: 'auto',
                  marginBottom: 18,
                }}
              >
                {regulations.slice(0, 6).map((r) => (
                  <div
                    key={r.id}
                    title={r.name}
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: r.id === activeId ? T.accent : T.rule,
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {expanded && (
            <Fragment>
              <div
                onMouseDown={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: 0,
                  width: 6,
                  cursor: 'ew-resize',
                  background: dragging ? T.accent : 'transparent',
                  zIndex: 5,
                  transition: 'background 120ms',
                }}
                onMouseEnter={(e) => {
                  if (!dragging) e.currentTarget.style.background = T.rule;
                }}
                onMouseLeave={(e) => {
                  if (!dragging) e.currentTarget.style.background = 'transparent';
                }}
              />

              {sourceText && (
                <div
                  style={{
                    padding: '14px 22px',
                    borderBottom: `1px solid ${T.rule}`,
                    background: T.bg,
                  }}
                >
                  <div
                    style={{
                      fontFamily: T.mono,
                      fontSize: 8,
                      letterSpacing: '.22em',
                      color: T.faint,
                      textTransform: 'uppercase',
                      marginBottom: 6,
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>Selected source</span>
                    <span>{sourceText.length} chars</span>
                  </div>
                  <div
                    style={{
                      paddingLeft: 12,
                      borderLeft: `2px solid ${T.accent}`,
                      fontFamily: T.serif,
                      fontSize: 13,
                      lineHeight: 1.55,
                      color: T.ink,
                      fontStyle: 'italic',
                      maxHeight: 120,
                      overflowY: 'auto',
                    }}
                  >
                    &quot;{sourceText}&quot;
                  </div>
                </div>
              )}

              {(() => {
                // Surface the resolved AC revision + fallback warning from
                // whichever source has it: the live search top hit takes
                // precedence, else the per-tab editions metadata.
                const topRev = results?.top?.revision;
                const topResolved = results?.top?.asOfResolved;
                const revision = topRev ?? acAsOfInfo?.revision;
                const resolved =
                  topRev !== undefined ? topResolved : acAsOfInfo?.resolved;
                const fellBack = resolved === false;
                return (
                  <div
                    style={{
                      padding: '6px 14px',
                      borderBottom: `1px solid ${T.rule}`,
                      background: asOf ? (T.dark ? 'oklch(0.24 0.05 95)' : 'oklch(0.97 0.05 95)') : T.surface,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: T.mono,
                        fontSize: 8,
                        letterSpacing: '.22em',
                        color: T.faint,
                        textTransform: 'uppercase',
                        flexShrink: 0,
                      }}
                      title="Fetch the CFR/AC revision in force on this certification-basis date instead of the latest."
                    >
                      Cert-basis date
                    </span>
                    <DatePicker
                      value={asOf}
                      onChange={setAsOf}
                      T={T}
                      max="9999-12-31"
                      ariaLabel="Cert-basis date"
                      placeholder="YYYY-MM-DD"
                    />
                    {asOf && (
                      <button
                        type="button"
                        onClick={() => setAsOf('')}
                        aria-label="Clear cert-basis date"
                        title="Clear — return to latest editions"
                        style={{
                          border: 0,
                          background: 'transparent',
                          color: T.muted,
                          cursor: 'pointer',
                          fontFamily: T.mono,
                          fontSize: 11,
                          lineHeight: 1,
                          padding: '2px 5px',
                          flexShrink: 0,
                        }}
                      >
                        ✕
                      </button>
                    )}
                    {asOf && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: T.dark ? 'oklch(0.30 0.06 95)' : 'oklch(0.92 0.07 95)',
                          color: T.ink,
                          fontFamily: T.mono,
                          fontSize: 9,
                          letterSpacing: '.06em',
                          whiteSpace: 'nowrap',
                        }}
                        title="Point-in-time mode — showing the edition in force on this date."
                      >
                        as of {asOf}
                        {revision ? ` · AC ${revision}` : ''}
                      </span>
                    )}
                    {asOf && fellBack && (
                      <span
                        style={{
                          fontFamily: T.mono,
                          fontSize: 9,
                          letterSpacing: '.04em',
                          color: 'oklch(0.62 0.16 60)',
                          whiteSpace: 'nowrap',
                        }}
                        title="No historical revision matched this date — the latest edition is shown instead."
                      >
                        ⚠ no match — showing latest
                      </span>
                    )}
                  </div>
                );
              })()}

              <div
                style={{
                  position: 'relative',
                  padding: '8px 14px',
                  borderBottom: `1px solid ${T.rule}`,
                  background: T.surface,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span
                  style={{
                    color: T.muted,
                    fontFamily: T.mono,
                    fontSize: 13,
                    lineHeight: 1,
                  }}
                >
                  ⌕
                </span>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onFocus={() => setShowSuggest(true)}
                  onBlur={() => window.setTimeout(() => setShowSuggest(false), 120)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setShowSuggest(false);
                      void runSearch(query);
                    }
                    if (e.key === 'Escape') {
                      setQuery('');
                      setResults(null);
                      setSearchError(null);
                      setSuggestions([]);
                      setShowSuggest(false);
                    }
                  }}
                  placeholder="Search regs · AC 27-1B · Federal Register · keywords"
                  style={{
                    flex: 1,
                    border: 0,
                    background: 'transparent',
                    outline: 'none',
                    fontFamily: T.sans,
                    fontSize: 12,
                    color: T.ink,
                    minWidth: 0,
                  }}
                />
                {searching && (
                  <span style={{ fontFamily: T.mono, fontSize: 10, color: T.muted }}>
                    searching…
                  </span>
                )}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '3px 8px',
                    background: T.bg,
                    border: `1px solid ${T.rule}`,
                    borderRadius: 999,
                    fontFamily: T.mono,
                    fontSize: 10,
                    color: T.muted,
                    flexShrink: 0,
                  }}
                  title="Zoom PDF viewer"
                >
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 4,
                      border: 0,
                      background: 'transparent',
                      color: T.muted,
                      cursor: 'pointer',
                      fontFamily: T.mono,
                      fontSize: 12,
                      lineHeight: 1,
                      padding: 0,
                    }}
                    aria-label="Zoom out"
                  >
                    −
                  </button>
                  <span style={{ width: 32, textAlign: 'center', color: T.ink }}>
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))}
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 4,
                      border: 0,
                      background: 'transparent',
                      color: T.muted,
                      cursor: 'pointer',
                      fontFamily: T.mono,
                      fontSize: 12,
                      lineHeight: 1,
                      padding: 0,
                    }}
                    aria-label="Zoom in"
                  >
                    +
                  </button>
                </div>
                {(results || searchError) && !searching && (
                  <button
                    onClick={() => {
                      setResults(null);
                      setSearchError(null);
                      setQuery('');
                    }}
                    title="Clear results"
                    style={{
                      border: 0,
                      background: 'transparent',
                      color: T.muted,
                      cursor: 'pointer',
                      fontFamily: T.mono,
                      fontSize: 11,
                      padding: '2px 6px',
                    }}
                  >
                    ✕
                  </button>
                )}
                {showSuggest && !results && !searchError && suggestions.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      background: T.surface,
                      border: `1px solid ${T.rule}`,
                      borderTop: 0,
                      maxHeight: 300,
                      overflowY: 'auto',
                      zIndex: 25,
                      boxShadow: T.dark
                        ? '0 12px 28px rgba(0,0,0,.5)'
                        : '0 12px 28px rgba(20,30,60,.12)',
                    }}
                  >
                    {suggestions.map((s, i) => (
                      <button
                        key={`sug-${s.docId}-${i}`}
                        type="button"
                        // onMouseDown (not onClick) so it fires before the
                        // input's onBlur hides the dropdown.
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setQuery(s.docId);
                          setShowSuggest(false);
                          void runSearch(s.docId);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: 8,
                          width: '100%',
                          textAlign: 'left',
                          padding: '7px 16px',
                          border: 0,
                          borderTop: i === 0 ? 0 : `1px solid ${T.rule}`,
                          background: 'transparent',
                          cursor: 'pointer',
                          color: T.ink,
                        }}
                      >
                        <span
                          style={{
                            fontFamily: T.mono,
                            fontSize: 8,
                            fontWeight: 700,
                            letterSpacing: '.1em',
                            textTransform: 'uppercase',
                            color: T.muted,
                            border: `1px solid ${T.rule}`,
                            borderRadius: 3,
                            padding: '1px 5px',
                            flexShrink: 0,
                          }}
                        >
                          {s.docType}
                        </span>
                        <span
                          style={{
                            flex: 1,
                            minWidth: 0,
                            fontFamily: T.sans,
                            fontSize: 12,
                            color: T.ink,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {s.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {(results || searchError) && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      background: T.surface,
                      border: `1px solid ${T.rule}`,
                      borderTop: 0,
                      maxHeight: 360,
                      overflowY: 'auto',
                      zIndex: 20,
                      boxShadow: T.dark
                        ? '0 12px 28px rgba(0,0,0,.5)'
                        : '0 12px 28px rgba(20,30,60,.12)',
                    }}
                  >
                    {searchError && (
                      <div
                        style={{
                          padding: '12px 16px',
                          fontFamily: T.mono,
                          fontSize: 11,
                          color: 'oklch(0.55 0.18 25)',
                        }}
                      >
                        {searchError}
                      </div>
                    )}
                    {results && (results.degradations?.length ?? 0) > 0 && (
                      <div
                        style={{
                          padding: '8px 16px',
                          borderBottom: `1px solid ${T.rule}`,
                          background: T.dark ? 'oklch(0.26 0.06 70)' : 'oklch(0.96 0.05 85)',
                          color: T.dark ? 'oklch(0.85 0.12 75)' : 'oklch(0.45 0.13 60)',
                          fontFamily: T.mono,
                          fontSize: 10,
                          lineHeight: 1.4,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2,
                        }}
                      >
                        {(results.degradations ?? []).map((d, i) => (
                          <span key={`deg-${d.reason}-${i}`}>⚠ {d.message}</span>
                        ))}
                      </div>
                    )}
                    {results &&
                      !results.top &&
                      !results.results.cfr &&
                      (results.results.routed?.length ?? 0) === 0 &&
                      results.results.federalRegister.results.length === 0 &&
                      results.results.regulations.data.length === 0 &&
                      (results.results.drs?.documents.length ?? 0) === 0 && (
                        <div
                          style={{
                            padding: '14px 16px',
                            fontFamily: T.mono,
                            fontSize: 10,
                            letterSpacing: '.12em',
                            color: T.faint,
                            textTransform: 'uppercase',
                          }}
                        >
                          No matches
                        </div>
                      )}
                    {results &&
                      results.results.routed &&
                      results.results.routed.length > 0 && (
                        <div>
                          <div
                            style={{
                              padding: '10px 16px 8px',
                              fontFamily: T.mono,
                              fontSize: 11,
                              fontWeight: 700,
                              letterSpacing: '.18em',
                              textTransform: 'uppercase',
                              color: T.dark ? 'oklch(0.88 0.14 165)' : 'oklch(0.42 0.13 165)',
                              background: T.dark ? 'oklch(0.24 0.06 165)' : 'oklch(0.95 0.05 165)',
                              borderBottom: `1px solid ${T.rule}`,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                            title="Citations resolved live against their source — verified, not just keyword-matched."
                          >
                            <span aria-hidden>✓</span> Matched citations ·{' '}
                            {results.results.routed.length}
                          </div>
                          {results.results.routed.map((r: RoutedResult, i) => {
                            const viaLabel =
                              r.matchedVia === 'llm_router'
                                ? 'AI-matched'
                                : r.matchedVia === 'exact'
                                  ? 'Exact'
                                  : r.matchedVia === 'mirror'
                                    ? 'Part lookup'
                                    : 'Keyword';
                            const target = r.url ?? r.sourceUrl ?? null;
                            return (
                              <button
                                key={`routed-${r.docId}-${i}`}
                                type="button"
                                disabled={!target}
                                onClick={() => {
                                  if (target)
                                    window.open(target, '_blank', 'noopener,noreferrer');
                                }}
                                style={{
                                  display: 'block',
                                  width: '100%',
                                  textAlign: 'left',
                                  padding: '9px 16px',
                                  border: 0,
                                  borderTop: `1px solid ${T.rule}`,
                                  background: 'transparent',
                                  cursor: target ? 'pointer' : 'default',
                                  opacity: target ? 1 : 0.55,
                                  color: T.ink,
                                }}
                              >
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'baseline',
                                    gap: 8,
                                    marginBottom: 2,
                                  }}
                                >
                                  <span
                                    style={{
                                      fontFamily: T.mono,
                                      fontSize: 8,
                                      fontWeight: 700,
                                      letterSpacing: '.1em',
                                      textTransform: 'uppercase',
                                      color: T.dark ? 'oklch(0.85 0.14 165)' : 'oklch(0.42 0.13 165)',
                                      border: `1px solid ${T.rule}`,
                                      borderRadius: 3,
                                      padding: '1px 5px',
                                      flexShrink: 0,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {viaLabel}
                                  </span>
                                  <span
                                    style={{
                                      flex: 1,
                                      minWidth: 0,
                                      fontFamily: T.mono,
                                      fontSize: 12,
                                      fontWeight: 600,
                                      color: T.ink,
                                    }}
                                  >
                                    {r.docId}
                                  </span>
                                  {typeof r.confidence === 'number' && (
                                    <span
                                      style={{
                                        fontFamily: T.mono,
                                        fontSize: 9,
                                        color: T.faint,
                                        whiteSpace: 'nowrap',
                                        flexShrink: 0,
                                      }}
                                      title="Model confidence"
                                    >
                                      {Math.round(r.confidence * 100)}%
                                    </span>
                                  )}
                                </div>
                                <div
                                  style={{
                                    fontFamily: T.serif,
                                    fontSize: 12,
                                    lineHeight: 1.3,
                                    color: T.muted,
                                  }}
                                >
                                  {r.label}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    {results &&
                      results.results.aiRanked &&
                      results.results.aiRanked.length > 0 && (
                        <div>
                          <div
                            style={{
                              padding: '10px 16px 8px',
                              fontFamily: T.mono,
                              fontSize: 11,
                              fontWeight: 700,
                              letterSpacing: '.18em',
                              textTransform: 'uppercase',
                              color: T.dark
                                ? 'oklch(0.9 0.13 200)'
                                : 'oklch(0.45 0.2 280)',
                              background: T.dark
                                ? 'oklch(0.24 0.07 280)'
                                : 'oklch(0.95 0.05 285)',
                              borderBottom: `1px solid ${T.rule}`,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <span aria-hidden>✦</span> AI picks ·{' '}
                            {results.results.aiRanked.length}
                          </div>
                          {results.results.aiRanked.map((it, i) => {
                            const sourceLabel =
                              it.kind === 'drs'
                                ? 'DRS'
                                : it.kind === 'fr'
                                  ? 'Federal Register'
                                  : 'Regulations.gov';
                            const clickable =
                              it.kind === 'drs' ? !!it.guid : !!it.url;
                            return (
                              <button
                                key={`ai-${it.kind}-${it.guid ?? it.url ?? it.title}-${i}`}
                                type="button"
                                disabled={!clickable}
                                onClick={() => {
                                  if (it.kind === 'drs' && it.guid) {
                                    setDrsIframeReady(false);
                                    setDrsPreview({
                                      guid: it.guid,
                                      url: drsFileUrl(it.guid, getToken()),
                                      title: it.title,
                                      mime: it.mime || '',
                                    });
                                  } else if (it.url) {
                                    window.open(
                                      it.url,
                                      '_blank',
                                      'noopener,noreferrer',
                                    );
                                  }
                                }}
                                style={{
                                  display: 'block',
                                  width: '100%',
                                  textAlign: 'left',
                                  padding: '9px 16px',
                                  border: 0,
                                  borderTop: `1px solid ${T.rule}`,
                                  background: 'transparent',
                                  cursor: clickable ? 'pointer' : 'default',
                                  opacity: clickable ? 1 : 0.55,
                                  color: T.ink,
                                }}
                              >
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'baseline',
                                    gap: 8,
                                    marginBottom: 3,
                                  }}
                                >
                                  <span
                                    style={{
                                      fontFamily: T.mono,
                                      fontSize: 8,
                                      fontWeight: 700,
                                      letterSpacing: '.1em',
                                      textTransform: 'uppercase',
                                      color: T.accent,
                                      border: `1px solid ${T.rule}`,
                                      borderRadius: 3,
                                      padding: '1px 5px',
                                      flexShrink: 0,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {sourceLabel}
                                  </span>
                                  <span
                                    style={{
                                      flex: 1,
                                      minWidth: 0,
                                      fontFamily: T.serif,
                                      fontSize: 13,
                                      lineHeight: 1.3,
                                      color: T.ink,
                                    }}
                                  >
                                    {it.title}
                                  </span>
                                  {it.subtitle && (
                                    <span
                                      style={{
                                        fontFamily: T.mono,
                                        fontSize: 9,
                                        color: T.faint,
                                        whiteSpace: 'nowrap',
                                        flexShrink: 0,
                                      }}
                                    >
                                      {it.subtitle}
                                    </span>
                                  )}
                                </div>
                                {it.aiReason && (
                                  <div
                                    style={{
                                      fontFamily: T.serif,
                                      fontSize: 11,
                                      lineHeight: 1.35,
                                      color: T.muted,
                                      fontStyle: 'italic',
                                    }}
                                  >
                                    {it.aiReason}
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    {results &&
                      results.results.drs &&
                      results.results.drs.documents.length > 0 && (
                        <div>
                          <div
                            style={{
                              padding: '10px 16px 8px',
                              fontFamily: T.mono,
                              fontSize: 11,
                              fontWeight: 700,
                              letterSpacing: '.18em',
                              color: T.ink,
                              textTransform: 'uppercase',
                              background: T.dark
                                ? 'oklch(0.22 0.04 255)'
                                : 'oklch(0.94 0.04 255)',
                              borderBottom: `1px solid ${T.rule}`,
                            }}
                          >
                            DRS · {results.results.drs.documents.length}
                            {results.results.drs.total
                              ? ` of ${results.results.drs.total}`
                              : ''}
                          </div>
                          {results.results.drs.documents.map((d) => (
                            <button
                              key={`drs-${d.guid}`}
                              type="button"
                              onClick={() => {
                                setDrsIframeReady(false);
                                setDrsPreview({
                                  guid: d.guid,
                                  url: drsFileUrl(d.guid, getToken()),
                                  title: d.title || d.documentNumber || 'DRS document',
                                  mime: d.mime || '',
                                });
                              }}
                              style={{
                                display: 'block',
                                width: '100%',
                                textAlign: 'left',
                                padding: '8px 16px',
                                border: 0,
                                borderTop: `1px solid ${T.rule}`,
                                background: 'transparent',
                                cursor: 'pointer',
                                color: T.ink,
                              }}
                            >
                              <div
                                style={{
                                  fontFamily: T.serif,
                                  fontSize: 13,
                                  lineHeight: 1.35,
                                  marginBottom: 3,
                                }}
                              >
                                {d.title || d.documentNumber || 'Untitled'}
                              </div>
                              <div
                                style={{
                                  fontFamily: T.mono,
                                  fontSize: 9,
                                  letterSpacing: '.08em',
                                  color: T.muted,
                                  textTransform: 'uppercase',
                                }}
                              >
                                {[
                                  d.docType,
                                  d.documentNumber,
                                  d.status,
                                  d.publishedDate ? d.publishedDate.slice(0, 10) : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    {drsPreview && (
                      <div
                        onClick={() => setDrsPreview(null)}
                        style={{
                          position: 'fixed',
                          inset: 0,
                          zIndex: 1000,
                          background: 'rgba(0,0,0,0.55)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: 24,
                        }}
                      >
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            width: 'min(1100px, 92vw)',
                            height: '90vh',
                            background: T.surface,
                            border: `1px solid ${T.rule}`,
                            borderRadius: 10,
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column',
                            boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              padding: '8px 12px',
                              borderBottom: `1px solid ${T.rule}`,
                              background: T.bg,
                            }}
                          >
                            <span
                              style={{
                                flex: 1,
                                minWidth: 0,
                                fontFamily: T.serif,
                                fontSize: 13,
                                color: T.ink,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {drsPreview.title}
                            </span>
                            <a
                              href={drsPreview.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open in a new tab"
                              style={{
                                fontFamily: T.mono,
                                fontSize: 11,
                                color: T.accent,
                                textDecoration: 'none',
                                flexShrink: 0,
                              }}
                            >
                              ↗ new tab
                            </a>
                            <button
                              type="button"
                              onClick={() => setDrsPreview(null)}
                              aria-label="Close preview"
                              style={{
                                border: 0,
                                background: 'transparent',
                                color: T.muted,
                                cursor: 'pointer',
                                fontSize: 16,
                                lineHeight: 1,
                                padding: '2px 6px',
                                flexShrink: 0,
                              }}
                            >
                              ✕
                            </button>
                          </div>
                          <div style={{ flex: 1, position: 'relative', background: '#fff' }}>
                            {!drsIframeReady &&
                              !drsPreview.mime.toLowerCase().includes('pdf') && (
                                <div
                                  style={{
                                    position: 'absolute',
                                    inset: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontFamily: T.mono,
                                    fontSize: 11,
                                    letterSpacing: '.14em',
                                    textTransform: 'uppercase',
                                    color: T.faint,
                                    pointerEvents: 'none',
                                  }}
                                >
                                  Loading…
                                </div>
                              )}
                            {drsPreview.mime.toLowerCase().includes('pdf') ? (
                              // DRS PDFs render through the app's pdf.js canvas (the
                              // proven path used everywhere else) rather than a native
                              // <iframe>: Chrome's in-iframe PDF viewer renders these
                              // blank intermittently, which is unacceptable mid-demo.
                              <div
                                style={{
                                  position: 'absolute',
                                  inset: 0,
                                  overflowY: 'auto',
                                  display: 'flex',
                                  justifyContent: 'center',
                                  alignItems: 'flex-start',
                                }}
                              >
                                <PdfCanvas
                                  url={drsFileUrl(drsPreview.guid, null)}
                                  width={Math.min(
                                    880,
                                    Math.round(window.innerWidth * 0.92) - 48,
                                  )}
                                  T={T}
                                  onReady={() => setDrsIframeReady(true)}
                                />
                              </div>
                            ) : (
                              <iframe
                                title={drsPreview.title}
                                src={drsPreview.url}
                                onLoad={() => setDrsIframeReady(true)}
                                style={{
                                  width: '100%',
                                  height: '100%',
                                  border: 0,
                                  display: 'block',
                                }}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                    {results && results.top && (() => {
                      const attachable = toAttachKind(results.top, results.detected) !== null;
                      return (
                        <div
                          style={{
                            padding: '12px 16px',
                            color: T.ink,
                            borderBottom: `1px solid ${T.rule}`,
                            background: T.dark
                              ? 'oklch(0.26 0.06 255)'
                              : 'oklch(0.96 0.05 255)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontFamily: T.mono,
                                fontSize: 8,
                                letterSpacing: '.22em',
                                color: T.muted,
                                textTransform: 'uppercase',
                                marginBottom: 4,
                              }}
                            >
                              Top match · {results.top.kind} · {results.detected}
                            </div>
                            <a
                              href={results.top.htmlUrl ?? results.top.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                fontFamily: T.serif,
                                fontSize: 14,
                                lineHeight: 1.35,
                                color: T.ink,
                                textDecoration: 'none',
                                display: 'block',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {results.top.label}
                            </a>
                          </div>
                          {attachable && onAttachReg && (
                            <button
                              onClick={() => void attachTop()}
                              disabled={attaching}
                              style={{
                                flexShrink: 0,
                                border: 0,
                                background: T.ink,
                                color: T.bg,
                                padding: '6px 12px',
                                borderRadius: 999,
                                fontFamily: T.mono,
                                fontSize: 10,
                                fontWeight: 600,
                                letterSpacing: '.08em',
                                textTransform: 'uppercase',
                                cursor: attaching ? 'wait' : 'pointer',
                                opacity: attaching ? 0.6 : 1,
                              }}
                            >
                              {attaching ? 'Adding…' : '+ Add to project'}
                            </button>
                          )}
                        </div>
                      );
                    })()}
                    {results && results.results.cfr && (
                      <div>
                        <div
                          style={{
                            padding: '10px 16px 8px',
                            fontFamily: T.mono,
                            fontSize: 11,
                            fontWeight: 700,
                            letterSpacing: '.18em',
                            color: T.ink,
                            textTransform: 'uppercase',
                            background: T.dark
                              ? 'oklch(0.22 0.04 255)'
                              : 'oklch(0.94 0.04 255)',
                            borderBottom: `1px solid ${T.rule}`,
                          }}
                        >
                          eCFR
                        </div>
                        <a
                          href={results.results.cfr.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'block',
                            padding: '8px 16px',
                            borderTop: `1px solid ${T.rule}`,
                            textDecoration: 'none',
                            color: T.ink,
                          }}
                        >
                          <div
                            style={{
                              fontFamily: T.serif,
                              fontSize: 13,
                              lineHeight: 1.35,
                              marginBottom: 3,
                            }}
                          >
                            {results.results.cfr.label}
                          </div>
                          <div
                            style={{
                              fontFamily: T.mono,
                              fontSize: 9,
                              letterSpacing: '.08em',
                              color: T.muted,
                              textTransform: 'uppercase',
                            }}
                          >
                            Title {results.results.cfr.title} · Part {results.results.cfr.part} · §{' '}
                            {results.results.cfr.section}
                            {results.results.cfr.date ? ` · ${results.results.cfr.date}` : ''}
                          </div>
                        </a>
                      </div>
                    )}
                    {results && results.results.federalRegister.results.length > 0 && (
                      <div>
                        <div
                          style={{
                            padding: '10px 16px 8px',
                            fontFamily: T.mono,
                            fontSize: 11,
                            fontWeight: 700,
                            letterSpacing: '.18em',
                            color: T.ink,
                            textTransform: 'uppercase',
                            background: T.dark
                              ? 'oklch(0.22 0.04 255)'
                              : 'oklch(0.94 0.04 255)',
                            borderBottom: `1px solid ${T.rule}`,
                          }}
                        >
                          Federal Register · {results.results.federalRegister.results.length}
                        </div>
                        {results.results.federalRegister.results.map((r) => (
                          <a
                            key={`fr-${r.document_number}`}
                            href={r.html_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'block',
                              padding: '8px 16px',
                              borderTop: `1px solid ${T.rule}`,
                              textDecoration: 'none',
                              color: T.ink,
                            }}
                          >
                            <div
                              style={{
                                fontFamily: T.serif,
                                fontSize: 13,
                                lineHeight: 1.35,
                                marginBottom: 3,
                              }}
                            >
                              {r.title}
                            </div>
                            <div
                              style={{
                                fontFamily: T.mono,
                                fontSize: 9,
                                letterSpacing: '.08em',
                                color: T.muted,
                                textTransform: 'uppercase',
                              }}
                            >
                              {r.type} · {r.publication_date} · {r.document_number}
                            </div>
                          </a>
                        ))}
                      </div>
                    )}
                    {results && results.results.regulations.data.length > 0 && (
                      <div>
                        <div
                          style={{
                            padding: '10px 16px 8px',
                            fontFamily: T.mono,
                            fontSize: 11,
                            fontWeight: 700,
                            letterSpacing: '.18em',
                            color: T.ink,
                            textTransform: 'uppercase',
                            background: T.dark
                              ? 'oklch(0.22 0.04 255)'
                              : 'oklch(0.94 0.04 255)',
                            borderTop:
                              results.results.federalRegister.results.length > 0
                                ? `1px solid ${T.rule}`
                                : 0,
                            borderBottom: `1px solid ${T.rule}`,
                          }}
                        >
                          Regulations.gov · {results.results.regulations.data.length}
                        </div>
                        {results.results.regulations.data.map((d) => (
                          <a
                            key={`reg-${d.id}`}
                            href={`https://www.regulations.gov/document/${d.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'block',
                              padding: '8px 16px',
                              borderTop: `1px solid ${T.rule}`,
                              textDecoration: 'none',
                              color: T.ink,
                            }}
                          >
                            <div
                              style={{
                                fontFamily: T.serif,
                                fontSize: 13,
                                lineHeight: 1.35,
                                marginBottom: 3,
                              }}
                            >
                              {d.attributes.title}
                            </div>
                            <div
                              style={{
                                fontFamily: T.mono,
                                fontSize: 9,
                                letterSpacing: '.08em',
                                color: T.muted,
                                textTransform: 'uppercase',
                              }}
                            >
                              {d.attributes.documentType} · {d.attributes.agencyId} ·{' '}
                              {d.attributes.postedDate.slice(0, 10)}
                            </div>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  background: T.bg,
                  paddingLeft: 4,
                  paddingRight: 4,
                  paddingTop: 4,
                  borderBottom: `1px solid ${T.rule}`,
                  gap: 2,
                }}
              >
                <div
                  ref={tabRowRef}
                  className="tab-row-scroll"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: 2,
                    paddingLeft: 8,
                    paddingBottom: 6,
                    overflowX: 'auto',
                    overflowY: 'hidden',
                    flex: '1 1 auto',
                    minWidth: 0,
                  }}
                >
                {regulations.map((r) => {
                  const isActive = r.id === activeId;
                  const shortName = r.name.replace(/\.\w+$/, '');
                  const detaching = detachingId === r.id;
                  return (
                    <div
                      key={r.id}
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveId(r.id)}
                      style={{
                        border: `1px solid ${T.rule}`,
                        borderBottom: isActive
                          ? `1px solid ${T.surface}`
                          : `1px solid ${T.rule}`,
                        background: isActive ? T.surface : 'transparent',
                        cursor: 'pointer',
                        padding: '5px 6px 5px 12px',
                        marginBottom: -1,
                        borderRadius: '6px 6px 0 0',
                        fontFamily: T.mono,
                        fontSize: 11,
                        letterSpacing: '.02em',
                        color: isActive ? T.ink : T.muted,
                        fontWeight: isActive ? 500 : 400,
                        flexShrink: 0,
                        position: 'relative',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        opacity: detaching ? 0.5 : 1,
                      }}
                    >
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: isActive ? T.accent : T.rule,
                        }}
                      />
                      <span>
                        {shortName.length > 26 ? `${shortName.slice(0, 26)}…` : shortName}
                      </span>
                      {onDetachReg && (
                        <button
                          type="button"
                          aria-label={`Close ${shortName}`}
                          title="Close"
                          disabled={detaching}
                          onClick={(e) => {
                            e.stopPropagation();
                            void (async () => {
                              if (detachingId) return;
                              setDetachingId(r.id);
                              try {
                                await onDetachReg(r.id);
                              } finally {
                                setDetachingId(null);
                              }
                            })();
                          }}
                          style={{
                            border: 0,
                            background: 'transparent',
                            color: T.muted,
                            cursor: detaching ? 'wait' : 'pointer',
                            fontFamily: T.mono,
                            fontSize: 12,
                            lineHeight: 1,
                            padding: '2px 4px',
                            borderRadius: 4,
                            opacity: 0.6,
                          }}
                          onMouseEnter={(ev) => {
                            ev.currentTarget.style.opacity = '1';
                            ev.currentTarget.style.background = T.dark
                              ? 'oklch(0.30 0.005 250)'
                              : 'oklch(0.92 0.005 80)';
                          }}
                          onMouseLeave={(ev) => {
                            ev.currentTarget.style.opacity = '0.6';
                            ev.currentTarget.style.background = 'transparent';
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })}
                <button
                  onClick={() => fileInputRef.current?.click()}
                  title="Add regulation"
                  disabled={uploading}
                  style={{
                    border: `1px dashed ${T.rule}`,
                    background: 'transparent',
                    cursor: uploading ? 'wait' : 'pointer',
                    padding: '5px 10px',
                    marginBottom: -1,
                    borderRadius: '6px 6px 0 0',
                    fontFamily: T.mono,
                    fontSize: 11,
                    color: T.accent,
                    letterSpacing: '.02em',
                    flexShrink: 0,
                    opacity: uploading ? 0.5 : 1,
                  }}
                >
                  {uploading ? '…' : '+ Add'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf"
                  onChange={handleFile}
                  style={{ display: 'none' }}
                />
                </div>
                {open && (
                  <button
                    onClick={onClose}
                    aria-label="Close reference"
                    title="Close reference"
                    style={{
                      border: 0,
                      background: 'transparent',
                      color: T.muted,
                      cursor: 'pointer',
                      fontFamily: T.mono,
                      fontSize: 13,
                      lineHeight: 1,
                      padding: '4px 8px',
                      marginBottom: -1,
                      flexShrink: 0,
                      alignSelf: 'center',
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>

              {active && isAcSource(active.source) && !asOf && editions && editions.length > 1 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '7px 22px',
                    borderBottom: `1px solid ${T.rule}`,
                    background: T.surface,
                  }}
                >
                  <span
                    style={{
                      fontFamily: T.mono,
                      fontSize: 8,
                      letterSpacing: '.22em',
                      color: T.faint,
                      textTransform: 'uppercase',
                      flexShrink: 0,
                    }}
                  >
                    Edition
                  </span>
                  <select
                    value={editionUrl ?? ''}
                    onChange={(e) => setEditionUrl(e.target.value || null)}
                    title="Earlier change-level editions the FAA keeps for this AC. Labels are change levels (&ldquo;1 thru N&rdquo;), not calendar years."
                    style={{
                      flex: 1,
                      minWidth: 0,
                      border: `1px solid ${T.rule}`,
                      borderRadius: 6,
                      background: T.bg,
                      color: T.ink,
                      fontFamily: T.mono,
                      fontSize: 11,
                      padding: '4px 8px',
                      cursor: 'pointer',
                      outline: 'none',
                    }}
                  >
                    <option value="">Latest · {editions[0]!.label}</option>
                    {editions.map((ed) => (
                      <option
                        key={ed.sourceUrl}
                        value={acEditionPdfUrl(
                          active.code ?? active.name,
                          ed,
                          getToken(),
                          asOf ? { asOf } : undefined,
                        )}
                      >
                        {ed.label}
                        {ed.latest ? ' (current)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div
                style={{
                  flex: 1,
                  overflow: 'auto',
                  padding: '6px 22px 18px',
                  background: T.dark ? 'oklch(0.16 0.005 250)' : 'oklch(0.96 0.005 80)',
                  position: 'relative',
                }}
              >
                {active && (() => {
                  const pdfW = Math.max(420, Math.min(width - 44, 820));
                  // Workaround: backend's `/api/regulations/<id>/file` currently
                  // 500s for AC-cached PDFs. Route ACs through the working
                  // `/api/forms/find?ac=<code>` proxy until the backend is
                  // fixed. Uploaded regs (no `source`) keep their `url` as-is —
                  // the `/file` endpoint only breaks for AC-cached entries.
                  //
                  // Backend currently labels AC-cached regs as `faa-catalog`
                  // (the catalog the URL was resolved against) rather than the
                  // documented `ac` source value. Treat both labels the same
                  // until the backend aligns with the spec.
                  const resolveUrl = (reg: UserRegulation): string => {
                    // Compare via `string` so unknown backend labels (e.g.
                    // `faa-catalog`, not in the typed source enum) don't trip
                    // TS's union-narrowing on the false branch.
                    const src = reg.source as string | undefined;
                    if (src === 'ac' || src === 'faa-catalog') {
                      // User picked a back-edition from the picker above.
                      if (editionUrl) return editionUrl;
                      return acPdfUrl(reg.code ?? reg.name, getToken(), asOf ? { asOf } : undefined);
                    }
                    if (src && src.startsWith('cfr')) {
                      // Match any backend label starting with `cfr` (e.g.
                      // `cfr`, `cfr-section`, `cfr-part`, `cfr-page`). Backend's
                      // `code` may be any of: `"14 CFR 25.1309"`,
                      // `"14 CFR Part 25"`, `"25.1309"`, `"25"`, `"Part 25"`.
                      //
                      // Strip the `"<title> CFR"` prefix BEFORE extracting the
                      // section/part — otherwise the title digits ("14") match
                      // the part regex first and we end up requesting Part 14
                      // for a "14 CFR Part 49" query.
                      const raw = (reg.code ?? reg.name ?? '').trim();
                      const tm = raw.match(/^(\d+)\s+CFR\s*/i);
                      const title = tm ? Number(tm[1]) : 14;
                      const tail = tm ? raw.slice(tm[0].length) : raw;
                      const sm = tail.match(/(\d+\.\d+[a-z]?)/i); // section like 25.1309
                      const pm = tail.match(/(\d+)(?!\.)/); // bare part number
                      const ident = sm ? sm[1]! : pm ? pm[1]! : null;
                      if (ident) {
                        return cfrPdfUrl(ident, getToken(), title, asOf ? { date: asOf } : undefined);
                      }
                    }
                    if (src === 'faa-form') {
                      // reg.code = "8130-9"
                      return `/api/forms/find-form?number=${encodeURIComponent(
                        reg.code ?? '',
                      )}&token=${encodeURIComponent(getToken() ?? '')}`;
                    }
                    return reg.url;
                  };
                  const isPdfSource = (s?: string): boolean => {
                    if (!s) return true;
                    // Any backend label that starts with `cfr` (e.g. `cfr`,
                    // `cfr-section`, `cfr-part`, `cfr-page`) routes through
                    // the backend's PDF proxy. Defense in depth: if backend
                    // ever drops the `-section`/`-part` suffix we still
                    // render via PdfCanvas instead of an iframe that would
                    // CORS-block on ecfr.gov.
                    if (s.startsWith('cfr')) return true;
                    return (
                      s === 'ac' ||
                      s === 'faa-catalog' || // backend's actual label for cached ACs
                      s === 'faa-form' ||
                      s === 'fr-doc' ||
                      s === 'upload'
                    );
                  };
                  const renderPdf = isPdfSource(active.source);
                  if (renderPdf) {
                    // PDF branch: wrap the PdfCanvas in a track/sizing/visual
                    // trio so a CSS transform scales the rendered pages without
                    // re-rasterising them on every zoom tick. The sizing
                    // wrapper reserves the scaled layout box, so the outer
                    // scroll wrapper sees the true extent and shows ONE pair
                    // of scrollbars (vertical + horizontal at zoom > 1).
                    // Mirrors Marginalia's canvas pattern (Marginalia.tsx
                    // ~lines 685-748). getBoundingClientRect()/getClientRects()
                    // inside the scaled subtree return visually-scaled rects,
                    // so selection-capture math in PdfCanvas continues to
                    // work without any per-zoom adjustment.
                    return (
                      <div
                        style={{
                          minWidth: '100%',
                          display: 'flex',
                          alignItems: 'flex-start',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <div
                          style={{
                            width: pdfW * zoom,
                            height: framePaintHeight * zoom,
                            position: 'relative',
                            flexShrink: 0,
                            transition:
                              'width 280ms cubic-bezier(.2,.8,.2,1), height 280ms cubic-bezier(.2,.8,.2,1)',
                          }}
                        >
                          <div
                            style={{
                              transform: `scale(${zoom})`,
                              transformOrigin: 'top left',
                              transition: 'transform 280ms cubic-bezier(.2,.8,.2,1)',
                              width: pdfW,
                              position: 'absolute',
                              top: 0,
                              left: 0,
                            }}
                          >
                            <div
                              ref={drawerFrameRef}
                              style={{
                                width: pdfW,
                                boxShadow: T.dark
                                  ? '0 12px 40px rgba(0,0,0,.5)'
                                  : '0 12px 40px rgba(20,30,60,.12)',
                                border: `1px solid ${T.rule}`,
                                background: T.dark ? 'oklch(0.93 0.005 80)' : 'white',
                              }}
                            >
                              <PdfCanvas
                                key={active.id}
                                url={resolveUrl(active)}
                                width={pdfW}
                                T={T}
                                onSelectionChange={(s) =>
                                  setRefSelection(s ? { text: s.text } : null)
                                }
                                scrollToText={
                                  scrollToText && active.id === activeId ? scrollToText : null
                                }
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div
                      style={{
                        margin: '0 auto',
                        width: pdfW,
                        boxShadow: T.dark
                          ? '0 12px 40px rgba(0,0,0,.5)'
                          : '0 12px 40px rgba(20,30,60,.12)',
                        border: `1px solid ${T.rule}`,
                      }}
                    >
                        <div
                          style={{
                            background: T.surface,
                            display: 'flex',
                            flexDirection: 'column',
                          }}
                        >
                          <div
                            style={{
                              padding: '8px 12px',
                              borderBottom: `1px solid ${T.rule}`,
                              fontFamily: T.mono,
                              fontSize: 10,
                              letterSpacing: '.08em',
                              color: T.muted,
                              textTransform: 'uppercase',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <span>{active.source} · embedded</span>
                            <a
                              href={active.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                color: T.accent,
                                textDecoration: 'none',
                                fontFamily: T.mono,
                                fontSize: 10,
                              }}
                            >
                              Open externally ↗
                            </a>
                          </div>
                          <iframe
                            key={active.id}
                            src={active.url}
                            title={active.name}
                            style={{
                              width: pdfW,
                              height: 700,
                              border: 0,
                              background: T.bg,
                            }}
                          />
                        </div>
                    </div>
                  );
                })()}
                {!active && (
                  <div
                    style={{
                      padding: '60px 20px',
                      textAlign: 'center',
                      fontFamily: T.serif,
                      fontSize: 14,
                      fontStyle: 'italic',
                      color: T.muted,
                    }}
                  >
                    Add a regulation to cite from.
                  </div>
                )}
              </div>

              {refSelection && (
                <div
                  style={{
                    padding: '14px 20px',
                    borderTop: `1px solid ${T.rule}`,
                    background: T.surface,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 64,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontFamily: T.mono,
                        fontSize: 8,
                        letterSpacing: '.2em',
                        color: T.faint,
                        textTransform: 'uppercase',
                        marginBottom: 3,
                      }}
                    >
                      Citation
                    </div>
                    <div
                      style={{
                        fontFamily: T.serif,
                        fontSize: 12,
                        lineHeight: 1.4,
                        color: T.ink,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      &quot;{refSelection.text}&quot;
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        await Promise.resolve(
                          onAttach({
                            text: refSelection.text,
                            fromName: active?.name ?? 'Untitled',
                            fromId: active?.id,
                          }),
                        );
                        window.getSelection()?.removeAllRanges();
                        setRefSelection(null);
                      } catch (err) {
                        // eslint-disable-next-line no-console
                        console.error('[citation] attach failed', err);
                        window.alert(
                          `Could not attach citation: ${err instanceof Error ? err.message : String(err)}`,
                        );
                      }
                    }}
                    style={{
                      border: 0,
                      background: T.ink,
                      color: T.bg,
                      padding: '10px 18px',
                      borderRadius: 999,
                      fontFamily: T.sans,
                      fontSize: 12,
                      fontWeight: 500,
                      letterSpacing: '.04em',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      flexShrink: 0,
                    }}
                  >
                    Attach citation <span>→</span>
                  </button>
                </div>
              )}
            </Fragment>
          )}
      </aside>
    </Fragment>
  );
}
