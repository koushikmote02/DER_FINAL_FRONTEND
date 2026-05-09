import type { AccentName } from '@shared/index';

export type {
  Project,
  ProjectDetail,
  ProjectFile,
  ProjectTag,
  FileKind,
  CreateProjectInput,
} from '@shared/types/project';
export { PROJECT_TAGS } from '@shared/types/project';

export const ACCENT_NAMES: ReadonlyArray<AccentName> = [
  'crimson',
  'cobalt',
  'forest',
  'amber',
  'plum',
];

export function pickRandomAccent(): AccentName {
  const idx = Math.floor(Math.random() * ACCENT_NAMES.length);
  return ACCENT_NAMES[idx] ?? 'cobalt';
}
