import type { Decision } from '../types';
import { DECISION_BAND, REVIEW_STATUS } from '../constants';

interface Props {
  decision: Decision | null;
  size?: 'sm' | 'md';
}

/**
 * Small color pill for decision state. `null` → "Pending".
 */
export function StatusPill({ decision, size = 'sm' }: Props): JSX.Element {
  const tokens = decision
    ? DECISION_BAND[decision]
    : { band: 'oklch(0.94 0.005 250)', stroke: 'oklch(0.55 0.005 250)', label: 'Pending' };
  const symbol = decision
    ? REVIEW_STATUS[decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'hold'].symbol
    : '·';
  const dim = size === 'sm' ? { fs: 10, py: 3, px: 8 } : { fs: 11.5, py: 5, px: 11 };
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: `${dim.py}px ${dim.px}px`,
        borderRadius: 999,
        background: tokens.band,
        color: tokens.stroke,
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: dim.fs,
        letterSpacing: '.06em',
        textTransform: 'uppercase',
        border: `1px solid ${tokens.stroke}`,
      }}
    >
      <span aria-hidden="true">{symbol}</span>
      {tokens.label}
    </span>
  );
}
