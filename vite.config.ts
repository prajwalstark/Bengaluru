import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // found up front, so opening a lazily loaded panel never re-bundles and reloads the page in development
  optimizeDeps: { include: ['maplibre-gl', '@dimforge/rapier3d-compat', 'three', 'postprocessing', 'n8ao'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  server: { host: '127.0.0.1', watch: { ignored: ['**/.data-cache/**', '**/output/**', '**/public/data/**'] } },
});
