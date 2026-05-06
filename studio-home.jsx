// studio.jsx — DER Studio Floor home page (single, full-bleed).
// Hero row: New Project (editorial pill upload button) + Constellation graph
// of recent projects. Below: filterable, searchable project gallery.

function StudioHome({ theme = 'light' }) {
  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState('all');
  const [hoverHero, setHoverHero] = React.useState(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [hoverNode, setHoverNode] = React.useState(null);
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [uploadFiles, setUploadFiles] = React.useState([]);
  const [projectName, setProjectName] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const [created, setCreated] = React.useState(false);
  const [modalDrag, setModalDrag] = React.useState(false);
  const folderInputRef = React.useRef(null);
  const { isMobile, isTablet } = useViewport();
  const isMobileDevice = React.useMemo(
    () => typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent),
    []
  );
  const [comingSoon, setComingSoon] = React.useState(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  React.useEffect(() => { if (!isMobileDevice) setMenuOpen(false); }, [isMobileDevice]);
  React.useEffect(() => {
    if (!comingSoon) return;
    const t = setTimeout(() => setComingSoon(null), 1800);
    return () => clearTimeout(t);
  }, [comingSoon]);
  const activeCount = React.useMemo(() => window.DER_PROJECTS.filter(p => p.tag === 'active').length, []);

  // Derive folder name + sensible default project name from a FileList
  const ingestFiles = React.useCallback((fileList) => {
    const arr = Array.from(fileList || []);
    if (!arr.length) return;
    setUploadFiles(arr);
    // pick top-level folder name from webkitRelativePath if present
    const first = arr.find(f => f.webkitRelativePath);
    if (first) {
      const top = first.webkitRelativePath.split('/')[0];
      setProjectName((prev) => prev || titleCase(top));
    } else {
      setProjectName((prev) => prev || 'Untitled project');
    }
  }, []);

  const openUpload = React.useCallback(() => {
    setUploadOpen(true);
    setCreated(false);
  }, []);

  const closeUpload = React.useCallback(() => {
    setUploadOpen(false);
    // reset on close
    setTimeout(() => {
      setUploadFiles([]);
      setProjectName('');
      setCreating(false);
      setCreated(false);
      setModalDrag(false);
    }, 200);
  }, []);

  const handleCreate = React.useCallback(async () => {
    if (!uploadFiles.length || !projectName.trim()) return;
    setCreating(true);

    const imageExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'tiff', 'bmp', 'svg'];
    const docxExts = ['docx', 'doc'];
    const meta = uploadFiles.map((f, i) => {
      const m = (f.name || '').match(/\.([a-z0-9]+)$/i);
      const ext = m ? m[1].toLowerCase() : '';
      const kind = ext === 'pdf' ? 'pdf'
        : imageExts.includes(ext) ? 'image'
        : docxExts.includes(ext) ? 'docx'
        : 'file';
      return { id: 'u' + i, name: f.name, kind, size: f.size || 0, type: f.type || '', flagged: 0 };
    });

    const minDelay = new Promise(r => setTimeout(r, 600));

    const persist = (async () => {
      try {
        const db = await new Promise((resolve, reject) => {
          const r = indexedDB.open('der-files', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('files');
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        await new Promise((resolve) => {
          const tx = db.transaction('files', 'readwrite');
          tx.objectStore('files').clear();
          tx.oncomplete = resolve;
          tx.onerror = resolve;
        });
        for (let i = 0; i < uploadFiles.length; i++) {
          await new Promise((resolve, reject) => {
            const tx = db.transaction('files', 'readwrite');
            tx.objectStore('files').put(uploadFiles[i], meta[i].id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
        }
      } catch (e) {
        // Best-effort: review page falls back to FauxPdfPage if IDB write failed
      }
      try {
        localStorage.setItem('der.activeProject', JSON.stringify({
          name: projectName.trim(), files: meta, createdAt: Date.now()
        }));
      } catch (e) {}
    })();

    await Promise.all([persist, minDelay]);
    setCreating(false);
    setCreated(true);
    setTimeout(() => { window.location.href = 'DER Review.html'; }, 700);
  }, [uploadFiles, projectName]);

  // Esc to close
  React.useEffect(() => {
    if (!uploadOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') closeUpload(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [uploadOpen, closeUpload]);

  const dark = theme === 'dark';
  const bg = dark ? 'oklch(0.14 0.005 250)' : 'oklch(0.97 0.005 80)';
  const surface = dark ? 'oklch(0.18 0.005 250)' : 'oklch(1 0 0)';
  const ink = dark ? 'oklch(0.96 0.005 80)' : 'oklch(0.18 0.01 250)';
  const muted = dark ? 'oklch(0.62 0.005 250)' : 'oklch(0.45 0.01 250)';
  const rule = dark ? 'oklch(0.26 0.005 250)' : 'oklch(0.90 0.005 250)';
  const accent = 'oklch(0.55 0.16 255)';

  const tags = ['all', 'active', 'review', 'completed'];

  const filtered = React.useMemo(() => {
    let r = window.DER_PROJECTS;
    if (filter !== 'all') r = r.filter((p) => p.tag === filter);
    const q = query.trim().toLowerCase();
    if (q) r = r.filter((p) => p.name.toLowerCase().includes(q));
    return r;
  }, [filter, query]);

  return (
    <div style={{ background: bg, color: ink, minHeight: '100vh', fontFamily: "'Lora', Georgia, serif" }}>
      {/* Top bar */}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: isMobile ? '14px 18px' : isTablet ? '16px 32px' : '20px 56px', borderBottom: `1px solid ${rule}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 18 : 36 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, userSelect: 'none', WebkitUserSelect: 'none' }}>
            <div style={{ width: 26, height: 26, borderRadius: 7, background: ink, color: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Montserrat', sans-serif", fontWeight: 600, fontSize: 14, letterSpacing: '.02em' }}>D</div>
            <div style={{ fontFamily: "'Montserrat', sans-serif", fontWeight: 600, fontSize: 15, letterSpacing: '.06em', textTransform: 'uppercase' }}>der</div>
          </div>
          {!isMobileDevice && (
            <div style={{ display: 'flex', gap: isMobile ? 14 : 26, fontSize: 13, color: muted, fontFamily: "'Montserrat', sans-serif", letterSpacing: '.02em' }}>
              <span style={{ color: ink, fontWeight: 500 }}>Home</span>
              <span style={{ cursor: 'pointer' }} onClick={() => setComingSoon('Library')}>Library</span>
              <span style={{ cursor: 'pointer' }} onClick={() => setComingSoon('Templates')}>Templates</span>
              <span style={{ cursor: 'pointer' }} onClick={() => setComingSoon('Activity')}>Activity</span>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ display: isMobile ? 'none' : 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', border: `1px solid ${rule}`, borderRadius: 8, width: isTablet ? 220 : 320, background: dark ? 'oklch(0.16 0.005 250)' : bg }}>
            <SearchIcon size={14} color={muted} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects, files, tags…"
            style={{ border: 0, outline: 'none', background: 'transparent', color: ink, fontSize: 13, width: '100%' }} />
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: muted, padding: '2px 6px', border: `1px solid ${rule}`, borderRadius: 4 }}>⌘K</span>
          </div>
          <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg, oklch(0.7 0.14 70), oklch(0.55 0.16 25))', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 13, userSelect: 'none', WebkitUserSelect: 'none' }}>m</div>
          {isMobileDevice && (
            <button
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(o => !o)}
              style={{ width: 36, height: 36, borderRadius: 8, border: `1px solid ${rule}`, background: surface, color: ink, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                {menuOpen ? <><line x1="3" y1="3" x2="13" y2="13" /><line x1="13" y1="3" x2="3" y2="13" /></>
                          : <><line x1="2.5" y1="4" x2="13.5" y2="4" /><line x1="2.5" y1="8" x2="13.5" y2="8" /><line x1="2.5" y1="12" x2="13.5" y2="12" /></>}
              </svg>
            </button>
          )}
        </div>
        {isMobileDevice && menuOpen && (
          <div style={{
            position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 150,
            background: surface, borderBottom: `1px solid ${rule}`,
            boxShadow: dark ? '0 12px 32px rgba(0,0,0,.5)' : '0 12px 32px rgba(40,60,120,.10)',
            display: 'flex', flexDirection: 'column'
          }}>
            {[
              { label: 'Home', current: true, onClick: () => setMenuOpen(false) },
              { label: 'Library', onClick: () => { setMenuOpen(false); setComingSoon('Library'); } },
              { label: 'Templates', onClick: () => { setMenuOpen(false); setComingSoon('Templates'); } },
              { label: 'Activity', onClick: () => { setMenuOpen(false); setComingSoon('Activity'); } },
            ].map(item => (
              <button key={item.label} onClick={item.onClick} style={{
                border: 0, background: 'transparent', textAlign: 'left',
                padding: '14px 18px', fontFamily: "'Montserrat', sans-serif", fontSize: 14,
                letterSpacing: '.02em', color: item.current ? ink : muted,
                fontWeight: item.current ? 500 : 400, cursor: 'pointer',
                borderTop: `1px solid ${rule}`
              }}>{item.label}</button>
            ))}
          </div>
        )}
      </div>

      {/* Coming-soon toast */}
      {comingSoon && (
        <div style={{
          position: 'fixed', top: 24, left: '50%', transform: 'translateX(-50%)',
          padding: '10px 18px', borderRadius: 999,
          background: ink, color: bg,
          fontFamily: "'Montserrat', sans-serif", fontSize: 13, letterSpacing: '.03em',
          boxShadow: dark ? '0 12px 32px rgba(0,0,0,.5)' : '0 12px 32px rgba(40,60,120,.18)', zIndex: 200
        }}>
          {comingSoon} — coming soon
        </div>
      )}

      <div style={{ padding: isMobile ? '24px 16px 32px' : isTablet ? '28px 32px 36px' : '36px 56px 48px', maxWidth: 1600, margin: '0 auto' }}>
        {/* Greeting */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 26 }}>
          <div>
            <div style={{ fontSize: 12, color: muted, fontFamily: "'JetBrains Mono', monospace", letterSpacing: '.08em', textTransform: 'uppercase' }}>{formatToday()}</div>
            <div style={{ fontSize: isMobile ? 28 : 36, fontWeight: 500, letterSpacing: '-0.02em', marginTop: 8, fontFamily: "Lora" }}>
              Welcome back, <span style={{ fontFamily: "'Lora', serif", fontStyle: 'italic', fontWeight: 500 }}>Mira</span>.
            </div>
          </div>
          <div />
        </div>

        {/* Hero row */}
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: isMobile ? 14 : 18, marginBottom: 44 }}>

          {/* New Project — drop zone with editorial pill upload */}
          <div
            onMouseEnter={() => setHoverHero('new')}
            onMouseLeave={() => setHoverHero(null)}
            onClick={openUpload}
            onDragOver={(e) => {e.preventDefault();setDragOver(true);}}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const files = e.dataTransfer && e.dataTransfer.files;
              if (files && files.length) {
                ingestFiles(files);
                openUpload();
              } else {
                openUpload();
              }
            }}
            style={{
              position: 'relative', height: isMobile ? 240 : 320, borderRadius: 14, overflow: 'hidden',
              background: dragOver ? `linear-gradient(135deg, ${accent}, oklch(0.6 0.18 280))` : surface,
              border: dragOver ? `1px solid ${accent}` : `1px solid ${rule}`,
              cursor: 'pointer', transition: 'all .25s',
              boxShadow: hoverHero === 'new' ? `0 14px 44px ${dark ? 'rgba(0,0,0,.45)' : 'rgba(40,60,120,.10)'}` : 'none',
              transform: hoverHero === 'new' ? 'translateY(-2px)' : 'translateY(0)'
            }}>
            <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, opacity: dragOver ? 0.18 : 0.5 }}>
              <defs>
                <pattern id="studio-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                  <path d="M 28 0 L 0 0 0 28" fill="none" stroke={dragOver ? 'white' : rule} strokeWidth="1" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#studio-grid)" />
            </svg>
            <div style={{ position: 'absolute', inset: 0, padding: 36, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: '.18em', color: dragOver ? 'rgba(255,255,255,.85)' : muted, textTransform: 'uppercase' }}>01 · NEW</div>
              </div>
              <div>
                <div style={{ fontSize: 46, fontWeight: 500, lineHeight: 1.05, letterSpacing: '-0.025em', color: dragOver ? 'white' : ink, fontFamily: "Lora" }}>
                  {dragOver ? 'Release to upload' : <><span style={{ fontFamily: "'Lora', serif", fontStyle: 'italic', fontWeight: 500 }}>New</span> Project<span style={{ color: dragOver ? 'white' : accent }}></span></>}
                </div>
                <div style={{ marginTop: 26, display: 'flex', alignItems: 'center', gap: 12 }}>
                  <button
                    onClick={(e) => { e.stopPropagation(); openUpload(); }}
                    style={{
                      border: 0, background: dragOver ? 'white' : ink, color: dragOver ? accent : bg,
                      padding: '13px 24px', borderRadius: 999,
                      fontFamily: "'Montserrat', sans-serif",
                      fontSize: 13, fontWeight: 500, cursor: 'pointer', letterSpacing: '.04em',
                      display: 'inline-flex', alignItems: 'center', gap: 10,
                      transition: 'all .2s'
                    }}>
                    Upload folder <span style={{ display: 'inline-block', transform: 'translateY(-1px)' }}>↗</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Constellation graph of recent projects (from concept 3, scaled for tile) */}
          <div
            onMouseEnter={() => setHoverHero('graph')}
            onMouseLeave={() => setHoverHero(null)}
            style={{
              position: 'relative', height: isMobile ? 240 : 320, borderRadius: 14, overflow: 'hidden',
              background: surface, border: `1px solid ${rule}`,
              cursor: 'pointer', transition: 'all .25s',
              boxShadow: hoverHero === 'graph' ? `0 14px 44px ${dark ? 'rgba(0,0,0,.45)' : 'rgba(40,60,120,.10)'}` : 'none',
              transform: hoverHero === 'graph' ? 'translateY(-2px)' : 'translateY(0)'
            }}>
            <ConstellationGraph
              dark={dark} ink={ink} muted={muted} rule={rule} surface={surface}
              hoverNode={hoverNode} setHoverNode={setHoverNode} />
            
          </div>
        </div>

        {/* Library section */}
        <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: isMobile ? 12 : 0, marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
            <div style={{ fontFamily: "'Lora', serif", fontSize: 26, fontWeight: 500, fontStyle: 'italic' }}>The Library</div>
            <div style={{ fontSize: 12, color: muted, fontFamily: "'JetBrains Mono', monospace" }}>{filtered.length} projects</div>
          </div>
          <div style={{ display: 'flex', gap: 4, padding: 4, background: dark ? 'oklch(0.18 0.005 250)' : 'oklch(0.94 0.005 250)', borderRadius: 8 }}>
            {tags.map((t) =>
            <button key={t} onClick={() => setFilter(t)} style={{
              border: 0, padding: '7px 14px', borderRadius: 5, cursor: 'pointer',
              fontFamily: "'Montserrat', sans-serif",
              background: filter === t ? surface : 'transparent',
              color: filter === t ? ink : muted,
              fontSize: 12, fontWeight: filter === t ? 500 : 400,
              boxShadow: filter === t ? '0 1px 2px rgba(0,0,0,.06)' : 'none',
              textTransform: 'capitalize'
            }}>{t}</button>
            )}
          </div>
        </div>

        {/* Project gallery */}
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : isTablet ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: 16 }}>
          {filtered.map((p) => {
            const acc = window.DER_ACCENTS[p.accent].color;
            return (
              <div key={p.id} style={{
                background: surface, border: `1px solid ${rule}`, borderRadius: 12, overflow: 'hidden',
                cursor: 'pointer', transition: 'all .2s', position: 'relative',
                display: 'flex', flexDirection: 'column'
              }}
              onMouseEnter={(e) => {e.currentTarget.style.boxShadow = `0 8px 24px ${dark ? 'rgba(0,0,0,.35)' : 'rgba(40,60,120,.08)'}`;e.currentTarget.style.borderColor = acc;e.currentTarget.style.transform = 'translateY(-2px)';}}
              onMouseLeave={(e) => {e.currentTarget.style.boxShadow = 'none';e.currentTarget.style.borderColor = rule;e.currentTarget.style.transform = 'translateY(0)';}}>
                {/* Top accent rule */}
                <div style={{ height: 3, background: acc, opacity: 0.85 }} />
                <div style={{ padding: '18px 18px 16px', display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
                  {/* Name + file count */}
                  <div>
                    <div style={{ fontFamily: "'Lora', serif", fontSize: 18, fontWeight: 500, lineHeight: 1.2, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
                    <div style={{ marginTop: 4, fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: muted, letterSpacing: '.04em' }}>
                      {p.files} files
                    </div>
                  </div>

                  {/* Footer — status · date */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, color: muted, fontFamily: "'JetBrains Mono', monospace", paddingTop: 10, borderTop: `1px solid ${rule}` }}>
                    <span style={{ textTransform: 'uppercase', letterSpacing: '.08em', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: acc, display: 'inline-block' }} />
                      {p.tag}
                    </span>
                    <span>{p.opened}</span>
                  </div>

                  {/* Progress */}
                  <div style={{ height: 2, borderRadius: 2, background: rule, overflow: 'hidden', marginTop: -4 }}>
                    <div style={{ width: `${p.progress}%`, height: '100%', background: acc, transition: 'width .4s' }} />
                  </div>
                </div>
              </div>);

          })}
        </div>
        {filtered.length === 0 &&
        <div style={{ padding: '60px 0', textAlign: 'center', color: muted, fontFamily: "'Lora', serif", fontStyle: 'italic', fontSize: 18 }}>
            No projects match "{query}".
          </div>
        }
      </div>

      {/* Hidden folder picker — webkitdirectory makes the OS dialog choose a folder */}
      <input
        ref={(el) => {
          folderInputRef.current = el;
          if (el) {
            el.setAttribute('webkitdirectory', '');
            el.setAttribute('directory', '');
            el.setAttribute('mozdirectory', '');
          }
        }}
        type="file"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => { ingestFiles(e.target.files); e.target.value = ''; }}
      />

      {/* Upload Modal */}
      {uploadOpen &&
        <UploadModal
          dark={dark} bg={bg} surface={surface} ink={ink} muted={muted} rule={rule} accent={accent}
          files={uploadFiles}
          projectName={projectName}
          setProjectName={setProjectName}
          onPickFolder={() => folderInputRef.current && folderInputRef.current.click()}
          onClear={() => { setUploadFiles([]); setProjectName(''); }}
          onClose={closeUpload}
          onCreate={handleCreate}
          creating={creating}
          created={created}
          modalDrag={modalDrag}
          setModalDrag={setModalDrag}
          ingestFiles={ingestFiles}
        />
      }
    </div>);

}

// — Upload Modal —
// Two states: empty (drop / browse a folder) → ready (project name + folder summary).
// Editorial type, monochrome with one accent, micro-motion on open + state changes.
function UploadModal({ dark, bg, surface, ink, muted, rule, accent, files, projectName, setProjectName, onPickFolder, onClear, onClose, onCreate, creating, created, modalDrag, setModalDrag, ingestFiles }) {
  const hasFiles = files.length > 0;
  const folderName = React.useMemo(() => {
    const f = files.find((x) => x.webkitRelativePath);
    return f ? f.webkitRelativePath.split('/')[0] : (files[0] ? files[0].name : '');
  }, [files]);
  const totalBytes = React.useMemo(() => files.reduce((a, b) => a + (b.size || 0), 0), [files]);
  const fileTypes = React.useMemo(() => {
    const exts = {};
    files.forEach((f) => {
      const m = (f.name || '').match(/\.([a-z0-9]+)$/i);
      const ext = m ? m[1].toLowerCase() : 'other';
      exts[ext] = (exts[ext] || 0) + 1;
    });
    return Object.entries(exts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [files]);

  const canCreate = hasFiles && projectName.trim().length > 0 && !creating;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        background: dark ? 'rgba(8,10,16,.62)' : 'rgba(28,32,52,.32)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
        animation: 'derFade .22s ease-out'
      }}>
      <style>{`
        @keyframes derFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes derRise { from { opacity: 0; transform: translateY(14px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes derSpin { to { transform: rotate(360deg); } }
      `}</style>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(620px, 100%)',
          background: surface,
          borderRadius: 18,
          border: `1px solid ${rule}`,
          boxShadow: dark ? '0 30px 80px rgba(0,0,0,.6), 0 2px 0 rgba(255,255,255,.04) inset' : '0 30px 80px rgba(40,60,120,.18)',
          overflow: 'hidden',
          animation: 'derRise .28s cubic-bezier(.2,.8,.2,1)',
          position: 'relative'
        }}>
        {/* Editorial header */}
        <div style={{ padding: '22px 28px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: `1px solid ${rule}` }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: '.22em', color: muted, textTransform: 'uppercase' }}>01 · NEW</span>
            <span style={{ fontFamily: "'Lora', serif", fontSize: 22, fontWeight: 500, letterSpacing: '-0.01em', color: ink }}>
              <span style={{ fontStyle: 'italic' }}>New</span> Project
            </span>
          </div>
          <button onClick={onClose} aria-label="Close" style={{
            border: 0, background: 'transparent', color: muted, cursor: 'pointer',
            fontSize: 18, lineHeight: 1, padding: 6, borderRadius: 6
          }}>×</button>
        </div>

        {/* Body */}
        <div style={{ padding: 28 }}>
          {/* Step 1 — drop zone (empty) or folder summary (ready) */}
          {!hasFiles ?
            <div
              onClick={onPickFolder}
              onDragOver={(e) => { e.preventDefault(); setModalDrag(true); }}
              onDragLeave={() => setModalDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setModalDrag(false);
                const fl = e.dataTransfer && e.dataTransfer.files;
                if (fl && fl.length) ingestFiles(fl);
              }}
              style={{
                border: `1.5px dashed ${modalDrag ? accent : rule}`,
                borderRadius: 12,
                padding: '38px 24px',
                textAlign: 'center',
                cursor: 'pointer',
                background: modalDrag ? (dark ? 'oklch(0.22 0.04 255)' : 'oklch(0.97 0.03 255)') : 'transparent',
                transition: 'all .2s'
              }}>
              <div style={{ width: 44, height: 44, margin: '0 auto 14px', borderRadius: 10, border: `1px solid ${rule}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: muted }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                  <path d="M12 11v6M9 14l3-3 3 3" />
                </svg>
              </div>
              <div style={{ fontFamily: "'Lora', serif", fontSize: 19, color: ink, letterSpacing: '-0.01em' }}>
                {modalDrag ? 'Release to add folder' : <>Drop a <span style={{ fontStyle: 'italic' }}>folder</span> here</>}
              </div>
              <div style={{ marginTop: 6, fontSize: 12.5, color: muted }}>
                or <span style={{ color: accent, textDecoration: 'underline', textUnderlineOffset: 3 }}>browse from your computer</span>
              </div>
            </div>
            :
            <div style={{
              border: `1px solid ${rule}`, borderRadius: 12, padding: 18,
              display: 'flex', alignItems: 'center', gap: 16
            }}>
              <div style={{
                width: 46, height: 46, borderRadius: 10,
                background: dark ? 'oklch(0.22 0.04 255)' : 'oklch(0.96 0.04 255)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: accent, flexShrink: 0
              }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                </svg>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Lora', serif", fontSize: 17, color: ink, letterSpacing: '-0.005em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {folderName || 'Selected files'}
                </div>
                <div style={{ marginTop: 3, fontSize: 12, color: muted, fontFamily: "'JetBrains Mono', monospace", letterSpacing: '.02em', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <span>{files.length} files</span>
                  <span style={{ opacity: .5 }}>·</span>
                  <span>{formatBytes(totalBytes)}</span>
                  {fileTypes.length > 0 && <>
                    <span style={{ opacity: .5 }}>·</span>
                    <span>{fileTypes.map(([e, n]) => `.${e}`).slice(0, 3).join(' ')}</span>
                  </>}
                </div>
              </div>
              <button onClick={onClear} style={{
                border: `1px solid ${rule}`, background: 'transparent', color: muted,
                padding: '7px 12px', borderRadius: 999, fontSize: 11.5,
                fontFamily: "'Montserrat', sans-serif", letterSpacing: '.04em', cursor: 'pointer'
              }}>Change</button>
            </div>
          }

          {/* Step 2 — project name */}
          <div style={{ marginTop: 22 }}>
            <label style={{ display: 'block', fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: '.18em', color: muted, textTransform: 'uppercase', marginBottom: 8 }}>
              Project name
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder={hasFiles ? "Name this project" : "Add a folder first"}
              disabled={!hasFiles}
              autoFocus={hasFiles}
              onKeyDown={(e) => { if (e.key === 'Enter' && canCreate) onCreate(); }}
              style={{
                width: '100%', boxSizing: 'border-box',
                fontFamily: "'Lora', serif", fontSize: 22, fontWeight: 500,
                letterSpacing: '-0.01em',
                color: ink, background: 'transparent',
                border: 0, borderBottom: `1px solid ${rule}`,
                padding: '10px 2px', outline: 'none',
                opacity: hasFiles ? 1 : 0.5,
                transition: 'border-color .15s'
              }}
              onFocus={(e) => e.target.style.borderBottomColor = accent}
              onBlur={(e) => e.target.style.borderBottomColor = rule}
            />
          </div>
        </div>

        {/* Footer actions */}
        <div style={{
          padding: '16px 28px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          background: dark ? 'oklch(0.16 0.005 250)' : 'oklch(0.985 0.003 80)',
          borderTop: `1px solid ${rule}`
        }}>
          <div style={{ fontSize: 11.5, color: muted, fontFamily: "'JetBrains Mono', monospace", letterSpacing: '.04em' }}>
            {created ? <span style={{ color: 'oklch(0.6 0.16 145)' }}>✓ Project created</span>
              : creating ? 'Uploading…'
              : !hasFiles ? 'Step 1 of 2'
              : 'Step 2 of 2'}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={onClose} style={{
              border: 0, background: 'transparent', color: muted,
              padding: '10px 16px', borderRadius: 999, fontSize: 13,
              fontFamily: "'Montserrat', sans-serif", letterSpacing: '.03em', cursor: 'pointer'
            }}>Cancel</button>
            <button
              onClick={onCreate}
              disabled={!canCreate}
              style={{
                border: 0, cursor: canCreate ? 'pointer' : 'not-allowed',
                background: created ? 'oklch(0.6 0.16 145)' : (canCreate ? ink : (dark ? 'oklch(0.28 0.005 250)' : 'oklch(0.85 0.005 250)')),
                color: created ? 'white' : (canCreate ? bg : muted),
                padding: '10px 20px', borderRadius: 999,
                fontFamily: "'Montserrat', sans-serif", fontSize: 13, fontWeight: 500, letterSpacing: '.04em',
                display: 'inline-flex', alignItems: 'center', gap: 10,
                transition: 'all .2s'
              }}>
              {creating &&
                <span style={{
                  width: 12, height: 12, borderRadius: '50%',
                  border: '1.5px solid currentColor', borderTopColor: 'transparent',
                  animation: 'derSpin .8s linear infinite'
                }} />
              }
              {created ? 'Created' : creating ? 'Creating' : 'Create project'}
              {!creating && !created && <span style={{ display: 'inline-block', transform: 'translateY(-1px)' }}>↗</span>}
            </button>
          </div>
        </div>
      </div>
    </div>);
}

function formatBytes(n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(n) / Math.log(1024));
  return `${(n / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${u[i]}`;
}

function titleCase(s) {
  return String(s).replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// — Constellation graph for the hero tile —
// Shows recent projects as nodes on a time axis, mirroring concept 3's idea
// but scaled to fit the tile and emphasizing "click any to resume".
function ConstellationGraph({ dark, ink, muted, rule, surface, hoverNode, setHoverNode }) {
  const projects = window.DER_PROJECTS.filter(p => p.tag !== 'completed');
  const activeCount = window.DER_PROJECTS.filter(p => p.tag === 'active').length;
  const W = 720,H = 320;
  const PAD_X = 40,PAD_TOP = 70,PAD_BOT = 80;
  const maxAge = projects.reduce((m, p) => Math.max(m, Date.now() - p.openedAt), 0) || 1;
  const yFor = (id, i) => {
    const seed = id.charCodeAt(1) * 13 + i * 47;
    const t = seed % 1000 / 1000;
    return PAD_TOP + t * (H - PAD_TOP - PAD_BOT);
  };
  const xFor = (p) => {
    const age = (Date.now() - p.openedAt) / maxAge;
    return PAD_X + (1 - age) * (W - PAD_X * 2);
  };
  const hoverP = hoverNode ? projects.find((p) => p.id === hoverNode) : null;

  return (
    <React.Fragment>
      <div style={{
        position: 'absolute', top: 24, left: 28, right: 28,
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
        zIndex: 2, pointerEvents: 'none'
      }}>
        <div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: '.18em', color: muted, textTransform: 'uppercase' }}>02 · RESUME</div>
          <div style={{ marginTop: 8, fontFamily: "'Montserrat', sans-serif", fontSize: 28, fontWeight: 500, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
            Pick up where you <span style={{ fontFamily: "'Lora', serif", fontStyle: 'italic', fontWeight: 500 }}>left off</span>.
          </div>
        </div>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 999,
          background: dark ? 'oklch(0.22 0.005 250)' : 'oklch(0.96 0.005 250)',
          fontSize: 11, color: muted, pointerEvents: 'auto'
        }}>
          <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'oklch(0.65 0.18 145)' }} />
          <span style={{ fontFamily: "'JetBrains Mono', monospace", letterSpacing: '.05em' }}>{activeCount} active</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style={{ display: 'block', position: 'absolute', inset: 0 }}>
        <defs>
          <filter id="node-glow"><feGaussianBlur stdDeviation="1.5" /></filter>
        </defs>

        {/* Time axis with creation-date tick labels */}
        <line x1={PAD_X} y1={H - 56} x2={W - PAD_X} y2={H - 56} stroke={rule} strokeDasharray="2 4" />
        {projects.map((p, i) => {
          const x = xFor(p);
          const d = new Date(p.openedAt);
          const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
          const label = `${months[d.getMonth()]} ${d.getDate()}`;
          return (
            <g key={`tick-${p.id}`} transform={`translate(${x} ${H - 56})`}>
              <line y1="-2" y2="3" stroke={rule} strokeWidth="0.8" />
              <text y="15" textAnchor="middle" fontFamily="'JetBrains Mono', monospace" fontSize="8" fill={muted} letterSpacing=".05em">{label}</text>
            </g>);
        })}

        {/* Threads connecting same-tag projects */}
        {projects.flatMap((p, i) =>
        projects.slice(i + 1).filter((q) => q.tag === p.tag).slice(0, 1).map((q) => {
          const idx = projects.indexOf(q);
          return (
            <line key={`${p.id}-${q.id}`}
            x1={xFor(p)} y1={yFor(p.id, i)}
            x2={xFor(q)} y2={yFor(q.id, idx)}
            stroke={window.DER_ACCENTS[p.accent].color}
            strokeWidth="0.6" strokeOpacity="0.35" strokeDasharray="1 4" />);

        })
        )}

        {/* Nodes */}
        {projects.map((p, i) => {
          const x = xFor(p);
          const y = yFor(p.id, i);
          const acc = window.DER_ACCENTS[p.accent].color;
          const isHover = hoverNode === p.id;
          const r = isHover ? 8 : 5.5;
          return (
            <g key={p.id}
            transform={`translate(${x} ${y})`}
            onMouseEnter={() => setHoverNode(p.id)}
            onMouseLeave={() => setHoverNode(null)}
            style={{ cursor: 'pointer' }}>
              {isHover && <circle r="18" fill={acc} fillOpacity="0.15" />}
              <circle r={r + 3} fill={surface} />
              <circle r={r} fill={acc} filter={isHover ? 'url(#node-glow)' : undefined} style={{ transition: 'r .15s' }} />
              <circle r={r - 2} fill={surface} fillOpacity={isHover ? 0 : 0.4} />
              {/* Progress arc around the node */}
              <circle r="11" fill="none" stroke={rule} strokeWidth="0.8" />
              <circle r="11" fill="none" stroke={acc} strokeWidth="1.4"
              strokeDasharray={`${p.progress / 100 * 2 * Math.PI * 11} 999`}
              transform="rotate(-90)" strokeLinecap="round" />
            </g>);

        })}
      </svg>

      {/* Hover detail card */}
      {hoverP &&
      <div style={{
        position: 'absolute', top: 84, right: 24, width: 220,
        padding: 14, borderRadius: 10,
        background: dark ? 'oklch(0.14 0.01 250)' : 'white',
        border: `1px solid ${rule}`,
        boxShadow: dark ? '0 12px 40px rgba(0,0,0,.5)' : '0 12px 40px rgba(40,60,120,.10)',
        pointerEvents: 'none', zIndex: 3
      }}>
          <div style={{ fontSize: 10, color: muted, fontFamily: "'JetBrains Mono', monospace", letterSpacing: '.1em', textTransform: 'uppercase' }}>
            <span style={{ color: window.DER_ACCENTS[hoverP.accent].color }}>●</span> {hoverP.tag}
          </div>
          <div style={{ marginTop: 6, fontFamily: "'Montserrat', sans-serif", fontSize: 15, fontWeight: 500, lineHeight: 1.25, letterSpacing: '-0.005em', color: ink }}>{hoverP.name}</div>
          <div style={{ marginTop: 10, fontSize: 11, color: muted, display: 'flex', justifyContent: 'space-between' }}>
            <span>{hoverP.opened}</span>
            <span>{hoverP.files} files</span>
          </div>
          <div style={{ marginTop: 8, height: 2, borderRadius: 2, background: rule, overflow: 'hidden' }}>
            <div style={{ width: `${hoverP.progress}%`, height: '100%', background: window.DER_ACCENTS[hoverP.accent].color }} />
          </div>
          <div style={{ marginTop: 4, fontSize: 9, color: muted, fontFamily: "'JetBrains Mono', monospace", textAlign: 'right' }}>{hoverP.progress}%</div>
        </div>
      }

      {/* Footer hint */}
      <div style={{
        position: 'absolute', bottom: 14, left: 28, right: 28,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: '.1em',
        color: muted, textTransform: 'uppercase', pointerEvents: 'none'
      }}>
        <span></span>
        <span style={{ color: ink }}>hover to inspect →</span>
      </div>
    </React.Fragment>);

}

// Unified mini preview — each project is a folder of PDFs + images; show that.
// Stack of paper sheets with mixed PDF/IMG cards; one accented to indicate flagged review.
function MiniPreview({ kind, accent, dark }) {
  const stroke = dark ? 'oklch(0.32 0.005 250)' : 'oklch(0.85 0.005 250)';
  const fill = dark ? 'oklch(0.22 0.005 250)' : 'oklch(0.96 0.005 80)';
  const sheet = dark ? 'oklch(0.93 0.005 80)' : 'white';
  // seed each kind so the preview is stable but varied across cards
  const seed = { lines:1, graph:2, topo:3, grid:4, columns:5, wave:6, serif:7, doc:8 }[kind] || 1;
  const tiles = Array.from({ length: 4 }).map((_, i) => {
    const r = ((seed * 13 + i * 7) % 100) / 100;
    const isImg = (seed + i) % 3 === 0;
    return { isImg, accent: i === seed % 3, rot: (r - 0.5) * 6 };
  });
  return (
    <svg width="100%" height="100%" viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice" style={{ display: 'block' }}>
      <rect width="200" height="100" fill={fill} />
      {tiles.map((t, i) => {
        const x = 22 + i * 38;
        const y = 20;
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${t.rot} 18 30)`}>
            <rect x="0" y="0" width="36" height="50" fill={sheet} stroke={t.accent ? accent : stroke} strokeWidth={t.accent ? 1.2 : 0.8} rx="1.5" />
            {t.isImg ?
              <g>
                <rect x="3" y="3" width="30" height="36" fill={t.accent ? accent : stroke} opacity="0.35" />
                <circle cx="12" cy="14" r="3" fill={sheet} opacity="0.7" />
                <path d="M3 30 L14 20 L24 26 L33 18 L33 39 L3 39 Z" fill={sheet} opacity="0.55" />
              </g>
              :
              <g>
                {[8, 14, 20, 26, 32, 38].map((ly, k) =>
                  <rect key={ly} x="4" y={ly} width={k === 0 ? 22 : 18 + (k * 5) % 14} height="1.6" fill={k === 0 && t.accent ? accent : '#bbb'} rx="0.5" />
                )}
              </g>
            }
            <text x="3" y="47" fontFamily="'JetBrains Mono', monospace" fontSize="4" fill="#999" letterSpacing=".1em">{t.isImg ? 'IMG' : 'PDF'}</text>
          </g>);
      })}
      {/* Folder tab edge */}
      <path d="M0 14 L22 14 L26 8 L60 8 L60 14" fill="none" stroke={stroke} strokeWidth="0.6" />
      <line x1="0" y1="82" x2="200" y2="82" stroke={stroke} strokeWidth="0.5" strokeDasharray="1 2" />
    </svg>);
}

// Legacy abstract previews — kept for backward compat but unused.
function MiniPreviewLegacy({ kind, accent, dark }) {
  const stroke = dark ? 'oklch(0.32 0.005 250)' : 'oklch(0.85 0.005 250)';
  const fill = dark ? 'oklch(0.22 0.005 250)' : 'oklch(0.96 0.005 80)';
  return (
    <svg width="100%" height="100%" viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice" style={{ display: 'block' }}>
      {kind === 'lines' &&
      <g><rect width="200" height="100" fill={fill} />
          {[20, 35, 50, 65, 80].map((y, i) =>
        <rect key={i} x="20" y={y} width={Math.max(40, 160 - i * 18)} height="3" fill={i === 0 ? accent : stroke} rx="1.5" />
        )}
        </g>
      }
      {kind === 'graph' &&
      <g><rect width="200" height="100" fill={fill} />
          <path d="M10 70 Q40 30 70 50 T130 30 T190 60" fill="none" stroke={accent} strokeWidth="1.5" />
          <path d="M10 80 Q50 60 90 70 T170 50" fill="none" stroke={stroke} strokeWidth="1.2" />
          {[30, 60, 90, 120, 150, 180].map((x) => <circle key={x} cx={x} cy={70 - x % 30} r="2" fill={accent} />)}
        </g>
      }
      {kind === 'topo' &&
      <g><rect width="200" height="100" fill={fill} />
          {[15, 25, 35, 45, 55].map((r, i) =>
        <ellipse key={r} cx="100" cy="50" rx={r * 1.6} ry={r * 0.8} fill="none" stroke={i === 0 ? accent : stroke} strokeWidth={i === 0 ? 1.4 : 0.8} />
        )}
        </g>
      }
      {kind === 'grid' &&
      <g><rect width="200" height="100" fill={fill} />
          {Array.from({ length: 8 }).map((_, i) =>
        Array.from({ length: 4 }).map((_, j) =>
        <rect key={`${i}-${j}`} x={10 + i * 23} y={10 + j * 22} width="20" height="16" fill={(i + j) % 5 === 0 ? accent : stroke} opacity={(i + j) % 5 === 0 ? 0.9 : 0.4} rx="2" />
        )
        )}
        </g>
      }
      {kind === 'columns' &&
      <g><rect width="200" height="100" fill={fill} />
          {[40, 95, 150].map((x, i) =>
        <g key={x}>
              {[20, 30, 40, 50, 60, 70].map((y) =>
          <rect key={y} x={x} y={y} width="40" height="2" fill={i === 0 && y === 20 ? accent : stroke} rx="1" />
          )}
            </g>
        )}
        </g>
      }
      {kind === 'wave' &&
      <g><rect width="200" height="100" fill={fill} />
          {[40, 50, 60, 70].map((y, i) =>
        <path key={y} d={`M0 ${y} Q50 ${y - 15} 100 ${y} T200 ${y}`} fill="none" stroke={i === 0 ? accent : stroke} strokeWidth={i === 0 ? 1.5 : 0.8} />
        )}
        </g>
      }
      {kind === 'serif' &&
      <g><rect width="200" height="100" fill={fill} />
          <text x="100" y="68" textAnchor="middle" fontFamily="Fraunces, serif" fontStyle="italic" fontSize="56" fontWeight="300" fill={accent}>Aa</text>
        </g>
      }
      {kind === 'doc' &&
      <g><rect width="200" height="100" fill={fill} />
          <rect x="60" y="14" width="80" height="72" fill={dark ? 'oklch(0.18 0.005 250)' : 'white'} stroke={stroke} />
          {[22, 30, 38, 46, 54, 62, 70, 78].map((y) => <rect key={y} x="68" y={y} width={y === 22 ? 60 : 40 + y % 20} height="1.5" fill={y === 22 ? accent : stroke} />)}
        </g>
      }
    </svg>);

}

function SearchIcon({ size = 14, color = '#888' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <circle cx="7" cy="7" r="5" stroke={color} strokeWidth="1.3" />
      <path d="m11 11 3 3" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
    </svg>);

}

function useViewport() {
  const get = () => (typeof window !== 'undefined' ? window.innerWidth : 1440);
  const [w, setW] = React.useState(get);
  React.useEffect(() => {
    const onR = () => setW(get());
    window.addEventListener('resize', onR);
    return () => window.removeEventListener('resize', onR);
  }, []);
  return { w, isMobile: w < 640, isTablet: w >= 640 && w < 1024, isDesktop: w >= 1024 };
}

function formatToday() {
  const d = new Date();
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[d.getDay()]} · ${months[d.getMonth()]} ${d.getDate()}`;
}

window.StudioHome = StudioHome;