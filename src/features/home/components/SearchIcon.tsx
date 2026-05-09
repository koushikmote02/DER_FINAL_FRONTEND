interface Props {
  size?: number;
  color?: string;
}

export function SearchIcon({ size = 14, color = '#888' }: Props): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <circle cx="7" cy="7" r="5" stroke={color} strokeWidth="1.3" />
      <path d="m11 11 3 3" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
