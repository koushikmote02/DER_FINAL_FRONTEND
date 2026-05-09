/**
 * Design tokens. Single source of truth for color/typography across features.
 * Light/dark resolved by `theme` prop. Pure data — no React deps.
 */

export type Theme = 'light' | 'dark';

export interface ThemeTokens {
  dark: boolean;
  bg: string;
  surface: string;
  sunk: string;
  ink: string;
  muted: string;
  faint: string;
  rule: string;
  accent: string;
  serif: string;
  mono: string;
  sans: string;
}

export interface AccentToken {
  hue: number;
  color: string;
  soft: string;
}

export type AccentName = 'crimson' | 'cobalt' | 'forest' | 'amber' | 'plum';

export const ACCENTS: Record<AccentName, AccentToken> = {
  crimson: { hue: 18, color: 'oklch(0.58 0.18 25)', soft: 'oklch(0.94 0.04 25)' },
  cobalt: { hue: 250, color: 'oklch(0.50 0.16 255)', soft: 'oklch(0.94 0.03 255)' },
  forest: { hue: 145, color: 'oklch(0.48 0.10 150)', soft: 'oklch(0.94 0.03 150)' },
  amber: { hue: 70, color: 'oklch(0.68 0.14 75)', soft: 'oklch(0.94 0.04 80)' },
  plum: { hue: 320, color: 'oklch(0.45 0.12 330)', soft: 'oklch(0.94 0.03 330)' },
};

export function reviewTokens(theme: Theme): ThemeTokens {
  const dark = theme === 'dark';
  return {
    dark,
    bg: dark ? 'oklch(0.13 0.005 250)' : 'oklch(0.97 0.005 80)',
    surface: dark ? 'oklch(0.17 0.005 250)' : 'oklch(1 0 0)',
    sunk: dark ? 'oklch(0.15 0.005 250)' : 'oklch(0.985 0.003 80)',
    ink: dark ? 'oklch(0.96 0.005 80)' : 'oklch(0.18 0.01 250)',
    muted: dark ? 'oklch(0.62 0.005 250)' : 'oklch(0.45 0.01 250)',
    faint: dark ? 'oklch(0.40 0.005 250)' : 'oklch(0.65 0.005 250)',
    rule: dark ? 'oklch(0.26 0.005 250)' : 'oklch(0.90 0.005 250)',
    accent: 'oklch(0.55 0.16 255)',
    serif: "'Lora', Georgia, serif",
    mono: "'JetBrains Mono', monospace",
    sans: "'Montserrat', sans-serif",
  };
}
