import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;
let tips: typeof import('../src/core/regions/in-tips');

beforeAll(async () => {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = 'in';
  tips = await import('../src/core/regions/in-tips');
});
afterAll(() => {
  delete g.__TAPRIGHT_REGION__;
  vi.resetModules();
});

const ids = (o: Parameters<typeof tips.inTips>[0]) => tips.inTips(o).map((t) => t.id);

describe('India tips', () => {
  it('adds the fuel surcharge waiver after the fuel exclusion warning', () => {
    expect(ids({ category: 'gas' })).toEqual(['fuel-excluded', 'fuel-waiver']);
    expect(tips.inTips({ category: 'gas' })[1].text).toMatch(/₹400 to ₹4,000/);
  });

  it('adds forex markup only when paying abroad', () => {
    expect(ids({ category: 'dining' })).toEqual([]);
    expect(ids({ category: 'dining', abroad: true })).toEqual(['forex']);
    expect(tips.inTips({ category: 'dining', abroad: true })[0].text).toMatch(/3\.5%/);
  });

  it('explains the quarterly spend rule for lounges on flights only', () => {
    expect(ids({ category: 'airfare' })).toEqual(['lounge']);
    expect(ids({ category: 'hotels' })).toEqual([]);
    expect(tips.inTips({ category: 'airfare' })[0].text).toMatch(/₹75,000/);
  });

  it('points to the card’s page for milestones on cards with a real fee', () => {
    const t = tips.inTips({ category: 'dining', annualFee: 12500, issuerUrl: 'https://example.com/card', cardName: 'Infinia' });
    expect(t.map((x) => x.id)).toEqual(['milestone']);
    expect(t[0].text).toContain('₹12,500');
    expect(t[0].source).toBe('https://example.com/card');
    expect(ids({ category: 'dining', annualFee: 500, issuerUrl: 'https://example.com/card' })).toEqual([]);
  });

  it('stacks portal, lounge and milestone tips on a premium card’s flight', () => {
    expect(ids({ category: 'airfare', issuer: 'HDFC Bank', annualFee: 12500, issuerUrl: 'https://x.in' })).toEqual(['smartbuy', 'lounge', 'milestone']);
  });
});
