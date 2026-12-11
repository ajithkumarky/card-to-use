import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createServer, defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { buildPages, sitemap } from './src/seo/pages';
import { catalog } from './src/core/catalog';

/** Stamps the build's precache list and cache version into dist/sw.js so offline mode works with fresh hashed bundles. */
function serviceWorkerManifest(outDir: string) {
  const swPath = join(outDir, 'sw.js');
  if (!existsSync(swPath)) return;
  const assetsDir = join(outDir, 'assets');
  // Precache core app shell & latin fonts, skipping heavy lazy parsers (pdfjs/xlsx) so SW install stays tiny.
  const assets = existsSync(assetsDir)
    ? readdirSync(assetsDir)
        .filter((f) => /\.(js|css|woff2)$/.test(f) && !/(pdf|xlsx|browser|cyrillic|greek|vietnamese)/i.test(f))
        .map((f) => `/assets/${f}`)
    : [];
  const precache = ['/', '/tokens.css', '/theme.js', '/seo/nav.css', '/favicon.svg', '/logo-on-dark.svg', '/apple-touch-icon.png', '/manifest.webmanifest', ...assets];
  const hash = createHash('sha256').update(precache.join('|')).digest('hex').slice(0, 10);
  const raw = readFileSync(swPath, 'utf8')
    .replace("'__TR_CACHE__'", `'tapright-${hash}'`)
    .replace('__TR_PRECACHE__', JSON.stringify(precache));
  writeFileSync(swPath, raw);
}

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
    async closeBundle() {
      const { files, urls } = buildPages();
      // The other countries' pages: the region is fixed when a module loads, so load pages.ts fresh once per country.
      for (const region of ['in', 'uk']) {
        (globalThis as { __TAPRIGHT_REGION__?: string }).__TAPRIGHT_REGION__ = region;
        const server = await createServer({ configFile: false, appType: 'custom', server: { middlewareMode: true }, logLevel: 'silent' });
        try {
          const built = (await server.ssrLoadModule('/src/seo/pages.ts')).buildPages();
          files.push(...built.files);
          urls.push(...built.urls);
        } finally {
          await server.close();
        }
      }
      delete (globalThis as { __TAPRIGHT_REGION__?: string }).__TAPRIGHT_REGION__;
      for (const [path, html] of files) {
        const file = join(outDir, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, html);
      }
      // Static pages from public/ that should be found too, when they exist.
      const extra = ['/legal/privacy', '/legal/terms'].filter((u) => existsSync(join(outDir, `${u}.html`)));
      writeFileSync(join(outDir, 'sitemap.xml'), sitemap([...urls, ...extra], catalog.lastChecked));
      serviceWorkerManifest(outDir);
    },
  };
}

export default defineConfig({
  plugins: [react(), seoPages()],
  // Minified JS and CSS are Vite's defaults; stated outright so a future config change can't switch them off by accident.
  build: {
    minify: true,
    cssMinify: true,
    // React changes far less often than the app, so it gets its own file: visitors keep it cached across deploys.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }] } } },
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
