/**
 * Tiny namespace logger. Every module gets a `log` instance with a fixed
 * prefix and color. Output is structured for easy filtering in DevTools.
 *
 *   const log = createLogger('upload', '#7a5af0');
 *   log.info('starting');                       // [upload] starting
 *   log.warn('slow response', { ms: 1200 });
 *   log.error('failed', err);
 *   log.debug('payload', body);                 // gated by VITE_API_DEBUG
 *
 * Levels: debug < info < warn < error. `debug` is suppressed unless
 * `VITE_API_DEBUG=true` (same flag as api.ts so both stay in sync).
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const DEBUG_ON = (import.meta.env.VITE_API_DEBUG ?? '').toString().toLowerCase() === 'true';

const LEVEL_RANK: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const MIN_LEVEL: number = DEBUG_ON ? LEVEL_RANK.debug : LEVEL_RANK.info;

export interface Logger {
  debug: (...args: unknown[]) => void;
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  child: (suffix: string) => Logger;
}

function emit(level: LogLevel, prefix: string, color: string, args: unknown[]): void {
  if (LEVEL_RANK[level] < MIN_LEVEL) return;
  const tag = `%c[${prefix}]`;
  const css = `color:${color}; font-weight:500`;
  const fn =
    level === 'error'
      ? // eslint-disable-next-line no-console
        console.error
      : level === 'warn'
        ? // eslint-disable-next-line no-console
          console.warn
        : level === 'debug'
          ? // eslint-disable-next-line no-console
            console.debug
          : // eslint-disable-next-line no-console
            console.log;
  fn(tag, css, ...args);
}

export function createLogger(prefix: string, color = '#888'): Logger {
  return {
    debug: (...args) => emit('debug', prefix, color, args),
    info: (...args) => emit('info', prefix, color, args),
    warn: (...args) => emit('warn', prefix, color, args),
    error: (...args) => emit('error', prefix, color, args),
    child: (suffix: string) => createLogger(`${prefix}:${suffix}`, color),
  };
}
