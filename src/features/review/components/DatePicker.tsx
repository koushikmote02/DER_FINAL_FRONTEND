/**
 * DatePicker — a themed, low-friction date picker that replaces the native
 * `<input type="date">`.
 *
 * The core problem this solves: reviewers routinely enter *historical*
 * certification-basis dates (e.g. an aircraft certified in 1982, an AD from
 * 2013). A native date input forces the user to click back through the
 * calendar one month at a time — dozens of clicks to reach a year decades ago.
 * Here the popover header carries a Month `<select>` and a Year `<select>`, so
 * jumping to any month of any year is a *single* action.
 *
 * Two ways to set a date:
 *   1. Type `YYYY-MM-DD` directly into the trigger input (committed only when
 *      it parses to a real, in-range date).
 *   2. Open the popover calendar and click a day.
 *
 * Implementation notes:
 *   - The popover is rendered through `createPortal` into `document.body` with
 *     `position: 'fixed'` so the drawer's `overflow: hidden`/`auto` can't clip
 *     it. Its location is computed from the trigger's `getBoundingClientRect()`
 *     when it opens.
 *   - All date math uses the built-in `Date`, but ISO strings are assembled by
 *     hand (`${y}-${mm}-${dd}`) rather than via `toISOString()`, which converts
 *     to UTC and can shift the calendar day across a timezone boundary. `value`
 *     is parsed the same way (split on '-'), so the picker is timezone-stable.
 *   - Dismiss mirrors the pattern used in Marginalia.tsx: a capture-phase
 *     `mousedown` listener plus a `keydown` Escape listener, both checking refs
 *     via `.contains`, installed only while open and torn down on close/unmount.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ThemeTokens } from '@shared/index';

export interface DatePickerProps {
  value: string; // ISO 'YYYY-MM-DD' or '' (empty = unset)
  onChange: (v: string) => void; // called with ISO 'YYYY-MM-DD', or '' when cleared
  T: ThemeTokens; // theme tokens
  max?: string; // optional ISO max date; days after it are disabled
  min?: string; // optional ISO min date; days before it are disabled
  ariaLabel?: string;
  placeholder?: string; // default 'YYYY-MM-DD'
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

// Weekday header letters, Sunday-first. Duplicate 'S'/'T' are expected.
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

const EARLIEST_YEAR = 1950;

/** Parsed Y/M/D triple. Month is 0-based (0 = January) to match `Date`. */
interface YMD {
  y: number;
  m: number; // 0-based
  d: number;
}

/**
 * Parse a strict ISO `YYYY-MM-DD` into a {y,m,d} triple, or `null` if the text
 * isn't a syntactically- and calendrically-valid real date. Done manually
 * (no `new Date(str)`) to avoid timezone interpretation and to reject things
 * `Date` would silently roll over (e.g. 2021-02-30 → March 2).
 */
