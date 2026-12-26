import { test, expect } from './fixtures';

// Cloudflare's JavaScript Detections (a zone-wide bot setting) injects one inline snippet that carries this marker.
// It isn't ours, so the checks below set exactly that snippet aside and still fail on any other inline script.
const CF_JSD = '__CF$cv$params';
const cfJsdScript = new RegExp(`<script>(?:(?!</script>)[\\s\\S])*${CF_JSD.replace(/\$/g, '\\$')}(?:(?!</script>)[\\s\\S])*</script>`, 'g');

test.describe('Guides and SEO pages', () => {
  test('Guides menu opens the hub and the hub links to guides', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Guides' }).click();
    await expect(page).toHaveURL(/\/best\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.locator('a[href^="/best/"]:not([href="/best/"])').first().click();
    await expect(page).toHaveURL(/\/best\/[a-z-]+$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Best credit card/i);
  });

  for (const [url, h1, title] of [
    ['/best/costco', /Best credit card for Costco/, /Costco/],
    ['/best/groceries', /grocer/i, /grocer/i],
    ['/cards/', /card/i, /card/i],
  ] as const) {
    test(`${url} is plain, indexable HTML with the right metadata`, async ({ page, request }) => {
      const res = await request.get(url);
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toContain('text/html');
      const html = (await res.text()).replace(cfJsdScript, '');
      // No app bundle: only structured/ranking JSON data blocks and the small /seo/ + theme helpers.
      for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) expect(tag).toMatch(/application\/(ld\+)?json|src="\/(seo\/|theme\.js")/);
      await page.goto(url);
      await expect(page).toHaveTitle(title);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(h1);
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', /^https:\/\/cards\.kidiyoor\.com\//);
      await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /.{40,}/);
    });
  }

  test('a card page opens from the cards hub', async ({ page }) => {
    await page.goto('/cards/');
    await page.locator('a[href^="/cards/"]:not([href="/cards/"])').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('/rotating-categories is rendered by the Worker', async ({ request }) => {
    const res = await request.get('/rotating-categories');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/html');
    expect(await res.text()).toMatch(/5%/);
  });

  test('sitemap.xml and robots.txt', async ({ request }) => {
    const sm = await request.get('/sitemap.xml');
    expect(sm.status()).toBe(200);
    const xml = await sm.text();
    expect(xml).toContain('<urlset');
    expect(xml).toContain('/best/costco');
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toMatch(/Disallow:\s*\/api\//);
    expect(robots).toMatch(/Sitemap:/i);
  });

  test('every sitemap URL path resolves (sampled)', async ({ request, baseURL }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    const paths = [...xml.matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(20);
    const step = Math.max(1, Math.floor(paths.length / 15));
    for (const p of paths.filter((_, i) => i % step === 0)) {
      const res = await request.get(new URL(p, baseURL).toString());
      expect(res.status(), p).toBe(200);
    }
  });

  test('privacy policy and terms open without scripts', async ({ page }) => {
    for (const [url, text] of [['/legal/privacy', /privacy/i], ['/legal/terms', /terms/i]] as const) {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(text);
    }
  });
});

test.describe('Security headers', () => {
  for (const url of ['/', '/best/costco', '/legal/privacy']) {
    test(`${url} carries the security headers and a strict CSP`, async ({ request }) => {
      const h = (await request.get(url)).headers();
      const csp = h['content-security-policy'] ?? '';
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("connect-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("form-action 'none'");
      expect(csp).not.toMatch(/script-src[^;]*('unsafe-inline'|'unsafe-eval'|\*)/);
      expect(h['x-content-type-options']).toBe('nosniff');
      expect(h['referrer-policy']).toBe('no-referrer');
      expect(h['permissions-policy']).toContain('geolocation=(self)');
      expect(h['strict-transport-security']).toMatch(/max-age=\d{7,}/);
    });
  }

  test('the app loads with no CSP violations and no third-party requests', async ({ page, baseURL }) => {
    const problems: string[] = [];
    page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push(e.message));
    const origin = new URL(baseURL!).origin;
    const foreign: string[] = [];
    page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== origin && !/^https:\/\/(static\.)?cloudflareinsights\.com$/.test(new URL(r.url()).origin)) foreign.push(r.url()); });
    await page.goto('/');
    await page.getByPlaceholder(/^Like Costco, Starbucks, Delta/).fill('Costco');
    await expect(page.locator('.answer h2')).toBeVisible();
    // Inline-script violations are only waved through when the sole inline script is Cloudflare's JSD snippet.
    const ownInline = await page.evaluate((marker) => [...document.scripts].filter((s) => !s.src && s.type !== 'application/ld+json' && !s.text.includes(marker)).length, CF_JSD);
    const unexpected = ownInline === 0 ? problems.filter((m) => !/^Executing inline script violates/.test(m)) : problems;
    expect(unexpected).toEqual([]);
    expect(foreign).toEqual([]);
  });
});

test.describe('API', () => {
  test('/api/rotating returns the feed', async ({ request }) => {
    const res = await request.get('/api/rotating');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('application/json');
    expect(res.headers()['x-robots-tag']).toMatch(/noindex/);
    const feed = await res.json();
    expect(typeof feed).toBe('object');
    expect(feed).not.toBeNull();
  });

  test('/api/stats rejects unauthenticated requests', async ({ request }) => {
    for (const url of ['/api/stats', '/api/stats/']) {
      // Cloudflare Access answers with a redirect to the login page (or 401/403); the Worker answers 404. Never 200.
      const res = await request.get(url, { maxRedirects: 0 });
      expect([301, 302, 303, 307, 401, 403, 404]).toContain(res.status());
      expect(await res.text()).not.toContain('card_to_use_usage');
    }
  });

  test('/api/stats ignores a forged Access email header', async ({ request }) => {
    const res = await request.get('/api/stats', {
      maxRedirects: 0,
      headers: { 'Cf-Access-Authenticated-User-Email': 'owner@example.com', 'Cf-Access-Jwt-Assertion': 'not.a.jwt' },
    });
    expect(res.status()).not.toBe(200);
  });
});
