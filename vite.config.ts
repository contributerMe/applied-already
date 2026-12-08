import { crx } from '@crxjs/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import manifest from './manifest.config';

export default defineConfig({
  plugins: [react(), crx({ manifest })],
  build: {
    license: { fileName: 'THIRD_PARTY_NOTICES.md' },
    rollupOptions: { input: { sidepanel: 'sidepanel.html' } },
  },
});
