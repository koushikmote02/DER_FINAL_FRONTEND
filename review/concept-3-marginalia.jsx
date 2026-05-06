// Concept 3 — "Marginalia v2: Atelier Canvas"
// A single-screen, no-scroll workspace. Inspired by Figma:
//   • Full-bleed white/dark canvas with a subtle dot grid.
//   • The PDF is a movable artifact you drag/pan. Wheel zooms.
//   • You can write ANYWHERE on the empty canvas — those notes become the .doc on export.
//   • Slim left rail: scrollable file list (PDF + IMG thumbnails).
//   • Right rail: "Reviewing against" — searchable form picker, regulation clauses listed
//     and draggable onto the canvas to attach to a passage.
//   • Floating decision dock pinned bottom-center.
//   • Top-right: zoom %, version, export.
// Goal: minimal chrome, every pixel either is the work or supports the work.

function ConceptMarginalia({ theme = 'light' }) {
  const T = reviewTokens(theme);
  const [files, setFiles] = React.useState(window.DER_REVIEW_FILES);
  const [projectName, setProjectName] = React.useState(null);
  const [activeFile, setActiveFile] = React.useState((window.DER_REVIEW_FILES[0] || {}).id);

  // Hydrate from upload flow: load uploaded PDFs from IndexedDB and use them as the file set
  React.useEffect(() => {
    let cancelled = false;
    const createdUrls = [];
    const detectKind = (name) => {
      const m = (name || '').match(/\.([a-z0-9]+)$/i);
      const ext = m ? m[1].toLowerCase() : '';
      if (ext === 'pdf') return 'pdf';
      if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'tiff', 'bmp', 'svg'].includes(ext)) return 'image';
      if (['docx', 'doc'].includes(ext)) return 'docx';
      return 'file';
    };
    (async () => {
      try {
        const raw = localStorage.getItem('der.activeProject');
        if (!raw) return;
        const project = JSON.parse(raw);
        if (!project || !Array.isArray(project.files) || !project.files.length) return;
        const db = await new Promise((resolve, reject) => {
          const r = indexedDB.open('der-files', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('files');
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const resolved = [];
        for (const f of project.files) {
          const blob = await new Promise((resolve, reject) => {
            const tx = db.transaction('files', 'readonly');
            const req = tx.objectStore('files').get(f.id);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
          if (!blob) continue;
          const url = URL.createObjectURL(blob);
          createdUrls.push(url);
          // Recompute kind from name so legacy metadata (pre-docx detection) renders correctly.
          resolved.push({ ...f, kind: detectKind(f.name), url });
        }
        if (cancelled || !resolved.length) return;
        // Default to first non-'file' (renderable) preview if available
        const firstRenderable = resolved.find(f => f.kind !== 'file') || resolved[0];
        setFiles(resolved);
        if (project.name) setProjectName(project.name);
        setActiveFile(firstRenderable.id);
      } catch (e) {
        // Fall back to bundled DER_REVIEW_FILES
      }
    })();
    return () => {
      cancelled = true;
      createdUrls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} });
    };
  }, []);

  const [pan, setPan] = React.useState({ x: 280, y: 70 });
  const [zoom, setZoom] = React.useState(1);
  const [notes, setNotes] = React.useState([]);
  const [draftNote, setDraftNote] = React.useState(null);

  // Citation state
  const [mainSelection, setMainSelection] = React.useState(null);
  const [floatingTool, setFloatingTool] = React.useState(null); // {x, y, text}
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [drawerSource, setDrawerSource] = React.useState(null); // pinned source text being cited
  const [citations, setCitations] = React.useState([]); // {id, sourceText, sourceY, items}
  const [openPinId, setOpenPinId] = React.useState(null);
  const [drawerWidth, setDrawerWidth] = React.useState(32);
  // Shift main body only when the drawer would actually overlap the PDF.
  // Workspace is 1440 wide. PDF right edge = pan.x + 612*zoom. Drawer occupies the
  // last (drawerWidth + 14) px. Cap shift so PDF never crosses the left rail.
  const drawerLeft = 1440 - 14 - drawerWidth;
  const pdfRight = pan.x + 612 * zoom;
  const overlap = pdfRight + 16 - drawerLeft;
  const leftRailRight = 14 + 240 + 16; // left rail right edge + gap
  const maxShift = Math.max(0, pan.x - leftRailRight);
  const slideX = -Math.min(maxShift, Math.max(0, overlap));

  // Regulations to cite from come from the user's curated reference library
  // (database-backed, not the uploaded project folder). For now: empty until the
  // user adds them via the + Add button in the drawer.
  const [extraRegs, setExtraRegs] = React.useState([]);
  const allRegulations = extraRegs;

  const file = files.find(f => f.id === activeFile);
  const pdfFrameRef = React.useRef(null);

  // Pinned selection survives across Cite → drawer attach so the floating
  // toolbar stays open until the user picks a status (Approve/Reject/Hold).
  const [pending, setPending] = React.useState(null);

  // Clear in-flight annotation when active file changes — prevents a pending
  // selection from one document leaking onto another.
  React.useEffect(() => {
    setPending(null);
    setMainSelection(null);
    setFloatingTool(null);
    setOpenPinId(null);
    setDrawerOpen(false);
  }, [activeFile]);

  // Close pin popover on outside click / Escape — capture phase so PDF wrappers
  // that call stopPropagation on mousedown don't swallow the close trigger.
  React.useEffect(() => {
    if (!openPinId) return;
    const onDown = (e) => {
      if (e.target.closest && (e.target.closest('[data-citation-popover="1"]') || e.target.closest('[data-citation-pin="1"]'))) return;
      setOpenPinId(null);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpenPinId(null); };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [openPinId]);

  const removeCitation = (id) => {
    setCitations(citations.filter(c => c.id !== id));
    setOpenPinId(null);
  };

  // Reveal a citation source in the right-pane drawer (open at the correct tab + scroll to text)
  const [requestedReg, setRequestedReg] = React.useState(null); // { id, scrollText, nonce }
  const jumpToCitation = (item) => {
    setRequestedReg({ id: item.fromId, scrollText: item.text, nonce: Date.now() });
    setDrawerOpen(true);
    setOpenPinId(null);
  };

  // Citation row for the currently pending selection (if any) — drives
  // whether status buttons are enabled in the floating toolbar.
  const pendingCitation = pending && citations.find(c => c.fileId === pending.fileId && c.sourceText === pending.text);
  const canApplyStatus = !!(pendingCitation && pendingCitation.items.length > 0);

  // Highlight + pin colors per review status
  const STATUS_COLORS = {
    approve: { band: 'rgba(106, 196, 122, 0.30)', stroke: 'oklch(0.55 0.16 145)', label: 'Approved' },
    reject:  { band: 'rgba(252, 153, 178, 0.45)', stroke: 'oklch(0.55 0.18 25)',  label: 'Rejected' },
    hold:    { band: 'rgba(255, 213, 79, 0.40)',  stroke: 'oklch(0.65 0.14 75)',  label: 'On hold' },
  };

  // Selection in main PDF → floating toolbar
  const handleMainSelection = React.useCallback((sel) => {
    if (!sel) {
      // Don't kill toolbar if drawer is open or a pending annotation is being worked on
      if (!drawerOpen && !pending) setFloatingTool(null);
      setMainSelection(null);
      return;
    }
    setMainSelection(sel);
    const frame = pdfFrameRef.current;
    if (!frame) return;
    const frameRect = frame.getBoundingClientRect();
    setFloatingTool({
      x: sel.rect.left + sel.rect.width / 2 - frameRect.left,
      y: sel.rect.top - frameRect.top - 8,
      yAbs: sel.rect.top,
      text: sel.text,
    });
  }, [drawerOpen, pending]);

  // Pin the current selection. Re-query the live Range and frame.scrollTop
  // atomically. Crucially, divide viewport deltas by the COMPOUND CSS scale
  // (workspace scale × PDF zoom) — getBoundingClientRect returns post-transform
  // CSS px while scrollTop / absolute child coords are pre-transform layout px.
  // Without the divide, multi-line selections smear across the document.
  const pinSelection = () => {
    if (pending) return pending;
    const frame = pdfFrameRef.current;
    if (!frame) return null;
    const frameRect = frame.getBoundingClientRect();
    const S = frame.offsetWidth ? frameRect.width / frame.offsetWidth : 1;
    const sel = window.getSelection();
    let text, rectsArr, unionRect;
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (frame.contains(range.commonAncestorContainer)) {
        text = sel.toString().trim();
        rectsArr = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
        unionRect = window.unionSelectionRect ? window.unionSelectionRect(range) : range.getBoundingClientRect();
      }
    }
    if (!text && mainSelection) {
      text = mainSelection.text;
      rectsArr = mainSelection.rects || [];
      unionRect = mainSelection.rect;
    }
    if (!text || !unionRect) return null;
    const lineRects = (rectsArr || []).map(r => ({
      x: (r.left - frameRect.left) / S + frame.scrollLeft,
      y: (r.top  - frameRect.top)  / S + frame.scrollTop,
      w: r.width  / S,
      h: r.height / S,
    }));
    const next = {
      fileId: activeFile,
      text,
      sourceY: (unionRect.top - frameRect.top) / S + frame.scrollTop,
      sourceH: (unionRect.height || 18) / S,
      rects: lineRects,
      rect: unionRect,
    };
    setPending(next);
    return next;
  };

  const openCiteDrawer = () => {
    const p = pinSelection();
    if (!p) return;
    setDrawerSource({ text: p.text, y: p.sourceY, h: p.sourceH });
    setDrawerOpen(true);
  };

  const clearAnnotationFlow = () => {
    setPending(null);
    setMainSelection(null);
    setFloatingTool(null);
    try { window.getSelection()?.removeAllRanges(); } catch (e) {}
  };

  const applyStatus = (status) => {
    const p = pinSelection();
    if (!p) return;
    const existing = citations.find(c => c.fileId === p.fileId && c.sourceText === p.text);
    if (existing) {
      setCitations(citations.map(c => c.id === existing.id ? { ...c, status } : c));
    } else {
      setCitations([...citations, {
        id: 'cit' + Date.now(),
        fileId: p.fileId,
        sourceText: p.text,
        sourceY: p.sourceY,
        sourceH: p.sourceH,
        rects: p.rects || [],
        status,
        items: [],
      }]);
    }
    clearAnnotationFlow();
  };

  const handleAttach = (citation) => {
    const p = pending || (drawerSource ? { fileId: activeFile, text: drawerSource.text, sourceY: drawerSource.y, sourceH: drawerSource.h } : null);
    if (!p) return;
    const existing = citations.find(c => c.fileId === p.fileId && c.sourceText === p.text);
    if (existing) {
      setCitations(citations.map(c => c.id === existing.id
        ? { ...c, items: [...c.items, citation] } : c));
    } else {
      setCitations([...citations, {
        id: 'cit' + Date.now(),
        fileId: p.fileId,
        sourceText: p.text,
        sourceY: p.sourceY,
        sourceH: p.sourceH,
        rects: p.rects || [],
        status: null,
        items: [citation],
      }]);
    }
  };

  // Click empty canvas → spawn a draft note
  const onCanvasClick = (e) => {
    if (e.target.dataset && e.target.dataset.canvas) {
      const r = e.currentTarget.getBoundingClientRect();
      setDraftNote({ x: e.clientX - r.left, y: e.clientY - r.top, text: '' });
      setOpenPinId(null);
    }
  };

  return (
    <div data-workspace="1" style={{ width: 1440, height: 900, background: T.bg, color: T.ink, fontFamily: T.serif, position: 'relative', overflow: 'hidden' }}>
      {/* CANVAS — infinite white space with dot grid */}
      <div
        data-canvas="1"
        onClick={onCanvasClick}
        style={{
          position: 'absolute', inset: 0,
          backgroundColor: T.bg,
          backgroundImage: `radial-gradient(${T.dark ? 'oklch(0.30 0.005 250)' : 'oklch(0.85 0.005 250)'} 1px, transparent 1px)`,
          backgroundSize: '24px 24px',
          backgroundPosition: `${pan.x % 24}px ${pan.y % 24}px`,
          cursor: 'crosshair'
        }}>

        {/* PDF artifact — draggable, zoomable */}
        <div
          onMouseDown={(e) => {
            e.stopPropagation();
            const start = { px: pan.x, py: pan.y, mx: e.clientX, my: e.clientY };
            const move = (ev) => setPan({ x: start.px + (ev.clientX - start.mx), y: start.py + (ev.clientY - start.my) });
            const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
            window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
          }}
          style={{
            position: 'absolute', left: pan.x, top: pan.y,
            transform: `translateX(${slideX}px) scale(${zoom})`, transformOrigin: '0 0',
            transition: 'transform 280ms cubic-bezier(.2,.8,.2,1)',
            cursor: 'grab',
          }}>
          <div ref={pdfFrameRef} style={{
            position: 'relative', width: 612, maxHeight: 792, overflow: 'auto',
            background: 'white', boxShadow: T.dark ? '0 20px 60px rgba(0,0,0,.6)' : '0 20px 60px rgba(20,30,60,.18)',
            border: `1px solid ${T.rule}`,
          }}
            onMouseDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            {file.kind === 'pdf' ? (
              <PdfCanvas url={file.url} width={612} T={T} onSelectionChange={handleMainSelection} />
            ) : file.kind === 'image' ? (
              <ImageViewer url={file.url} name={file.name} />
            ) : file.kind === 'docx' ? (
              <DocxViewer url={file.url} T={T} containerRef={pdfFrameRef} onSelectionChange={handleMainSelection} />
            ) : (
              <div style={{ padding: 60, textAlign: 'center', fontFamily: T.mono, fontSize: 11, color: T.muted, letterSpacing: '.12em', textTransform: 'uppercase' }}>
                Preview unavailable for {(file.name || '').split('.').pop()} · download to view
              </div>
            )}

            {/* Citation pins — color-coded highlight on cited text + numbered pin in left margin (active file only) */}
            {citations.filter(c => c.fileId === activeFile).map((c, idx) => {
              const isOpen = openPinId === c.id;
              const palette = (c.status && STATUS_COLORS[c.status]) || STATUS_COLORS.hold;
              return (
                <React.Fragment key={c.id}>
                  {/* Status-colored highlight bands — one per text line so the
                      highlight precisely hugs the selected text. Falls back to
                      a single bounding-box band if per-line rects are missing. */}
                  {(c.rects && c.rects.length > 0)
                    ? c.rects.map((r, i) => (
                      <div key={i} style={{
                        position: 'absolute',
                        left: r.x, top: r.y - 1,
                        width: r.w, height: r.h + 2,
                        background: palette.band,
                        pointerEvents: 'none', zIndex: 1, borderRadius: 2,
                      }} />
                    ))
                    : (
                      <div style={{
                        position: 'absolute', left: 0, right: 0, top: c.sourceY - 2,
                        height: c.sourceH || 18,
                        background: palette.band,
                        pointerEvents: 'none', zIndex: 1,
                      }} />
                    )}
                  {/* Numbered pin */}
                  <div style={{
                    position: 'absolute', left: 6, top: c.sourceY - 4, zIndex: 5,
                  }}>
                    <button data-citation-pin="1" onClick={(e) => { e.stopPropagation(); setOpenPinId(isOpen ? null : c.id); }}
                      style={{
                        minWidth: 22, height: 22, padding: '0 6px', borderRadius: 11,
                        border: `1px solid ${palette.stroke}`, background: isOpen ? palette.stroke : 'white',
                        color: isOpen ? 'white' : palette.stroke,
                        fontFamily: T.mono, fontSize: 10, fontWeight: 600,
                        cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 3,
                        boxShadow: '0 2px 6px rgba(0,0,0,.10)',
                      }}>
                      <span>{idx + 1}</span>
                      {c.items.length > 1 && <span style={{ opacity: 0.7 }}>·{c.items.length}</span>}
                    </button>
                    {isOpen && (
                      <div data-citation-popover="1" onClick={(e) => e.stopPropagation()} style={{
                        position: 'absolute', left: 30, top: -4, width: 340,
                        background: 'white', border: `1px solid ${T.rule}`, borderRadius: 8,
                        padding: '12px 14px',
                        boxShadow: '0 12px 32px rgba(20,30,60,.18)',
                        zIndex: 10,
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                          <div style={{ fontFamily: T.mono, fontSize: 8, letterSpacing: '.2em', color: T.faint, textTransform: 'uppercase' }}>
                            {c.items.length === 0
                              ? `${(STATUS_COLORS[c.status]?.label || 'Annotated')}`
                              : `Cited from · ${c.items.length} ${c.items.length === 1 ? 'source' : 'sources'}`}
                          </div>
                          <button onClick={() => removeCitation(c.id)} style={{
                            border: `1px solid ${T.rule}`, background: 'transparent', color: T.muted,
                            padding: '3px 8px', borderRadius: 999,
                            fontFamily: T.mono, fontSize: 9, letterSpacing: '.1em', cursor: 'pointer',
                            textTransform: 'uppercase'
                          }}>Remove</button>
                        </div>
                        {c.items.map((it, i) => (
                          <div key={i} style={{
                            paddingTop: i === 0 ? 0 : 10, marginTop: i === 0 ? 0 : 10,
                            borderTop: i === 0 ? 0 : `1px solid ${T.rule}`,
                          }}>
                            <div style={{
                              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                              gap: 8, marginBottom: 6,
                            }}>
                              <button onClick={() => jumpToCitation(it)} title="Open in reference workspace" style={{
                                display: 'inline-flex', alignItems: 'center', gap: 4,
                                padding: '3px 9px', borderRadius: 4, border: 0,
                                background: T.dark ? 'oklch(0.22 0.04 255)' : 'oklch(0.95 0.04 255)',
                                fontFamily: T.mono, fontSize: 10, color: T.accent, letterSpacing: '.04em',
                                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                maxWidth: '70%', cursor: 'pointer',
                              }}>
                                {it.fromName.replace(/\.\w+$/, '')}
                                <span style={{ opacity: 0.5, fontSize: 9 }}>↗</span>
                              </button>
                              {it.page && (
                                <div style={{
                                  fontFamily: T.mono, fontSize: 9, letterSpacing: '.12em',
                                  color: T.muted, textTransform: 'uppercase', flexShrink: 0,
                                }}>
                                  Page {it.page}
                                </div>
                              )}
                            </div>
                            <div style={{ fontFamily: T.serif, fontSize: 12.5, lineHeight: 1.5, color: T.ink, fontStyle: 'italic' }}>
                              "{it.text.length > 200 ? it.text.slice(0, 200) + '…' : it.text}"
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Free-form notes on the canvas */}
        {notes.map(n => (
          <div key={n.id}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute', left: n.x, top: n.y, width: n.w,
              padding: '12px 14px', borderRadius: 4,
              background: T.dark ? 'oklch(0.22 0.04 75)' : 'oklch(0.97 0.07 90)',
              border: `1px solid ${T.dark ? 'oklch(0.40 0.05 75)' : 'oklch(0.85 0.07 90)'}`,
              fontFamily: T.serif, fontSize: 13.5, lineHeight: 1.45,
              color: T.dark ? 'oklch(0.94 0.04 80)' : 'oklch(0.30 0.04 75)',
              boxShadow: T.dark ? '0 8px 24px rgba(0,0,0,.4)' : '0 6px 18px rgba(120,90,20,.10)',
              cursor: 'move'
            }}>
            <div style={{ fontFamily: T.mono, fontSize: 9, letterSpacing: '.16em', textTransform: 'uppercase', opacity: .7, marginBottom: 4 }}>Note</div>
            {n.text}
          </div>
        ))}

        {/* Draft note */}
        {draftNote && (
          <div onClick={(e) => e.stopPropagation()} style={{
            position: 'absolute', left: draftNote.x, top: draftNote.y, width: 240,
            padding: '10px 12px', borderRadius: 4,
            background: T.dark ? 'oklch(0.22 0.04 75)' : 'oklch(0.97 0.07 90)',
            border: `1.5px dashed ${T.accent}`, fontFamily: T.serif, fontSize: 13.5
          }}>
            <textarea autoFocus
              placeholder="Write here…"
              onBlur={(e) => {
                if (e.target.value.trim()) setNotes([...notes, { id: 'n'+Date.now(), x: draftNote.x, y: draftNote.y, w: 240, text: e.target.value }]);
                setDraftNote(null);
              }}
              onKeyDown={(e) => { if (e.key === 'Escape') setDraftNote(null); }}
              style={{ width: '100%', border: 0, background: 'transparent', resize: 'none', outline: 'none', fontFamily: T.serif, fontSize: 13.5, color: 'inherit', minHeight: 50 }} />
          </div>
        )}
      </div>

      {/* TOP BAR — minimal, floating */}
      <div style={{
        position: 'absolute', top: 14, left: 14, right: 14, height: 40,
        display: 'flex', alignItems: 'center', gap: 10,
        pointerEvents: 'none'
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px',
          background: T.surface, border: `1px solid ${T.rule}`, borderRadius: 999,
          pointerEvents: 'auto',
          boxShadow: T.dark ? '0 4px 16px rgba(0,0,0,.4)' : '0 4px 16px rgba(20,30,60,.06)'
        }}>
          <span style={{ fontFamily: T.serif, fontSize: 14, fontWeight: 500, letterSpacing: '-0.005em' }}>DER</span>
          <span style={{ color: T.faint, fontFamily: T.mono, fontSize: 10 }}>/</span>
          <span style={{ fontSize: 12, color: T.muted, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{projectName || 'Boeng 737'}</span>
          <span style={{ padding: '2px 6px', borderRadius: 4, background: T.dark ? 'oklch(0.22 0.04 255)' : 'oklch(0.96 0.04 255)', color: T.accent, fontFamily: T.mono, fontSize: 10 }}>v1</span>
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: T.surface, border: `1px solid ${T.rule}`, borderRadius: 999, pointerEvents: 'auto', fontFamily: T.mono, fontSize: 11, color: T.muted }}>
          <button onClick={() => setZoom(Math.max(0.5, zoom - 0.1))} style={iconBtn(T)}>−</button>
          <span style={{ width: 38, textAlign: 'center', color: T.ink }}>{Math.round(zoom * 100)}%</span>
          <button onClick={() => setZoom(Math.min(2, zoom + 0.1))} style={iconBtn(T)}>+</button>
        </div>
        <button style={{
          pointerEvents: 'auto', border: 0, background: T.ink, color: T.bg,
          padding: '9px 18px', borderRadius: 999, fontFamily: T.sans, fontSize: 12, fontWeight: 500, letterSpacing: '.04em', cursor: 'pointer',
          display: 'inline-flex', alignItems: 'center', gap: 8
        }}>Export <span>↗</span></button>
        <div style={{
          width: 32, height: 32, borderRadius: '50%', pointerEvents: 'auto',
          background: 'linear-gradient(135deg, oklch(0.7 0.12 25), oklch(0.55 0.16 320))',
          color: 'white', fontFamily: T.serif, fontSize: 13, fontWeight: 500,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>M</div>
      </div>

      {/* LEFT RAIL — files (text-only list), bounds match PDF height */}
      <aside style={{
        position: 'absolute', left: 14, top: 70, bottom: 38, width: 240,
        background: T.surface, border: `1px solid ${T.rule}`, borderRadius: 14,
        padding: '10px 0', overflow: 'auto',
        boxShadow: T.dark ? '0 4px 16px rgba(0,0,0,.4)' : '0 4px 16px rgba(20,30,60,.06)'
      }}>
        <div style={{ padding: '4px 16px 8px', fontFamily: T.mono, fontSize: 9, letterSpacing: '.16em', color: T.muted, textTransform: 'uppercase' }}>Files · {files.length}</div>
        {files.map(f => {
          const active = f.id === activeFile;
          return (
            <div key={f.id} onClick={() => setActiveFile(f.id)} style={{
              padding: '10px 14px', cursor: 'pointer',
              borderLeft: active ? `2px solid ${T.accent}` : '2px solid transparent',
              background: active ? (T.dark ? 'oklch(0.20 0.005 250)' : 'oklch(0.97 0.005 80)') : 'transparent',
              display: 'flex', alignItems: 'flex-start', gap: 10
            }}>
              <span style={{ fontFamily: T.mono, fontSize: 9, color: T.faint, marginTop: 3, letterSpacing: '.08em' }}>{(f.kind === 'pdf' ? 'PDF' : f.kind === 'image' ? 'IMG' : f.kind === 'docx' ? 'DOC' : 'FILE')}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontFamily: T.serif, fontSize: 13, lineHeight: 1.3,
                  color: active ? T.ink : T.muted, letterSpacing: '-0.005em',
                  overflow: 'hidden', textOverflow: 'ellipsis'
                }}>
                  {f.name}
                </div>
                {f.flagged > 0 && (
                  <div style={{ marginTop: 4, fontFamily: T.mono, fontSize: 9, color: 'oklch(0.55 0.18 25)', letterSpacing: '.06em' }}>
                    ● {f.flagged} flagged
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </aside>

      {/* BOTTOM hint only */}
      <div style={{
        position: 'absolute', bottom: 12, left: '50%', transform: 'translateX(-50%)',
        fontFamily: T.mono, fontSize: 10, letterSpacing: '.14em', color: T.faint, textTransform: 'uppercase',
        pointerEvents: 'none'
      }}>
        select text to cite · click canvas to write
      </div>
      {/* FLOATING SELECTION TOOLBAR — persists while pending or live selection exists.
          Status buttons (Approve/Reject/Hold) close it; Cite opens drawer without closing. */}
      {(pending || mainSelection) && (() => {
        const root = pdfFrameRef.current?.closest('[data-workspace="1"]');
        const rootRect = root?.getBoundingClientRect();
        if (!root || !rootRect) return null;
        // Workspace itself is scaled (transform: scale on the 1440×900 wrapper).
        // Convert viewport deltas back to workspace CSS px.
        const Sw = root.offsetWidth ? rootRect.width / root.offsetWidth : 1;
        // Anchor to live selection rect if present, otherwise to pinned rect (cached on cite)
        const rect = mainSelection?.rect || pending?.rect;
        if (!rect) return null;
        const left = (rect.left + rect.width / 2 - rootRect.left) / Sw;
        const top = (rect.top - rootRect.top) / Sw - 48;
        const sepStyle = { width: 1, height: 14, background: 'rgba(255,255,255,.2)' };
        const ghostBtn = {
          border: 0, background: 'transparent', color: T.bg,
          cursor: 'pointer', fontSize: 12, fontWeight: 500, padding: '4px 8px',
        };
        const statusBtn = (bg) => ({
          border: 0,
          background: canApplyStatus ? bg : 'rgba(255,255,255,0.08)',
          color: canApplyStatus ? 'white' : 'rgba(255,255,255,0.35)',
          cursor: canApplyStatus ? 'pointer' : 'not-allowed',
          fontSize: 12, fontWeight: 500, padding: '6px 12px',
          borderRadius: 999,
          transition: 'all .15s',
        });
        return (
          <div style={{
            position: 'absolute', left, top, transform: 'translateX(-50%)',
            background: T.ink, color: T.bg,
            borderRadius: 999, padding: '6px 6px 6px 14px',
            display: 'flex', alignItems: 'center', gap: 6,
            fontFamily: T.sans, fontSize: 12, fontWeight: 500,
            boxShadow: '0 8px 28px rgba(0,0,0,.35)',
            zIndex: 60, pointerEvents: 'auto', whiteSpace: 'nowrap',
          }}>
            <button onClick={openCiteDrawer} style={{ ...ghostBtn, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 0' }}>
              <span style={{ fontFamily: T.mono, fontSize: 11 }}>§</span> Cite
            </button>
            <span style={sepStyle} />
            <button onClick={() => {
              const r = rect;
              const x = r.right - rootRect.left + 24;
              const y = r.top - rootRect.top;
              setDraftNote({ x, y, text: '' });
              clearAnnotationFlow();
            }} style={ghostBtn}>Note</button>
            <span style={sepStyle} />
            <button disabled={!canApplyStatus} title={canApplyStatus ? '' : 'Cite a clause first'} onClick={() => canApplyStatus && applyStatus('approve')} style={statusBtn('oklch(0.65 0.13 145)')}>Approve</button>
            <button disabled={!canApplyStatus} title={canApplyStatus ? '' : 'Cite a clause first'} onClick={() => canApplyStatus && applyStatus('reject')} style={statusBtn('oklch(0.62 0.18 25)')}>Reject</button>
            <button disabled={!canApplyStatus} title={canApplyStatus ? '' : 'Cite a clause first'} onClick={() => canApplyStatus && applyStatus('hold')} style={statusBtn('oklch(0.65 0.14 75)')}>Hold</button>
          </div>
        );
      })()}

      {/* CITATION DRAWER — right-pane reference workspace */}
      <CitationDrawer
        open={drawerOpen}
        T={T}
        sourceText={drawerSource?.text}
        regulations={allRegulations}
        onClose={() => { setDrawerOpen(false); setRequestedReg(null); clearAnnotationFlow(); }}
        onAttach={handleAttach}
        onAddRegulation={(reg) => setExtraRegs([...extraRegs, reg])}
        onWidthChange={setDrawerWidth}
        requestedReg={requestedReg}
      />

    </div>);
}

function iconBtn(T) {
  return { width: 22, height: 22, borderRadius: 6, border: 0, background: 'transparent', color: T.muted, cursor: 'pointer', fontFamily: T.mono, fontSize: 12 };
}

function ImageViewer({ url, name }) {
  return (
    <div style={{ width: 612, padding: 24, background: 'white', display: 'flex', justifyContent: 'center' }}>
      <img src={url} alt={name} style={{ maxWidth: '100%', maxHeight: 720, display: 'block', objectFit: 'contain' }} />
    </div>
  );
}

function DocxViewer({ url, T, containerRef, onSelectionChange }) {
  const hostRef = React.useRef(null);
  const [status, setStatus] = React.useState('loading');

  React.useEffect(() => {
    let cancelled = false;
    const lib = window.mammoth;
    if (!lib) { setStatus('error'); return; }
    setStatus('loading');
    (async () => {
      try {
        const res = await fetch(url);
        const buf = await res.arrayBuffer();
        if (cancelled) return;
        const result = await lib.convertToHtml({ arrayBuffer: buf });
        if (cancelled) return;
        if (hostRef.current) hostRef.current.innerHTML = result.value || '';
        setStatus('ready');
      } catch (err) {
        console.error('DOCX render failed', err);
        if (!cancelled) setStatus('error');
      }
    })();
    return () => { cancelled = true; };
  }, [url]);

  React.useEffect(() => {
    if (!onSelectionChange || !containerRef?.current) return;
    const onUp = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) { onSelectionChange(null); return; }
      const range = sel.getRangeAt(0);
      const host = hostRef.current;
      if (!host || !host.contains(range.commonAncestorContainer)) return;
      const text = sel.toString().trim();
      if (!text) { onSelectionChange(null); return; }
      const rect = window.unionSelectionRect ? window.unionSelectionRect(range) : range.getBoundingClientRect();
      const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
      onSelectionChange({ text, rect, rects, page: 1, container: containerRef.current });
    };
    document.addEventListener('mouseup', onUp);
    return () => document.removeEventListener('mouseup', onUp);
  }, [onSelectionChange, containerRef]);

  return (
    <div style={{ width: 612, background: 'white', padding: '52px 64px', fontFamily: T.serif, fontSize: 13.5, lineHeight: 1.6, color: '#222' }}>
      <div ref={hostRef} className="docx-content" style={{ userSelect: 'text', cursor: 'text' }} />
      {status !== 'ready' && (
        <div style={{ padding: '40px 0', textAlign: 'center', fontFamily: T.mono, fontSize: 11, color: '#999', letterSpacing: '.12em', textTransform: 'uppercase' }}>
          {status === 'loading' ? 'Loading document…' : 'Document unavailable'}
        </div>
      )}
    </div>
  );
}

window.ImageViewer = ImageViewer;
window.DocxViewer = DocxViewer;
window.ConceptMarginalia = ConceptMarginalia;
