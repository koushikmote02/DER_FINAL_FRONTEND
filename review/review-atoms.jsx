// Shared atoms for the four review-workspace concepts.
// Editorial typography (Lora + JetBrains Mono + Montserrat), light/dark via theme prop.
// Status palette: green=approved, red=rejected, amber=hold, blue=note.

const REVIEW_STATUS = {
  approved: { label: 'Approve',  color: 'oklch(0.55 0.16 145)', soft: 'oklch(0.94 0.05 145)', symbol: '✓' },
  rejected: { label: 'Reject',   color: 'oklch(0.55 0.18 25)',  soft: 'oklch(0.94 0.05 25)',  symbol: '✕' },
  hold:     { label: 'Hold',     color: 'oklch(0.65 0.14 75)',  soft: 'oklch(0.94 0.05 75)',  symbol: '◐' },
  note:     { label: 'Note',     color: 'oklch(0.55 0.16 255)', soft: 'oklch(0.94 0.04 255)', symbol: '✎' },
};

function reviewTokens(theme) {
  const dark = theme === 'dark';
  return {
    dark,
    bg:      dark ? 'oklch(0.13 0.005 250)' : 'oklch(0.97 0.005 80)',
    surface: dark ? 'oklch(0.17 0.005 250)' : 'oklch(1 0 0)',
    sunk:    dark ? 'oklch(0.15 0.005 250)' : 'oklch(0.985 0.003 80)',
    ink:     dark ? 'oklch(0.96 0.005 80)'  : 'oklch(0.18 0.01 250)',
    muted:   dark ? 'oklch(0.62 0.005 250)' : 'oklch(0.45 0.01 250)',
    faint:   dark ? 'oklch(0.40 0.005 250)' : 'oklch(0.65 0.005 250)',
    rule:    dark ? 'oklch(0.26 0.005 250)' : 'oklch(0.90 0.005 250)',
    accent:  'oklch(0.55 0.16 255)',
    serif:   "'Lora', Georgia, serif",
    mono:    "'JetBrains Mono', monospace",
    sans:    "'Montserrat', sans-serif",
  };
}

// A faux PDF page rendered in SVG: header, columns of grey ruled lines,
// optional figure, page number. Wrapped in a paper-textured container.
function FauxPdfPage({ T, page = 3, file = 'Section_03_Pavement_Plan', annotations = [], onSelect, selecting, selectionRect, scale = 1 }) {
  return (
    <div style={{
      position: 'relative', width: 540 * scale, height: 700 * scale,
      background: T.dark ? 'oklch(0.93 0.005 80)' : 'white',
      color: T.dark ? '#222' : '#222',
      boxShadow: T.dark ? '0 12px 40px rgba(0,0,0,.5)' : '0 12px 40px rgba(20,30,60,.10)',
      borderRadius: 2, fontFamily: T.serif,
      overflow: 'hidden', userSelect: 'none', cursor: selecting ? 'crosshair' : 'default'
    }}
      onMouseDown={onSelect}>
      <div style={{ padding: '32px 44px 20px', borderBottom: '1px solid #d8d8d8' }}>
        <div style={{ fontFamily: T.mono, fontSize: 9, letterSpacing: '.18em', color: '#999', textTransform: 'uppercase' }}>{file.replace(/_/g, ' ').toUpperCase()}</div>
        <div style={{ fontFamily: T.serif, fontSize: 22, fontWeight: 500, marginTop: 4, letterSpacing: '-0.01em' }}>4. Pavement Strength Reporting</div>
        <div style={{ fontSize: 11, color: '#888', marginTop: 4, fontStyle: 'italic' }}>Methodology — Standardized PCN Determination</div>
      </div>
      <div style={{ padding: '20px 44px', display: 'flex', gap: 28 }}>
        {[0, 1].map((col) =>
          <div key={col} style={{ flex: 1 }}>
            {Array.from({ length: 22 }).map((_, i) => {
              const w = 30 + ((i * 17 + col * 9) % 70);
              const isHead = i === 0 || i === 8 || i === 15;
              return <div key={i} style={{
                height: isHead ? 7 : 4,
                width: isHead ? '40%' : `${w}%`,
                background: isHead ? '#444' : '#bbb',
                marginTop: isHead ? 14 : 7,
                borderRadius: 1
              }} />;
            })}
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', bottom: 16, left: 0, right: 0, textAlign: 'center', fontFamily: T.mono, fontSize: 9, color: '#aaa' }}>— {page} —</div>
      {/* Annotation highlights */}
      {annotations.map((a) => {
        const c = REVIEW_STATUS[a.status];
        return (
          <div key={a.id} style={{
            position: 'absolute', left: '6%', right: '6%',
            top: `${a.y}%`, height: `${a.h}%`,
            background: c.color, opacity: .14,
            borderLeft: `3px solid ${c.color}`,
            pointerEvents: 'none'
          }} />
        );
      })}
      {/* Live selection rectangle */}
      {selectionRect &&
        <div style={{
          position: 'absolute',
          left: selectionRect.x, top: selectionRect.y,
          width: selectionRect.w, height: selectionRect.h,
          background: 'oklch(0.55 0.16 255 / 0.18)',
          border: '1.5px dashed oklch(0.55 0.16 255)',
          pointerEvents: 'none'
        }} />
      }
    </div>);
}

// Pill for status (for badges on annotations)
function StatusPill({ status, T, size = 'sm' }) {
  const c = REVIEW_STATUS[status];
  const s = size === 'sm' ? { fontSize: 10, padding: '3px 8px' } : { fontSize: 11.5, padding: '5px 11px' };
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      borderRadius: 999, ...s,
      background: T.dark ? `color-mix(in oklch, ${c.color} 20%, transparent)` : c.soft,
      color: c.color,
      fontFamily: T.mono, letterSpacing: '.06em', textTransform: 'uppercase'
    }}>
      <span aria-hidden="true">{c.symbol}</span>{c.label}
    </span>);
}

