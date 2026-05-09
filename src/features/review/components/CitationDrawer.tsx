import { Fragment, useEffect, useRef, useState } from 'react';

import type { ThemeTokens } from '@shared/index';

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
  onAttach: (ref: AttachedRef) => void;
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
  rightOffset = 14,
  maxWidth = 900,
  alwaysExpanded = false,
  forceWidth,
}: Props): JSX.Element {
  const [activeId, setActiveId] = useState<string | null>(regulations[0]?.id ?? null);
  const [refSelection, setRefSelection] = useState<RefSelection | null>(null);
  const [hoverPeek, setHoverPeek] = useState(false);
  const [width, setWidth] = useState(560);
  const [dragging, setDragging] = useState(false);
  const [scrollToText, setScrollToText] = useState<{ text: string; nonce: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!requestedReg) return;
    if (requestedReg.id) setActiveId(requestedReg.id);
    if (requestedReg.scrollText) {
      setScrollToText({ text: requestedReg.scrollText, nonce: requestedReg.nonce });
    }
  }, [requestedReg]);

  const expanded = alwaysExpanded || open || hoverPeek;

  useEffect(() => {
    if (regulations.length && !regulations.find((r) => r.id === activeId)) {
      setActiveId(regulations[0]!.id);
    }
  }, [regulations, activeId]);

  useEffect(() => {
    if (!open) setRefSelection(null);
  }, [open]);

  useEffect(() => {
    if (onWidthChange) onWidthChange(expanded ? width : 32);
  }, [expanded, width, onWidthChange]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent): void => {
      const w = Math.max(280, Math.min(maxWidth, window.innerWidth - e.clientX));
      setWidth(w);
    };
    const onUp = (): void => setDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return (): void => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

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
  const drawerWidth = expanded ? effectiveWidth : railWidth;

  return (
    <Fragment>
      {open && (
        <div
          onClick={onClose}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'transparent',
            zIndex: 50,
          }}
        />
      )}

      <div
        onMouseEnter={() => setHoverPeek(true)}
        onMouseLeave={() => setHoverPeek(false)}
        style={{
          position: 'absolute',
          top: 70,
          bottom: 38,
          right: rightOffset,
          width: drawerWidth,
          zIndex: 55,
          transition: 'right 200ms cubic-bezier(.2,.8,.2,1)',
        }}
      >
        <aside
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            right: 0,
            width: drawerWidth,
            background: T.surface,
            border: `1px solid ${T.rule}`,
            borderLeft: `2px solid ${T.rule}`,
            borderRight: 'none',
            borderRadius: '14px 0 0 14px',
            boxShadow: expanded
              ? T.dark
                ? '0 4px 16px rgba(0,0,0,.4), -20px 0 60px rgba(0,0,0,.5)'
                : '0 4px 16px rgba(20,30,60,.06), -20px 0 60px rgba(20,30,60,.12)'
              : T.dark
                ? '0 4px 16px rgba(0,0,0,.4)'
                : '0 4px 16px rgba(20,30,60,.06)',
            transition: dragging ? 'none' : 'width 280ms cubic-bezier(.2,.8,.2,1)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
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

              <div
                style={{
                  padding: '14px 22px 12px 18px',
                  borderBottom: `1px solid ${T.rule}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: T.surface,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    title="Drag to resize"
                    style={{
                      cursor: 'ew-resize',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      padding: '4px 2px',
                      marginLeft: -4,
                    }}
                  >
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        style={{ width: 14, height: 1, background: T.muted, opacity: 0.5 }}
                      />
                    ))}
                  </div>
                  <div
                    style={{
                      fontFamily: T.mono,
                      fontSize: 9,
                      letterSpacing: '.22em',
                      color: T.muted,
                      textTransform: 'uppercase',
                    }}
                  >
                    Reference workspace
                  </div>
                </div>
                {open && (
                  <button
                    onClick={onClose}
                    style={{
                      border: 0,
                      background: 'transparent',
                      color: T.muted,
                      cursor: 'pointer',
                      fontFamily: T.mono,
                      fontSize: 14,
                      lineHeight: 1,
                      padding: 4,
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>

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
                  display: 'flex',
                  alignItems: 'flex-end',
                  background: T.bg,
                  paddingLeft: 12,
                  paddingTop: 8,
                  borderBottom: `1px solid ${T.rule}`,
                  gap: 2,
                  overflowX: 'auto',
                  scrollbarWidth: 'none',
                }}
              >
                {regulations.map((r) => {
                  const isActive = r.id === activeId;
                  const shortName = r.name.replace(/\.\w+$/, '');
                  return (
                    <button
                      key={r.id}
                      onClick={() => setActiveId(r.id)}
                      style={{
                        border: `1px solid ${T.rule}`,
                        borderBottom: isActive
                          ? `1px solid ${T.surface}`
                          : `1px solid ${T.rule}`,
                        background: isActive ? T.surface : 'transparent',
                        cursor: 'pointer',
                        padding: '8px 14px',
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
                      {shortName.length > 26 ? `${shortName.slice(0, 26)}…` : shortName}
                    </button>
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
                    padding: '8px 12px',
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

              <div
                style={{
                  flex: 1,
                  overflow: 'auto',
                  padding: '18px 22px',
                  background: T.dark ? 'oklch(0.16 0.005 250)' : 'oklch(0.96 0.005 80)',
                  position: 'relative',
                }}
              >
                {active && (
                  <div
                    style={{
                      margin: '0 auto',
                      width: Math.min(width - 60, 460),
                      boxShadow: T.dark
                        ? '0 12px 40px rgba(0,0,0,.5)'
                        : '0 12px 40px rgba(20,30,60,.12)',
                      border: `1px solid ${T.rule}`,
                    }}
                  >
                    <PdfCanvas
                      key={active.id}
                      url={active.url}
                      width={Math.min(width - 60, 460)}
                      T={T}
                      onSelectionChange={(s) => setRefSelection(s ? { text: s.text } : null)}
                      scrollToText={
                        scrollToText && active.id === activeId ? scrollToText : null
                      }
                    />
                  </div>
                )}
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
                {refSelection ? (
                  <Fragment>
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
                      onClick={() => {
                        onAttach({
                          text: refSelection.text,
                          fromName: active?.name ?? 'Untitled',
                          fromId: active?.id,
                        });
                        window.getSelection()?.removeAllRanges();
                        setRefSelection(null);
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
                  </Fragment>
                ) : (
                  <div
                    style={{
                      flex: 1,
                      fontFamily: T.mono,
                      fontSize: 10,
                      letterSpacing: '.12em',
                      color: T.faint,
                      textTransform: 'uppercase',
                      textAlign: 'center',
                    }}
                  >
                    {open
                      ? 'Select a clause in the regulation to attach'
                      : 'Hover or click cite to begin'}
                  </div>
                )}
              </div>
            </Fragment>
          )}
        </aside>
      </div>
    </Fragment>
  );
}
