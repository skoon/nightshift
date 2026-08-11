import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: { three: ['three'] },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // This repo lives on a Windows drive mounted into WSL, where inotify never
    // fires. Without polling, Vite serves whatever module graph it read at
    // startup forever and every edit silently does nothing.
    watch: { usePolling: true, interval: 300 },
  },
});
