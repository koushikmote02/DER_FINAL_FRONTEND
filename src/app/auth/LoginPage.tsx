/**
 * Sign-in / sign-up screen. Shown by `App` whenever there's no active
 * Supabase session. Email + password against Supabase Auth; on success the
 * `onAuthStateChange` listener in `AuthProvider` flips the app into the
 * authenticated view automatically.
 */

import { useState, type FormEvent } from 'react';

import { reviewTokens } from '@shared/index';
import { supabaseConfigured } from '@shared/lib/supabase';

import { useAuth } from './AuthProvider';

type Mode = 'signin' | 'signup';

const T = reviewTokens('light');

export function LoginPage(): JSX.Element {
  const { signInWithPassword, signUpWithPassword } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithPassword(email.trim(), password);
      } else {
        const { needsConfirmation } = await signUpWithPassword(
          email.trim(),
          password,
          name.trim(),
        );
        if (needsConfirmation) {
          setNotice('Check your email to confirm your account, then sign in.');
          setMode('signin');
          setPassword('');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const labelStyle: React.CSSProperties = {
    fontFamily: T.mono,
    fontSize: 9,
    letterSpacing: '.22em',
    textTransform: 'uppercase',
    color: T.muted,
    marginBottom: 6,
    display: 'block',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '11px 13px',
    border: `1px solid ${T.rule}`,
    borderRadius: 8,
    background: T.surface,
    color: T.ink,
    fontFamily: T.sans,
    fontSize: 14,
    outline: 'none',
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: T.bg,
        padding: 24,
      }}
    >
      <div
        style={{
          width: 'min(420px, 100%)',
          background: T.surface,
          border: `1px solid ${T.rule}`,
          borderRadius: 16,
          boxShadow: '0 30px 80px rgba(40,60,120,.12)',
          padding: '36px 36px 30px',
        }}
      >
        <div
          style={{
            fontFamily: T.mono,
            fontSize: 9,
            letterSpacing: '.32em',
            textTransform: 'uppercase',
            color: T.muted,
          }}
        >
          DER · Review Workspace
        </div>
        <h1
          style={{
            fontFamily: T.serif,
            fontSize: 26,
            fontWeight: 600,
            letterSpacing: '-0.02em',
            color: T.ink,
            margin: '10px 0 4px',
          }}
        >
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </h1>
        <p
          style={{
            fontFamily: T.serif,
            fontSize: 13.5,
            fontStyle: 'italic',
            color: T.muted,
            margin: '0 0 24px',
          }}
        >
          {mode === 'signin'
            ? 'Welcome back. Enter your credentials to continue.'
            : 'Set up access to your projects and review tools.'}
        </p>

        {!supabaseConfigured && (
          <div
            style={{
              marginBottom: 16,
              padding: '10px 12px',
              borderRadius: 8,
              background: 'oklch(0.95 0.05 25)',
              color: 'oklch(0.45 0.16 25)',
              fontFamily: T.mono,
              fontSize: 11,
              lineHeight: 1.5,
            }}
          >
            Supabase is not configured. Set VITE_SUPABASE_URL and
            VITE_SUPABASE_ANON_KEY in your environment.
          </div>
        )}

        <form onSubmit={onSubmit}>
          {mode === 'signup' && (
            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle} htmlFor="auth-name">
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={inputStyle}
                placeholder="Jane Reviewer"
              />
            </div>
          )}

          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle} htmlFor="auth-email">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={inputStyle}
              placeholder="you@company.com"
            />
          </div>

          <div style={{ marginBottom: 18 }}>
            <label style={labelStyle} htmlFor="auth-password">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={inputStyle}
              placeholder="••••••••"
            />
          </div>

          {error && (
            <div
              style={{
                marginBottom: 14,
                fontFamily: T.mono,
                fontSize: 11,
                color: 'oklch(0.55 0.18 25)',
                lineHeight: 1.5,
              }}
            >
              {error}
            </div>
          )}
          {notice && (
            <div
              style={{
                marginBottom: 14,
                fontFamily: T.mono,
                fontSize: 11,
                color: 'oklch(0.45 0.12 150)',
                lineHeight: 1.5,
              }}
            >
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !supabaseConfigured}
            style={{
              width: '100%',
              padding: '12px 16px',
              borderRadius: 999,
              border: 0,
              background: busy ? T.muted : T.ink,
              color: T.bg,
              fontFamily: T.sans,
              fontSize: 13,
              fontWeight: 600,
              letterSpacing: '.02em',
              cursor: busy || !supabaseConfigured ? 'not-allowed' : 'pointer',
              opacity: !supabaseConfigured ? 0.5 : 1,
            }}
          >
            {busy
              ? 'Working…'
              : mode === 'signin'
                ? 'Sign in'
                : 'Create account'}
          </button>
        </form>

        <div
          style={{
            marginTop: 20,
            textAlign: 'center',
            fontFamily: T.sans,
            fontSize: 12.5,
            color: T.muted,
          }}
        >
          {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'signin' ? 'signup' : 'signin');
              setError(null);
              setNotice(null);
            }}
            style={{
              border: 0,
              background: 'transparent',
              color: T.accent,
              fontFamily: T.sans,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            {mode === 'signin' ? 'Create one' : 'Sign in'}
          </button>
        </div>
      </div>
    </div>
  );
}
