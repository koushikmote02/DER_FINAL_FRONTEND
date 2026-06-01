import { BrowserRouter } from 'react-router-dom';

import { reviewTokens } from '@shared/index';

import { AuthProvider, useAuth } from './auth/AuthProvider';
import { LoginPage } from './auth/LoginPage';
import { SignOutButton } from './auth/SignOutButton';
import { AppRouter } from './router';
import { RootErrorBoundary } from './error/RootErrorBoundary';
import { BackendStatus } from './ui/BackendStatus';

const T = reviewTokens('light');

/** Gates the app on the Supabase session. While the session hydrates we show a
 *  neutral splash; with no session we show the login screen; once signed in the
 *  router renders. */
function Gate(): JSX.Element {
  const { loading, session } = useAuth();

  if (loading) {
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: T.bg,
          fontFamily: T.mono,
          fontSize: 11,
          letterSpacing: '.18em',
          textTransform: 'uppercase',
          color: T.muted,
        }}
      >
        Loading…
      </div>
    );
  }

  if (!session) {
    return <LoginPage />;
  }

  return (
    <>
      <BrowserRouter>
        <AppRouter />
      </BrowserRouter>
      <BackendStatus />
      <SignOutButton />
    </>
  );
}

export function App(): JSX.Element {
  return (
    <RootErrorBoundary>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </RootErrorBoundary>
  );
}
