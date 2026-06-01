/**
 * Client-side export — Option α.
 * Builds Word-compatible HTML and triggers a `.doc` download. Word opens this
 * directly. Swap to `await api<Blob>('/projects/:id/export', { method:'POST' })`
 * when backend export endpoint is wired in.
 */

import type { CitationEntry, NoteEntry, ReviewEntry } from '../types';

/** Word-safe palette per decision. `.doc` rendering does NOT support oklch()
 *  or modern color functions, so we keep hex/named values here even though
 *  the in-app DECISION_BAND uses oklch for the canvas. */
const DECISION_EXPORT = {
  approve: { stroke: '#2f9b4d', fill: '#d6f0dc', label: 'Approved' },
  reject:  { stroke: '#c0392b', fill: '#fadbd8', label: 'Rejected' },
  hold:    { stroke: '#b88600', fill: '#fff3bf', label: 'On hold' },
  pending: { stroke: '#888888', fill: '#eeeeee', label: 'Pending' },
} as const;

interface ExportInput {
  projectName: string;
  reviewerName: string;
  version: string;
  entries: ReadonlyArray<ReviewEntry>;
}

function escape(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Strip directory prefix so the export shows just the filename, matching
 *  the tracker / drawer treatment. Falls back to the original string if no
 *  separator is present. */
function basename(p: string | undefined | null): string {
  if (!p) return '';
  const parts = String(p).split('/');
  return parts[parts.length - 1] ?? p;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
}

function citationBlock(c: CitationEntry, idx: number): string {
  const tone = (c.decision && DECISION_EXPORT[c.decision]) || DECISION_EXPORT.pending;
  const refs = (c.refs ?? [])
    .map(
      (r) => `
        <div style="margin-top:8px; padding:8px 12px; border-left:2px solid ${tone.stroke}; background:#fafafa;">
          <div style="font-family:'Consolas',monospace; font-size:10px; color:#666; letter-spacing:.06em; text-transform:uppercase;">
            Cited from · ${escape(r.fromName)}${r.page ? ` · p.${r.page}` : ''}
          </div>
          <div style="margin-top:4px; font-style:italic; font-size:13px; color:#222;">&ldquo;${escape(r.text)}&rdquo;</div>
        </div>`,
    )
    .join('');
  return `
    <div style="margin-top:18px; margin-bottom:14px; padding:12px 14px; border:1px solid ${tone.stroke}; border-left:4px solid ${tone.stroke}; background:${tone.fill}; border-radius:4px;">
      <div style="font-family:'Consolas',monospace; font-size:10px; color:${tone.stroke}; letter-spacing:.1em; text-transform:uppercase; font-weight:bold;">
        ${idx}. ${escape(tone.label)} &middot; ${escape(basename(c.fileName))}${c.page ? ` &middot; p.${c.page}` : ''} &middot; ${fmtDate(c.createdAt)}
      </div>
      <div style="margin-top:8px; font-family:'Consolas',monospace; font-size:9.5px; color:#888; letter-spacing:.12em; text-transform:uppercase;">
        Source text (highlighted)
      </div>
      <div style="margin-top:4px; font-size:13.5px; color:#1f1f1f; line-height:1.55;">
        <span style="background-color:${tone.fill}; padding:1px 4px; border-radius:2px;">${escape(c.sourceText)}</span>
      </div>
      ${refs}
    </div>`;
}

function noteBlock(n: NoteEntry, idx: number): string {
  return `
    <div style="margin-top:14px; padding:10px 14px; border:1px solid #e6c869; background:#fffbe6; border-radius:4px;">
      <div style="font-family:'Consolas',monospace; font-size:10px; color:#a07b00; letter-spacing:.1em; text-transform:uppercase;">
        Note ${idx}${n.fileName ? ` · ${escape(basename(n.fileName))}` : ''} · ${fmtDate(n.createdAt)}
      </div>
      <div style="margin-top:6px; font-size:13.5px; color:#3a2a00; white-space:pre-wrap;">${escape(n.text)}</div>
    </div>`;
}

function summary(entries: ReadonlyArray<ReviewEntry>): string {
  let approve = 0;
  let reject = 0;
  let hold = 0;
  let pending = 0;
  let notes = 0;
  for (const e of entries) {
    if (e.kind === 'note') notes += 1;
    else if (e.decision === 'approve') approve += 1;
    else if (e.decision === 'reject') reject += 1;
    else if (e.decision === 'hold') hold += 1;
    else pending += 1;
  }
  return `
    <div style="margin-top:8px; font-size:13px; color:#444;">
      <strong style="color:${DECISION_EXPORT.approve.stroke}">${approve} approved</strong>,
      <strong style="color:${DECISION_EXPORT.reject.stroke}">${reject} rejected</strong>,
      <strong style="color:${DECISION_EXPORT.hold.stroke}">${hold} on hold</strong>,
      ${pending} pending,
      ${notes} note${notes === 1 ? '' : 's'}.
    </div>`;
}

export function buildExportHtml(input: ExportInput): string {
  const citations = input.entries.filter((e): e is CitationEntry => e.kind === 'citation');
  const notes = input.entries.filter((e): e is NoteEntry => e.kind === 'note');

  const sortedCitations = [...citations].sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0,
  );
  const sortedNotes = [...notes].sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0,
  );

  const head = `<head>
<meta charset="utf-8" />
<meta name="ProgId" content="Word.Document" />
<title>${escape(input.projectName)} — Compliance Report</title>
</head>`;

  const body = `<body style="font-family: 'Lora', Georgia, serif; color:#1f1f1f; line-height:1.55; padding:48px 56px;">
  <div style="font-family:'Consolas',monospace; font-size:10px; letter-spacing:.2em; color:#888; text-transform:uppercase;">
    Compliance Report
  </div>
  <h1 style="font-family:'Lora',serif; font-size:26px; font-weight:600; margin:8px 0 4px; letter-spacing:-0.015em;">
    ${escape(input.projectName)}
  </h1>
  <div style="font-size:12px; color:#888; font-style:italic;">
    Reviewer: ${escape(input.reviewerName)} · Version ${escape(input.version)} · Generated ${fmtDate(new Date().toISOString())}
  </div>

  <hr style="margin:22px 0; border:0; border-top:1px solid #ddd;" />

  <div style="font-family:'Consolas',monospace; font-size:10px; letter-spacing:.18em; color:#888; text-transform:uppercase;">
    Summary
  </div>
  ${summary(input.entries)}

  ${
    sortedCitations.length > 0
      ? `<div style="margin-top:24px; font-family:'Consolas',monospace; font-size:10px; letter-spacing:.18em; color:#888; text-transform:uppercase;">
          Findings (${sortedCitations.length})
        </div>
        ${sortedCitations.map((c, i) => citationBlock(c, i + 1)).join('')}`
      : '<div style="margin-top:24px; font-style:italic; color:#888;">No findings recorded.</div>'
  }

  ${
    sortedNotes.length > 0
      ? `<div style="margin-top:32px; font-family:'Consolas',monospace; font-size:10px; letter-spacing:.18em; color:#888; text-transform:uppercase;">
          Notes (${sortedNotes.length})
        </div>
        ${sortedNotes.map((n, i) => noteBlock(n, i + 1)).join('')}`
      : ''
  }
</body>`;

  return `<!doctype html>\n<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">\n${head}${body}</html>`;
}

export function downloadExportDoc(input: ExportInput): void {
  const html = buildExportHtml(input);
  const blob = new Blob(['﻿', html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = input.projectName.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 60) || 'project';
  a.href = url;
  a.download = `${safeName}_${input.version}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
