import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
  build: {
    outDir: 'dist',
    // Fonts are inlined into the CSS: the Android WebView did not load them as separate files.
    assetsInlineLimit: 40_000,
  },
});