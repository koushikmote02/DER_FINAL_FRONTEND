/**
 * Centralized PDF.js loader.
 * Imports worker as Vite asset so no runtime CDN dependency.
 * Every consumer should `import { getPdfjs } from '@shared/lib/pdfjs'`.
 */

import * as pdfjsLib from 'pdfjs-dist';
// eslint-disable-next-line import/no-unresolved
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

let configured = false;

export type Pdfjs = typeof pdfjsLib;

export function getPdfjs(): Pdfjs {
  if (!configured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    configured = true;
  }
  return pdfjsLib;
}
