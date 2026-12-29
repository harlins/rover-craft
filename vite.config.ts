import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Emits sw.js with the list of everything the game needs offline. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      // Rubik ships several alphabets; the UI only uses Latin.
      const built = Object.keys(bundle).filter((f) => f !== 'index.html' && !/cyrillic|hebrew|arabic|-ext-/.test(f));
      const files = readdirSync('public');
      const hash = createHash('sha256').update(built.join());
      for (const f of [...files.map((x) => `public/${x}`), 'index.html', 'src/sw.js']) hash.update(readFileSync(f));
      const source = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 10))
        .replace('__FILES__', JSON.stringify(['./', ...built, ...files]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Relative URLs, so the build works under https://<user>.github.io/<repo>/ and anywhere else.
  base: './',
  plugins: [serviceWorker()],
  build: { chunkSizeWarningLimit: 900 },
});
