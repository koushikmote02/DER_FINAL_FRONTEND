/**
 * Shared barrel. Features should import from here instead of deep paths.
 * Keeps surface area explicit and refactor-safe.
 */
export { reviewTokens, ACCENTS } from './theme/tokens';
export type { Theme, ThemeTokens, AccentToken, AccentName } from './theme/tokens';
export { useViewport } from './hooks/useViewport';
export type { Viewport } from './hooks/useViewport';
export { useIsMobileDevice } from './hooks/useIsMobileDevice';
export { formatBytes, titleCase, formatToday } from './utils/format';
export { formatRelativeTime, parseDate } from './utils/relativeTime';
export { unionSelectionRect, detectFileKind } from './utils/selection';
export type { SelectionRect, SelectionInfo } from './types/selection';
export type {
  Project,
  ProjectDetail,
  ProjectFile,
  ProjectTag,
  FileKind,
  CreateProjectInput,
} from './types/project';
export { PROJECT_TAGS } from './types/project';

export { api, apiUpload, ApiError, BASE_URL, getToken, setToken, fileUrl, regulationUrl } from './lib/api';
export type { ApiInit } from './lib/api';
export { pingBackend, logHealth } from './lib/health';
export type { HealthStatus } from './lib/health';
