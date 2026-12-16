import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findMerchant } from '../src/core/merchants';
import { distanceM, isStorePack, loadPack, nearbyStores, type StorePack } from '../src/core/stores';
import { isManifest, areasFor } from '../src/ui/storePacks';
import { BRANDS } from '../scripts/store-brands.mjs';
import { buildPack, categoryOf, cleanName, encode, makeMatcher, normalize, withoutBranch, type Row } from '../scripts/overture/packs';
import expected from '../scripts/overture/expected.json';

/** Three chains and a local shop around 37.7, -121.9 (degrees × 10⁴ in the pack). */
const places = [
  { name: 'Costco', cat: null, lat: 377000, lon: -1219000 },
  { name: 'Starbucks', cat: null, lat: 377003, lon: -1219002 }, // a few meters away
  { name: "Joe's Diner", cat: 'dining' as const, lat: 377004, lon: -1219003 },
  { name: 'Shell', cat: null, lat: 377040, lon: -1219000 }, // ~445 m north
];
const pack = (): StorePack => encode('us-ca', places);
const loaded = () => loadPack(pack());

describe('store packs', () => {
  it('round-trips through the format the app reads, with chains and local shops told apart', () => {
    const p = pack();
    expect(isStorePack(JSON.parse(JSON.stringify(p)))).toBe(true);
    const l = loaded();
    expect(Array.from(l.lat)).toEqual([377000, 377003, 377004, 377040]);
    expect(Array.from(l.lon)).toEqual([-1219000, -1219002, -1219003, -1219000]);
    const r = nearbyStores([l], 37.7, -121.9, 10);
    expect(r.map((s) => s.name)).toEqual(['Costco', 'Starbucks', "Joe's Diner"]);
    expect(r.find((s) => s.name === "Joe's Diner")?.category).toBe('dining');
    expect(r.find((s) => s.name === 'Costco')?.category).toBeUndefined();
  });
  it('rejects anything that is not a pack, such as the app page or a damaged file', () => {
    expect(isStorePack(null)).toBe(false);
    expect(isStorePack('<!doctype html>')).toBe(false);
    expect(isStorePack({ ...pack(), v: 1 })).toBe(false);
    expect(isStorePack({ ...pack(), i: [9, 9, 9, 9] })).toBe(false); // name index out of range
    expect(isStorePack({ ...pack(), c: ['nonsense'] })).toBe(false);
    expect(isStorePack({ ...pack(), y: [0, -1, 0, 0] })).toBe(false); // not sorted by latitude
    expect(isStorePack({ ...pack(), x: [1] })).toBe(false);
  });
  it('checks the area list', () => {
    const m = { v: 2, release: '2026-11-18.0', regions: [{ id: 'us-ca', name: 'California', country: 'us', count: 5, bytes: 100 }] };
    expect(isManifest(m)).toBe(true);
    expect(isManifest({ v: 2, regions: [{ id: 1 }] })).toBe(false);
    expect(areasFor(m as never).map((a) => a.id)).toEqual(['us-ca']);
  });
});

describe('nearbyStores', () => {
  it('measures distance', () => {
    expect(distanceM(37.7, -121.9, 37.7, -121.9)).toBe(0);
    expect(Math.round(distanceM(37.7, -121.9, 37.8, -121.9))).toBeGreaterThan(11000);
  });
  it('widens the list to match a poor GPS fix, up to 300 m, nearest first', () => {
    const wide = nearbyStores([loaded()], 37.7025, -121.9, 150); // Shell is ~167 m away, the rest ~280 m
    expect(wide[0].name).toBe('Shell');
    expect(wide.length).toBe(4);
    expect(wide[0].meters).toBeLessThan(wide[1].meters);
    expect(nearbyStores([loaded()], 37.7025, -121.9, 10).map((s) => s.name)).toEqual(['Shell']);
  });
  it('shows a shop listed twice once', () => {
    const twice = loadPack(encode('us-ca', [...places, { name: 'Costco', cat: null, lat: 377001, lon: -1219001 }]));
    expect(nearbyStores([twice], 37.7, -121.9, 10).filter((s) => s.name === 'Costco')).toHaveLength(1);
  });
  it('caps the list at five', () => {
    const many = loadPack(encode('us-ca', ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name, i) => ({ name, cat: null, lat: 377000 + i, lon: -1219000 }))));
    expect(nearbyStores([many], 37.7, -121.9, 50)).toHaveLength(5);
  });
  it('falls back to the nearest one when nothing is within a short walk', () => {
    const r = nearbyStores([loaded()], 37.7025, -121.9);
    expect(r).toHaveLength(1);
    expect(r[0].name).toBe('Shell');
  });
  it('finds nothing far from every store, and works on an empty pack', () => {
    expect(nearbyStores([loaded()], 38.5, -121.9)).toEqual([]);
    expect(nearbyStores([loadPack(encode('uk', []))], 51.5, -0.1)).toEqual([]);
  });
  it('searches only the slice of a big pack near the position', () => {
    const big = loadPack(encode('us-tx', Array.from({ length: 20000 }, (_, i) => ({ name: `Shop ${i % 50}`, cat: 'other' as const, lat: 300000 + i * 3, lon: -980000 + (i % 7) }))));
    const r = nearbyStores([big], 30.3, -98, 10);
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((s) => s.meters <= 400)).toBe(true);
  });
  it('handles the antimeridian-free far north without dividing by zero', () => {
    expect(() => nearbyStores([loaded()], 89.99, 10)).not.toThrow();
  });
});

