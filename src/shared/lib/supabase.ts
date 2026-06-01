/**
 * Supabase client — identity provider for the app.
 *
 * Supabase owns credentials (sign-up, sign-in, password reset, OAuth). It
 * issues a JWT (`session.access_token`) that the backend verifies. The
 * existing `api()` layer keeps reading the bearer token from localStorage via
 * `setToken`; `AuthProvider` bridges the Supabase session into that token on
 * every auth state change, so the rest of the app is unchanged.
 *
 * Required env (see `.env.example`):
 *   VITE_SUPABASE_URL       https://<project-ref>.supabase.co
 *   VITE_SUPABASE_ANON_KEY  the project's public anon key
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** True when both env vars are present. UI surfaces a config error otherwise. */
export const supabaseConfigured = Boolean(url && anonKey);

if (!supabaseConfigured) {
  // eslint-disable-next-line no-console
  console.error(
    '[supabase] missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY — login will not work',
  );
}

/**
 * Singleton client. Persists the session in localStorage and auto-refreshes
 * the access token in the background; `AuthProvider` listens for refreshes and
 * keeps the backend bearer token in sync.
 */
export const supabase: SupabaseClient = createClient(url ?? '', anonKey ?? '', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
