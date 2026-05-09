import { useCallback, useState } from 'react';

import { titleCase } from '@shared/index';

import { createProject, uploadProjectFiles } from '../api';
import { pickRandomAccent } from '../types';

export interface UploadState {
  uploadOpen: boolean;
  uploadFiles: File[];
  projectName: string;
  creating: boolean;
  created: boolean;
  modalDrag: boolean;
  error: string | null;
}

export interface UploadApi extends UploadState {
  setProjectName: (v: string) => void;
  setModalDrag: (v: boolean) => void;
  ingestFiles: (list: FileList | File[] | null | undefined) => void;
  openUpload: () => void;
  closeUpload: () => void;
  clear: () => void;
  /** Resolves to the new project id on success, or null on failure. */
  create: () => Promise<string | null>;
}

const MIN_DELAY_MS = 600;

/**
 * Upload flow: pick folder / drop files → name → POST /projects → multipart
 * upload to /projects/:id/files → caller navigates with returned id.
 * No client-side persistence; backend owns the state.
 */
export function useUpload(): UploadApi {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [projectName, setProjectName] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(false);
  const [modalDrag, setModalDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ingestFiles = useCallback(
    (list: FileList | File[] | null | undefined): void => {
      const arr = Array.from(list ?? []);
      if (!arr.length) return;
      setUploadFiles(arr);
      const first = arr.find(
        (f) => (f as File & { webkitRelativePath?: string }).webkitRelativePath,
      ) as (File & { webkitRelativePath?: string }) | undefined;
      if (first?.webkitRelativePath) {
        const top = first.webkitRelativePath.split('/')[0] ?? '';
        setProjectName((prev) => prev || titleCase(top));
      } else {
        setProjectName((prev) => prev || 'Untitled project');
      }
    },
    [],
  );

  const openUpload = useCallback((): void => {
    setUploadOpen(true);
    setCreated(false);
    setError(null);
  }, []);

  const closeUpload = useCallback((): void => {
    setUploadOpen(false);
    setTimeout(() => {
      setUploadFiles([]);
      setProjectName('');
      setCreating(false);
      setCreated(false);
      setModalDrag(false);
      setError(null);
    }, 200);
  }, []);

  const clear = useCallback((): void => {
    setUploadFiles([]);
    setProjectName('');
    setError(null);
  }, []);

  const create = useCallback(async (): Promise<string | null> => {
    // eslint-disable-next-line no-console
    console.log('[upload] create() called', {
      fileCount: uploadFiles.length,
      projectName: projectName.trim(),
    });
    if (!uploadFiles.length || !projectName.trim()) {
      // eslint-disable-next-line no-console
      console.warn('[upload] create() aborted — missing files or name');
      return null;
    }
    setCreating(true);
    setError(null);

    const minDelay = new Promise((r) => setTimeout(r, MIN_DELAY_MS));
    let projectId: string | null = null;
    try {
      // eslint-disable-next-line no-console
      console.log('[upload] POST /projects starting');
      const project = await createProject({
        name: projectName.trim(),
        accent: pickRandomAccent(),
      });
      // eslint-disable-next-line no-console
      console.log('[upload] POST /projects ok', project);
      projectId = project.id;
      // eslint-disable-next-line no-console
      console.log('[upload] uploading files', uploadFiles.length);
      const uploaded = await uploadProjectFiles(projectId, uploadFiles);
      // eslint-disable-next-line no-console
      console.log('[upload] files ok', uploaded);
      await minDelay;
      setCreating(false);
      setCreated(true);
      return projectId;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[upload] failed', err);
      setError(err instanceof Error ? err.message : 'Upload failed');
      setCreating(false);
      return null;
    }
  }, [uploadFiles, projectName]);

  return {
    uploadOpen,
    uploadFiles,
    projectName,
    creating,
    created,
    modalDrag,
    error,
    setProjectName,
    setModalDrag,
    ingestFiles,
    openUpload,
    closeUpload,
    clear,
    create,
  };
}
