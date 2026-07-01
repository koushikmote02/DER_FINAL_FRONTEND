import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  reviewTokens,
  type Theme,
  type ThemeTokens,
  type SelectionInfo,
  unionSelectionRect,
} from '@shared/index';
import { useAuth } from '@app/auth/AuthProvider';

import {
  attachProjectRegulation,
  detachProjectRegulation,
  listProjectRegulations,
  uploadRegulation,
  type AttachRegulationInput,
} from '../api';
import { DECISION_BAND, REVIEW_STATUS } from '../constants';
import { useReviewLog } from '../state/ReviewLog';
import type {
  AttachedRef,
  Decision,
  DraftNote,
  PendingSelection,
  ReviewEntry,
  ReviewFile,
  UserRegulation,
} from '../types';

import { CitationDrawer } from './CitationDrawer';
import { DocxViewer } from './DocxViewer';
import { ImageViewer } from './ImageViewer';
import { PdfCanvas } from './PdfCanvas';
import { TrackerPanel } from './TrackerPanel';

interface Props {
  theme?: Theme;
  onExport?: () => void;
  /** Workspace dimensions in CSS px. Defaults to the design minimum so the
   *  component stays usable in storybook / tests. ReviewPage passes the live
   *  viewport size so rails sit flush to the screen edges. */
  workspaceWidth?: number;
  workspaceHeight?: number;
  /** Project hydration is owned by ReviewPage. Hoisting these props above
   *  this component means they survive any remount of the workspace tree
   *  (e.g. the `fits` ternary swap or transient layout churn from zoom)
   *  without losing the user's active-file selection or re-fetching. */
  projectId: string | undefined;
  files: ReadonlyArray<ReviewFile>;
  projectName: string | null;
  activeFileId: string;
  onActiveFileChange: (id: string) => void;
  projectLoading: boolean;
  projectError: Error | null;
}

interface RequestedReg {
  id?: string;
  scrollText?: string;
  nonce: number;
}

interface ScrollTarget {
  sourceY: number;
  nonce: number;
}

const PDF_DESIGN_WIDTH = 612;
const PDF_MIN_WIDTH = 420;
const NOTE_GUTTER = 12;
const NOTE_WIDTH = 220;
// Single-side breathing room between the canvas slot edge and the PDF frame.
// Kept small (8px) so notes column survives at 1440 viewport, tracker off
// (canvas=864 → canvasInner=856 ≥ 844-wide PDF+notes spread).
const FRAME_PAD = 8;

const MENU_PANEL_W = 280;

/**
 * Workspace columns are strictly ratio-driven so the layout stays stable
 * across viewport sizes:
 *   tracker off → canvas 60% : drawer 40%
 *   tracker on  → canvas 40% : drawer 40% : tracker 20%
 */
const TRACKER_RATIO = 0.20;
const DRAWER_RATIO_TRACKER_ON = 0.40;
const DRAWER_RATIO_TRACKER_OFF = 0.40;

function iconBtn(T: ThemeTokens): React.CSSProperties {
  return {
    width: 22,
    height: 22,
    borderRadius: 6,
    border: 0,
    background: 'transparent',
    color: T.muted,
    cursor: 'pointer',
    fontFamily: T.mono,
    fontSize: 12,
  };
}

/**
 * Atelier Canvas — single-screen workspace.
 *
 * Citations (highlight + decision + refs) and notes (highlight + free text)
 * both live in `useReviewLog`. Notes render in the PDF frame's right margin
 * anchored at the highlight's sourceY, scrolling with the document. The file
 * rail collapses to a 32px peek; TrackerPanel sits at the right edge and
 * pushes CitationDrawer leftward when open.
 */
