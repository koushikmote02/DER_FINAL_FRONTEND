import { useEffect, useState } from 'react';

import { BASE_URL } from '@shared/lib/api';
import { logHealth, pingBackend, type HealthStatus } from '@shared/lib/health';

/**
 * Tiny dev pill — bottom-left corner. Shows backend reachability so you can
 * tell at a glance whether requests will succeed. Green = ok, red = unreachable,
 * gray = checking. Polls every 30s.
 */
export function BackendStatus(): JSX.Element | null {
  const [status, setStatus] = useState<HealthStatus | { state: 'checking' }>({
    state: 'checking',
  });

  useEffect(() => {
    const ctrl = new AbortController();
    let cancelled = false;
    const run = async (): Promise<void> => {
      const s = await pingBackend(ctrl.signal);
      if (cancelled) return;
      logHealth(s);
      setStatus(s);
    };
    run();
    const interval = window.setInterval(run, 30_000);
    return () => {
      cancelled = true;
      ctrl.abort();
      window.clearInterval(interval);
    };
  }, []);

  const palette =
    status.state === 'ok'
      ? { bg: 'oklch(0.94 0.05 145)', dot: 'oklch(0.55 0.16 145)', label: 'connected' }
      : status.state === 'error'
        ? { bg: 'oklch(0.94 0.05 25)', dot: 'oklch(0.55 0.18 25)', label: 'offline' }
        : { bg: 'oklch(0.94 0.005 250)', dot: 'oklch(0.65 0.005 250)', label: 'checking' };

  const detail =
    status.state === 'ok'
      ? `${status.latencyMs}ms`
      : status.state === 'error'
        ? String(status.status ?? 'net')
        : '…';

  return (
    <div
      title={`${BASE_URL || '(no VITE_API_URL)'} — ${palette.label}`}
      style={{
        position: 'fixed',
        left: 12,
        bottom: 12,
        zIndex: 2147483647,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 10px 4px 8px',
        borderRadius: 999,
        background: palette.bg,
        border: '1px solid rgba(0,0,0,.08)',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 10,
        letterSpacing: '.06em',
        textTransform: 'uppercase',
        color: 'oklch(0.30 0.01 250)',
        userSelect: 'none',
        pointerEvents: 'auto',
        boxShadow: '0 4px 12px rgba(0,0,0,.06)',
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: palette.dot,
        }}
      />
      <span>api · {detail}</span>
    </div>
  );
}
