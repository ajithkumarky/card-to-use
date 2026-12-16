/**
 * The pure part of the store-pack build (no file or network access, so tests can run it): Overture place rows in,
 * packs in the format src/core/stores.ts reads out. scripts/build-packs.ts is the command-line wrapper.
 */
import cats from './categories.json';
import type { CategoryId } from '../../src/core/types';
import type { StorePack } from '../../src/core/stores';

/** A raw row from extract.py: [name, brand, lat, lon, confidence, top-level category, primary category]. */
export type Row = [string, string | null, number, number, number, string | null, string | null];

export const US_STATE_NAMES: Record<string, string> = {
  al: 'Alabama', ak: 'Alaska', az: 'Arizona', ar: 'Arkansas', ca: 'California', co: 'Colorado', ct: 'Connecticut', de: 'Delaware', dc: 'District of Columbia', fl: 'Florida', ga: 'Georgia', hi: 'Hawaii',
  id: 'Idaho', il: 'Illinois', in: 'Indiana', ia: 'Iowa', ks: 'Kansas', ky: 'Kentucky', la: 'Louisiana', me: 'Maine', md: 'Maryland', ma: 'Massachusetts', mi: 'Michigan', mn: 'Minnesota',
  ms: 'Mississippi', mo: 'Missouri', mt: 'Montana', ne: 'Nebraska', nv: 'Nevada', nh: 'New Hampshire', nj: 'New Jersey', nm: 'New Mexico', ny: 'New York', nc: 'North Carolina', nd: 'North Dakota',
  oh: 'Ohio', ok: 'Oklahoma', or: 'Oregon', pa: 'Pennsylvania', ri: 'Rhode Island', sc: 'South Carolina', sd: 'South Dakota', tn: 'Tennessee', tx: 'Texas', ut: 'Utah', vt: 'Vermont', va: 'Virginia',
  wa: 'Washington', wv: 'West Virginia', wi: 'Wisconsin', wy: 'Wyoming',
};

export type Country = 'us' | 'uk' | 'in';
export const regionName = (id: string) => (id === 'uk' ? 'United Kingdom' : id === 'in' ? 'India' : US_STATE_NAMES[id.replace(/^us-/, '')] ?? id);
export const countryOf = (id: string): Country => (id === 'uk' ? 'uk' : id === 'in' ? 'in' : 'us');

/** The confidence a place needs to be kept, by country. Overture scores how sure it is that a place exists; India's scores run lower. */
export const MIN_CONFIDENCE: Record<Country, number> = { us: 0.7, uk: 0.7, in: 0.55 };
/** A chain's place can be less certain and still be worth showing: the brand is known to exist. */
export const CHAIN_CONFIDENCE = 0.5;
/** A pack is served gzipped, so this is the file's size as stored and downloaded: under Cloudflare's 25 MiB per-file limit with room to spare, and a download people accept. */
export const MAX_PACK_BYTES = 8 * 1024 * 1024;
/** Unpacked size of the JSON, which the phone parses into memory: kept to a size a mid-range phone handles without trouble. */
export const MAX_PACK_JSON_BYTES = 28 * 1024 * 1024;
/** Raising the confidence floor to shrink a pack stops here: past it the pack is too thin to be useful and the build fails instead. */
export const CEILING_CONFIDENCE = 0.95;

const TOP = cats.top as Record<string, CategoryId>;
const PRIMARY = cats.primary as Record<string, CategoryId>;
const SKIP = new Set(cats.skip);
/** Places nobody pays at, even when their category looks like a shop: parks, refuges and the like. */
const NOT_A_SHOP = /\b(park|refuge|sanctuary|reserve|trail|beach|lake|forest|monument|cemetery|memorial|campground|national)\b/i;

/** The app's card category for an Overture category, or null when the place is not somewhere you pay. */
export function categoryOf(top: string | null, primary: string | null): CategoryId | null {
  if (primary && SKIP.has(primary)) return null;
  if (primary && PRIMARY[primary]) return PRIMARY[primary];
  if (top && TOP[top]) return TOP[top];
  return null;
}

/** Lowercase letters and digits only, with "the", "&" and "and" dropped, so "Sainsbury's" and "SAINSBURYS" and "The Home Depot" compare equal. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&|\band\b|\bthe\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '');
}

/** A place name without the branch tag many carry: "Croma - KK Road", "Starbucks (Airport)", "Tesco Express, High St", "Subway #1234". */
export function withoutBranch(name: string): string {
  return name.replace(/\s+[-–—|]\s+.*$/, '').replace(/\s*\(.*\)\s*$/, '').replace(/,.*$/, '').replace(/\s*#\s*\d+.*$/, '').trim();
}

/** Merchant categories that have no storefront to be at (a place branded Amazon is a locker, not a shop that pays like Amazon.com). Online retailers are not here: many have stores (Croma, Apple, Currys), and the app's note for them says how the store codes. */
const NO_STOREFRONT = new Set<CategoryId>(['streaming', 'utilities', 'airfare', 'amazon']);

export interface MerchantLike {
  name: string;
  category: CategoryId;
}

/**
 * Decides which merchant (in the app's directory) a place is, if any. A place with a brand is matched on the brand
 * through the app's own merchant patterns, exactly as a typed name would be; one without a brand must have a name
 * that is exactly a merchant's name or one of its listed spellings, so "Target Practice Range" is not Target.
 */
export function makeMatcher(find: (text: string) => MerchantLike | undefined, aliases: Record<string, string[]> = {}) {
  const alias = new Map<string, string>();
  for (const [merchant, names] of Object.entries(aliases)) for (const n of [merchant, ...names]) alias.set(normalize(n), merchant);
  const ok = (m: MerchantLike | undefined) => (m && !NO_STOREFRONT.has(m.category) ? m : undefined);
  return (name: string, brand: string | null): string | null => {
    if (brand) {
      const a = alias.get(normalize(brand));
      if (a) return a;
      const m = ok(find(brand));
      if (m) return m.name;
    }
    for (const n of new Set([name, withoutBranch(name)])) {
      const a = alias.get(normalize(n));
      if (a) return a;
      const m = ok(find(n));
      if (m && normalize(m.name) === normalize(n)) return m.name;
    }
    return null;
  };
}

/** A shop name worth showing: not empty, not a web address, not absurdly long, tidied. */
export function cleanName(name: string): string | null {
  const n = name.replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 48 || /https?:|www\.|@/i.test(n) || NOT_A_SHOP.test(n)) return null;
  return n;
}