describe('store pack build', () => {
  const find = (t: string) => findMerchant(t);
  const match = makeMatcher(find, Object.fromEntries(BRANDS.map((b: { merchant: string; osm: string[] }) => [b.merchant, b.osm])));
  const row = (name: string, brand: string | null, lat: number, lon: number, conf: number, top: string | null, primary: string | null): Row => [name, brand, lat, lon, conf, top, primary];

  it('only lists merchants the app already knows', () => {
    const bad = BRANDS.filter((b: { merchant: string }) => findMerchant(b.merchant)?.name !== b.merchant).map((b: { merchant: string }) => `${b.merchant} -> ${findMerchant(b.merchant)?.name}`);
    expect(bad).toEqual([]);
    expect(new Set(BRANDS.map((b: { merchant: string }) => b.merchant)).size).toBe(BRANDS.length);
  });
  it('maps Overture categories to the app’s categories', () => {
    expect(categoryOf('food_and_drink', 'pizza_restaurant')).toBe('dining');
    expect(categoryOf('travel_and_transportation', 'gas_station')).toBe('gas');
    expect(categoryOf('shopping', 'pharmacy')).toBe('drugstore');
    expect(categoryOf('shopping', 'grocery_store')).toBe('groceries');
    expect(categoryOf('shopping', 'clothing_store')).toBe('other');
    expect(categoryOf('lodging', 'hotel')).toBe('hotels');
    expect(categoryOf('shopping', 'shopping_mall')).toBeNull();
    expect(categoryOf('education', 'school')).toBeNull();
    expect(categoryOf(null, null)).toBeNull();
  });
  it('normalizes names for comparing', () => {
    expect(normalize("The Home Depot")).toBe(normalize('Home Depot'));
    expect(normalize("Sainsbury’s")).toBe(normalize('SAINSBURYS'));
    expect(normalize('Ben & Jerry’s')).toBe(normalize('ben and jerrys'));
  });
  it('tidies shop names and drops junk', () => {
    expect(cleanName('  Joe’s   Diner ')).toBe('Joe’s Diner');
    expect(cleanName('Visit www.example.com now')).toBeNull();
    expect(cleanName('Golden Gate National Park')).toBeNull();
    expect(cleanName('x')).toBeNull();
  });
  it('matches chains by brand through the merchant directory, but a lookalike name only by exact name', () => {
    expect(match('Costco Wholesale #123', 'Costco Wholesale')).toBe('Costco');
    expect(match('T.J. Maxx', null)).toBe('TJ Maxx');
    expect(match('Target Practice Range', null)).toBeNull();
    expect(match('Joe’s Diner', null)).toBeNull();
    expect(match('Maple Valley Market', 'Maple Valley Market')).toBeNull();
  });
  it('drops the branch tag many places carry', () => {
    expect(withoutBranch('Croma - KK Road')).toBe('Croma');
    expect(withoutBranch('Starbucks (Airport)')).toBe('Starbucks');
    expect(withoutBranch('Tesco Express, High Street')).toBe('Tesco Express');
    expect(withoutBranch('Subway #1234')).toBe('Subway');
    expect(match('Starbucks - Downtown', null)).toBe('Starbucks');
  });
  it('builds a pack: chains keep merchant names, locals keep theirs with a category, junk and low confidence go', () => {
    const rows: Row[] = [
      row('Costco Wholesale', 'Costco Wholesale', 37.7, -121.9, 0.9, 'shopping', 'warehouse_club'),
      row("Joe's Diner", null, 37.7001, -121.9, 0.9, 'food_and_drink', 'restaurant'),
      row("Joe's Diner", null, 37.7001, -121.9, 0.9, 'food_and_drink', 'restaurant'), // duplicate
      row('Shaky Cafe', null, 37.71, -121.9, 0.3, 'food_and_drink', 'cafe'), // too unsure
      row('Sunrise Elementary', null, 37.72, -121.9, 0.95, 'education', 'school'), // not a shop
      row('Westfield Mall', null, 37.73, -121.9, 0.95, 'shopping', 'shopping_mall'),
      row('Corner Pharmacy', null, 37.74, -121.9, 0.8, 'shopping', 'pharmacy'),
      row('Shell', 'Shell', 37.75, -121.9, 0.55, 'travel_and_transportation', 'gas_station'), // a chain may be less sure
    ];
    const b = buildPack('us-ca', rows, match)!;
    expect(b.places).toBe(4);
    expect(b.chains).toBe(2);
    const l = loadPack(b.pack);
    const byName = Object.fromEntries(Array.from(l.name).map((n, e) => [l.names[n], l.kind[e] ? l.cats[l.kind[e] - 1] : 'chain']));
    expect(byName).toEqual({ Costco: 'chain', "Joe's Diner": 'dining', 'Corner Pharmacy': 'drugstore', Shell: 'chain' });
    expect(isStorePack(JSON.parse(b.json))).toBe(true);
  });
  it('raises the confidence floor to fit the size limit, and gives up when it cannot', () => {
    const rows: Row[] = Array.from({ length: 400 }, (_, i) => row(`Shop number ${i}`, null, 37 + i / 1000, -121.9, 0.7 + (i % 30) / 100, 'shopping', 'clothing_store'));
    const full = buildPack('us-ca', rows, match, { maxBytes: 1e9 })!;
    const thin = buildPack('us-ca', rows, match, { maxBytes: full.bytes * 0.6 })!;
    expect(thin.floor).toBeGreaterThan(full.floor);
    expect(thin.places).toBeLessThan(full.places);
    expect(buildPack('us-ca', rows, match, { maxBytes: 10 })).toBeNull();
  });
});

