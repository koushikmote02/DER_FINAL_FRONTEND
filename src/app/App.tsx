import { useEffect, useState } from 'react';
import { BrowserRouter } from 'react-router-dom';

import { AppRouter } from './router';
import { RootErrorBoundary } from './error/RootErrorBoundary';
import { BackendStatus } from './ui/BackendStatus';
import { api, getToken, setToken, ApiError } from '@shared/lib/api';

const DEV_EMAIL = (import.meta.env.VITE_DEV_EMAIL as string | undefined) || 'mira@der.local';
const DEV_PASSWORD = (import.meta.env.VITE_DEV_PASSWORD as string | undefined) || 'der';

export function App(): JSX.Element {
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const validateOrLogin = async (): Promise<void> => {
      const existing = getToken();
      if (existing) {
        try {
          await api('/auth/me');
          if (!cancelled) setAuthReady(true);
          return;
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            setToken(null);
          } else {
            throw err;
          }
        }
      }

      const resp = await api<{ token: string }>('/auth/login', {
        json: { email: DEV_EMAIL, password: DEV_PASSWORD },
        auth: false,
      });
      if (cancelled) return;
      setToken(resp.token);
      setAuthReady(true);
    };

    validateOrLogin().catch((err) => {
      if (cancelled) return;
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[auth] bootstrap failed', err);
      setAuthError(msg);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!authReady) {
    return (
      <div style={{ padding: 24, fontFamily: 'system-ui, sans-serif', color: '#444' }}>
        {authError ? `Sign-in failed: ${authError}` : 'Signing in…'}
      </div>
    );
  }

  return (
    <RootErrorBoundary>
      <BrowserRouter>
        <AppRouter />
      </BrowserRouter>
      <BackendStatus />
    </RootErrorBoundary>
  );
}
