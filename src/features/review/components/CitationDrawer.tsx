import { Fragment, useEffect, useRef, useState } from 'react';

import { getToken } from '@shared/lib/api';
import type { ThemeTokens } from '@shared/index';

import {
  acPdfUrl,
  searchUnified,
  type AttachRegulationInput,
  type AttachRegulationKind,
  type UnifiedSearchResponse,
} from '../api';
import type { AttachedRef, UserRegulation } from '../types';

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

  const [attaching, setAttaching] = useState(false);
  const [detachingId, setDetachingId] = useState<string | null>(null);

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
    try {
      const data = await searchUnified(q, undefined, 10);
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
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void runSearch(query);
                    }
                    if (e.key === 'Escape') {
                      setQuery('');
                      setResults(null);
                      setSearchError(null);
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
                    {results &&
                      !results.top &&
                      !results.results.cfr &&
                      results.results.federalRegister.results.length === 0 &&
                      results.results.regulations.data.length === 0 && (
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
                  paddingLeft: 12,
                  paddingRight: 4,
                  paddingTop: 4,
                  borderBottom: `1px solid ${T.rule}`,
                  gap: 2,
                  overflowX: 'auto',
                  scrollbarWidth: 'none',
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
                <div style={{ flex: 1 }} />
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
                      return acPdfUrl(reg.code ?? reg.name, getToken());
                    }
                    return reg.url;
                  };
                  const isPdfSource = (s?: string): boolean =>
                    s === 'ac' ||
                    s === 'faa-catalog' || // backend's actual label for cached ACs
                    s === 'faa-form' ||
                    s === 'fr-doc' ||
                    s === 'upload' ||
                    !s;
                  const renderPdf = isPdfSource(active.source);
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
                      {renderPdf ? (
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
                      ) : (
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
                      )}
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
