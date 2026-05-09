/**
 * Relative-time formatter. Uses Intl.RelativeTimeFormat where available;
 * falls back to a hand-rolled bucketing for older runtimes / SSR safety.
 * Input: ISO 8601 string OR epoch ms. Output: "2 hours ago", "Yesterday",
 * "3 days ago", "Last week", "Last month", "Just now".
 */

const HAS_INTL_RTF =
  typeof Intl !== 'undefined' && typeof (Intl as unknown as { RelativeTimeFormat?: unknown }).RelativeTimeFormat === 'function';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

export function parseDate(input: string | number | Date): number {
  if (input instanceof Date) return input.getTime();
  if (typeof input === 'number') return input;
  const t = Date.parse(input);
  return Number.isNaN(t) ? Date.now() : t;
}

export function formatRelativeTime(input: string | number | Date, now: number = Date.now()): string {
  const t = parseDate(input);
  const diff = now - t;
  const abs = Math.abs(diff);
  const past = diff >= 0;

  if (abs < 30 * SECOND) return 'Just now';

  if (HAS_INTL_RTF) {
    const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
    if (abs < HOUR) return rtf.format(past ? -Math.round(abs / MINUTE) : Math.round(abs / MINUTE), 'minute');
    if (abs < DAY) return rtf.format(past ? -Math.round(abs / HOUR) : Math.round(abs / HOUR), 'hour');
    if (abs < WEEK) return rtf.format(past ? -Math.round(abs / DAY) : Math.round(abs / DAY), 'day');
    if (abs < MONTH) return rtf.format(past ? -Math.round(abs / WEEK) : Math.round(abs / WEEK), 'week');
    if (abs < YEAR) return rtf.format(past ? -Math.round(abs / MONTH) : Math.round(abs / MONTH), 'month');
    return rtf.format(past ? -Math.round(abs / YEAR) : Math.round(abs / YEAR), 'year');
  }

  if (abs < HOUR) return `${Math.round(abs / MINUTE)}m ago`;
  if (abs < DAY) return `${Math.round(abs / HOUR)}h ago`;
  if (abs < WEEK) return `${Math.round(abs / DAY)}d ago`;
  if (abs < MONTH) return `${Math.round(abs / WEEK)}w ago`;
  if (abs < YEAR) return `${Math.round(abs / MONTH)}mo ago`;
  return `${Math.round(abs / YEAR)}y ago`;
}
