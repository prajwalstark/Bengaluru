import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { exportPlugin } from './scripts/export-plugin.mjs';

export default defineConfig({
  plugins: [react(), exportPlugin()],
  // found up front, so opening a lazily loaded panel never re-bundles and reloads the page in development
  optimizeDeps: { include: ['maplibre-gl', '@dimforge/rapier3d-compat', 'three', 'postprocessing', 'n8ao', 'mediabunny'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  server: { host: '127.0.0.1', watch: { ignored: ['**/.data-cache/**', '**/output/**', '**/public/data/**'] } },
});
