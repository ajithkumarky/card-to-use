import { afterEach, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;

/** Loads a module the way the page would after the country was chosen. */
async function inRegion<T>(id: string | undefined, load: () => Promise<T>): Promise<T> {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = id;
  return load();
}
afterEach(() => {
  delete g.__TAPRIGHT_REGION__;
  vi.resetModules();
});

describe('region', () => {
  it('defaults to the US with its original storage keys', async () => {
    const r = await inRegion(undefined, () => import('../src/core/region'));
    expect(r.REGION.id).toBe('us');
    expect(r.regionKey('card-to-use:v1')).toBe('card-to-use:v1');
  });

  it('keeps each country’s saved data apart', async () => {
    const r = await inRegion('in', () => import('../src/core/region'));
    expect(r.REGION.currency).toBe('INR');
    expect(r.regionKey('card-to-use:v1')).toBe('card-to-use:v1:in');
    expect(r.regionKey('card-to-use:v1', r.REGIONS.uk)).toBe('card-to-use:v1:uk');
  });

  it('formats money in the country’s style (lakh grouping in India)', async () => {
    const us = await inRegion('us', () => import('../src/ui/format'));
    expect(us.money(123456)).toBe('$123,456');
    const inr = await inRegion('in', () => import('../src/ui/format'));
    expect(inr.money(123456)).toBe('₹1,23,456');
    const uk = await inRegion('uk', () => import('../src/ui/format'));
    expect(uk.money(1234)).toBe('£1,234');
  });

  it('only lists countries marked ready as choosable', async () => {
    const r = await inRegion('us', () => import('../src/core/region'));
    for (const id of r.REGION_IDS) expect(typeof r.REGIONS[id].ready).toBe('boolean');
    expect(r.REGIONS.us.ready).toBe(true);
  });
});

describe('statement dates by country', () => {
  it('reads 04/03/2026 as 3 April in the US and 4 March in India and the UK', async () => {
    const us = await inRegion('us', () => import('../src/core/parse'));
    expect(us.parseDate('04/03/2026')?.toISOString().slice(0, 10)).toBe('2026-04-03');
    for (const id of ['in', 'uk']) {
      const p = await inRegion(id, () => import('../src/core/parse'));
      expect(p.parseDate('04/03/2026')?.toISOString().slice(0, 10)).toBe('2026-03-04');
      expect(p.parseDate('04-03-26')?.toISOString().slice(0, 10)).toBe('2026-03-04');
      expect(p.parseDate('31.12.2026')?.toISOString().slice(0, 10)).toBe('2026-12-31');
    }
  });

  it('reads day-month-name dates everywhere', async () => {
    for (const id of ['us', 'in', 'uk']) {
      const p = await inRegion(id, () => import('../src/core/parse'));
      expect(p.parseDate('03-Apr-2026')?.toISOString().slice(0, 10)).toBe('2026-04-03');
      expect(p.parseDate('3 Apr 26')?.toISOString().slice(0, 10)).toBe('2026-04-03');
      expect(p.parseDate('15 December 2026')?.toISOString().slice(0, 10)).toBe('2026-12-15');
    }
  });
});

describe('catalogs per country', () => {
  it('every country has a well-formed catalog file', async () => {
    const c = await inRegion('us', () => import('../src/core/catalog'));
    for (const id of ['us', 'in', 'uk'] as const) {
      const cat = c.catalogFor(id);
      expect(Array.isArray(cat.cards)).toBe(true);
      expect(Array.isArray(cat.programs)).toBe(true);
      const ids = new Set<string>();
      for (const card of cat.cards) {
        expect(ids.has(card.id), `duplicate ${card.id}`).toBe(false);
        ids.add(card.id);
        expect(cat.programs.some((p) => p.id === card.program), `${card.id} program`).toBe(true);
      }
    }
  });
});
