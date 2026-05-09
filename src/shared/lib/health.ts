/**
 * Health probe. Pings backend on app mount and surfaces connection status.
 * Probes `/health` (proxied to backend root by vite in dev).
 */

import { ApiError } from './api';
import { createLogger } from './logger';

const log = createLogger('backend', '#1f8a5b');

const HEALTH_PATH = '/health';

export type HealthStatus =
  | { state: 'ok'; latencyMs: number; data: unknown }
  | { state: 'error'; reason: string; status?: number };

export async function pingBackend(signal?: AbortSignal): Promise<HealthStatus> {
  const t0 = performance.now();
  try {
    const res = await fetch(HEALTH_PATH, { signal });
    if (!res.ok) {
      return {
        state: 'error',
        reason: `${res.status} ${res.statusText}`.trim(),
        status: res.status,
      };
    }
    const ct = res.headers.get('content-type') ?? '';
    const data: unknown = ct.includes('application/json')
      ? await res.json().catch(() => null)
      : await res.text().catch(() => null);
    return { state: 'ok', latencyMs: Math.round(performance.now() - t0), data };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'unknown';
    const status = err instanceof ApiError ? err.status : undefined;
    return { state: 'error', reason, ...(status !== undefined ? { status } : {}) };
  }
}

export function logHealth(status: HealthStatus): void {
  if (status.state === 'ok') {
    log.info(`connected (${status.latencyMs}ms)`, status.data);
  } else {
    log.warn(`unreachable`, status);
  }
}
