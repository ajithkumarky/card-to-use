import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { buildPages, sitemap } from './src/seo/pages';
import { catalog } from './src/core/catalog';

/** lastmod is the day the rates were last checked, not the build day, so it only moves when the content does. */
/** Writes the search landing pages (src/seo/pages.ts) and sitemap.xml into dist/ after each build. */
function seoPages(): Plugin {
  let outDir = 'dist';
  return {
    name: 'seo-pages',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const { files, urls } = buildPages();
      for (const [path, html] of files) {
        const file = join(outDir, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, html);
      }
      // Static pages from public/ that should be found too, when they exist.
      const extra = ['/legal/privacy', '/legal/terms'].filter((u) => existsSync(join(outDir, `${u}.html`)));
      writeFileSync(join(outDir, 'sitemap.xml'), sitemap([...urls, ...extra], catalog.lastChecked));
    },
  };
}

export default defineConfig({
  plugins: [react(), seoPages()],
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
