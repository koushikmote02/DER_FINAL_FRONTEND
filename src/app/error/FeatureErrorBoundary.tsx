import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  featureName: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Per-feature boundary. Isolates a feature crash to its own route so the rest
 * of the app keeps working. Renders inline fallback rather than reloading.
 */
export class FeatureErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error(`[FeatureErrorBoundary:${this.props.featureName}]`, error, info);
  }

  reset = (): void => {
    this.setState({ error: null });
  };

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div
          role="alert"
          style={{
            minHeight: '60vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 32,
            fontFamily: "'Lora', Georgia, serif",
          }}
        >
          <div style={{ maxWidth: 420, textAlign: 'center' }}>
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                letterSpacing: '.18em',
                textTransform: 'uppercase',
                color: 'oklch(0.55 0.18 25)',
                marginBottom: 8,
              }}
            >
              {this.props.featureName} unavailable
            </div>
            <p style={{ fontSize: 14, color: 'oklch(0.45 0.01 250)', margin: '0 0 14px' }}>
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={this.reset}
              style={{
                border: '1px solid oklch(0.90 0.005 250)',
                background: 'transparent',
                padding: '8px 18px',
                borderRadius: 999,
                fontFamily: "'Montserrat', sans-serif",
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
