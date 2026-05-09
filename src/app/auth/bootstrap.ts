/**
 * Auth bootstrap.
 *
 * On app boot: if no token is present in localStorage and `VITE_DEV_TOKEN` is
 * set, seed it. Lets developers run end-to-end without a login UI. Real login
 * flow (when added) overwrites the same key, so this seeding stays harmless.
 */

import { getToken, setToken } from '@shared/lib/api';

export function bootstrapAuth(): void {
  const existing = getToken();
  if (existing) return;
  const dev = import.meta.env.VITE_DEV_TOKEN as string | undefined;
  if (dev && dev.trim().length > 0) {
    setToken(dev.trim());
    // eslint-disable-next-line no-console
    console.log('[auth] dev token seeded from VITE_DEV_TOKEN');
  }
}
