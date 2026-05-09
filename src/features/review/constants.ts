import type { Decision, ReviewStatus, ReviewStatusKey } from './types';

/**
 * UI palette. Maps the wire-level `decision` enum to display tokens.
 * Reject uses pink per product spec (was red).
 */
export const REVIEW_STATUS: Record<ReviewStatusKey, ReviewStatus> = {
  approved: {
    label: 'Approve',
    color: 'oklch(0.55 0.16 145)',
    soft: 'oklch(0.94 0.05 145)',
    symbol: '✓',
  },
  rejected: {
    label: 'Reject',
    color: 'oklch(0.62 0.15 22)',
    soft: 'oklch(0.94 0.06 22)',
    symbol: '✕',
  },
  hold: {
    label: 'Hold',
    color: 'oklch(0.65 0.14 75)',
    soft: 'oklch(0.94 0.05 75)',
    symbol: '◐',
  },
  note: {
    label: 'Note',
    color: 'oklch(0.55 0.16 255)',
    soft: 'oklch(0.94 0.04 255)',
    symbol: '✎',
  },
};

const DECISION_TO_STATUS_KEY: Record<Decision, ReviewStatusKey> = {
  approve: 'approved',
  reject: 'rejected',
  hold: 'hold',
};

export function statusForDecision(d: Decision | null | undefined): ReviewStatus | null {
  if (!d) return null;
  return REVIEW_STATUS[DECISION_TO_STATUS_KEY[d]];
}

/** Highlight band fill for a decision (pin + band on PDF). */
export const DECISION_BAND: Record<Decision, { band: string; stroke: string; label: string }> = {
  approve: { band: 'rgba(106, 196, 122, 0.30)', stroke: 'oklch(0.55 0.16 145)', label: 'Approved' },
  reject: { band: 'rgba(232, 130, 132, 0.32)', stroke: 'oklch(0.62 0.15 22)', label: 'Rejected' },
  hold: { band: 'rgba(255, 213, 79, 0.40)', stroke: 'oklch(0.65 0.14 75)', label: 'On hold' },
};
