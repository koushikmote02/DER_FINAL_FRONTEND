// Export preview modal — shared across the four concepts.
// Shows a doc-paginated preview of the compliance report; "Save .doc" is the
// confirmation. The footer also surfaces version history.

function ExportPreview({ T, open, onClose }) {
  if (!open) return null;
  const annos = window.DER_REVIEW_ANNOTATIONS;
  const files = window.DER_REVIEW_FILES;
  const versions = window.DER_REVIEW_VERSIONS;

  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 200,
      background: T.dark ? 'rgba(8,10,16,.62)' : 'rgba(28,32,52,.32)',
      backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        width: 'min(880px, 100%)', maxHeight: '88vh',
        background: T.surface, borderRadius: 16,
        border: `1px solid ${T.rule}`,
        boxShadow: T.dark ? '0 30px 80px rgba(0,0,0,.6)' : '0 30px 80px rgba(40,60,120,.18)',
        display: 'flex', flexDirection: 'column', overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{ padding: '18px 24px', borderBottom: `1px solid ${T.rule}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
            <span style={{ fontFamily: T.mono, fontSize: 10, letterSpacing: '.22em', color: T.muted, textTransform: 'uppercase' }}>02 · Export</span>
            <span style={{ fontFamily: T.serif, fontSize: 20, fontWeight: 500, letterSpacing: '-0.005em' }}>Compliance Report</span>
            <span style={{ fontFamily: T.mono, fontSize: 11, color: T.muted, padding: '2px 6px', background: T.bg, border: `1px solid ${T.rule}`, borderRadius: 4 }}>BoeingReview_v3.doc</span>
          </div>
          <button onClick={onClose} style={{ border: 0, background: 'transparent', color: T.muted, cursor: 'pointer', fontSize: 18 }}>×</button>
        </div>

        {/* Body — paged doc preview */}
        <div style={{ flex: 1, overflow: 'auto', padding: 28, background: T.bg, display: 'flex', justifyContent: 'center' }}>
          <div style={{
            width: 620, background: T.dark ? 'oklch(0.93 0.005 80)' : 'white',
            color: '#222', padding: '46px 56px',
            fontFamily: T.serif, lineHeight: 1.55,
            boxShadow: '0 12px 40px rgba(20,30,60,.10)'
          }}>
            <div style={{ fontFamily: T.mono, fontSize: 9.5, letterSpacing: '.2em', color: '#888', textTransform: 'uppercase' }}>Form · AC 150/5335-5D</div>
            <div style={{ fontFamily: T.serif, fontSize: 26, fontWeight: 500, marginTop: 8, letterSpacing: '-0.015em' }}>Boeng 737 — Compliance Report</div>
            <div style={{ fontSize: 12, color: '#888', marginTop: 4, fontStyle: 'italic' }}>Reviewer: Mira · Date: May 6, 2026 · Version v3</div>

            <hr style={{ margin: '22px 0', border: 0, borderTop: '1px solid #ddd' }} />

            <div style={{ fontFamily: T.mono, fontSize: 9.5, letterSpacing: '.18em', color: '#888', textTransform: 'uppercase' }}>Summary</div>
            <p style={{ marginTop: 8, fontSize: 13.5 }}>
              Four findings raised across <em>Section 03 — Pavement Plan</em>, page 3.
              One <strong style={{ color: 'oklch(0.55 0.16 145)' }}>approved</strong>,
              one <strong style={{ color: 'oklch(0.55 0.18 25)' }}>rejected</strong>,
              one on <strong style={{ color: 'oklch(0.65 0.14 75)' }}>hold</strong>,
              and one <strong style={{ color: 'oklch(0.55 0.16 255)' }}>note</strong>.
            </p>

            <div style={{ fontFamily: T.mono, fontSize: 9.5, letterSpacing: '.18em', color: '#888', textTransform: 'uppercase', marginTop: 24 }}>Findings</div>
            {annos.map((a, i) => {
              const c = REVIEW_STATUS[a.status];
              const f = files.find(x => x.id === a.fileId);
              return (
                <div key={a.id} style={{ marginTop: 18, paddingLeft: 16, borderLeft: `3px solid ${c.color}` }}>
                  <div style={{ fontFamily: T.mono, fontSize: 10, color: c.color, letterSpacing: '.08em', textTransform: 'uppercase' }}>{i+1}. {c.symbol} {c.label} · {a.clause}</div>
                  <div style={{ marginTop: 4, fontSize: 11, color: '#888', fontFamily: T.mono }}>{f.name} · p.{a.page} · {a.time}</div>
                  <p style={{ marginTop: 6, fontSize: 13.5, fontStyle: a.status === 'note' ? 'italic' : 'normal' }}>{a.note}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer — versions row, then actions row */}
        <div style={{ borderTop: `1px solid ${T.rule}`, background: T.sunk }}>
          {/* Row 1 — versions */}
          <div style={{ padding: '14px 24px', display: 'flex', alignItems: 'center', gap: 20, borderBottom: `1px solid ${T.rule}` }}>
            <span style={{ fontFamily: T.mono, fontSize: 10, letterSpacing: '.22em', color: T.muted, textTransform: 'uppercase', flexShrink: 0 }}>Versions</span>
            <div style={{ display: 'flex', gap: 22, flex: 1, overflow: 'hidden', alignItems: 'center' }}>
              {versions.map(v =>
                <div key={v.v} style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontFamily: T.mono, fontSize: 11, color: v.current ? T.ink : T.muted, whiteSpace: 'nowrap' }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: v.current ? T.accent : T.faint, alignSelf: 'center' }} />
                  <span style={{ fontWeight: v.current ? 600 : 400, fontSize: 12 }}>{v.v}</span>
                  <span style={{ color: T.faint }}>{v.when}</span>
                  <span style={{ color: T.faint }}>·</span>
                  <span style={{ color: T.faint }}>{v.changes} edits</span>
                </div>
              )}
            </div>
          </div>

          {/* Row 2 — actions */}
          <div style={{ padding: '14px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.muted, letterSpacing: '.04em' }}>
              Saving <span style={{ color: T.ink, fontWeight: 500 }}>BoeingReview_v4.doc</span> to project root
            </span>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={onClose} style={{
                border: `1px solid ${T.rule}`, background: 'transparent', color: T.ink,
                padding: '9px 16px', borderRadius: 999, fontSize: 12, cursor: 'pointer',
                fontFamily: T.sans, letterSpacing: '.04em'
              }}>Cancel</button>
              <button style={{
                border: 0, background: T.ink, color: T.bg,
                padding: '10px 20px', borderRadius: 999, fontSize: 12, fontWeight: 500, cursor: 'pointer',
                fontFamily: T.sans, letterSpacing: '.04em',
                display: 'inline-flex', alignItems: 'center', gap: 8
              }}>Save .doc <span>↗</span></button>
            </div>
          </div>
        </div>
      </div>
    </div>);
}

window.ExportPreview = ExportPreview;
