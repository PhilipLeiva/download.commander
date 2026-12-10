import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// No secrets are injected here: anything placed in the bundle is public.
export default defineConfig({
  server: {
    port: 3000,
    watch: { ignored: ['**/*.png'] },
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
  },
});
