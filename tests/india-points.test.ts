import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;
let cat: typeof import('../src/core/catalog');
let cats: typeof import('../src/core/categories');
let tips: typeof import('../src/core/regions/in-tips');
let merchants: typeof import('../src/core/merchants');

beforeAll(async () => {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = 'in';
  cat = await import('../src/core/catalog');
  cats = await import('../src/core/categories');
  tips = await import('../src/core/regions/in-tips');
  merchants = await import('../src/core/merchants');
});
afterAll(() => {
  delete g.__TAPRIGHT_REGION__;
  vi.resetModules();
});

describe('India point values', () => {
  it('explains where every bank program’s rupee value comes from', () => {
    for (const id of ['hdfc', 'hdfc-premium', 'axis-miles', 'axis-rp', 'icici', 'sbi', 'amexin'] as const) expect(cat.programs[id].note, id).toMatch(/₹/);
  });
});

describe('India portals and exclusions', () => {
  it('suggests the issuer’s booking portal on travel only', () => {
    expect(tips.inTips({ category: 'hotels', issuer: 'HDFC Bank' }).map((t) => t.id)).toEqual(['smartbuy']);
    expect(tips.inTips({ category: 'travel', issuer: 'Axis Bank' }).map((t) => t.id)).toEqual(['edge']);
    expect(tips.inTips({ category: 'travel', issuer: 'ICICI Bank' }).map((t) => t.id)).toEqual(['ishop']);
    expect(tips.inTips({ category: 'dining', issuer: 'HDFC Bank' })).toEqual([]);
    expect(tips.inTips({ category: 'hotels', issuer: 'SBI Card' })).toEqual([]);
  });

  it('warns about fuel and bills, and about RuPay on UPI, each with a source', () => {
    const all = [...tips.inTips({ category: 'gas' }).slice(0, 1), ...tips.inTips({ category: 'utilities' }), ...tips.inTips({ category: 'dining', network: 'rupay' })];
    expect(all.map((t) => t.id)).toEqual(['fuel-excluded', 'bills-fee', 'rupay-upi']);
    for (const t of all) expect(t.source).toMatch(/^https:\/\//);
  });

  it('finds the portals by name', () => {
    for (const q of ['hdfc smartbuy', 'travel edge', 'icici ishop']) expect(merchants.findMerchant(q)?.note, q).toBeTruthy();
    expect(cats.categorize('HDFC SMARTBUY', '')).toBe('travel');
  });
});
