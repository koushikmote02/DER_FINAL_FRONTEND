import type { AccentName } from '../theme/tokens';

export type ProjectTag = 'active' | 'review' | 'completed';

export const PROJECT_TAGS: ReadonlyArray<ProjectTag> = ['active', 'review', 'completed'];

export type FileKind = 'pdf' | 'image' | 'docx' | 'file';

/**
 * Project list shape returned by `GET /api/projects`.
 * `openedAt` is ISO 8601. `files` is a count for list view.
 * Detail view (`ProjectDetail`) overrides `files` to an array.
 */
export interface Project {
  id: string;
  name: string;
  openedAt: string;
  progress: number;
  files: number;
  tag: ProjectTag;
  accent: AccentName;
  summary: string;
}

export interface ProjectFile {
  id: string;
  name: string;
  kind: FileKind;
  size: number;
  flagged: number;
}

/**
 * Detail shape returned by `GET /api/projects/:id`.
 */
export interface ProjectDetail extends Omit<Project, 'files'> {
  files: ProjectFile[];
}

export interface CreateProjectInput {
  name: string;
  accent?: AccentName;
}
