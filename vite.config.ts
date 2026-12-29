import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs, so the build works under https://<user>.github.io/<repo>/ and anywhere else.
  base: './',
  build: { chunkSizeWarningLimit: 900 },
});
