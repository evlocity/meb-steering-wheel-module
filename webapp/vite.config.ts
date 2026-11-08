import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative asset paths, so dist/ works from any folder on the web host.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1000 }, // one ~660 kB bundle, mostly Chakra; fine for a tool page
});
