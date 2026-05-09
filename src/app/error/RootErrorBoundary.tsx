import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Root-level boundary. Last line of defense — if app shell itself throws.
 * Feature-level errors should be caught by FeatureErrorBoundary first.
 */
export class RootErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Hook for telemetry. Console-only for now.
    // eslint-disable-next-line no-console
    console.error('[RootErrorBoundary]', error, info);
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div
          role="alert"
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 32,
            fontFamily: "'Lora', Georgia, serif",
            background: 'oklch(0.97 0.005 80)',
            color: 'oklch(0.18 0.01 250)',
          }}
        >
          <div style={{ maxWidth: 480, textAlign: 'center' }}>
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                letterSpacing: '.18em',
                textTransform: 'uppercase',
                color: 'oklch(0.55 0.18 25)',
                marginBottom: 12,
              }}
            >
              Application error
            </div>
            <h1 style={{ fontSize: 26, fontWeight: 500, margin: '0 0 12px' }}>
              Something went wrong.
            </h1>
            <p style={{ fontSize: 14, color: 'oklch(0.45 0.01 250)', margin: '0 0 18px' }}>
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                border: 0,
                background: 'oklch(0.18 0.01 250)',
                color: 'oklch(0.97 0.005 80)',
                padding: '10px 22px',
                borderRadius: 999,
                fontFamily: "'Montserrat', sans-serif",
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
