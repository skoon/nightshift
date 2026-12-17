import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { contentPlugin } from './tools/vite-plugin-content.ts';

export default defineConfig({
  plugins: [contentPlugin(resolve(import.meta.dirname, 'src/content/district-01'))],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5173,
    // Dev only: the bark proxy (`npm run proxy`). When it isn't running the request fails and the game uses static barks.
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
