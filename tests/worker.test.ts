import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../worker/index';

afterEach(() => vi.unstubAllGlobals());

function kv(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
    list: async ({ prefix, limit = 1000 }: { prefix: string; limit?: number }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).slice(0, limit).map((name) => ({ name })), list_complete: true }),
  };
}
const assets = { fetch: async () => new Response('asset') };
const at = (path: string, init?: RequestInit) => new Request(`https://cards.example${path}`, init);

describe('worker routes', () => {
  it('answers the API routes and hands everything else to the static files', async () => {
    const env = { ROTATING: kv(), ASSETS: assets };
    expect((await worker.fetch(at('/api/event', { method: 'POST', headers: { 'Sec-Fetch-Site': 'same-origin' }, body: '{}' }), env)).status).toBe(204);
    // Wrong method or unknown path under /api/ falls through to the static files, and is still marked noindex.
    for (const [path, method] of [['/api/event', 'GET'], ['/api/feedback', 'GET'], ['/api/nope', 'GET'], ['/api/stats', 'POST']] as const) {
      const res = await worker.fetch(at(path, { method }), env);
      expect(await res.text()).toBe('asset');
      expect(res.headers.get('x-robots-tag')).toMatch(/noindex/);
    }
    expect(await (await worker.fetch(at('/'), env)).text()).toBe('asset');
  });

  it('sends nosniff on API answers, and a locked-down policy on the rotating page', async () => {
    const env = { ROTATING: kv(), ASSETS: assets };
    expect((await worker.fetch(at('/api/rotating'), env)).headers.get('x-content-type-options')).toBe('nosniff');
    const page = await worker.fetch(at('/rotating-categories'), env);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("script-src 'none'");
    expect(page.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await page.text()).toContain('5% rotating categories');
  });

  it('keeps the rotating page safe when a stored feed holds a bad value', async () => {
    const bad = { checkedAt: '2026-11-27T13:00:00Z', changedAt: '2026-11-27T13:00:00Z', offers: { 'discover-it': [{ quarter: '2026-Q4', start: '2026-10-01', end: '2026-12-31', title: '<script>alert(1)</script>', categories: ['dining'], extras: [], source: 'javascript:alert(1)' }] } };
    const env = { ROTATING: kv({ feed: JSON.stringify(bad) }), ASSETS: assets };
    const html = await (await worker.fetch(at('/rotating-categories'), env)).text();
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('javascript:');
  });
});

describe('worker cron', () => {
  it('crawls, keeps the stored feed when the issuers fail, and clears old per-person usage keys', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    const ROTATING = kv({ 'usage:2026-11-01:a@example.com': '{}', 'usage:2026-11-02:b@example.com': '{}', 'feedback:keep': '{}' });
    const pending: Promise<unknown>[] = [];
    await worker.scheduled(undefined, { ROTATING, ASSETS: assets }, { waitUntil: (p) => void pending.push(p) });
    await Promise.all(pending);
    const feed = JSON.parse(ROTATING.store.get('feed')!);
    expect(feed.status.map((s: { ok: boolean }) => s.ok)).toEqual([false, false]);
    expect(Object.keys(feed.offers).length).toBeGreaterThan(0);
    expect([...ROTATING.store.keys()].filter((k) => k.startsWith('usage:'))).toEqual([]);
    expect(ROTATING.store.has('feedback:keep')).toBe(true);
  });
});
