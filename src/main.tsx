import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles/globals.css';
import { App } from './app/App';
import { bootstrapAuth } from './app/auth/bootstrap';

// PDF.js logs internal-renderer notices directly via console.warn / console.log
// for features it doesn't fully implement (Knockout groups) and for transient
// node-resolution races during scroll. Both are harmless and noisy. Filter
// them at the top so the rest of the app's logging stays readable. The list
// is intentionally narrow — only these two phrases — so real warnings still
// surface.
const PDF_JS_SUPPRESS = [
  'Knockout groups',
  'Node cannot be found in the current page',
] as const;

const _origWarn = console.warn.bind(console);
console.warn = (...args: unknown[]): void => {
  const first = String(args[0] ?? '');
  for (const phrase of PDF_JS_SUPPRESS) {
    if (first.includes(phrase)) return;
  }
  _origWarn(...args);
};

const _origLog = console.log.bind(console);
console.log = (...args: unknown[]): void => {
  const first = String(args[0] ?? '');
  for (const phrase of PDF_JS_SUPPRESS) {
    if (first.includes(phrase)) return;
  }
  _origLog(...args);
};

bootstrapAuth();

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Root element #root not found in index.html');

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
