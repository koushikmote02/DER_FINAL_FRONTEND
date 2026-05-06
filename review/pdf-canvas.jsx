// PdfCanvas — render ALL pages of a PDF stacked vertically with a real text layer
// so the user can select text. Used because <iframe>/<object> PDF embeds are blocked
// in the preview sandbox.

function PdfCanvas({ url, width = 612, T, onSelectionChange, scrollToText }) {
  const containerRef = React.useRef(null);
  const [status, setStatus] = React.useState('loading');

  React.useEffect(() => {
    let cancelled = false;
    const lib = window.pdfjsLib;
    if (!lib) { setStatus('error'); return; }
    setStatus('loading');

    const container = containerRef.current;
    if (container) container.innerHTML = '';

    (async () => {
      try {
        const pdf = await lib.getDocument(url).promise;
        if (cancelled) return;
        const dpr = window.devicePixelRatio || 1;
        for (let i = 1; i <= pdf.numPages; i++) {
          if (cancelled) return;
          const page = await pdf.getPage(i);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = width / baseViewport.width;
          const viewport = page.getViewport({ scale });

          // Page wrapper — contains the canvas + transparent text layer overlay
          const pageWrap = document.createElement('div');
          pageWrap.style.position = 'relative';
          pageWrap.style.width = viewport.width + 'px';
          pageWrap.style.height = viewport.height + 'px';
          if (i > 1) pageWrap.style.borderTop = '1px solid #eee';

          const canvas = document.createElement('canvas');
          canvas.width = viewport.width * dpr;
          canvas.height = viewport.height * dpr;
          canvas.style.width = viewport.width + 'px';
          canvas.style.height = viewport.height + 'px';
          canvas.style.display = 'block';
          const ctx = canvas.getContext('2d');
          ctx.scale(dpr, dpr);

          const textLayerDiv = document.createElement('div');
          textLayerDiv.className = 'pdf-text-layer';
          textLayerDiv.dataset.pdfUrl = url;
          textLayerDiv.dataset.pdfPage = String(i);
          Object.assign(textLayerDiv.style, {
            position: 'absolute', left: '0', top: '0',
            width: viewport.width + 'px', height: viewport.height + 'px',
            color: 'transparent', overflow: 'hidden',
            lineHeight: '1', userSelect: 'text', cursor: 'text',
          });
          // text layer spans use absolute positioning relative to this container
          textLayerDiv.style.setProperty('--scale-factor', scale);

          pageWrap.appendChild(canvas);
          pageWrap.appendChild(textLayerDiv);
          if (!cancelled && container) container.appendChild(pageWrap);

          // Render the page bitmap
          await page.render({ canvasContext: ctx, viewport }).promise;
          // Render the text layer (transparent, selectable)
          const textContent = await page.getTextContent();
          await lib.renderTextLayer({
            textContentSource: textContent,
            container: textLayerDiv,
            viewport,
            textDivs: [],
          }).promise;
        }
        if (!cancelled) setStatus('ready');
      } catch (err) {
        console.error('PDF render failed', err);
        if (!cancelled) setStatus('error');
      }
    })();

    return () => { cancelled = true; };
  }, [url, width]);

  // Bubble selections up
  React.useEffect(() => {
    if (!onSelectionChange) return;
    const onUp = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        onSelectionChange(null);
        return;
      }
      const range = sel.getRangeAt(0);
      // Only react if selection is inside our container
      if (!containerRef.current || !containerRef.current.contains(range.commonAncestorContainer)) {
        return;
      }
      const text = sel.toString().trim();
      if (!text) { onSelectionChange(null); return; }
      const rect = window.unionSelectionRect ? window.unionSelectionRect(range) : range.getBoundingClientRect();
      const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
      // Find the page number from the closest text-layer ancestor
      let pageEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      while (pageEl && !pageEl.dataset?.pdfPage) pageEl = pageEl.parentElement;
      const page = pageEl ? parseInt(pageEl.dataset.pdfPage, 10) : null;
      onSelectionChange({ text, rect, rects, page, container: containerRef.current });
    };
    document.addEventListener('mouseup', onUp);
    document.addEventListener('selectionchange', () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) onSelectionChange(null);
    });
    return () => document.removeEventListener('mouseup', onUp);
  }, [onSelectionChange]);

  // Scroll to a quoted passage and briefly flash a highlight on the matching span(s).
  React.useEffect(() => {
    if (!scrollToText || status !== 'ready') return;
    const container = containerRef.current;
    if (!container) return;
    const target = String(scrollToText.text || '').trim().slice(0, 60).toLowerCase();
    if (!target) return;
    // Build a normalized search string and walk text-layer spans page by page
    const layers = container.querySelectorAll('.pdf-text-layer');
    let matched = null;
    for (let i = 0; i < layers.length && !matched; i++) {
      const spans = layers[i].querySelectorAll('span');
      // Concatenate spans' text and look for first containing span(s)
      let buf = '';
      const map = [];
      spans.forEach((sp) => { map.push({ start: buf.length, sp }); buf += sp.textContent.toLowerCase() + ' '; });
      const idx = buf.indexOf(target);
      if (idx === -1) continue;
      // Find first span covering idx
      const hit = map.find((m, k) => idx >= m.start && (k + 1 === map.length || idx < map[k + 1].start));
      if (hit) matched = { sp: hit.sp, layer: layers[i], idx, end: idx + target.length, map };
    }
    if (!matched) return;
    matched.sp.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // Flash highlight on all spans in range
    const toFlash = matched.map.filter(m => {
      const next = matched.map[matched.map.indexOf(m) + 1];
      const start = m.start;
      const end = next ? next.start : start + m.sp.textContent.length;
      return end > matched.idx && start < matched.end;
    });
    toFlash.forEach(m => {
      m.sp.style.transition = 'background-color 1.4s ease-out';
      m.sp.style.backgroundColor = 'rgba(255, 213, 79, 0.7)';
    });
    const t = setTimeout(() => {
      toFlash.forEach(m => { m.sp.style.backgroundColor = ''; });
    }, 1800);
    return () => clearTimeout(t);
  }, [scrollToText, status]);

  return (
    <div style={{ width, position: 'relative', background: 'white' }}>
      <div ref={containerRef} />
      {status !== 'ready' && (
        <div style={{
          padding: '40px 0', textAlign: 'center',
          fontFamily: T?.mono || 'monospace', fontSize: 11, color: '#999', letterSpacing: '.12em', textTransform: 'uppercase'
        }}>
          {status === 'loading' ? 'Loading PDF…' : 'PDF unavailable'}
        </div>
      )}
    </div>
  );
}

// Compute the union bounding rect of a Range across all client rects so
// multi-line selections produce a complete highlight band.
function unionSelectionRect(range) {
  const rects = range.getClientRects();
  if (!rects || rects.length === 0) return range.getBoundingClientRect();
  let top = Infinity, left = Infinity, right = -Infinity, bottom = -Infinity;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (!r || (r.width === 0 && r.height === 0)) continue;
    if (r.top < top) top = r.top;
    if (r.left < left) left = r.left;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  if (!isFinite(top)) return range.getBoundingClientRect();
  return { top, left, right, bottom, width: right - left, height: bottom - top };
}

window.unionSelectionRect = unionSelectionRect;
window.PdfCanvas = PdfCanvas;
