import { useMemo } from 'react';

import type { ThemeTokens } from '@shared/index';
import { formatRelativeTime } from '@shared/index';

import { DECISION_BAND } from '../constants';
import { useReviewLog } from '../state/ReviewLog';
import type { CitationEntry, NoteEntry, ReviewEntry } from '../types';

interface Props {
  T: ThemeTokens;
  open: boolean;
  onClose: () => void;
  /** Called when a row is clicked; lets parent scroll/flash the source. */
  onJump?: (entry: ReviewEntry) => void;
  /** Pixel width. Marginalia computes this as ~20% of the workspace so the
   *  panel scales with viewport. Defaults to 380. */
  width?: number;
}

/**
 * Right-rail collapsible panel listing every review action (citations + notes)
 * in chronological order. Sits above the CitationDrawer rail when open.
 */
export function TrackerPanel({ T, open, onClose, onJump, width: _width = 380 }: Props): JSX.Element | null {
  const { log, counts } = useReviewLog();

  const sections = useMemo(() => {
    const citations = log.filter((e): e is CitationEntry => e.kind === 'citation');
    const notes = log.filter((e): e is NoteEntry => e.kind === 'note');
    return { citations, notes };
  }, [log]);

  if (!open) return null;

  return (
    <aside
      style={{
        width: '100%',
        height: '100%',
        background: T.surface,
        borderLeft: `1px solid ${T.rule}`,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <header
        style={{
          padding: '14px 18px 12px',
          borderBottom: `1px solid ${T.rule}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: T.surface,
        }}
      >
        <div
          style={{
            fontFamily: T.mono,
            fontSize: 9,
            letterSpacing: '.22em',
            color: T.muted,
            textTransform: 'uppercase',
          }}
        >
          Tracker · {counts.total}
        </div>
        <button
          onClick={onClose}
          aria-label="Close tracker"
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
      </header>

      <div
        style={{
          padding: '10px 18px',
          borderBottom: `1px solid ${T.rule}`,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          fontFamily: T.mono,
          fontSize: 10,
          letterSpacing: '.06em',
          textTransform: 'uppercase',
        }}
      >
        <CountChip label="Approve" count={counts.approve} color={DECISION_BAND.approve.stroke} />
        <CountChip label="Reject" count={counts.reject} color={DECISION_BAND.reject.stroke} />
        <CountChip label="Hold" count={counts.hold} color={DECISION_BAND.hold.stroke} />
        <CountChip label="Pending" count={counts.pending} color={T.muted} />
        <CountChip label="Notes" count={counts.notes} color="oklch(0.55 0.16 255)" />
      </div>

      <div style={{ overflowY: 'auto', flex: 1, padding: '12px 6px 18px' }}>
        {log.length === 0 && (
          <div
            style={{
              padding: '40px 18px',
              textAlign: 'center',
              fontFamily: T.serif,
              fontStyle: 'italic',
              color: T.faint,
              fontSize: 13,
            }}
          >
            No review actions yet — select text or click the canvas to start.
          </div>
        )}
        {sections.citations.length > 0 && (
          <SectionLabel T={T} label={`Findings · ${sections.citations.length}`} />
        )}
        {sections.citations
          .slice()
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
          .map((c) => (
            <CitationRow key={c.id} T={T} entry={c} onClick={() => onJump?.(c)} />
          ))}

        {sections.notes.length > 0 && (
          <SectionLabel T={T} label={`Notes · ${sections.notes.length}`} />
        )}
        {sections.notes
          .slice()
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
          .map((n) => (
            <NoteRow key={n.id} T={T} entry={n} onClick={() => onJump?.(n)} />
          ))}
      </div>
    </aside>
  );
}

function CountChip({
  label,
  count,
  color,
}: {
  label: string;
  count: number;
  color: string;
}): JSX.Element {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '3px 8px',
        borderRadius: 999,
        background: 'transparent',
        color,
        border: `1px solid ${color}`,
        opacity: count > 0 ? 1 : 0.45,
      }}
    >
      <span style={{ fontWeight: 600 }}>{count}</span>
      <span>{label}</span>
    </div>
  );
}

function SectionLabel({ T, label }: { T: ThemeTokens; label: string }): JSX.Element {
  return (
    <div
      style={{
        padding: '12px 14px 6px',
        fontFamily: T.mono,
        fontSize: 9,
        letterSpacing: '.18em',
        color: T.faint,
        textTransform: 'uppercase',
      }}
    >
      {label}
    </div>
  );
}

function CitationRow({
  T,
  entry,
  onClick,
}: {
  T: ThemeTokens;
  entry: CitationEntry;
  onClick: () => void;
}): JSX.Element {
  const tone = entry.decision ? DECISION_BAND[entry.decision] : { stroke: T.faint, label: 'Pending' };
  return (
    <div
      onClick={onClick}
      style={{
        margin: '4px 8px',
        padding: '10px 12px',
        borderLeft: `3px solid ${tone.stroke}`,
        background: T.dark ? 'oklch(0.20 0.005 250)' : 'oklch(0.985 0.003 80)',
        borderRadius: 6,
        cursor: 'pointer',
        transition: 'background 120ms',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = T.dark
          ? 'oklch(0.24 0.005 250)'
          : 'oklch(0.96 0.005 250)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = T.dark
          ? 'oklch(0.20 0.005 250)'
          : 'oklch(0.985 0.003 80)';
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontFamily: T.mono,
          fontSize: 9,
          letterSpacing: '.12em',
          textTransform: 'uppercase',
        }}
      >
        <span style={{ color: tone.stroke, fontWeight: 600 }}>{tone.label}</span>
        <span style={{ color: T.faint }}>{formatRelativeTime(entry.createdAt)}</span>
      </div>
      <div
        title={entry.fileName ?? ''}
        style={{
          marginTop: 4,
          fontFamily: T.mono,
          fontSize: 9.5,
          color: T.muted,
          letterSpacing: '.04em',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {entry.fileName ? entry.fileName.split('/').pop() : ''}
        {entry.page ? ` · p.${entry.page}` : ''}
      </div>
      <div
        style={{
          marginTop: 6,
          fontFamily: T.serif,
          fontSize: 12.5,
          lineHeight: 1.4,
          color: T.ink,
          fontStyle: 'italic',
          display: '-webkit-box',
          WebkitLineClamp: 3,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}
      >
        &quot;{entry.sourceText}&quot;
      </div>
      {entry.refs.length > 0 && (
        <div
          style={{
            marginTop: 6,
            fontFamily: T.mono,
            fontSize: 9,
            letterSpacing: '.08em',
            color: T.faint,
            textTransform: 'uppercase',
          }}
        >
          ↳ {entry.refs.length} ref{entry.refs.length === 1 ? '' : 's'} ·{' '}
          {entry.refs[0]?.fromName}
        </div>
      )}
    </div>
  );
}

function NoteRow({
  T,
  entry,
  onClick,
}: {
  T: ThemeTokens;
  entry: NoteEntry;
  onClick: () => void;
}): JSX.Element {
  return (
    <div
      onClick={onClick}
      style={{
        margin: '4px 8px',
        padding: '10px 12px',
        borderLeft: `3px solid oklch(0.65 0.14 75)`,
        background: T.dark ? 'oklch(0.22 0.04 75)' : 'oklch(0.98 0.05 90)',
        borderRadius: 6,
        cursor: 'pointer',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontFamily: T.mono,
          fontSize: 9,
          letterSpacing: '.12em',
          textTransform: 'uppercase',
          color: 'oklch(0.4 0.06 75)',
        }}
      >
        <span
          title={entry.fileName ? `Note · ${entry.fileName}` : 'Note'}
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            minWidth: 0,
            flex: 1,
          }}
        >
          Note
          {entry.fileName ? ` · ${entry.fileName.split('/').pop()}` : ''}
        </span>
        <span style={{ color: T.faint, flexShrink: 0 }}>
          {formatRelativeTime(entry.createdAt)}
        </span>
      </div>
      <div
        style={{
          marginTop: 6,
          fontFamily: T.serif,
          fontSize: 12.5,
          lineHeight: 1.4,
          color: T.ink,
          display: '-webkit-box',
          WebkitLineClamp: 3,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          whiteSpace: 'pre-wrap',
        }}
      >
        {entry.text}
      </div>
    </div>
  );
}
