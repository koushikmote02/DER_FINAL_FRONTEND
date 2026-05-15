import { createLogger } from './logger';

const log = createLogger('api', '#2a6fdb');

export const BASE_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined) || '/api';

const TOKEN_KEY = 'der.token';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(t: string | null): void {
  try {
    if (t === null) {
      localStorage.removeItem(TOKEN_KEY);
    } else {
      localStorage.setItem(TOKEN_KEY, t);
    }
  } catch {
    /* ignore storage errors (private mode, quota, etc.) */
  }
}

export class ApiError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export interface ApiInit extends Omit<RequestInit, 'body'> {
  json?: unknown;
  auth?: boolean;
  body?: BodyInit | null;
}

function buildUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith('/')) return `${BASE_URL}${path}`;
  return `${BASE_URL}/${path}`;
}

function mergeHeaders(base: HeadersInit | undefined, extra: Record<string, string>): Headers {
  const h = new Headers(base);
  for (const [k, v] of Object.entries(extra)) {
    h.set(k, v);
  }
  return h;
}

async function parseError(res: Response): Promise<ApiError> {
  let message = `${res.status} ${res.statusText}`.trim();
  try {
    const ct = res.headers.get('content-type') ?? '';
    if (ct.includes('application/json')) {
      const data: unknown = await res.json();
      if (data && typeof data === 'object') {
        const obj = data as Record<string, unknown>;
        const detail =
          (typeof obj.message === 'string' && obj.message) ||
          (typeof obj.error === 'string' && obj.error) ||
          (typeof obj.detail === 'string' && obj.detail) ||
          '';
        if (detail) message = detail;
      }
    } else {
      const text = await res.text();
      if (text) message = text;
    }
  } catch {
    /* swallow body parse errors and fall back to status text */
  }
  return new ApiError(res.status, message);
}

async function parseBody<T>(res: Response): Promise<T> {
  if (res.status === 204 || res.status === 205) {
    return undefined as T;
  }
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    return (await res.json()) as T;
  }
  if (ct.startsWith('text/') || ct.includes('xml') || ct.includes('javascript')) {
    return (await res.text()) as unknown as T;
  }
  return (await res.blob()) as unknown as T;
}

let reqCounter = 0;
const nextReqId = (): string => {
  reqCounter += 1;
  return reqCounter.toString(36).padStart(3, '0');
};

function bodyPreview(body: unknown, isMultipart: boolean): string {
  if (body == null) return '';
  if (isMultipart) return '<multipart>';
  try {
    const s = typeof body === 'string' ? body : JSON.stringify(body);
    return s.length > 160 ? `${s.slice(0, 160)}…` : s;
  } catch {
    return '<unserializable>';
  }
}

/**
 * In dev, React StrictMode double-mounts effects, which aborts the first
 * in-flight request on cleanup. Those aborts are intentional teardown —
 * not failures — so they shouldn't pollute the console with ✕ logs.
 *
 * Detects both shapes the runtime throws:
 *   - `DOMException` with `name === 'AbortError'`
 *   - `TypeError` whose message includes "signal is aborted" (some
 *     polyfills / Safari surface aborts as TypeError instead of DOMException)
 */
function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error) {
    if (err.name === 'AbortError') return true;
    if (err.message.includes('signal is aborted')) return true;
  }
  return false;
}

export async function api<T = unknown>(path: string, init: ApiInit = {}): Promise<T> {
  const { json, auth, headers, body, method, ...rest } = init;

  const extraHeaders: Record<string, string> = {};
  let finalBody: BodyInit | null | undefined = body;
  let finalMethod = method ?? 'GET';

  if (json !== undefined) {
    extraHeaders['content-type'] = 'application/json';
    finalBody = JSON.stringify(json);
    if (!method) finalMethod = 'POST';
  }

  if (auth !== false) {
    const token = getToken();
    if (token) {
      extraHeaders['authorization'] = `Bearer ${token}`;
    }
  }

  const reqId = nextReqId();
  const url = buildUrl(path);
  const t0 = performance.now();
  const debugBody = json !== undefined ? bodyPreview(json, false) : bodyPreview(finalBody, false);

  log.debug(`→ ${reqId} ${finalMethod} ${url}`, debugBody ? { body: debugBody } : '');

  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      method: finalMethod,
      headers: mergeHeaders(headers, extraHeaders),
      body: finalBody,
    });
  } catch (err) {
    const ms = Math.round(performance.now() - t0);
    // StrictMode-driven aborts on effect cleanup aren't failures. Rethrow
    // so callers' own abort guards still take the cancel path, but skip
    // the ✕ log to keep the dev console clean.
    if (isAbortError(err)) {
      log.debug(`⊘ ${reqId} ${finalMethod} ${url} aborted (${ms}ms)`);
      throw err;
    }
    const msg = err instanceof Error ? err.message : 'Network error';
    log.error(`✕ ${reqId} ${finalMethod} ${url} — ${msg} (${ms}ms)`);
    throw new ApiError(0, `Network: ${msg}`);
  }
  const ms = Math.round(performance.now() - t0);

  if (!res.ok) {
    const apiErr = await parseError(res);
    log.warn(`← ${reqId} ${res.status} ${finalMethod} ${url} (${ms}ms) — ${apiErr.message}`);
    throw apiErr;
  }

  log.info(`← ${reqId} ${res.status} ${finalMethod} ${url} (${ms}ms)`);
  return parseBody<T>(res);
}

export async function apiUpload<T = unknown>(path: string, formData: FormData): Promise<T> {
  const headers = new Headers();
  const token = getToken();
  if (token) {
    headers.set('authorization', `Bearer ${token}`);
  }
  // Browser sets the multipart boundary; do not set content-type manually.

  const reqId = nextReqId();
  const url = buildUrl(path);
  const t0 = performance.now();
  const fileCount = Array.from(formData.keys()).length;
  log.debug(`→ ${reqId} POST ${url} <multipart, ${fileCount} field${fileCount === 1 ? '' : 's'}>`);

  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers, body: formData });
  } catch (err) {
    const ms = Math.round(performance.now() - t0);
    if (isAbortError(err)) {
      log.debug(`⊘ ${reqId} POST ${url} aborted (${ms}ms)`);
      throw err;
    }
    const msg = err instanceof Error ? err.message : 'Network error';
    log.error(`✕ ${reqId} POST ${url} — ${msg} (${ms}ms)`);
    throw new ApiError(0, `Network: ${msg}`);
  }
  const ms = Math.round(performance.now() - t0);

  if (!res.ok) {
    const apiErr = await parseError(res);
    log.warn(`← ${reqId} ${res.status} POST ${url} (${ms}ms) — ${apiErr.message}`);
    throw apiErr;
  }

  log.info(`← ${reqId} ${res.status} POST ${url} (${ms}ms)`);
  return parseBody<T>(res);
}

/**
 * Asset URL helpers — return plain paths only. Backend requires the
 * `Authorization: Bearer <token>` header (does not honor `?token=` query).
 * Callers (PdfCanvas, ImageViewer, DocxViewer) must fetch with the auth header
 * — typically by passing it through PDF.js `httpHeaders` or a manual `fetch`
 * that yields a blob URL.
 */
export function fileUrl(fileId: string): string {
  return `${BASE_URL}/files/${fileId}`;
}

export function regulationUrl(regId: string): string {
  return `${BASE_URL}/regulations/${regId}/file`;
}