// Action button for the review rail: Approve / Reject / Hold / Note
function ActionButton({ status, onClick, T, active = false, kind = 'fill' }) {
  const c = REVIEW_STATUS[status];
  const fill = kind === 'fill';
  return (
    <button onClick={onClick} style={{
      display: 'inline-flex', alignItems: 'center', gap: 8,
      padding: '9px 14px', borderRadius: 999,
      border: fill ? 0 : `1px solid ${active ? c.color : T.rule}`,
      background: fill ? c.color : 'transparent',
      color: fill ? 'white' : (active ? c.color : T.ink),
      fontFamily: T.sans, fontSize: 12, fontWeight: 500, letterSpacing: '.04em',
      cursor: 'pointer', transition: 'all .15s'
    }}>
      <span style={{ fontFamily: T.mono }}>{c.symbol}</span>{c.label}
    </button>);
}

// Common page shell: top header (project crumb, search, version, export, avatar)
function ReviewHeader({ T, projectName = 'Boeng 737', version = 'v3', onExport, dense = false }) {
  return (
    <div style={{
      height: dense ? 48 : 56,
      display: 'flex', alignItems: 'center',
      borderBottom: `1px solid ${T.rule}`,
      background: T.surface,
      padding: '0 22px',
      fontFamily: T.sans
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ fontFamily: T.serif, fontSize: 17, fontWeight: 500, letterSpacing: '-0.01em', color: T.ink }}>
          DER
        </div>
        <span style={{ color: T.faint, fontFamily: T.mono, fontSize: 10 }}>/</span>
        <span style={{ color: T.muted, fontSize: 12.5, letterSpacing: '.02em' }}>{projectName}</span>
        <span style={{
          marginLeft: 6, padding: '2px 7px', borderRadius: 4,
          background: T.dark ? 'oklch(0.22 0.04 255)' : 'oklch(0.96 0.04 255)',
          color: T.accent, fontFamily: T.mono, fontSize: 10, letterSpacing: '.06em'
        }}>{version}</span>
      </div>
      <div style={{ flex: 1 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button style={{
          border: `1px solid ${T.rule}`, background: 'transparent', color: T.ink,
          padding: '7px 14px', borderRadius: 999, fontSize: 12, cursor: 'pointer',
          fontFamily: T.sans, letterSpacing: '.04em'
        }}>History</button>
        <button onClick={onExport} style={{
          border: 0, background: T.ink, color: T.bg,
          padding: '8px 16px', borderRadius: 999, fontSize: 12, cursor: 'pointer',
          fontFamily: T.sans, fontWeight: 500, letterSpacing: '.04em',
          display: 'inline-flex', alignItems: 'center', gap: 8
        }}>Export <span>↗</span></button>
        <div style={{
          width: 28, height: 28, borderRadius: '50%', marginLeft: 6,
          background: 'linear-gradient(135deg, oklch(0.7 0.12 25), oklch(0.55 0.16 320))',
          color: 'white', fontFamily: T.serif, fontSize: 12, fontWeight: 500,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>M</div>
      </div>
    </div>);
}

window.REVIEW_STATUS = REVIEW_STATUS;
window.reviewTokens = reviewTokens;
window.FauxPdfPage = FauxPdfPage;
window.StatusPill = StatusPill;
window.ActionButton = ActionButton;
window.ReviewHeader = ReviewHeader;
