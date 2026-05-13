import { useEffect, useRef, useState, type RefObject } from 'react';

import { unionSelectionRect, type SelectionInfo, type ThemeTokens } from '@shared/index';

import { getToken } from '@shared/lib/api';
import { convertDocxToHtml } from '@shared/lib/mammoth';

interface Props {
  url: string;
  T: ThemeTokens;
  containerRef: RefObject<HTMLDivElement>;
  onSelectionChange?: (sel: SelectionInfo | null) => void;
  /** Fired after the document HTML has been written to the DOM. Marginalia
   *  uses this to defer programmatic scroll-to-y until the viewer content is
   *  in place, so scrollTop assertions don't lose to mammoth's late innerHTML
   *  write (which would otherwise blow away an early scroll attempt). */
  onReady?: () => void;
}

export function DocxViewer({
  url,
  T,
  containerRef,
  onSelectionChange,
  onReady,
}: Props): JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  // Hold onReady in a ref so the loader effect (keyed on url) doesn't re-run
  // when the parent re-renders with a new callback identity.
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    const ctrl = new AbortController();
    (async (): Promise<void> => {
      try {
        const token = getToken();
        const res = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        const buf = await res.arrayBuffer();
        if (cancelled) return;
        const result = await convertDocxToHtml(buf);
        if (cancelled) return;
        if (hostRef.current) hostRef.current.innerHTML = result.value || '';
        setStatus('ready');
        // Signal completion AFTER the innerHTML write so any pending
        // scroll-to-y in Marginalia happens against the final layout.
        onReadyRef.current?.();
      } catch (err) {
        // Aborts during unmount (StrictMode double-invoke, fast file swaps)
        // are expected and not user-visible failures.
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        // eslint-disable-next-line no-console
        console.error('DOCX render failed', err);
        setStatus('error');
      }
    })();
    return (): void => {
      cancelled = true;
      ctrl.abort();
    };
  }, [url]);

  useEffect(() => {
    if (!onSelectionChange || !containerRef.current) return;
    const onUp = (): void => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        onSelectionChange(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const host = hostRef.current;
      if (!host || !host.contains(range.commonAncestorContainer)) return;
      const text = sel.toString().trim();
      if (!text) {
        onSelectionChange(null);
        return;
      }
      const rect = unionSelectionRect(range);
      const rects = Array.from(range.getClientRects()).filter(
        (r) => r.width > 0 && r.height > 0,
      );
      onSelectionChange({
        text,
        rect,
        rects: rects as DOMRect[],
        page: 1,
        container: containerRef.current!,
      });
    };
    document.addEventListener('mouseup', onUp);
    return (): void => document.removeEventListener('mouseup', onUp);
  }, [onSelectionChange, containerRef]);

  return (
    <div
      style={{
        // Fill the frame from Marginalia (which sizes itself based on the
        // canvas slot); max-width caps stretching when the frame is wider than
        // the 612px design width, e.g. when notes-column mode keeps PDF at 612.
        width: '100%',
        maxWidth: 612,
        background: 'white',
        padding: '52px 64px',
        fontFamily: T.serif,
        fontSize: 13.5,
        lineHeight: 1.6,
        color: '#222',
        boxSizing: 'border-box',
      }}
    >
      <div
        ref={hostRef}
        className="docx-content"
        // maxWidth:100% + overflow-x:auto keeps Word's hard-coded table widths
        // from spilling out of the canvas slot — overflow scrolls INSIDE the
        // viewer rather than ballooning the frame.
        style={{
          userSelect: 'text',
          cursor: 'text',
          maxWidth: '100%',
          overflowX: 'auto',
        }}
      />
      {status !== 'ready' && (
        <div
          style={{
            padding: '40px 0',
            textAlign: 'center',
            fontFamily: T.mono,
            fontSize: 11,
            color: '#999',
            letterSpacing: '.12em',
            textTransform: 'uppercase',
          }}
        >
          {status === 'loading' ? 'Loading document…' : 'Document unavailable'}
        </div>
      )}
    </div>
  );
}
