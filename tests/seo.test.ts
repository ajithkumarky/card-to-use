import { describe, expect, it } from 'vitest';
import bundled from '../src/data/rotating.json';
import type { RotatingFeed } from '../src/core/rotating';
import { buildPages, rotatingPage, sitemap } from '../src/seo/pages';

const feed = bundled as RotatingFeed;

describe('search landing pages', () => {
  const { files, urls } = buildPages();
  const page = (path: string) => files.find(([p]) => p === path)?.[1] ?? '';

  it('builds category, merchant, card and hub pages with unique paths', () => {
    expect(new Set(files.map(([p]) => p)).size).toBe(files.length);
    for (const p of ['best/index.html', 'cards/index.html', 'best/groceries.html', 'best/costco.html', 'cards/chase-sapphire-preferred.html'])
      expect(page(`/${p}`)).toContain('<h1>');
  });

  it('gives each page a title, description and canonical URL', () => {
    for (const [, html] of files) {
      expect(html).toMatch(/<title>[^<]{10,}<\/title>/);
      expect(html).toContain('<meta name="description"');
      expect(html).toContain('<link rel="canonical" href="https://cards.kidiyoor.com/');
      expect(html).not.toContain('<script>');
    }
  });

  it('leaves out cards a merchant does not take', () => {
    // US Costco warehouses take only Visa, so no American Express card is ranked there.
    expect(page('/best/costco.html').match(/<tbody>[\s\S]*<\/tbody>/)![0]).not.toMatch(/American Express [A-Z]/);
  });

  it('ranks at cash-out value by default and offers points value as a choice', () => {
    const html = page('/best/costco.html');
    // The toggle and the points ranking sit beside the default, and the script is a file (the CSP allows no inline scripts).
    expect(html).toContain('data-pts-toggle');
    expect(html).toContain('<script src="/seo/points.js"></script>');
    expect(html).toContain('data-pts="cash" aria-pressed="true"');
    const rows = [...html.matchAll(/<tr data-best="(\d+)" data-cash="(\d+)"[^>]*>.*?<a href="\/cards\/([^"]+)"/g)].map((m) => ({ best: +m[1], cash: +m[2], id: m[3] }));
    const venturePos = rows.find((r) => r.id.includes('venture-x'))!;
    const costcoPos = rows.find((r) => r.id.includes('costco'))!;
    // Rows are written in cash order, and each carries its points-value position for the toggle.
    expect(rows.map((r) => r.cash)).toEqual([...rows.map((r) => r.cash)].sort((x, y) => x - y));
    expect(costcoPos.cash).toBeLessThan(venturePos.cash);
    expect(venturePos.best).toBeLessThan(costcoPos.best);
    expect(html).toMatch(/data-pm="best both" hidden/);
  });

  it('gives merchant guides channel tabs, a static "your best card" prompt and quick picks, all in the HTML as sent', () => {
    const html = page('/best/costco.html');
    expect(html).toContain('class="tabs"');
    expect(html).toContain('href="/best/costco-com"');
    expect(html).toContain('href="/best/costco-gas"');
    expect(html).toContain('data-mine');
    expect(html).toContain('Check your cards');
    expect(html).toContain('Best no annual fee');
    expect(html).toContain('<script src="/seo/mine.js" defer></script>');
    expect(html).toContain('id="rank-data"');
  });

  it('lists every page, plus the live rotating page, in the sitemap', () => {
    const xml = sitemap(urls, '2026-11-29');
    expect(xml).toContain('<loc>https://cards.kidiyoor.com/best/groceries</loc>');
    expect(xml).toContain('<loc>https://cards.kidiyoor.com/rotating-categories</loc>');
    expect(xml.match(/<loc>/g)!.length).toBe(files.length + 2);
  });
});

describe('rotating categories page', () => {
  it("shows this quarter's categories from the feed", () => {
    const html = rotatingPage(feed, new Date('2026-11-29T12:00:00Z'));
    expect(html).toContain('Q4 2026');
    expect(html).toContain('Grocery Stores, Dining and American Red Cross Donations');
    expect(html).toContain('Restaurants, Entertainment and Utilities');
  });

  it("says when a quarter isn't announced yet instead of showing old categories", () => {
    const html = rotatingPage(feed, new Date('2027-01-05T12:00:00Z'));
    expect(html).toContain('Q1 2027');
    expect(html).toContain('hasn’t announced Q1 2027 yet');
    expect(html).not.toContain('Restaurants, Entertainment and Utilities');
  });
});

describe('comparison pages', () => {
  const { files, urls } = buildPages();
  it('builds each pair with both cards, their fees and a sitemap entry', () => {
    const page = files.find(([p]) => p === '/compare/chase-sapphire-preferred-vs-amex-platinum.html');
    expect(page).toBeTruthy();
    const html = page![1];
    expect(html).toContain('<h1>Chase Sapphire Preferred vs American Express Platinum');
    expect(html).toContain('<link rel="canonical" href="https://cards.kidiyoor.com/compare/chase-sapphire-preferred-vs-amex-platinum">');
    expect(html).toContain('annual fee');
    expect(urls).toContain('/compare/chase-sapphire-preferred-vs-amex-platinum');
    expect(urls).toContain('/compare/');
  });
});