function parseISO(s: string): YMD | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [ys, ms, ds] = s.split('-');
  const y = Number(ys);
  const m = Number(ms) - 1; // to 0-based
  const d = Number(ds);
  if (m < 0 || m > 11) return null;
  if (d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

/** Assemble an ISO `YYYY-MM-DD` from a 0-based month, timezone-stable. */
function toISO(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Number of days in a given 0-based month of a year. Day 0 of next month. */
function daysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

/** Weekday index (0 = Sun … 6 = Sat) of the 1st of a 0-based month. */
function firstWeekday(y: number, m: number): number {
  return new Date(y, m, 1).getDay();
}

/**
 * Compare an ISO date string against an optional ISO bound. Because ISO
 * `YYYY-MM-DD` sorts lexicographically the same as chronologically, plain
 * string comparison is correct and avoids constructing `Date`s.
 */
function isBeforeMin(iso: string, min?: string): boolean {
  return !!min && iso < min;
}
function isAfterMax(iso: string, max?: string): boolean {
  return !!max && iso > max;
}

/** One selectable entry in a {@link MiniSelect}. */
interface MiniOption {
  value: number;
  label: string;
}

/**
 * A compact, contained, themed dropdown used in place of a native `<select>`.
 *
 * Native `<select>` option lists are drawn by the OS as a full-height overlay;
 * with ~77 years (1950…2026) the list sprawls down the whole screen. MiniSelect
 * instead renders its option list as an absolutely-positioned panel anchored
 * under the trigger, *capped* at `maxHeight: 220` with internal scroll, so it
 * can never exceed ~220px tall regardless of option count.
 *
 * It manages its own open state, outside-click / Escape dismissal (capture-phase
 * `mousedown`, mirroring DatePicker's own pattern), and auto-scrolls the
 * currently-selected option into view on open so a long Year list opens
 * centered on the current year rather than at the earliest year.
 */
function MiniSelect(props: {
  value: number;
  options: MiniOption[];
  onChange: (v: number) => void;
  T: ThemeTokens;
  ariaLabel: string;
  /** Month grows to fill remaining width (`grow`); Year uses a fixed `widthPx`. */
  grow?: boolean;
  widthPx?: number;
}): JSX.Element {
  const { value, options, onChange, T, ariaLabel, grow, widthPx } = props;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selectedRef = useRef<HTMLButtonElement | null>(null);

  const current = options.find((o) => o.value === value);
  const currentLabel = current ? current.label : '';

  // Hover tint for non-selected options (theme-aware, matches the app palette).
  const hoverBg = T.dark ? 'oklch(0.26 0.005 250)' : 'oklch(0.94 0.005 250)';

  // Outside-click (capture-phase mousedown) + Escape dismissal, only while open.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node | null;
      if (!t) return;
      if (rootRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    return (): void => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // When the panel opens, center the selected option in the scroll viewport so
  // a long list (years) doesn't open pinned to the top.
  useEffect(() => {
    if (open) selectedRef.current?.scrollIntoView({ block: 'center' });
  }, [open]);

  const triggerStyle: React.CSSProperties = {
    border: `1px solid ${T.rule}`,
    borderRadius: 6,
    background: T.bg,
    color: T.ink,
    fontFamily: T.mono,
    fontSize: 11,
    outline: 'none',
    padding: '4px 6px',
    cursor: 'pointer',
    width: '100%',
    display: 'inline-flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    boxSizing: 'border-box',
  };

  return (
    <div
      ref={rootRef}
      style={{
        position: 'relative',
        ...(grow ? { flex: 1, minWidth: 0 } : { width: widthPx ?? 72 }),
      }}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        style={triggerStyle}
      >
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {currentLabel}
        </span>
        <span style={{ color: T.faint, marginLeft: 4 }} aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            minWidth: '100%',
            maxHeight: 220,
            overflowY: 'auto',
            background: T.surface,
            border: `1px solid ${T.rule}`,
            borderRadius: 6,
            boxShadow: T.dark
              ? '0 8px 28px rgba(0,0,0,0.55)'
              : '0 8px 28px rgba(0,0,0,0.18)',
            zIndex: 10000,
            padding: 4,
            boxSizing: 'border-box',
          }}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                ref={isSelected ? selectedRef : undefined}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) e.currentTarget.style.background = hoverBg;
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) e.currentTarget.style.background = 'transparent';
                }}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '5px 8px',
                  borderRadius: 4,
                  fontFamily: T.mono,
                  fontSize: 11,
                  border: 0,
                  cursor: 'pointer',
                  background: isSelected ? T.accent : 'transparent',
                  color: isSelected ? '#fff' : T.ink,
                  boxSizing: 'border-box',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DatePicker(props: DatePickerProps): JSX.Element {
  const { value, onChange, T, max, min, ariaLabel, placeholder = 'YYYY-MM-DD' } = props;

  // `draft` is the text shown in the trigger input. It can diverge from
  // `value` while the user is mid-type; it's reconciled to `value` on blur
  // (if invalid) and whenever `value` changes from outside.
  const [draft, setDraft] = useState<string>(value);
  const [open, setOpen] = useState(false);

  // Position of the popover, computed from the trigger rect when it opens.
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 280,
  });

  // The month currently displayed by the grid (0-based). Seeded from `value`
  // (or today when unset) each time the popover opens.
  const parsedValue = parseISO(value);
  const [viewYear, setViewYear] = useState<number>(parsedValue?.y ?? new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(parsedValue?.m ?? new Date().getMonth());

  const triggerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  // Keep the visible draft in sync if the controlled `value` changes from the
  // outside (parent reset, programmatic set, etc.).
  useEffect(() => {
    setDraft(value);
  }, [value]);

  // Dismiss: outside mousedown (capture phase) + Escape. Mirrors the pattern in
  // Marginalia.tsx. Installed only while open; torn down on close/unmount.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node | null;
      if (!t) return;
      if (triggerRef.current?.contains(t)) return;
      if (popoverRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    return (): void => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Open the calendar: compute popover position from the trigger rect and seed
  // the visible month from the current value (falling back to today).
  function openCalendar(): void {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const width = Math.max(rect.width, 248);
      // Clamp horizontally so the popover never spills off the right edge.
      const left = Math.min(rect.left, window.innerWidth - width - 8);
      setPos({ top: rect.bottom + 6, left: Math.max(8, left), width });
    }
    const seed = parseISO(value);
    if (seed) {
      setViewYear(seed.y);
      setViewMonth(seed.m);
    } else {
      const now = new Date();
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
    }
    setOpen(true);
  }

  function toggleCalendar(): void {
    if (open) setOpen(false);
    else openCalendar();
  }

  // Commit typed text only if it's a valid, in-range real date.
  function handleInputChange(next: string): void {
    setDraft(next);
    const parsed = parseISO(next);
    if (!parsed) return; // invalid / partial → do not call onChange
    const iso = toISO(parsed.y, parsed.m, parsed.d);
    if (isBeforeMin(iso, min) || isAfterMax(iso, max)) return; // out of range → ignore
    onChange(iso);
  }

  // On blur: empty draft clears the value; a non-empty but invalid draft is
  // reverted back to the controlled `value` so the field never shows garbage.
  function handleBlur(): void {
    const trimmed = draft.trim();
    if (trimmed === '') {
      if (value !== '') onChange('');
      setDraft('');
      return;
    }
    const parsed = parseISO(trimmed);
    const iso = parsed ? toISO(parsed.y, parsed.m, parsed.d) : null;
    if (!iso || isBeforeMin(iso, min) || isAfterMax(iso, max)) {
      setDraft(value); // revert to last good value
    }
  }

  // Pick a day from the grid → commit and close.
  function pickDay(d: number): void {
    const iso = toISO(viewYear, viewMonth, d);
    if (isBeforeMin(iso, min) || isAfterMax(iso, max)) return;
    onChange(iso);
    setDraft(iso);
    setOpen(false);
  }

  // Step one month back/forward, rolling the year at the boundaries.
  function stepMonth(delta: number): void {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setViewMonth(m);
    setViewYear(y);
  }

  // ---- Derived view data for the grid ----
  const todayIso = (() => {
    const n = new Date();
    return toISO(n.getFullYear(), n.getMonth(), n.getDate());
  })();
  const selectedIso = parsedValue
    ? toISO(parsedValue.y, parsedValue.m, parsedValue.d)
    : null;
  const leadingBlanks = firstWeekday(viewYear, viewMonth);
  const totalDays = daysInMonth(viewYear, viewMonth);

  // Year range: EARLIEST_YEAR .. (current year + 1), descending so recent and
  // historical years are both quick to reach; current year is always present.
  const maxYear = new Date().getFullYear() + 1;
  const years: number[] = [];
  for (let y = maxYear; y >= EARLIEST_YEAR; y--) years.push(y);

  // ---- Inline style atoms (compact, mono-label app aesthetic) ----
  const ctrlBase: React.CSSProperties = {
    border: `1px solid ${T.rule}`,
    borderRadius: 6,
    background: T.bg,
    color: T.ink,
    fontFamily: T.mono,
    fontSize: 11,
    outline: 'none',
  };

  const navBtn: React.CSSProperties = {
    ...ctrlBase,
    width: 24,
    height: 24,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    padding: 0,
    lineHeight: 1,
    color: T.muted,
  };

  return (
    <div ref={triggerRef} style={{ display: 'inline-flex', position: 'relative' }}>
      {/* Trigger row: free-type input + calendar toggle */}
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <input
          type="text"
          inputMode="numeric"
          value={draft}
          placeholder={placeholder}
          aria-label={ariaLabel ?? 'Date'}
          onChange={(e) => handleInputChange(e.target.value)}
          onBlur={handleBlur}
          onFocus={(e) => e.currentTarget.select()}
          style={{
            ...ctrlBase,
            width: 108,
            padding: '5px 8px',
            letterSpacing: 0.3,
          }}
        />
        <button
          type="button"
          aria-label="Open calendar"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={toggleCalendar}
          style={{
            ...ctrlBase,
            width: 28,
            height: 28,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0,
            color: open ? T.accent : T.muted,
            borderColor: open ? T.accent : T.rule,
          }}
        >
          {/* Simple calendar glyph (inherits currentColor). */}
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect
              x="1.5"
              y="2.5"
              width="13"
              height="12"
              rx="1.5"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <line x1="1.5" y1="6" x2="14.5" y2="6" stroke="currentColor" strokeWidth="1.2" />
            <line x1="5" y1="1" x2="5" y2="3.5" stroke="currentColor" strokeWidth="1.2" />
            <line x1="11" y1="1" x2="11" y2="3.5" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </button>
      </div>

      {/* Popover calendar — portalled to body, fixed-positioned below trigger */}
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel ? `${ariaLabel} calendar` : 'Date calendar'}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: pos.width,
              zIndex: 9999,
              background: T.surface,
              border: `1px solid ${T.rule}`,
              borderRadius: 8,
              boxShadow: T.dark
                ? '0 8px 28px rgba(0,0,0,0.55)'
                : '0 8px 28px rgba(0,0,0,0.18)',
              padding: 10,
              boxSizing: 'border-box',
              color: T.ink,
              fontFamily: T.sans,
            }}
          >
            {/* Fast-navigation header: ‹ Month-select Year-select › */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                marginBottom: 8,
              }}
            >
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => stepMonth(-1)}
                style={navBtn}
              >
                ‹
              </button>
              <MiniSelect
                ariaLabel="Month"
                value={viewMonth}
                grow
                options={MONTHS.map((name, i) => ({ value: i, label: name }))}
                onChange={setViewMonth}
                T={T}
              />
              <MiniSelect
                ariaLabel="Year"
                value={viewYear}
                widthPx={78}
                options={years.map((y) => ({ value: y, label: String(y) }))}
                onChange={setViewYear}
                T={T}
              />
              <button
                type="button"
                aria-label="Next month"
                onClick={() => stepMonth(1)}
                style={navBtn}
              >
                ›
              </button>
            </div>

            {/* Weekday header row */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                gap: 2,
                marginBottom: 4,
              }}
            >
              {WEEKDAYS.map((w, i) => (
                <div
                  key={i}
                  style={{
                    textAlign: 'center',
                    fontFamily: T.mono,
                    fontSize: 10,
                    color: T.faint,
                    padding: '2px 0',
                    userSelect: 'none',
                  }}
                >
                  {w}
                </div>
              ))}
            </div>

            {/* Day grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                gap: 2,
              }}
            >
              {/* Leading blanks so the 1st lands on its real weekday */}
              {Array.from({ length: leadingBlanks }).map((_, i) => (
                <div key={`blank-${i}`} />
              ))}
              {Array.from({ length: totalDays }).map((_, i) => {
                const day = i + 1;
                const iso = toISO(viewYear, viewMonth, day);
                const disabled = isBeforeMin(iso, min) || isAfterMax(iso, max);
                const isSelected = selectedIso === iso;
                const isToday = todayIso === iso;
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={disabled}
                    aria-label={iso}
                    aria-current={isToday ? 'date' : undefined}
                    aria-pressed={isSelected}
                    onClick={() => pickDay(day)}
                    style={{
                      height: 28,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: T.mono,
                      fontSize: 11,
                      borderRadius: 6,
                      cursor: disabled ? 'default' : 'pointer',
                      border: isToday
                        ? `1px solid ${T.accent}`
                        : '1px solid transparent',
                      background: isSelected ? T.accent : 'transparent',
                      color: isSelected
                        ? '#fff'
                        : disabled
                          ? T.faint
                          : T.ink,
                      opacity: disabled ? 0.4 : 1,
                      padding: 0,
                      transition: 'background 80ms',
                    }}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
