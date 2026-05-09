interface Props {
  label: string;
}

export function RouteFallback({ label }: Props): JSX.Element {
  return (
    <div
      style={{
        minHeight: '60vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
        letterSpacing: '.18em',
        textTransform: 'uppercase',
        color: 'oklch(0.45 0.01 250)',
      }}
    >
      {label}
    </div>
  );
}