describe('expected chains per country', () => {
  afterEach(() => {
    delete (globalThis as { __TAPRIGHT_REGION__?: string }).__TAPRIGHT_REGION__;
    vi.resetModules();
  });
  for (const country of ['uk', 'in'] as const)
    it(`are all merchants in the ${country.toUpperCase()} directory`, async () => {
      vi.resetModules();
      (globalThis as { __TAPRIGHT_REGION__?: string }).__TAPRIGHT_REGION__ = country;
      const { findMerchant: find } = await import('../src/core/merchants');
      const bad = (expected as unknown as Record<string, string[]>)[country].filter((n) => find(n)?.name !== n);
      expect(bad).toEqual([]);
    });
});

describe('privacy of the nearby feature', () => {
  const ui = readFileSync('src/ui/nearby.tsx', 'utf8');
  const packs = readFileSync('src/ui/storePacks.ts', 'utf8');
  it('reads the position once, on tap, never watching it', () => {
    expect(ui).toContain('getCurrentPosition');
    expect(ui).not.toMatch(/watchPosition/);
  });
  it('keeps the position and the matched store out of every network call, counter and storage', () => {
    expect(ui).not.toMatch(/track\(|sendBeacon|localStorage|sessionStorage|\/api\/|fetch\(/);
    expect(readFileSync('src/core/stores.ts', 'utf8')).not.toMatch(/fetch\(|geolocation/);
    expect(packs).not.toMatch(/geolocation|coords|latitude|longitude|sendBeacon|\/api\//);
  });
  it('only ever requests static files named by the chosen area, never anything built from a position', () => {
    expect([...packs.matchAll(/\bfetch\(\s*([^,)]+)/g)].map((m) => m[1].trim()).sort()).toEqual(['MANIFEST_URL', 'packUrl(id']);
    expect(packs).toContain('export const packUrl = (id: string) => `/stores/packs/${id}.json.gz`');
  });
});