export function Marginalia({
  theme = 'light',
  onExport,
  workspaceWidth = 1440,
  projectId,
  files,
  projectName,
  activeFileId,
  onActiveFileChange,
  projectLoading,
  projectError,
}: Props): JSX.Element {
  const T = reviewTokens(theme);

  const navigate = useNavigate();
  const { signOut } = useAuth();

  const log = useReviewLog();
  const { citations, notes, counts } = log;

  // Project hydration is owned by ReviewPage and passed in via props so the
  // active selection survives any remount of this component without us
  // re-fetching the project detail or snapping back to the first file.
  const setActiveFileId = onActiveFileChange;

  const [zoom, setZoom] = useState(1);
  const [draftNote, setDraftNote] = useState<DraftNote | null>(null);
  const [trackerOpen, setTrackerOpen] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  const [mainSelection, setMainSelection] = useState<SelectionInfo | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSource, setDrawerSource] = useState<{ text: string; y: number; h: number } | null>(
    null,
  );
  const [openPinId, setOpenPinId] = useState<string | null>(null);
  // Tracks which note pin's popover is open when notes are rendered as
  // overlay pins (narrow canvas mode — !showNotesColumn). Independent from
  // openPinId so a citation popover and a note popover can't both be open.
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [extraRegs, setExtraRegs] = useState<UserRegulation[]>([]);

  // Hydrate the project's attached regulation list. Re-fetches on projectId
  // change (route nav). Tabs in the citation drawer mirror this state.
  useEffect(() => {
    if (!projectId) {
      setExtraRegs([]);
      return;
    }
    const ctrl = new AbortController();
    listProjectRegulations(projectId, ctrl.signal)
      .then((regs) => {
        if (!ctrl.signal.aborted) setExtraRegs(regs);
      })
      .catch(() => {
        // ignore — drawer just shows empty library
      });
    return () => ctrl.abort();
  }, [projectId]);

  const attachReg = useCallback(
    async (input: AttachRegulationInput): Promise<UserRegulation | null> => {
      if (!projectId) return null;
      const reg = await attachProjectRegulation(projectId, input);
      setExtraRegs((prev) => {
        const idx = prev.findIndex((r) => r.id === reg.id);
        if (idx >= 0) {
          const next = prev.slice();
          next[idx] = reg;
          return next;
        }
        return [...prev, reg];
      });
      return reg;
    },
    [projectId],
  );

  const detachReg = useCallback(
    async (regulationId: string): Promise<void> => {
      if (!projectId) return;
      await detachProjectRegulation(projectId, regulationId);
      setExtraRegs((prev) => prev.filter((r) => r.id !== regulationId));
    },
    [projectId],
  );

  const [pending, setPending] = useState<PendingSelection | null>(null);
  const [requestedReg, setRequestedReg] = useState<RequestedReg | null>(null);
  const [scrollTarget, setScrollTarget] = useState<ScrollTarget | null>(null);
  // Tracks which file the in-DOM viewer has finished rendering for. Reset to
  // null on activeFileId change so any pending scrollTarget waits for the new
  // viewer's onReady before asserting scrollTop — prevents stale-scrollHeight
  // races where the previous file's content briefly satisfies the "tall
  // enough" check before being torn down.
  const [viewerReadyFor, setViewerReadyFor] = useState<string | null>(null);

  const file = files.find((f) => f.id === activeFileId);
  const activeFileName = file?.name ?? 'Untitled';

  // Workspace columns are strictly ratio-driven so the layout stays stable
  // across viewport sizes:
  //   tracker off → canvas 60% : drawer 40%
  //   tracker on  → canvas 40% : drawer 40% : tracker 20%
  // Do not reintroduce FRAME_WIDTH-based clamping here — the canvas slot
  // adapts its INSIDE content to the slot (the PDF scales / notes collapse to
  // overlay pins), so the column math stays purely ratio-driven.
  const trackerWidth = trackerOpen ? Math.round(workspaceWidth * TRACKER_RATIO) : 0;
  const drawerWidth = Math.round(
    workspaceWidth * (trackerOpen ? DRAWER_RATIO_TRACKER_ON : DRAWER_RATIO_TRACKER_OFF),
  );
  // Assign canvas AFTER the other two so rounding remainders land on the
  // canvas slot — keeps canvas + drawer + tracker exactly equal to workspaceWidth.
  const canvasWidth = workspaceWidth - drawerWidth - trackerWidth;

  // Layout cascade for the PDF frame INSIDE the canvas slot:
  //   1. PDF design width + notes column when canvas can fit both
  //   2. PDF design width, notes as overlay pins when only PDF fits
  //   3. PDF scaled down to fit canvas, floor at PDF_MIN_WIDTH
  // canvasInner subtracts a single FRAME_PAD so the frame doesn't kiss the
  // canvas slot's edge; the floor at PDF_MIN_WIDTH avoids unreadable widths.
  const canvasInner = Math.max(PDF_MIN_WIDTH, canvasWidth - FRAME_PAD);
  const showNotesColumn =
    canvasInner >= PDF_DESIGN_WIDTH + NOTE_GUTTER + NOTE_WIDTH;
  const pdfWidth = showNotesColumn
    ? PDF_DESIGN_WIDTH
    : Math.min(PDF_DESIGN_WIDTH, Math.max(PDF_MIN_WIDTH, canvasInner));
  const frameWidth = showNotesColumn ? pdfWidth + NOTE_GUTTER + NOTE_WIDTH : pdfWidth;

  if (import.meta.env.DEV) {
    const total = canvasWidth + drawerWidth + trackerWidth;
    if (total !== workspaceWidth) {
      // eslint-disable-next-line no-console
      console.warn('[layout] column widths drift', {
        canvasWidth,
        drawerWidth,
        trackerWidth,
        total,
        workspaceWidth,
      });
    }
  }

  const pdfFrameRef = useRef<HTMLDivElement | null>(null);
  // The canvas wrapper now owns ALL scrolling (both vertical for tall content
  // and horizontal for zoomed/wide content). pdfFrameRef no longer carries
  // overflow:auto, so programmatic scroll targets must address this element.
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);

  // Measured intrinsic height of the pdfFrameRef in CSS px (unscaled). The
  // sizing wrapper around the `transform: scale()` visual wrapper reserves
  // `framePaintHeight * zoom` of vertical layout box so the canvas's
  // overflow:auto sees the real paint extent and can scroll to it.
  // The frame no longer caps its height (no maxHeight, no internal scroll),
  // so offsetHeight reflects the full content extent — PDFs report all pages
  // stacked, images report their natural rendered size, DOCX reports the
  // mammoth-rendered flow. 800 is a sensible pre-measure default; a
  // ResizeObserver updates it on first paint and any subsequent reflow
  // (file swap, zoom-driven width change, late PDF.js page renders, etc.).
  const [framePaintHeight, setFramePaintHeight] = useState<number>(800);
  useEffect(() => {
    const frame = pdfFrameRef.current;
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
    // Seed synchronously in case the observer fires after the first paint.
    if (frame.offsetHeight > 0) setFramePaintHeight(frame.offsetHeight);
    return (): void => ro.disconnect();
  }, [activeFileId, frameWidth]);

  const scaledFrameWidth = frameWidth * zoom;
  const scaledFrameHeight = framePaintHeight * zoom;

  // Scroll the canvas wrapper to a target sourceY when a tracker entry is
  // selected. The canvas wrapper is the SOLE scroll owner now — pdfFrameRef
  // no longer has its own overflow:auto, so a sourceY in frame-local
  // (unscaled) coords maps to `sourceY * zoom` in canvas-scroll coords.
  // Gated on the viewer's onReady callback for the CURRENT activeFileId so
  // we don't race against a viewer reload — the previous file's scrollHeight
  // (or its absolutely-positioned overlays) could otherwise briefly satisfy
  // a "tall enough" check and let us assert scrollTop into content that's
  // about to be torn down. Re-asserts across a few rAFs to defeat any late
  // DOM mutations (e.g. PDF.js text-layer renders, mammoth's innerHTML
  // write) that change the canvas's scrollHeight after the initial assert.
  useEffect(() => {
    if (!scrollTarget) return;
    if (!activeFileId) return;
    if (viewerReadyFor !== activeFileId) return;
    const scroller = canvasScrollRef.current;
    if (!scroller) return;
    let cancelled = false;
    // sourceY is in unscaled frame-local px. The canvas scrolls SCALED paint,
    // so multiply by zoom. Subtract 80px so the target lands a bit below the
    // top edge instead of flush against it.
    const targetTop = Math.max(0, scrollTarget.sourceY * zoom - 80);
    let repeats = 8;
    const assert = (): void => {
      if (cancelled) return;
      const s = canvasScrollRef.current;
      if (s) s.scrollTop = targetTop;
      if (repeats-- > 0) requestAnimationFrame(assert);
    };
    // Set once synchronously and once on the next paint so the assertion
    // lands both before and after any final layout reflow from the viewer.
    scroller.scrollTop = targetTop;
    requestAnimationFrame(assert);
    return () => {
      cancelled = true;
    };
  }, [scrollTarget, viewerReadyFor, activeFileId, zoom]);

  useEffect(() => {
    setPending(null);
    setMainSelection(null);
    setOpenPinId(null);
    setOpenNoteId(null);
    setDrawerOpen(false);
    // Invalidate the viewer-ready signal so any pending scrollTarget waits
    // for the new file's viewer to fire onReady before asserting scrollTop.
    setViewerReadyFor(null);
  }, [activeFileId]);

  useEffect(() => {
    if (!openPinId) return;
    const onDown = (e: MouseEvent): void => {
      const t = e.target as HTMLElement | null;
      if (
        t?.closest?.('[data-citation-popover="1"]') ||
        t?.closest?.('[data-citation-pin="1"]')
      ) {
        return;
      }
      setOpenPinId(null);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpenPinId(null);
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    return (): void => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [openPinId]);

  // Sister effect to the openPinId dismisser — when a note pin's popover is
  // open (narrow-canvas overlay mode), clicks outside the pin/popover and
  // Esc close it. Kept separate from the citation effect so the data-attr
  // closest() checks don't have to multiplex two unrelated selectors.
  useEffect(() => {
    if (!openNoteId) return;
    const onDown = (e: MouseEvent): void => {
      const t = e.target as HTMLElement | null;
      if (
        t?.closest?.('[data-note-popover="1"]') ||
        t?.closest?.('[data-note-pin="1"]')
      ) {
        return;
      }
      setOpenNoteId(null);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpenNoteId(null);
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    return (): void => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [openNoteId]);

  // Hamburger menu: dismiss on outside click (anywhere outside the panel and
  // the toggle button) or Esc. The panel stays mounted across cycles so we
  // can fade/translate it without losing scrollTop in the file list.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node | null;
      if (!t) return;
      if (menuPanelRef.current?.contains(t)) return;
      if (menuButtonRef.current?.contains(t)) return;
      setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    return (): void => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  // Approve / Reject / Hold gate: a citation must exist for the current
  // selection AND have at least one regulation ref attached. Cite + Note
  // remain enabled with just a selection.
  const pendingCitation = pending
    ? log.findCitation(pending.fileId, pending.text)
    : undefined;
  const canApplyStatus = !!(pendingCitation && pendingCitation.refs.length > 0);

  const handleMainSelection = useCallback(
    (sel: SelectionInfo | null): void => {
      if (!sel) {
        if (!drawerOpen && !pending) setMainSelection(null);
        else setMainSelection(null);
        return;
      }
      setMainSelection(sel);
    },
    [drawerOpen, pending],
  );

  const pinSelection = (): PendingSelection | null => {
    if (pending) return pending;
    const frame = pdfFrameRef.current;
    if (!frame) return null;
    const frameRect = frame.getBoundingClientRect();
    // S is the visual scale: frameRect (visually scaled via ancestor
    // transform) over frame.offsetWidth (unscaled). Equivalent to `zoom`.
    // Note: frame.scrollTop/scrollLeft are now always 0 — the frame is no
    // longer a scroll container; the canvas wrapper scrolls instead. The
    // math below still reads them so we stay defensive against any future
    // re-introduction of an inner scroller without having to retouch this.
    const S = frame.offsetWidth ? frameRect.width / frame.offsetWidth : 1;
    const sel = window.getSelection();
    let text: string | undefined;
    let rectsArr: DOMRect[] | undefined;
    let unionRect: DOMRect | undefined;
    let page: number | null = null;
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (frame.contains(range.commonAncestorContainer)) {
        text = sel.toString().trim();
        rectsArr = Array.from(range.getClientRects()).filter(
          (r) => r.width > 0 && r.height > 0,
        ) as DOMRect[];
        unionRect = unionSelectionRect(range);
        let pageEl: Element | null =
          range.startContainer.nodeType === 1
            ? (range.startContainer as Element)
            : range.startContainer.parentElement;
        while (pageEl && !(pageEl as HTMLElement).dataset?.pdfPage) {
          pageEl = pageEl.parentElement;
        }
        const pageStr = pageEl ? (pageEl as HTMLElement).dataset.pdfPage : null;
        page = pageStr ? parseInt(pageStr, 10) : null;
      }
    }
    if (!text && mainSelection) {
      text = mainSelection.text;
      rectsArr = mainSelection.rects;
      unionRect = mainSelection.rect;
      page = mainSelection.page;
    }
    if (!text || !unionRect) return null;
    const lineRects = (rectsArr ?? []).map((r) => ({
      x: (r.left - frameRect.left) / S + frame.scrollLeft,
      y: (r.top - frameRect.top) / S + frame.scrollTop,
      w: r.width / S,
      h: r.height / S,
    }));
    const next: PendingSelection = {
      fileId: activeFileId,
      fileName: activeFileName,
      page,
      text,
      sourceY: (unionRect.top - frameRect.top) / S + frame.scrollTop,
      sourceH: (unionRect.height || 18) / S,
      rects: lineRects,
      rect: unionRect,
    };
    setPending(next);
    return next;
  };

  const ensureCitationFor = async (p: PendingSelection): Promise<string> => {
    const existing = log.findCitation(p.fileId, p.text);
    if (existing) return existing.id;
    const created = await log.addCitation({
      fileId: p.fileId,
      fileName: p.fileName,
      page: p.page,
      sourceText: p.text,
      sourceY: p.sourceY,
      sourceH: p.sourceH,
      rects: p.rects,
    });
    return created.id;
  };

  const openCiteDrawer = (): void => {
    const p = pinSelection();
    if (!p) return;
    setDrawerSource({ text: p.text, y: p.sourceY, h: p.sourceH });
    setDrawerOpen(true);
  };

  const startNoteFromSelection = (): void => {
    const p = pinSelection();
    if (!p) return;
    setDraftNote({
      fileId: p.fileId,
      fileName: p.fileName,
      page: p.page,
      sourceY: p.sourceY,
      sourceH: p.sourceH,
      text: '',
    });
    clearAnnotationFlow();
  };

  const clearAnnotationFlow = (): void => {
    setPending(null);
    setMainSelection(null);
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
  };

  const applyStatus = async (decision: Decision): Promise<void> => {
    const p = pinSelection();
    if (!p) return;
    try {
      const id = await ensureCitationFor(p);
      await log.setCitationDecision(id, decision);
      clearAnnotationFlow();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[citation] decision failed', err);
      window.alert(
        `Could not save decision: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const handleAttach = async (ref: AttachedRef): Promise<void> => {
    const p =
      pending ??
      (drawerSource
        ? ({
            fileId: activeFileId,
            fileName: activeFileName,
            page: null,
            text: drawerSource.text,
            sourceY: drawerSource.y,
            sourceH: drawerSource.h,
            rects: [],
            rect: new DOMRect(0, 0, 0, 0),
          } as PendingSelection)
        : null);
    if (!p) return;
    const id = await ensureCitationFor(p);
    await log.attachRef(id, ref);
  };

  const jumpToRef = (ref: AttachedRef): void => {
    setRequestedReg({ id: ref.fromId, scrollText: ref.text, nonce: Date.now() });
    setDrawerOpen(true);
    setOpenPinId(null);
  };

  const onTrackerJump = (entry: ReviewEntry): void => {
    if (entry.fileId !== activeFileId) {
      setActiveFileId(entry.fileId);
    }
    setScrollTarget({ sourceY: entry.sourceY, nonce: Date.now() });
    if (entry.kind === 'citation') {
      setOpenPinId(entry.id);
    }
  };

  const onCanvasClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    const target = e.target as HTMLElement;
    if (target.dataset?.canvas) {
      setOpenPinId(null);
      setOpenNoteId(null);
    }
  };

  const fileNotes = notes.filter((n) => n.fileId === activeFileId);
  const fileCitations = citations.filter((c) => c.fileId === activeFileId);
  const draftIsForActive = draftNote?.fileId === activeFileId;

  const draftTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const saveDraftNote = (): void => {
    if (!draftNote) return;
    const text = draftTextareaRef.current?.value.trim() ?? '';
    if (!text) {
      setDraftNote(null);
      return;
    }
    void log
      .addNote({
        fileId: draftNote.fileId,
        fileName: draftNote.fileName,
        page: draftNote.page,
        sourceY: draftNote.sourceY,
        sourceH: draftNote.sourceH,
        text,
      })
      .catch((err) => {
        // eslint-disable-next-line no-console
        console.error('[note] save failed', err);
        window.alert(`Note save failed: ${err instanceof Error ? err.message : err}`);
      });
    setDraftNote(null);
  };

  return (
    <div
      data-workspace="1"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: T.bg,
        color: T.ink,
        fontFamily: T.serif,
        overflow: 'hidden',
      }}
    >
      <div
        data-main-row="1"
        style={{
          position: 'absolute',
          top: 70,
          bottom: 38,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'row',
          gap: 0,
          background: T.bg,
          minWidth: 0,
        }}
      >
        <div
          data-canvas="1"
          ref={canvasScrollRef}
          onClick={onCanvasClick}
          style={{
            flex: `0 0 ${canvasWidth}px`,
            minWidth: 0,
            position: 'relative',
            overflow: 'auto',
            backgroundColor: T.bg,
            backgroundImage: `radial-gradient(${T.dark ? 'oklch(0.30 0.005 250)' : 'oklch(0.85 0.005 250)'} 1px, transparent 1px)`,
            backgroundSize: '24px 24px',
            backgroundPosition: '0 0',
            cursor: 'crosshair',
            display: 'flex',
            alignItems: 'flex-start',
            // Anchor the track at flex-start so when the sizing wrapper
            // exceeds the canvas slot, the scrollable region starts at
            // left=0 and the user can scroll BOTH directions. Centering for
            // the under-slot case is handled inside the track via
            // `justify-content: center` on a min-width:100% wrapper.
            justifyContent: 'flex-start',
            padding: '0 0 24px',
          }}
        >
          {/* Track: keeps the canvas's scroll origin at left=0 and centers
              the sizing wrapper while it still fits. min-width:100% means
              the track is at least as wide as the canvas slot (so the
              centering nested justify-content works in the under-slot
              case); when the sizing wrapper is wider, the track simply
              expands to fit and the canvas's overflow:auto handles the
              scrollbar. */}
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
              // Sizing wrapper — reserves the scaled paint's layout box so
              // the canvas's overflow:auto sees the true extent and can
              // scroll to BOTH the left and right of the scaled content.
              // Width/height transition in lockstep with the visual scale
              // so the 280ms zoom animation stays in sync.
              width: scaledFrameWidth,
              height: scaledFrameHeight,
              position: 'relative',
              flexShrink: 0,
              transition:
                'width 280ms cubic-bezier(.2,.8,.2,1), height 280ms cubic-bezier(.2,.8,.2,1)',
            }}
          >
          <div
            style={{
              // Visual wrapper — paints the document at the scale factor.
              // top-left origin so the scaled paint aligns with the sizing
              // wrapper's (0,0). Absolutely positioned inside the sizing
              // wrapper so its scaled overflow does not feed back into
              // layout (the sizing wrapper already reserves the box).
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
              transition: 'transform 280ms cubic-bezier(.2,.8,.2,1)',
              width: frameWidth,
              position: 'absolute',
              top: 0,
              left: 0,
            }}
          >
          <div
            ref={pdfFrameRef}
            style={{
              // No own scroll context: the canvas wrapper above owns ALL
              // scrolling (both axes). The frame grows to its natural
              // content height/width; the canvas's overflow:auto sees the
              // full scaled extent via the sizing wrapper and shows a single
              // pair of scrollbars when the content exceeds the slot.
              position: 'relative',
              width: frameWidth,
              background: T.dark ? 'oklch(0.93 0.005 80)' : 'white',
              boxShadow: T.dark
                ? '0 20px 60px rgba(0,0,0,.6)'
                : '0 20px 60px rgba(20,30,60,.18)',
              border: `1px solid ${T.rule}`,
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div style={{ position: 'relative', width: frameWidth }}>
              {file?.kind === 'pdf' ? (
                <PdfCanvas
                  url={file.url}
                  width={pdfWidth}
                  T={T}
                  onSelectionChange={handleMainSelection}
                  onReady={() => setViewerReadyFor(file.id)}
                />
              ) : file?.kind === 'image' ? (
                <ImageViewer
                  url={file.url}
                  name={file.name}
                  onReady={() => setViewerReadyFor(file.id)}
                />
              ) : file?.kind === 'docx' ? (
                <DocxViewer
                  url={file.url}
                  T={T}
                  containerRef={pdfFrameRef}
                  onSelectionChange={handleMainSelection}
                  onReady={() => setViewerReadyFor(file.id)}
                />
              ) : (
                <div
                  style={{
                    padding: 60,
                    textAlign: 'center',
                    fontFamily: T.mono,
                    fontSize: 11,
                    color: T.muted,
                    letterSpacing: '.12em',
                    textTransform: 'uppercase',
                  }}
                >
                  Preview unavailable for {(file?.name ?? '').split('.').pop()} · download to view
                </div>
              )}

              {fileCitations.map((c, idx) => {
                const isOpen = openPinId === c.id;
                const palette = c.decision ? DECISION_BAND[c.decision] : DECISION_BAND.hold;
                return (
                  <Fragment key={c.id}>
                    {c.rects && c.rects.length > 0 ? (
                      c.rects.map((r, i) => (
                        <div
                          key={i}
                          style={{
                            position: 'absolute',
                            left: r.x,
                            top: r.y - 1,
                            width: r.w,
                            height: r.h + 2,
                            background: palette.band,
                            pointerEvents: 'none',
                            zIndex: 1,
                            borderRadius: 2,
                          }}
                        />
                      ))
                    ) : (
                      <div
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          top: c.sourceY - 2,
                          height: c.sourceH || 18,
                          background: palette.band,
                          pointerEvents: 'none',
                          zIndex: 1,
                        }}
                      />
                    )}
                    <div
                      style={{
                        position: 'absolute',
                        left: 6,
                        top: c.sourceY - 4,
                        zIndex: 5,
                      }}
                    >
                      <button
                        data-citation-pin="1"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenPinId(isOpen ? null : c.id);
                        }}
                        style={{
                          minWidth: 22,
                          height: 22,
                          padding: '0 6px',
                          borderRadius: 11,
                          border: `1px solid ${palette.stroke}`,
                          background: isOpen ? palette.stroke : 'white',
                          color: isOpen ? 'white' : palette.stroke,
                          fontFamily: T.mono,
                          fontSize: 10,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 3,
                          boxShadow: '0 2px 6px rgba(0,0,0,.10)',
                        }}
                      >
                        <span>{idx + 1}</span>
                        {c.refs.length > 1 && (
                          <span style={{ opacity: 0.7 }}>·{c.refs.length}</span>
                        )}
                      </button>
                      {isOpen && (
                        <div
                          data-citation-popover="1"
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            position: 'absolute',
                            left: 30,
                            top: -4,
                            width: 340,
                            background: 'white',
                            border: `1px solid ${T.rule}`,
                            borderRadius: 8,
                            padding: '12px 14px',
                            boxShadow: '0 12px 32px rgba(20,30,60,.18)',
                            zIndex: 10,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: 8,
                            }}
                          >
                            <div
                              style={{
                                fontFamily: T.mono,
                                fontSize: 8,
                                letterSpacing: '.2em',
                                color: c.decision ? DECISION_BAND[c.decision].stroke : T.faint,
                                textTransform: 'uppercase',
                              }}
                            >
                              {c.decision
                                ? `${DECISION_BAND[c.decision].label}${c.refs.length > 0 ? ` · ${c.refs.length} ref${c.refs.length === 1 ? '' : 's'}` : ''}`
                                : c.refs.length === 0
                                  ? 'Annotated'
                                  : `Cited from · ${c.refs.length} ${c.refs.length === 1 ? 'source' : 'sources'}`}
                            </div>
                            <button
                              onClick={() => {
                                log.removeCitation(c.id);
                                setOpenPinId(null);
                              }}
                              style={{
                                border: `1px solid ${T.rule}`,
                                background: 'transparent',
                                color: T.muted,
                                padding: '3px 8px',
                                borderRadius: 999,
                                fontFamily: T.mono,
                                fontSize: 9,
                                letterSpacing: '.1em',
                                cursor: 'pointer',
                                textTransform: 'uppercase',
                              }}
                            >
                              Remove
                            </button>
                          </div>
                          <div
                            style={{
                              fontFamily: T.mono,
                              fontSize: 8,
                              letterSpacing: '.18em',
                              color: T.faint,
                              textTransform: 'uppercase',
                              marginBottom: 4,
                            }}
                          >
                            Source · {c.fileName}
                            {c.page ? ` · p.${c.page}` : ''}
                          </div>
                          <div
                            style={{
                              paddingLeft: 10,
                              borderLeft: `2px solid ${c.decision ? DECISION_BAND[c.decision].stroke : T.rule}`,
                              fontFamily: T.serif,
                              fontSize: 12.5,
                              lineHeight: 1.45,
                              color: T.ink,
                              fontStyle: 'italic',
                              maxHeight: 96,
                              overflowY: 'auto',
                              marginBottom: c.refs.length > 0 ? 12 : 0,
                            }}
                          >
                            &quot;{c.sourceText}&quot;
                          </div>
                          <div
                            style={{
                              fontFamily: T.mono,
                              fontSize: 8,
                              letterSpacing: '.18em',
                              color: T.faint,
                              textTransform: 'uppercase',
                              marginBottom: 4,
                              paddingTop: 8,
                              borderTop: `1px solid ${T.rule}`,
                            }}
                          >
                            Cited from
                          </div>
                          {c.refs.length === 0 && (
                            <div
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                                padding: '8px 0 4px',
                              }}
                            >
                              <div
                                style={{
                                  fontFamily: T.serif,
                                  fontSize: 12,
                                  fontStyle: 'italic',
                                  color: T.muted,
                                }}
                              >
                                No regulation attached. Open the citation drawer to attach a clause.
                              </div>
                              <button
                                onClick={() => {
                                  setDrawerSource({
                                    text: c.sourceText,
                                    y: c.sourceY,
                                    h: c.sourceH,
                                  });
                                  setPending({
                                    fileId: c.fileId,
                                    fileName: c.fileName,
                                    page: c.page,
                                    text: c.sourceText,
                                    sourceY: c.sourceY,
                                    sourceH: c.sourceH,
                                    rects: c.rects ?? [],
                                    rect: new DOMRect(0, 0, 0, 0),
                                  });
                                  setDrawerOpen(true);
                                  setOpenPinId(null);
                                }}
                                style={{
                                  alignSelf: 'flex-start',
                                  border: `1px solid ${T.accent}`,
                                  background: 'transparent',
                                  color: T.accent,
                                  padding: '4px 10px',
                                  borderRadius: 999,
                                  fontFamily: T.mono,
                                  fontSize: 9,
                                  letterSpacing: '.1em',
                                  textTransform: 'uppercase',
                                  cursor: 'pointer',
                                }}
                              >
                                Cite regulation
                              </button>
                            </div>
                          )}
                          {c.refs.map((r, i) => (
                            <div
                              key={i}
                              style={{
                                paddingTop: i === 0 ? 0 : 10,
                                marginTop: i === 0 ? 0 : 10,
                                borderTop: i === 0 ? 0 : `1px solid ${T.rule}`,
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  marginBottom: 6,
                                }}
                              >
                                <button
                                  onClick={() => jumpToRef(r)}
                                  title="Open in reference workspace"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '3px 9px',
                                    borderRadius: 4,
                                    border: 0,
                                    background: T.dark
                                      ? 'oklch(0.22 0.04 255)'
                                      : 'oklch(0.95 0.04 255)',
                                    fontFamily: T.mono,
                                    fontSize: 10,
                                    color: T.accent,
                                    letterSpacing: '.04em',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    maxWidth: '70%',
                                    cursor: 'pointer',
                                  }}
                                >
                                  {r.fromName.replace(/\.\w+$/, '')}
                                  <span style={{ opacity: 0.5, fontSize: 9 }}>↗</span>
                                </button>
                                {r.page && (
                                  <div
                                    style={{
                                      fontFamily: T.mono,
                                      fontSize: 9,
                                      letterSpacing: '.12em',
                                      color: T.muted,
                                      textTransform: 'uppercase',
                                      flexShrink: 0,
                                    }}
                                  >
                                    Page {r.page}
                                  </div>
                                )}
                              </div>
                              <div
                                style={{
                                  fontFamily: T.serif,
                                  fontSize: 12.5,
                                  lineHeight: 1.5,
                                  color: T.ink,
                                  fontStyle: 'italic',
                                }}
                              >
                                &quot;{r.text.length > 200 ? `${r.text.slice(0, 200)}…` : r.text}&quot;
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </Fragment>
                );
              })}

              {showNotesColumn
                ? fileNotes.map((n) => (
                  <div
                    key={n.id}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: 'absolute',
                      left: pdfWidth + NOTE_GUTTER,
                      top: n.sourceY,
                      width: NOTE_WIDTH,
                      padding: '10px 12px 12px',
                      borderRadius: 4,
                      background: T.dark ? 'oklch(0.22 0.04 75)' : 'oklch(0.97 0.07 90)',
                      border: `1px solid ${T.dark ? 'oklch(0.40 0.05 75)' : 'oklch(0.85 0.07 90)'}`,
                      fontFamily: T.serif,
                      fontSize: 13,
                      lineHeight: 1.45,
                      color: T.dark ? 'oklch(0.94 0.04 80)' : 'oklch(0.30 0.04 75)',
                      boxShadow: T.dark
                        ? '0 8px 24px rgba(0,0,0,.4)'
                        : '0 6px 18px rgba(120,90,20,.10)',
                      zIndex: 4,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontFamily: T.mono,
                        fontSize: 9,
                        letterSpacing: '.16em',
                        textTransform: 'uppercase',
                        opacity: 0.7,
                        marginBottom: 6,
                        gap: 8,
                      }}
                    >
                      <span>Note{n.page ? ` · p.${n.page}` : ''}</span>
                      <button
                        onClick={() => {
                          void log.removeNote(n.id);
                        }}
                        aria-label="Delete note"
                        title="Delete note"
                        style={{
                          border: '1px solid currentColor',
                          background: 'transparent',
                          color: 'inherit',
                          cursor: 'pointer',
                          fontSize: 11,
                          width: 20,
                          height: 20,
                          padding: 0,
                          borderRadius: '50%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          opacity: 0.7,
                          flexShrink: 0,
                          lineHeight: 1,
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.opacity = '1';
                          e.currentTarget.style.background = 'rgba(0,0,0,.06)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.opacity = '0.7';
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        ✕
                      </button>
                    </div>
                    {n.text}
                  </div>
                ))
                : fileNotes.map((n) => {
                  const isOpen = openNoteId === n.id;
                  return (
                    <div
                      key={n.id}
                      style={{
                        position: 'absolute',
                        right: 6,
                        top: n.sourceY - 4,
                        zIndex: 5,
                      }}
                    >
                      <button
                        data-note-pin="1"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenNoteId(isOpen ? null : n.id);
                        }}
                        title={n.text}
                        style={{
                          minWidth: 22,
                          height: 22,
                          padding: '0 6px',
                          borderRadius: 11,
                          border: `1px solid ${T.dark ? 'oklch(0.55 0.06 75)' : 'oklch(0.65 0.10 75)'}`,
                          background: isOpen
                            ? T.dark
                              ? 'oklch(0.55 0.06 75)'
                              : 'oklch(0.65 0.10 75)'
                            : T.dark
                              ? 'oklch(0.22 0.04 75)'
                              : 'oklch(0.97 0.07 90)',
                          color: isOpen
                            ? 'white'
                            : T.dark
                              ? 'oklch(0.94 0.04 80)'
                              : 'oklch(0.35 0.05 75)',
                          fontFamily: T.mono,
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: '0 2px 6px rgba(0,0,0,.10)',
                          lineHeight: 1,
                        }}
                      >
                        ✎
                      </button>
                      {isOpen && (
                        <div
                          data-note-popover="1"
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            position: 'absolute',
                            // Anchor popover to the LEFT of the pin so it
                            // stays inside the frame (pin sits at right:6).
                            right: 30,
                            top: -4,
                            width: NOTE_WIDTH,
                            padding: '10px 12px 12px',
                            borderRadius: 4,
                            background: T.dark
                              ? 'oklch(0.22 0.04 75)'
                              : 'oklch(0.97 0.07 90)',
                            border: `1px solid ${T.dark ? 'oklch(0.40 0.05 75)' : 'oklch(0.85 0.07 90)'}`,
                            fontFamily: T.serif,
                            fontSize: 13,
                            lineHeight: 1.45,
                            color: T.dark
                              ? 'oklch(0.94 0.04 80)'
                              : 'oklch(0.30 0.04 75)',
                            boxShadow: T.dark
                              ? '0 12px 32px rgba(0,0,0,.5)'
                              : '0 12px 32px rgba(120,90,20,.18)',
                            zIndex: 10,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              fontFamily: T.mono,
                              fontSize: 9,
                              letterSpacing: '.16em',
                              textTransform: 'uppercase',
                              opacity: 0.7,
                              marginBottom: 6,
                              gap: 8,
                            }}
                          >
                            <span>Note{n.page ? ` · p.${n.page}` : ''}</span>
                            <button
                              onClick={() => {
                                setOpenNoteId(null);
                                void log.removeNote(n.id);
                              }}
                              aria-label="Delete note"
                              title="Delete note"
                              style={{
                                border: '1px solid currentColor',
                                background: 'transparent',
                                color: 'inherit',
                                cursor: 'pointer',
                                fontSize: 11,
                                width: 20,
                                height: 20,
                                padding: 0,
                                borderRadius: '50%',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                opacity: 0.7,
                                flexShrink: 0,
                                lineHeight: 1,
                              }}
                            >
                              ✕
                            </button>
                          </div>
                          {n.text}
                        </div>
                      )}
                    </div>
                  );
                })}

              {draftIsForActive && draftNote && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: 'absolute',
                    ...(showNotesColumn
                      ? { left: pdfWidth + NOTE_GUTTER }
                      : { right: 6 }),
                    top: draftNote.sourceY,
                    width: NOTE_WIDTH,
                    padding: '10px 12px',
                    borderRadius: 4,
                    background: T.dark ? 'oklch(0.22 0.04 75)' : 'oklch(0.97 0.07 90)',
                    border: `1.5px dashed ${T.accent}`,
                    fontFamily: T.serif,
                    fontSize: 13,
                    zIndex: 5,
                    ...(showNotesColumn
                      ? null
                      : {
                          boxShadow: T.dark
                            ? '0 12px 32px rgba(0,0,0,.5)'
                            : '0 12px 32px rgba(120,90,20,.18)',
                        }),
                  }}
                >
                  <textarea
                    ref={draftTextareaRef}
                    autoFocus
                    placeholder="Write a note for this passage… (⌘↵ to save, Esc to cancel)"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setDraftNote(null);
                      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        saveDraftNote();
                      }
                    }}
                    style={{
                      width: '100%',
                      border: 0,
                      background: 'transparent',
                      resize: 'none',
                      outline: 'none',
                      fontFamily: T.serif,
                      fontSize: 13,
                      color: 'inherit',
                      minHeight: 50,
                    }}
                  />
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      gap: 8,
                      marginTop: 8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setDraftNote(null)}
                      style={{
                        border: `1px solid ${T.dark ? 'oklch(0.40 0.05 75)' : 'oklch(0.85 0.07 90)'}`,
                        background: 'transparent',
                        color: 'inherit',
                        padding: '4px 10px',
                        borderRadius: 999,
                        fontFamily: T.mono,
                        fontSize: 10,
                        letterSpacing: '.06em',
                        textTransform: 'uppercase',
                        cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={saveDraftNote}
                      style={{
                        border: 0,
                        background: T.ink,
                        color: T.bg,
                        padding: '4px 12px',
                        borderRadius: 999,
                        fontFamily: T.mono,
                        fontSize: 10,
                        letterSpacing: '.06em',
                        textTransform: 'uppercase',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>
          </div>
          </div>
        </div>

        <div
          style={{
            flex: `0 0 ${drawerWidth}px`,
            minWidth: 0,
            position: 'relative',
          }}
        >
          <CitationDrawer
            open={drawerOpen}
            T={T}
            sourceText={drawerSource?.text}
            regulations={extraRegs}
            onClose={() => {
              setDrawerOpen(false);
              setRequestedReg(null);
              clearAnnotationFlow();
            }}
            onAttach={handleAttach}
            onAddRegulation={async (file) => {
              const reg = await uploadRegulation(file);
              setExtraRegs((prev) => [...prev, reg]);
              return reg;
            }}
            onAttachReg={attachReg}
            onDetachReg={detachReg}
            requestedReg={requestedReg}
            forceWidth={drawerWidth}
            alwaysExpanded
          />
        </div>

        {trackerOpen && (
          <div
            style={{
              flex: `0 0 ${trackerWidth}px`,
              minWidth: 0,
              position: 'relative',
            }}
          >
            <TrackerPanel
              T={T}
              open={trackerOpen}
              onClose={() => setTrackerOpen(false)}
              onJump={onTrackerJump}
              width={trackerWidth}
            />
          </div>
        )}
      </div>

      {/*
       * File menu panel — slides in from the left as an overlay above the
       * main row (canvas/drawer/tracker). Always mounted so the file list's
       * scrollTop survives open/close cycles; opacity + translateX + pointer-
       * events toggle on `menuOpen` drive the slide-in. Positioned absolute
       * within `data-workspace="1"` so it stays inside the workspace bounds.
       */}
      <div
        ref={menuPanelRef}
        role="dialog"
        aria-modal="false"
        aria-label="Files"
        aria-hidden={!menuOpen}
        style={{
          position: 'absolute',
          top: 70,
          bottom: 38,
          left: 0,
          width: MENU_PANEL_W,
          background: T.surface,
          borderRight: `1px solid ${T.rule}`,
          boxShadow: menuOpen
            ? T.dark
              ? '20px 0 60px rgba(0,0,0,.5)'
              : '20px 0 60px rgba(20,30,60,.18)'
            : 'none',
          display: 'flex',
          flexDirection: 'column',
          opacity: menuOpen ? 1 : 0,
          pointerEvents: menuOpen ? 'auto' : 'none',
          transform: menuOpen ? 'translateX(0)' : 'translateX(-100%)',
          transition:
            'transform 200ms cubic-bezier(.2,.8,.2,1), opacity 200ms cubic-bezier(.2,.8,.2,1), box-shadow 200ms',
          zIndex: 70,
        }}
      >
        <div
          style={{
            padding: '12px 16px 8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            userSelect: 'none',
          }}
        >
          <div
            style={{
              fontFamily: T.mono,
              fontSize: 9,
              letterSpacing: '.16em',
              color: T.muted,
              textTransform: 'uppercase',
            }}
          >
            Files · {files.length}
          </div>
          <button
            onClick={() => setMenuOpen(false)}
            aria-label="Close files"
            title="Close"
            tabIndex={menuOpen ? 0 : -1}
            style={{
              width: 22,
              height: 22,
              border: 0,
              background: 'transparent',
              color: T.muted,
              cursor: 'pointer',
              fontFamily: T.mono,
              fontSize: 13,
              padding: 0,
              borderRadius: 6,
            }}
          >
            ✕
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {projectLoading && files.length === 0 && (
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
              Loading…
            </div>
          )}
          {!projectLoading && projectError && (
            <div
              style={{
                padding: '14px 16px',
                fontFamily: T.mono,
                fontSize: 10,
                letterSpacing: '.06em',
                color: 'oklch(0.55 0.18 25)',
              }}
            >
              {projectError.message}
            </div>
          )}
          {files.map((f) => {
            const active = f.id === activeFileId;
            const fileFlagged = citations.filter((c) => c.fileId === f.id).length;
            return (
              <div
                key={f.id}
                onClick={() => {
                  setActiveFileId(f.id);
                  setMenuOpen(false);
                }}
                style={{
                  padding: '10px 14px',
                  cursor: 'pointer',
                  borderLeft: active ? `2px solid ${T.accent}` : '2px solid transparent',
                  background: active
                    ? T.dark
                      ? 'oklch(0.20 0.005 250)'
                      : 'oklch(0.97 0.005 80)'
                    : 'transparent',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                }}
              >
                <span
                  style={{
                    fontFamily: T.mono,
                    fontSize: 9,
                    color: T.faint,
                    marginTop: 3,
                    letterSpacing: '.08em',
                  }}
                >
                  {f.kind === 'pdf'
                    ? 'PDF'
                    : f.kind === 'image'
                      ? 'IMG'
                      : f.kind === 'docx'
                        ? 'DOC'
                        : 'FILE'}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: T.serif,
                      fontSize: 13,
                      lineHeight: 1.3,
                      color: active ? T.ink : T.muted,
                      letterSpacing: '-0.005em',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {f.name}
                  </div>
                  {fileFlagged > 0 && (
                    <div
                      style={{
                        marginTop: 4,
                        fontFamily: T.mono,
                        fontSize: 9,
                        color: REVIEW_STATUS.rejected.color,
                        letterSpacing: '.06em',
                      }}
                    >
                      ● {fileFlagged} flagged
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          top: 14,
          left: 14,
          right: 14,
          height: 40,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          pointerEvents: 'none',
          zIndex: 80,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '6px 14px 6px 8px',
            background: T.surface,
            border: `1px solid ${T.rule}`,
            borderRadius: 999,
            pointerEvents: 'auto',
            userSelect: 'none',
            boxShadow: T.dark
              ? '0 4px 16px rgba(0,0,0,.4)'
              : '0 4px 16px rgba(20,30,60,.06)',
          }}
        >
          <button
            ref={menuButtonRef}
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Open files"
            aria-expanded={menuOpen}
            title="Files"
            style={{
              width: 28,
              height: 28,
              border: 0,
              background: menuOpen
                ? T.dark
                  ? 'oklch(0.22 0.04 255)'
                  : 'oklch(0.96 0.04 255)'
                : 'transparent',
              color: menuOpen ? T.accent : T.ink,
              borderRadius: 999,
              cursor: 'pointer',
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              padding: 0,
              userSelect: 'none',
              transition: 'background 160ms, color 160ms',
            }}
          >
            <span
              style={{
                display: 'block',
                width: 14,
                height: 1.5,
                background: 'currentColor',
                borderRadius: 1,
              }}
            />
            <span
              style={{
                display: 'block',
                width: 14,
                height: 1.5,
                background: 'currentColor',
                borderRadius: 1,
              }}
            />
            <span
              style={{
                display: 'block',
                width: 14,
                height: 1.5,
                background: 'currentColor',
                borderRadius: 1,
              }}
            />
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label="Go to home"
            title="Home"
            style={{
              border: 0,
              background: 'transparent',
              padding: 0,
              margin: 0,
              cursor: 'pointer',
              fontFamily: T.serif,
              fontSize: 14,
              fontWeight: 500,
              letterSpacing: '-0.005em',
              color: 'inherit',
              lineHeight: 1,
            }}
          >
            DER
          </button>
          <span style={{ color: T.faint, fontFamily: T.mono, fontSize: 10 }}>/</span>
          <span
            style={{
              fontSize: 12,
              color: T.muted,
              maxWidth: 220,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {projectName ?? 'Project'}
          </span>
          <span
            style={{
              padding: '2px 6px',
              borderRadius: 4,
              background: T.dark ? 'oklch(0.22 0.04 255)' : 'oklch(0.96 0.04 255)',
              color: T.accent,
              fontFamily: T.mono,
              fontSize: 10,
            }}
          >
            v1
          </span>
        </div>
        <div style={{ flex: 1 }} />

        <button
          onClick={() => setTrackerOpen((o) => !o)}
          aria-pressed={trackerOpen}
          title="Tracker"
          style={{
            pointerEvents: 'auto',
            border: `1px solid ${T.rule}`,
            background: trackerOpen ? T.ink : T.surface,
            color: trackerOpen ? T.bg : T.ink,
            padding: '8px 14px',
            borderRadius: 999,
            fontFamily: T.sans,
            fontSize: 12,
            fontWeight: 500,
            letterSpacing: '.04em',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span style={{ fontFamily: T.mono, fontSize: 11 }}>⌧</span>
          Tracker
          {counts.total > 0 && (
            <span
              style={{
                padding: '1px 7px',
                borderRadius: 999,
                background: trackerOpen ? T.bg : T.ink,
                color: trackerOpen ? T.ink : T.bg,
                fontFamily: T.mono,
                fontSize: 10,
              }}
            >
              {counts.total}
            </span>
          )}
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            background: T.surface,
            border: `1px solid ${T.rule}`,
            borderRadius: 999,
            pointerEvents: 'auto',
            fontFamily: T.mono,
            fontSize: 11,
            color: T.muted,
          }}
        >
          <button onClick={() => setZoom(Math.max(0.5, zoom - 0.1))} style={iconBtn(T)}>
            −
          </button>
          <span style={{ width: 38, textAlign: 'center', color: T.ink }}>
            {Math.round(zoom * 100)}%
          </span>
          <button onClick={() => setZoom(Math.min(2, zoom + 0.1))} style={iconBtn(T)}>
            +
          </button>
        </div>
        <button
          onClick={onExport}
          style={{
            pointerEvents: 'auto',
            border: 0,
            background: T.ink,
            color: T.bg,
            padding: '9px 18px',
            borderRadius: 999,
            fontFamily: T.sans,
            fontSize: 12,
            fontWeight: 500,
            letterSpacing: '.04em',
            cursor: onExport ? 'pointer' : 'default',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          Export <span>↗</span>
        </button>
        <button
          type="button"
          onClick={() => void signOut()}
          aria-label="Sign out"
          title="Sign out"
          style={{
            width: 32,
            height: 32,
            borderRadius: '50%',
            border: 0,
            padding: 0,
            pointerEvents: 'auto',
            background: 'linear-gradient(135deg, oklch(0.7 0.12 25), oklch(0.55 0.16 320))',
            color: 'white',
            fontFamily: T.serif,
            fontSize: 13,
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          M
        </button>
      </div>

      <div
        style={{
          position: 'absolute',
          bottom: 12,
          left: '50%',
          transform: 'translateX(-50%)',
          fontFamily: T.mono,
          fontSize: 10,
          letterSpacing: '.14em',
          color: T.faint,
          textTransform: 'uppercase',
          pointerEvents: 'none',
          display: 'flex',
          gap: 14,
          alignItems: 'center',
        }}
      >
        {counts.total > 0 ? (
          <>
            <span style={{ color: DECISION_BAND.approve.stroke }}>
              {counts.approve} approve
            </span>
            <span style={{ opacity: 0.5 }}>·</span>
            <span style={{ color: DECISION_BAND.reject.stroke }}>{counts.reject} reject</span>
            <span style={{ opacity: 0.5 }}>·</span>
            <span style={{ color: DECISION_BAND.hold.stroke }}>{counts.hold} hold</span>
            <span style={{ opacity: 0.5 }}>·</span>
            <span>{counts.notes} notes</span>
          </>
        ) : (
          <span>select text to cite or note</span>
        )}
      </div>

      {(pending || mainSelection) &&
        (() => {
          const root = pdfFrameRef.current?.closest('[data-workspace="1"]') as HTMLElement | null;
          const rootRect = root?.getBoundingClientRect();
          if (!root || !rootRect) return null;
          const Sw = root.offsetWidth ? rootRect.width / root.offsetWidth : 1;
          const rect = mainSelection?.rect ?? pending?.rect;
          if (!rect) return null;
          const left = (rect.left + rect.width / 2 - rootRect.left) / Sw;
          const top = (rect.top - rootRect.top) / Sw - 48;
          const sepStyle: React.CSSProperties = {
            width: 1,
            height: 14,
            background: 'rgba(255,255,255,.2)',
          };
          const ghostBtn: React.CSSProperties = {
            border: 0,
            background: 'transparent',
            color: T.bg,
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 500,
            padding: '4px 8px',
          };
          const statusBtn = (bg: string): React.CSSProperties => ({
            border: 0,
            background: canApplyStatus ? bg : 'rgba(255,255,255,0.08)',
            color: canApplyStatus ? 'white' : 'rgba(255,255,255,0.35)',
            cursor: canApplyStatus ? 'pointer' : 'not-allowed',
            fontSize: 12,
            fontWeight: 500,
            padding: '6px 12px',
            borderRadius: 999,
            transition: 'all .15s',
          });
          return (
            <div
              style={{
                position: 'absolute',
                left,
                top,
                transform: 'translateX(-50%)',
                background: T.ink,
                color: T.bg,
                borderRadius: 999,
                padding: '6px 6px 6px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontFamily: T.sans,
                fontSize: 12,
                fontWeight: 500,
                boxShadow: '0 8px 28px rgba(0,0,0,.35)',
                zIndex: 60,
                pointerEvents: 'auto',
                whiteSpace: 'nowrap',
              }}
            >
              <button
                onClick={openCiteDrawer}
                style={{
                  ...ghostBtn,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 0',
                }}
              >
                <span style={{ fontFamily: T.mono, fontSize: 11 }}>§</span> Cite
              </button>
              <span style={sepStyle} />
              <button onClick={startNoteFromSelection} style={ghostBtn}>
                Note
              </button>
              <span style={sepStyle} />
              <button
                disabled={!canApplyStatus}
                title={canApplyStatus ? '' : 'Cite a regulation clause first'}
                onClick={() => canApplyStatus && applyStatus('approve')}
                style={statusBtn(DECISION_BAND.approve.stroke)}
              >
                Approve
              </button>
              <button
                disabled={!canApplyStatus}
                title={canApplyStatus ? '' : 'Cite a regulation clause first'}
                onClick={() => canApplyStatus && applyStatus('reject')}
                style={statusBtn(DECISION_BAND.reject.stroke)}
              >
                Reject
              </button>
              <button
                disabled={!canApplyStatus}
                title={canApplyStatus ? '' : 'Cite a regulation clause first'}
                onClick={() => canApplyStatus && applyStatus('hold')}
                style={statusBtn(DECISION_BAND.hold.stroke)}
              >
                Hold
              </button>
            </div>
          );
        })()}

    </div>
  );
}
