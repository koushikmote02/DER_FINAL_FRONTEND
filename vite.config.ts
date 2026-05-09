import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const BACKEND_TARGET = process.env.VITE_BACKEND_TARGET ?? 'http://localhost:8080';

function ts(): string {
  return new Date().toISOString().slice(11, 23);
}

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@app': path.resolve(__dirname, './src/app'),
      '@features': path.resolve(__dirname, './src/features'),
      '@shared': path.resolve(__dirname, './src/shared'),
    },
  },
  server: {
    port: 5173,
    open: true,
    /**
     * Forward API + health to the backend so the dev terminal sees every
     * request. With a proxy in place, frontend can use relative URLs
     * (`VITE_API_URL=/api`) and avoid CORS in dev.
     */
    proxy: {
      '/api': {
        target: BACKEND_TARGET,
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (_proxyReq, req) => {
            // eslint-disable-next-line no-console
            console.log(`[${ts()}] [api] → ${req.method} ${req.url}`);
          });
          proxy.on('proxyRes', (proxyRes, req) => {
            // eslint-disable-next-line no-console
            console.log(
              `[${ts()}] [api] ← ${proxyRes.statusCode} ${req.method} ${req.url}`,
            );
          });
          proxy.on('error', (err, req) => {
            // eslint-disable-next-line no-console
            console.log(`[${ts()}] [api] ✕ ${req.method} ${req.url} — ${err.message}`);
          });
        },
      },
      '/health': {
        target: BACKEND_TARGET,
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (_p, req) => {
            // eslint-disable-next-line no-console
            console.log(`[${ts()}] [health] → ${req.method} ${req.url}`);
          });
          proxy.on('proxyRes', (proxyRes, req) => {
            // eslint-disable-next-line no-console
            console.log(
              `[${ts()}] [health] ← ${proxyRes.statusCode} ${req.method} ${req.url}`,
            );
          });
          proxy.on('error', (err, req) => {
            // eslint-disable-next-line no-console
            console.log(`[${ts()}] [health] ✕ ${req.method} ${req.url} — ${err.message}`);
          });
        },
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-router-dom', 'pdfjs-dist', 'mammoth'],
  },
});
