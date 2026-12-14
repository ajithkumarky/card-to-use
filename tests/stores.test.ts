import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findMerchant } from '../src/core/merchants';
import { distanceM, isStoreTile, nearbyStores, tileId, tileIdsFor, type StoreTile } from '../src/core/stores';
import { BRANDS } from '../scripts/store-brands.mjs';
import { merchantOf, pointsOf, queryFor, toTiles } from '../scripts/build-stores.mjs';

const tile: StoreTile = {
  v: 1,
  b: ['Costco', 'Starbucks', 'Shell'],
  s: [
    [0, 377000, -1219000], // 37.7000, -121.9000
    [1, 377003, -1219002], // a few meters away
    [2, 377040, -1219000], // ~445 m north
    [0, 377001, -1219001], // Costco mapped twice (building + point)
  ],
};

describe('store tiles', () => {
  it('names the one-degree square, including for negative longitudes', () => {
    expect(tileId(37.7, -121.9)).toBe('37_-122');
    expect(tileId(40.0, -74.0)).toBe('40_-74');
  });
  it('adds a neighbor only near an edge', () => {
    expect(tileIdsFor(37.5, -121.5)).toEqual(['37_-122']);
    expect(tileIdsFor(37.999, -121.5).sort()).toEqual(['37_-122', '38_-122']);
    expect(tileIdsFor(37.999, -121.001)).toHaveLength(4);
  });
  it('rejects anything that is not a store tile, such as the app page', () => {
    expect(isStoreTile(tile)).toBe(true);
    expect(isStoreTile(null)).toBe(false);
    expect(isStoreTile({ v: 1, b: ['A'], s: [[3, 1, 1]] })).toBe(false);
    expect(isStoreTile('<!doctype html>')).toBe(false);
  });
});

describe('nearbyStores', () => {
  it('measures distance', () => {
    expect(distanceM(37.7, -121.9, 37.7, -121.9)).toBe(0);
    expect(Math.round(distanceM(37.7, -121.9, 37.8, -121.9))).toBeGreaterThan(11000);
  });
  it('lists the stores you are at, nearest first, with a doubly mapped store once', () => {
    const r = nearbyStores([tile], 37.7, -121.9, 10);
    expect(r.map((s) => s.name)).toEqual(['Costco', 'Starbucks']);
  });
  it('widens the list to match a poor GPS fix, up to 300 m, nearest first', () => {
    const wide = nearbyStores([tile], 37.7025, -121.9, 150); // Shell is ~167 m away, the Costco and Starbucks ~280 m
    expect(wide.map((s) => s.name)).toEqual(['Shell', 'Starbucks', 'Costco']);
    expect(wide[0].meters).toBeLessThan(wide[1].meters);
    expect(nearbyStores([tile], 37.7025, -121.9, 10).map((s) => s.name)).toEqual(['Shell']);
  });
  it('caps the list at five', () => {
    const many: StoreTile = { v: 1, b: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], s: [0, 1, 2, 3, 4, 5, 6].map((i) => [i, 377000 + i, -1219000]) };
    expect(nearbyStores([many], 37.7, -121.9, 50)).toHaveLength(5);
  });
  it('falls back to the nearest one when nothing is within a short walk', () => {
    const r = nearbyStores([tile], 37.7025, -121.9);
    expect(r).toHaveLength(1);
    expect(r[0].name).toBe('Shell');
  });
  it('finds nothing far from every store', () => {
    expect(nearbyStores([tile], 38.5, -121.9)).toEqual([]);
  });
});

describe('store build script', () => {
  it('only lists merchants the app already knows', () => {
    const bad = BRANDS.filter((b) => findMerchant(b.merchant)?.name !== b.merchant).map((b) => `${b.merchant} -> ${findMerchant(b.merchant)?.name}`);
    expect(bad).toEqual([]);
    expect(new Set(BRANDS.map((b) => b.merchant)).size).toBe(BRANDS.length);
  });
  it('builds a query that escapes names', () => {
    const q = queryFor(['Dunkin\'', 'Say "hi"', 'T.J. Maxx']);
    expect(q).toContain('["brand"="Say \\"hi\\""]');
    expect(q).toContain('["name"="T.J. Maxx"]["shop"]');
    expect(q).toContain('out center');
  });
  it('assigns elements to their brand by brand or name tag, ignoring case', () => {
    const index = new Map([['costco wholesale', 'Costco'], ['costco', 'Costco'], ['target', 'Target']]);
    expect(merchantOf({ tags: { brand: 'Costco Wholesale' } }, index)).toBe('Costco');
    expect(merchantOf({ tags: { name: 'TARGET' } }, index)).toBe('Target');
    expect(merchantOf({ tags: { name: 'Corner Shop' } }, index)).toBeUndefined();
  });
  it('rounds to 4 places, uses a way center, and skips closed stores', () => {
    const pts = pointsOf([
      { lat: 37.700049, lon: -121.900051, tags: {} },
      { center: { lat: 40.1, lon: -74.2 }, tags: {} },
      { lat: 1, lon: 1, tags: { disused: 'yes' } },
    ]);
    expect(pts).toEqual([[377000, -1219001], [401000, -742000]]);
  });
  it('groups by square and the output round-trips through the runtime reader', () => {
    const tiles = toTiles({ Costco: [[377000, -1219000], [377000, -1219000], [401000, -742000]], Target: [[377001, -1219000]] });
    expect(tiles.map(([id]) => id).sort()).toEqual(['37_-122', '40_-75']);
    const [, t] = tiles.find(([id]) => id === '37_-122')!;
    expect(isStoreTile(t)).toBe(true);
    expect(t.s).toHaveLength(2);
  });
});

describe('privacy of the nearby feature', () => {
  const ui = readFileSync('src/ui/nearby.tsx', 'utf8');
  it('reads the position once, on tap, never watching it', () => {
    expect(ui).toContain('getCurrentPosition');
    expect(ui).not.toMatch(/watchPosition/);
  });
  it('keeps the position and the matched store out of every network call and counter', () => {
    expect(ui).not.toMatch(/track\(|sendBeacon|localStorage|sessionStorage|\/api\//);
    expect(ui).toContain('fetch(tileUrl(id))');
    expect(readFileSync('src/core/stores.ts', 'utf8')).not.toMatch(/fetch\(/);
  });
});