export interface Built {
  pack: StorePack;
  json: string;
  /** Size of the file as stored and downloaded (gzipped when `measure` is given), and of the JSON inside it. */
  bytes: number;
  jsonBytes: number;
  /** The confidence floor that was used after any thinning. */
  floor: number;
  places: number;
  chains: number;
  chainCounts: Record<string, number>;
}

/** Encodes places into the pack format (sorted by latitude, names by popularity so the common ones get short indexes). */
export function encode(id: string, places: { name: string; cat: CategoryId | null; lat: number; lon: number }[]): StorePack {
  const sorted = [...places].sort((a, b) => a.lat - b.lat || a.lon - b.lon);
  const freq = new Map<string, number>();
  for (const p of sorted) freq.set(p.name, (freq.get(p.name) ?? 0) + 1);
  const names = [...freq.keys()].sort((a, b) => freq.get(b)! - freq.get(a)! || (a < b ? -1 : 1));
  const nameIndex = new Map(names.map((n, k) => [n, k]));
  const catList: CategoryId[] = [];
  const la0 = sorted[0]?.lat ?? 0;
  const lo0 = sorted.reduce((m, p) => Math.min(m, p.lon), sorted[0]?.lon ?? 0);
  const pack: StorePack = { v: 2, id, la0, lo0, n: names, c: catList, i: [], k: [], y: [], x: [] };
  let prev = la0;
  for (const p of sorted) {
    pack.i.push(nameIndex.get(p.name)!);
    if (p.cat === null) pack.k.push(0);
    else {
      let ci = catList.indexOf(p.cat);
      if (ci < 0) ci = catList.push(p.cat) - 1;
      pack.k.push(ci + 1);
    }
    pack.y.push(p.lat - prev);
    prev = p.lat;
    pack.x.push(p.lon - lo0);
  }
  return pack;
}

/**
 * Builds one area's pack from its raw rows. Chains the merchant directory knows keep the merchant's name and carry no
 * category (the app looks them up by name); other places keep their own name and a category. Duplicates (the same name
 * within about 10 m) are dropped. If the file would be over `maxBytes` (as stored, so gzipped) or its JSON over `maxJsonBytes`, the confidence floor rises in steps until it
 * fits; returns null when it cannot fit even at the ceiling.
 */
export function buildPack(
  id: string,
  rows: Row[],
  match: (name: string, brand: string | null) => string | null,
  opts: { minConfidence?: number; maxBytes?: number; maxJsonBytes?: number; measure?: (json: string) => number } = {},
): Built | null {
  const maxBytes = opts.maxBytes ?? MAX_PACK_BYTES;
  const maxJson = opts.maxJsonBytes ?? MAX_PACK_JSON_BYTES;
  const measure = opts.measure ?? ((json: string) => new TextEncoder().encode(json).length);
  let floor = opts.minConfidence ?? MIN_CONFIDENCE[countryOf(id)];
  const prepared = rows.flatMap(([rawName, brand, lat, lon, conf, top, primary]) => {
    const chain = match(rawName, brand);
    const cat = categoryOf(top, primary);
    const name = chain ?? cleanName(rawName);
    if (!name || (!chain && cat === null)) return [];
    return [{ name, cat: chain ? null : cat, lat: Math.round(lat * 1e4), lon: Math.round(lon * 1e4), conf, chain: !!chain }];
  });
  for (;; floor = Math.round((floor + 0.05) * 100) / 100) {
    const seen = new Set<string>();
    const kept = prepared.filter((p) => {
      if (p.conf < (p.chain ? Math.min(floor, CHAIN_CONFIDENCE) : floor)) return false;
      const key = `${p.name}|${p.lat}|${p.lon}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const pack = encode(id, kept);
    const json = JSON.stringify(pack);
    const jsonBytes = new TextEncoder().encode(json).length;
    const bytes = measure(json);
    if (bytes <= maxBytes && jsonBytes <= maxJson) {
      const chainCounts: Record<string, number> = {};
      for (const p of kept) if (p.chain) chainCounts[p.name] = (chainCounts[p.name] ?? 0) + 1;
      return { pack, json, bytes, jsonBytes, floor, places: kept.length, chains: Object.values(chainCounts).reduce((a, b) => a + b, 0), chainCounts };
    }
    if (floor >= CEILING_CONFIDENCE) return null;
  }
}
