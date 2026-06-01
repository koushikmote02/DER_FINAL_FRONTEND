/**
 * Compact sign-out control. Fixed bottom-left, low-key — sits near
 * BackendStatus. Relocate into a profile menu later; for now it makes the
 * auth loop testable end to end.
 */

import { reviewTokens } from '@shared/index';

import { useAuth } from './AuthProvider';

const T = reviewTokens('light');

export function SignOutButton(): JSX.Element | null {
  const { user, signOut } = useAuth();
  if (!user) return null;

  const email = user.email ?? 'account';

  return (
    <button
      type="button"
      onClick={() => void signOut()}
      title={`Sign out ${email}`}
      style={{
        position: 'fixed',
        left: 14,
        bottom: 40,
        zIndex: 120,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 12px',
        borderRadius: 999,
        border: `1px solid ${T.rule}`,
        background: T.surface,
        color: T.muted,
        fontFamily: T.mono,
        fontSize: 10,
        letterSpacing: '.08em',
        cursor: 'pointer',
        boxShadow: '0 2px 8px rgba(20,30,60,.08)',
      }}
    >
      <span
        style={{
          maxWidth: 160,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {email}
      </span>
      <span style={{ color: T.accent }}>Sign out</span>
    </button>
  );
}
