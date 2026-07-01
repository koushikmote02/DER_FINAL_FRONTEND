/**
 * Auth context. Wraps the app, owns the Supabase session, and bridges the
 * session's access token into the existing `api()` bearer-token layer.
 *
 * Single source of truth = the Supabase session. On every auth change
 * (sign-in, sign-out, silent token refresh) we mirror `access_token` into
 * `setToken` so `api()` keeps sending a valid bearer to the backend.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';

import { setToken } from '@shared/lib/api';
import { supabase } from '@shared/lib/supabase';

interface AuthState {
  /** null while the initial session is still loading. */
  loading: boolean;
  session: Session | null;
  user: User | null;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (
    email: string,
    password: string,
    name: string,
  ) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }): JSX.Element {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  // Tracks whether we currently hold a session, so the auth listener can tell a
  // FRESH sign-in (no session → session) apart from a token refresh or a
  // cross-tab `SIGNED_IN` re-fire while already logged in.
  const hadSessionRef = useRef(false);

  useEffect(() => {
    let active = true;

    // Hydrate from any persisted session, then mirror the token.
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        hadSessionRef.current = !!data.session;
        setSession(data.session);
        setToken(data.session?.access_token ?? null);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });

    // Keep token in sync across sign-in / sign-out / TOKEN_REFRESHED.
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      const wasSignedOut = !hadSessionRef.current;
      hadSessionRef.current = !!next;
      setSession(next);
      setToken(next?.access_token ?? null);

      // On an actual sign-in (login form or sign-up auto-login), always land on
      // Home — never a stale deep-link URL (e.g. /review/:id) the tab still had
      // open. Gate swaps in <BrowserRouter> on the render this schedules, so
      // rewriting the URL here (synchronously, before that mount) makes the
      // router initialize at "/". Guarded by `wasSignedOut` so a token refresh
      // or a cross-tab SIGNED_IN re-fire never yanks an active user back home,
      // and scoped to the SIGNED_IN event so a reload (INITIAL_SESSION) keeps
      // its deep link.
      if (
        event === 'SIGNED_IN' &&
        wasSignedOut &&
        next &&
        typeof window !== 'undefined' &&
        window.location.pathname !== '/'
      ) {
        window.history.replaceState(null, '', '/');
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signInWithPassword = useCallback(
    async (email: string, password: string): Promise<void> => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
    },
    [],
  );

  const signUpWithPassword = useCallback(
    async (
      email: string,
      password: string,
      name: string,
    ): Promise<{ needsConfirmation: boolean }> => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name } },
      });
      if (error) throw new Error(error.message);
      // When email confirmation is ON, `session` is null until the user
      // verifies. When OFF, a session is returned immediately.
      return { needsConfirmation: data.session === null };
    },
    [],
  );

  const signOut = useCallback(async (): Promise<void> => {
    await supabase.auth.signOut();
    setToken(null);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      loading,
      session,
      user: session?.user ?? null,
      signInWithPassword,
      signUpWithPassword,
      signOut,
    }),
    [loading, session, signInWithPassword, signUpWithPassword, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}
