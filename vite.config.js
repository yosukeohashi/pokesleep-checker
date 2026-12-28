import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' にしておくと、GitHub Pages のサブフォルダでもそのまま動く
export default defineConfig({
  plugins: [react()],
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 }
});
