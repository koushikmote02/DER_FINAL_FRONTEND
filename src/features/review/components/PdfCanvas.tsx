import { useEffect, useRef, useState } from 'react';

import { unionSelectionRect, type SelectionInfo, type ThemeTokens } from '@shared/index';

import { getToken } from '@shared/lib/api';
import { getPdfjs } from '@shared/lib/pdfjs';

interface ScrollToText {
  text: string;
  nonce: number;
}

interface Props {
  url: string;
  width?: number;
  T: ThemeTokens;
  onSelectionChange?: (sel: SelectionInfo | null) => void;
  scrollToText?: ScrollToText | null;
  /** Fired once the full document has rendered. Marginalia uses this to defer
   *  programmatic scroll-to-y until the viewer content is in the DOM, so
   *  scrollTop assertions don't race against page-streaming or a stale
   *  scrollHeight reading from a previous file. */
  onReady?: () => void;
}

/**
 * Render every page of a PDF stacked vertically. Each page = canvas + transparent
 * text layer overlay, so the user can select real text. Bubbles selection rects up
 * to onSelectionChange. PDF embeds via <iframe>/<object> are blocked in the preview
 * sandbox, so this is the only viable path.
 */
export function PdfCanvas({
  url,
  width = 612,
  T,
  onSelectionChange,
  scrollToText,
  onReady,
}: Props): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Holds the active pdf.js document so the cleanup can `.destroy()` it — without
  // this, switching files/zoom leaks the worker + all page canvases, which is
  // how the tab climbs into the multi-GB range.
  const pdfRef = useRef<{ destroy?: () => unknown } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  // Keep a ref to onReady so the render effect (which depends only on url/width)
  // doesn't re-run when the parent passes a new callback identity.
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    const lib = getPdfjs();
    const container = containerRef.current;
    if (container) container.innerHTML = '';

    (async (): Promise<void> => {
      try {
        const token = getToken();
        const params: Parameters<typeof lib.getDocument>[0] = token
          ? { url, httpHeaders: { Authorization: `Bearer ${token}` }, withCredentials: false }
          : { url };
        const pdf = await lib.getDocument(params).promise;
        if (cancelled) return;
        pdfRef.current = pdf;
        // Cap device-pixel-ratio at 1. Each page is a full canvas and large CFR
        // parts run to hundreds of pages; at retina dpr=2 that is ~4x the pixel
        // memory (a 500-page part ≈ 2 GB). dpr=1 stays readable and bounded.
        const dpr = 1;
        for (let i = 1; i <= pdf.numPages; i++) {
          if (cancelled) return;
          const page = await pdf.getPage(i);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = width / baseViewport.width;
          const viewport = page.getViewport({ scale });

          const pageWrap = document.createElement('div');
          pageWrap.style.position = 'relative';
          pageWrap.style.width = `${viewport.width}px`;
          pageWrap.style.height = `${viewport.height}px`;
          if (i > 1) pageWrap.style.borderTop = '1px solid #eee';

          const canvas = document.createElement('canvas');
          canvas.width = viewport.width * dpr;
          canvas.height = viewport.height * dpr;
          canvas.style.width = `${viewport.width}px`;
          canvas.style.height = `${viewport.height}px`;
          canvas.style.display = 'block';
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('canvas 2d context unavailable');
          ctx.scale(dpr, dpr);

          const textLayerDiv = document.createElement('div');
          textLayerDiv.className = 'pdf-text-layer';
          textLayerDiv.dataset.pdfUrl = url;
          textLayerDiv.dataset.pdfPage = String(i);
          Object.assign(textLayerDiv.style, {
            position: 'absolute',
            left: '0',
            top: '0',
            width: `${viewport.width}px`,
            height: `${viewport.height}px`,
            color: 'transparent',
            overflow: 'hidden',
            lineHeight: '1',
            userSelect: 'text',
            cursor: 'text',
          });
          textLayerDiv.style.setProperty('--scale-factor', String(scale));

          pageWrap.appendChild(canvas);
          pageWrap.appendChild(textLayerDiv);
          if (!cancelled && container) container.appendChild(pageWrap);

          await page.render({ canvasContext: ctx, viewport }).promise;
          const textContent = await page.getTextContent();
          await lib.renderTextLayer({
            textContentSource: textContent,
            container: textLayerDiv,
            viewport,
            textDivs: [],
          }).promise;
        }
        if (!cancelled) {
          setStatus('ready');
          // Signal completion AFTER all pages have rendered so consumers
          // (Marginalia's scroll-to-y polling) can rely on a stable, final
          // scrollHeight rather than catching a stale reading from a
          // previously-active file.
          onReadyRef.current?.();
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('PDF render failed', err);
        if (!cancelled) setStatus('error');
      }
    })();

    return (): void => {
      cancelled = true;
      // Free pdf.js worker memory + the page canvases so they don't accumulate
      // across file/zoom switches (the main source of multi-GB tab memory).
      try {
        pdfRef.current?.destroy?.();
      } catch {
        /* ignore */
      }
      pdfRef.current = null;
      const c = containerRef.current;
      if (c) {
        c.querySelectorAll('canvas').forEach((cv) => {
          cv.width = 0;
          cv.height = 0;
        });
        c.innerHTML = '';
      }
    };
  }, [url, width]);

  useEffect(() => {
    if (!onSelectionChange) return;
    const onUp = (): void => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        onSelectionChange(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (!containerRef.current?.contains(range.commonAncestorContainer)) return;
      const text = sel.toString().trim();
      if (!text) {
        onSelectionChange(null);
        return;
      }
      const rect = unionSelectionRect(range);
      const rects = Array.from(range.getClientRects()).filter(
        (r) => r.width > 0 && r.height > 0,
      );
      let pageEl: Element | null =
        range.startContainer.nodeType === 1
          ? (range.startContainer as Element)
          : range.startContainer.parentElement;
      while (pageEl && !(pageEl as HTMLElement).dataset?.pdfPage) {
        pageEl = pageEl.parentElement;
      }
      const pageStr = pageEl ? (pageEl as HTMLElement).dataset.pdfPage : null;
      const page = pageStr ? parseInt(pageStr, 10) : null;
      onSelectionChange({
        text,
        rect,
        rects: rects as DOMRect[],
        page,
        container: containerRef.current!,
      });
    };
    const onSelChange = (): void => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) onSelectionChange(null);
    };
    document.addEventListener('mouseup', onUp);
    document.addEventListener('selectionchange', onSelChange);
    return (): void => {
      document.removeEventListener('mouseup', onUp);
      document.removeEventListener('selectionchange', onSelChange);
    };
  }, [onSelectionChange]);

  useEffect(() => {
    if (!scrollToText || status !== 'ready') return;
    const container = containerRef.current;
    if (!container) return;
    const target = String(scrollToText.text || '').trim().slice(0, 60).toLowerCase();
    if (!target) return;
    const layers = container.querySelectorAll<HTMLElement>('.pdf-text-layer');
    interface SpanMap {
      start: number;
      sp: HTMLSpanElement;
    }
    let matched: { sp: HTMLSpanElement; map: SpanMap[]; idx: number; end: number } | null = null;
    for (let i = 0; i < layers.length && !matched; i++) {
      const spans = layers[i]!.querySelectorAll<HTMLSpanElement>('span');
      let buf = '';
      const map: SpanMap[] = [];
      spans.forEach((sp) => {
        map.push({ start: buf.length, sp });
        buf += `${sp.textContent ?? ''.toLowerCase()} `;
      });
      const idx = buf.toLowerCase().indexOf(target);
      if (idx === -1) continue;
      const hit = map.find(
        (m, k) => idx >= m.start && (k + 1 === map.length || idx < map[k + 1]!.start),
      );
      if (hit) matched = { sp: hit.sp, map, idx, end: idx + target.length };
    }
    if (!matched) return;
    matched.sp.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const matchedRef = matched;
    const toFlash = matchedRef.map.filter((m) => {
      const next = matchedRef.map[matchedRef.map.indexOf(m) + 1];
      const start = m.start;
      const end = next ? next.start : start + (m.sp.textContent?.length ?? 0);
      return end > matchedRef.idx && start < matchedRef.end;
    });
    toFlash.forEach((m) => {
      m.sp.style.transition = 'background-color 1.4s ease-out';
      m.sp.style.backgroundColor = 'rgba(255, 213, 79, 0.7)';
    });
    const t = setTimeout(() => {
      toFlash.forEach((m) => {
        m.sp.style.backgroundColor = '';
      });
    }, 1800);
    return (): void => clearTimeout(t);
  }, [scrollToText, status]);

  return (
    <div style={{ width, position: 'relative', background: 'white' }}>
      <div ref={containerRef} />
      {status !== 'ready' && (
        <div
          style={{
            padding: '40px 0',
            textAlign: 'center',
            fontFamily: T.mono || 'monospace',
            fontSize: 11,
            color: '#999',
            letterSpacing: '.12em',
            textTransform: 'uppercase',
          }}
        >
          {status === 'loading' ? 'Loading PDF…' : 'PDF unavailable'}
        </div>
      )}
    </div>
  );
}
