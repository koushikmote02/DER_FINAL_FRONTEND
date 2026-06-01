import { useMemo } from 'react';

import { formatRelativeTime, type ThemeTokens } from '@shared/index';

import { DECISION_BAND } from '../constants';

/** Pale fill per decision — matches the export `.doc` palette so the preview
 *  reflects what the user will see when Word opens the file. */
const DECISION_FILL: Record<string, string> = {
  approve: '#d6f0dc',
  reject: '#fadbd8',
  hold: '#fff3bf',
  pending: '#eeeeee',
};
import { downloadExportDoc } from '../lib/exportDoc';
import { useReviewLog } from '../state/ReviewLog';
import type { CitationEntry, NoteEntry } from '../types';

interface Props {
  T: ThemeTokens;
  open: boolean;
  onClose: () => void;
  projectName?: string | null;
  reviewerName?: string;
  version?: string;
}

/**
 * Compliance report preview. Reads from `useReviewLog` so the modal mirrors
 * exactly what the tracker shows. "Save .doc" hands the same data to the
 * exportDoc generator (Option α — HTML→.doc client-side until backend export
 * endpoint ships).
 */
export function ExportPreview({
  T,
  open,
  onClose,
  projectName = 'Untitled project',
  reviewerName = 'Mira',
  version = 'v1',
}: Props): JSX.Element | null {
  const log = useReviewLog();

  const sortedCitations = useMemo<CitationEntry[]>(
    () =>
      log.citations
        .slice()
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)),
    [log.citations],
  );

  const sortedNotes = useMemo<NoteEntry[]>(
    () =>
      log.notes
        .slice()
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)),
    [log.notes],
  );

  if (!open) return null;

  const safeBase = (projectName ?? 'project').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 60) || 'project';

  const handleSave = (): void => {
    downloadExportDoc({
      projectName: projectName ?? 'Untitled project',
      reviewerName,
      version,
      entries: log.log,
    });
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        background: T.dark ? 'rgba(8,10,16,.62)' : 'rgba(28,32,52,.32)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(880px, 100%)',
          maxHeight: '88vh',
          background: T.surface,
          borderRadius: 16,
          border: `1px solid ${T.rule}`,
          boxShadow: T.dark
            ? '0 30px 80px rgba(0,0,0,.6)'
            : '0 30px 80px rgba(40,60,120,.18)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '18px 24px',
            borderBottom: `1px solid ${T.rule}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
            <span
              style={{
                fontFamily: T.mono,
                fontSize: 10,
                letterSpacing: '.22em',
                color: T.muted,
                textTransform: 'uppercase',
              }}
            >
              02 · Export
            </span>
            <span
              style={{
                fontFamily: T.serif,
                fontSize: 20,
                fontWeight: 500,
                letterSpacing: '-0.005em',
              }}
            >
              Compliance Report
            </span>
            <span
              style={{
                fontFamily: T.mono,
                fontSize: 11,
                color: T.muted,
                padding: '2px 6px',
                background: T.bg,
                border: `1px solid ${T.rule}`,
                borderRadius: 4,
              }}
            >
              {safeBase}_{version}.doc
            </span>
          </div>
          <button
            onClick={onClose}
            style={{
              border: 0,
              background: 'transparent',
              color: T.muted,
              cursor: 'pointer',
              fontSize: 18,
            }}
          >
            ×
          </button>
        </div>

        <div
          style={{
            flex: 1,
            overflow: 'auto',
            padding: 28,
            background: T.bg,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'flex-start',
          }}
        >
          <div
            style={{
              width: 620,
              flexShrink: 0,
              background: T.dark ? 'oklch(0.93 0.005 80)' : 'white',
              color: '#222',
              padding: '46px 56px',
              fontFamily: T.serif,
              lineHeight: 1.55,
              boxShadow: '0 12px 40px rgba(20,30,60,.10)',
            }}
          >
            <div
              style={{
                fontFamily: T.mono,
                fontSize: 9.5,
                letterSpacing: '.2em',
                color: '#888',
                textTransform: 'uppercase',
              }}
            >
              Compliance Report
            </div>
            <div
              style={{
                fontFamily: T.serif,
                fontSize: 26,
                fontWeight: 500,
                marginTop: 8,
                letterSpacing: '-0.015em',
              }}
            >
              {projectName ?? 'Untitled project'}
            </div>
            <div style={{ fontSize: 12, color: '#888', marginTop: 4, fontStyle: 'italic' }}>
              Reviewer: {reviewerName} · Version {version}
            </div>

            <hr style={{ margin: '22px 0', border: 0, borderTop: '1px solid #ddd' }} />

            <div
              style={{
                fontFamily: T.mono,
                fontSize: 9.5,
                letterSpacing: '.18em',
                color: '#888',
                textTransform: 'uppercase',
              }}
            >
              Summary
            </div>
            <p style={{ marginTop: 8, fontSize: 13.5 }}>
              <strong style={{ color: DECISION_BAND.approve.stroke }}>{log.counts.approve} approved</strong>,{' '}
              <strong style={{ color: DECISION_BAND.reject.stroke }}>{log.counts.reject} rejected</strong>,{' '}
              <strong style={{ color: DECISION_BAND.hold.stroke }}>{log.counts.hold} on hold</strong>,{' '}
              {log.counts.pending} pending, {log.counts.notes} note
              {log.counts.notes === 1 ? '' : 's'}.
            </p>

            {sortedCitations.length === 0 && sortedNotes.length === 0 ? (
              <div
                style={{
                  marginTop: 24,
                  padding: '20px 0',
                  fontStyle: 'italic',
                  color: '#888',
                  textAlign: 'center',
                }}
              >
                No review actions recorded yet. Start by selecting text in a document.
              </div>
            ) : (
              <>
                {sortedCitations.length > 0 && (
                  <div
                    style={{
                      fontFamily: T.mono,
                      fontSize: 9.5,
                      letterSpacing: '.18em',
                      color: '#888',
                      textTransform: 'uppercase',
                      marginTop: 24,
                    }}
                  >
                    Findings ({sortedCitations.length})
                  </div>
                )}
                {sortedCitations.map((c, i) => {
                  const tone = (c.decision && DECISION_BAND[c.decision]) || {
                    stroke: '#888',
                    label: 'Pending',
                  };
                  const decisionKey = c.decision ?? 'pending';
                  const refs = c.refs ?? [];
                  return (
                    <div
                      key={c.id}
                      style={{
                        marginTop: i === 0 ? 18 : 0,
                        marginBottom: 14,
                        padding: '12px 14px',
                        borderLeft: `4px solid ${tone.stroke}`,
                        border: `1px solid ${tone.stroke}`,
                        borderLeftWidth: 4,
                        background: DECISION_FILL[decisionKey],
                        borderRadius: 4,
                      }}
                    >
                      <div
                        style={{
                          fontFamily: T.mono,
                          fontSize: 10,
                          color: tone.stroke,
                          letterSpacing: '.08em',
                          textTransform: 'uppercase',
                        }}
                      >
                        {i + 1}. {tone.label} · {c.fileName?.split('/').pop() ?? c.fileName}
                        {c.page ? ` · p.${c.page}` : ''} · {formatRelativeTime(c.createdAt)}
                      </div>
                      <div
                        style={{
                          marginTop: 8,
                          fontFamily: T.mono,
                          fontSize: 9,
                          letterSpacing: '.12em',
                          color: '#888',
                          textTransform: 'uppercase',
                        }}
                      >
                        Source text (highlighted)
                      </div>
                      <p style={{ marginTop: 4, fontSize: 13.5, color: '#1f1f1f' }}>
                        <span
                          style={{
                            backgroundColor: DECISION_FILL[c.decision ?? 'pending'],
                            padding: '1px 4px',
                            borderRadius: 2,
                          }}
                        >
                          {c.sourceText}
                        </span>
                      </p>
                      {refs.length > 0 && (
                        <div
                          style={{
                            marginTop: 8,
                            paddingLeft: 12,
                            borderLeft: '2px dotted #aaa',
                          }}
                        >
                          <div
                            style={{
                              fontFamily: T.mono,
                              fontSize: 9,
                              letterSpacing: '.12em',
                              color: '#888',
                              textTransform: 'uppercase',
                              marginBottom: 4,
                            }}
                          >
                            Cited from
                          </div>
                          {refs.map((r, j) => (
                            <div key={j} style={{ marginTop: 6 }}>
                              <div
                                style={{
                                  fontFamily: T.mono,
                                  fontSize: 10,
                                  color: '#666',
                                  fontWeight: 600,
                                  letterSpacing: '.04em',
                                }}
                              >
                                {r.fromName}
                                {r.page ? ` · p.${r.page}` : ''}
                              </div>
                              <div
                                style={{
                                  fontStyle: 'italic',
                                  fontSize: 12.5,
                                  color: '#222',
                                  marginTop: 2,
                                }}
                              >
                                &quot;{r.text}&quot;
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {sortedNotes.length > 0 && (
                  <div
                    style={{
                      fontFamily: T.mono,
                      fontSize: 9.5,
                      letterSpacing: '.18em',
                      color: '#888',
                      textTransform: 'uppercase',
                      marginTop: 32,
                    }}
                  >
                    Notes ({sortedNotes.length})
                  </div>
                )}
                {sortedNotes.map((n, i) => (
                  <div
                    key={n.id}
                    style={{
                      marginTop: 14,
                      padding: '10px 14px',
                      border: '1px solid #e6c869',
                      background: '#fffbe6',
                      borderRadius: 4,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: T.mono,
                        fontSize: 10,
                        color: '#a07b00',
                        letterSpacing: '.1em',
                        textTransform: 'uppercase',
                      }}
                    >
                      Note {i + 1}
                      {n.fileName ? ` · ${n.fileName.split('/').pop()}` : ''} ·{' '}
                      {formatRelativeTime(n.createdAt)}
                    </div>
                    <div style={{ marginTop: 6, fontSize: 13.5, whiteSpace: 'pre-wrap' }}>
                      {n.text}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${T.rule}`, background: T.sunk }}>
          <div
            style={{
              padding: '14px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <span
              style={{
                fontFamily: T.mono,
                fontSize: 10.5,
                color: T.muted,
                letterSpacing: '.04em',
              }}
            >
              Saving{' '}
              <span style={{ color: T.ink, fontWeight: 500 }}>
                {safeBase}_{version}.doc
              </span>{' '}
              to your downloads
            </span>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={onClose}
                style={{
                  border: `1px solid ${T.rule}`,
                  background: 'transparent',
                  color: T.ink,
                  padding: '9px 16px',
                  borderRadius: 999,
                  fontSize: 12,
                  cursor: 'pointer',
                  fontFamily: T.sans,
                  letterSpacing: '.04em',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                style={{
                  border: 0,
                  background: T.ink,
                  color: T.bg,
                  padding: '10px 20px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  fontFamily: T.sans,
                  letterSpacing: '.04em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                Save .doc <span>↗</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
