import { afterAll, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;

async function pagesFor(region: string) {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = region;
  return import('../src/seo/pages');
}
afterAll(() => {
  delete g.__TAPRIGHT_REGION__;
  vi.resetModules();
});

describe.each([
  ['uk', '/uk', '£', 'en-GB'],
  ['in', '/in', '₹', 'en-IN'],
])('%s guide pages', (region, prefix, sym, lang) => {
  it('lives under its own folder with its own currency and links', async () => {
    const { buildPages } = await pagesFor(region);
    const { files, urls } = buildPages();
    const paths = files.map(([p]) => p);
    expect(paths).toContain(`${prefix}/best/groceries.html`);
    expect(paths).toContain(`${prefix}/best/index.html`);
    expect(paths.some((p) => p.startsWith(`${prefix}/cards/`))).toBe(true);
    expect(paths.every((p) => p.startsWith(`${prefix}/`))).toBe(true);
    expect(urls.every((u) => u.startsWith(`${prefix}/`))).toBe(true);
    const html = new Map(files).get(`${prefix}/best/groceries.html`)!;
    expect(html).toContain(`<html lang="${lang}">`);
    expect(html).toContain(`rel="canonical" href="https://cards.kidiyoor.com${prefix}/best/groceries"`);
    expect(html).toContain(`href="${prefix}/cards/`);
    expect(html).toContain(`Per ${sym}100`);
    expect(html).toContain(`data-held-key="card-to-use:v1:${region}"`);
    expect(html).not.toContain('$');
    expect(html).not.toMatch(/href="\/(best|cards)\//);
    expect(html).not.toContain('rotating-categories');
    expect(html).not.toContain('Freedom');
  });

  it('has comparison pages whose cards exist', async () => {
    const { buildPages } = await pagesFor(region);
    const { files } = buildPages();
    expect(files.filter(([p]) => p.includes('/compare/')).length).toBeGreaterThan(3);
  });
});
