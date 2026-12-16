import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guards for the promise "your statements and cards never leave your device". They don't prove the promise on
 * their own, but they fail if someone adds a new way for the page to talk to the network, or loosens the
 * browser-enforced policy that blocks every host but this site's own.
 */

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|js|html)$/.test(p) ? [p] : [];
  });

const source = files('src').filter((f) => !f.startsWith(join('src', 'data')));

describe('Content-Security-Policy (public/_headers)', () => {
  const headers = readFileSync('public/_headers', 'utf8');
  const csp = headers.match(/Content-Security-Policy:\s*(.+)/)?.[1] ?? '';
  const directive = (name: string) => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `));

  it('lets the page talk only to its own origin', () => {
    expect(csp).not.toBe('');
    expect(directive('default-src')).toBe("default-src 'self'");
    // Cloudflare Web Analytics (the host's own visit counter) is the one allowed outside host.
    expect(directive('connect-src')).toBe("connect-src 'self' https://cloudflareinsights.com");
    expect(directive('form-action')).toBe("form-action 'none'");
  });

  it('allows no third-party host or inline script beyond Cloudflare Web Analytics', () => {
    expect(csp.replace(/https:\/\/(static\.)?cloudflareinsights\.com/g, '')).not.toMatch(/https?:|\*|\/\//);
    expect(directive('script-src')).toBe("script-src 'self' https://static.cloudflareinsights.com");
    expect(directive('img-src')).not.toMatch(/https?:|\*/);
  });
});

describe('network calls in the app', () => {
  it('only uses fetch, and only for same-site endpoints and static store files', () => {
    const urls = new Set<string>();
    for (const f of source) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/\bfetch\(\s*([^,)]+)/g)) urls.add(m[1].trim());
    }
    // MANIFEST_URL is the list of downloadable areas and packUrl(id) a whole area's store pack (a state, the UK or India), so the site learns the area chosen, never a point (see src/core/stores.ts).
    expect([...urls].sort()).toEqual(["'/api/event'", "'/api/feedback'", "'/api/rotating'", 'MANIFEST_URL', 'packUrl(id']);
  });

  it('has no beacons, sockets, XHR, event streams or injected scripts', () => {
    for (const f of source) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/sendBeacon|XMLHttpRequest|new WebSocket|new EventSource|importScripts|createElement\(['"](script|iframe|img)/);
    }
  });

  it('loads no script, font or stylesheet from another host', () => {
    for (const f of [...source, 'index.html']) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/<(script|link)[^>]+(src|href)=["']https?:\/\/(?!cards\.kidiyoor\.com)/);
      expect(text, f).not.toMatch(/@import\s+url\(["']?https?:|url\(["']?https?:/);
    }
  });

  it('keeps the usage and feedback senders free of transaction data', () => {
    const usage = readFileSync('src/ui/usage.ts', 'utf8');
    expect(usage).toContain('JSON.stringify({ counts: pending })');
    const feedback = readFileSync('src/ui/feedback.tsx', 'utf8');
    expect(feedback).toContain('JSON.stringify({ kind, message, contact, page, website, ms:');
  });

  it('keeps the offline service worker strictly same-origin with no external hosts', () => {
    const sw = readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain('url.origin !== self.location.origin');
    expect(sw).not.toMatch(/https?:\/\//);
    expect(sw).toContain("url.pathname !== '/api/rotating'");
  });
});
