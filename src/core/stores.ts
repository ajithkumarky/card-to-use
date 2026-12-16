/**
 * Nearby-store matching, done entirely on the device. The person picks an area once (a US state, the UK or India), the
 * app downloads that whole area's store pack, and every "Where am I?" after that is matched against the pack in the
 * browser. The host only ever learns which area was chosen, never where the person is: the position is compared
 * with the pack here and is never sent, stored or logged.
 *
 * Packs are built by scripts/build-packs.ts from Overture Maps places (© Overture Maps Foundation, CDLA-Permissive-2.0).
 * They hold only a name, a rough category and a coordinate rounded to about 10 m, and stay separate from the card data.
 */
import { CATEGORY_IDS, type CategoryId } from './types';

/**
 * One area's stores as downloaded, in columns so the file compresses well. Entry `e` is the place named `n[i[e]]`;
 * `k[e]` is 0 for a chain the merchant directory knows (the name is that merchant's name), or 1 + an index into `c`
 * for a local shop, whose card category is `c[k[e] - 1]`. Entries are sorted by latitude: `y` holds the first latitude
 * in `la0` (degrees × 10⁴) plus the step from the previous entry, and `x` holds longitude × 10⁴ minus `lo0`.
 */
export interface StorePack {
  v: 2;
  id: string;
  la0: number;
  lo0: number;
  n: string[];
  c: CategoryId[];
  i: number[];
  k: number[];
  y: number[];
  x: number[];
}

/** A pack unpacked for searching: absolute coordinates (× 10⁴) in typed arrays, still sorted by latitude. */
export interface LoadedPack {
  id: string;
  names: string[];
  cats: CategoryId[];
  name: Uint32Array;
  kind: Uint8Array;
  lat: Int32Array;
  lon: Int32Array;
}

export interface NearbyStore {
  name: string;
  meters: number;
  /** Set for a local shop (not in the merchant directory): the card category to treat it as. Chains are looked up by name. */
  category?: CategoryId;
}

/** How close counts as "at" a store, and how far to look when nothing is that close. */
export const AT_STORE_M = 150;
export const MAX_SEARCH_M = 400;

const sq = (n: number) => n * n;

/** Distance in meters between two points (haversine). */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a = sq(Math.sin(((lat2 - lat1) * r) / 2)) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * sq(Math.sin(((lon2 - lon1) * r) / 2));
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

const isIntArray = (a: unknown, len?: number): a is number[] => Array.isArray(a) && (len === undefined || a.length === len) && a.every((n) => Number.isInteger(n));

/** Whether a downloaded file looks like a store pack. A missing file can come back as the app's own HTML page, which must not be trusted. */
export function isStorePack(x: unknown): x is StorePack {
  const p = x as StorePack | null;
  if (!p || p.v !== 2 || typeof p.id !== 'string' || !Number.isInteger(p.la0) || !Number.isInteger(p.lo0)) return false;
  if (!Array.isArray(p.n) || !p.n.every((s) => typeof s === 'string')) return false;
  if (!Array.isArray(p.c) || !p.c.every((c) => (CATEGORY_IDS as readonly string[]).includes(c))) return false;
  if (!isIntArray(p.i) || !isIntArray(p.k, p.i.length) || !isIntArray(p.y, p.i.length) || !isIntArray(p.x, p.i.length)) return false;
  return p.i.every((n) => n >= 0 && n < p.n.length) && p.k.every((n) => n >= 0 && n <= p.c.length) && p.y.every((n) => n >= 0);
}

/** Unpacks a validated pack into typed arrays (coordinates are made absolute). */
export function loadPack(p: StorePack): LoadedPack {
  const count = p.i.length;
  const lat = new Int32Array(count);
  const lon = new Int32Array(count);
  let la = p.la0;
  for (let e = 0; e < count; e++) {
    la += p.y[e];
    lat[e] = la;
    lon[e] = p.lo0 + p.x[e];
  }
  return { id: p.id, names: p.n, cats: p.c, name: Uint32Array.from(p.i), kind: Uint8Array.from(p.k), lat, lon };
}

/** First index in `lat` (sorted) whose value is at least `v`. */
function lowerBound(lat: Int32Array, v: number): number {
  let lo = 0;
  let hi = lat.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lat[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** How far around the position to list stores: twice the GPS error, between AT_STORE_M and MAX_AROUND_M. Indoors a phone is often 50 m or more off, and the store you're in can be farther away than a neighbor. */
export const MAX_AROUND_M = 300;
export const searchRadiusM = (accuracyM?: number) => Math.min(MAX_AROUND_M, Math.max(AT_STORE_M, 2 * (accuracyM && Number.isFinite(accuracyM) ? accuracyM : 0)));

/**
 * The stores around a point, nearest first, up to `max`: every store within the search radius (see searchRadiusM),
 * one entry per name-and-place (the same shop listed twice shows once). If none is that close, the single nearest
 * within MAX_SEARCH_M. Only the slice of the pack within MAX_SEARCH_M of the point is looked at.
 */
export function nearbyStores(packs: LoadedPack[], lat: number, lon: number, accuracyM?: number, max = 5): NearbyStore[] {
  const found: { name: string; category?: CategoryId; lat: number; lon: number; meters: number }[] = [];
  const dLat = Math.ceil((MAX_SEARCH_M / 111_000) * 1e4) + 1;
  const dLon = Math.ceil((MAX_SEARCH_M / (111_000 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)))) * 1e4) + 1;
  const la = Math.round(lat * 1e4);
  const lo = Math.round(lon * 1e4);
  for (const p of packs)
    for (let e = lowerBound(p.lat, la - dLat); e < p.lat.length && p.lat[e] <= la + dLat; e++) {
      if (Math.abs(p.lon[e] - lo) > dLon) continue;
      const slat = p.lat[e] / 1e4;
      const slon = p.lon[e] / 1e4;
      const meters = distanceM(lat, lon, slat, slon);
      if (meters <= MAX_SEARCH_M) found.push({ name: p.names[p.name[e]], category: p.kind[e] ? p.cats[p.kind[e] - 1] : undefined, lat: slat, lon: slon, meters });
    }
  found.sort((a, b) => a.meters - b.meters);
  const out: typeof found = [];
  for (const f of found) {
    if (out.some((o) => o.name === f.name && distanceM(o.lat, o.lon, f.lat, f.lon) < 60)) continue;
    out.push(f);
  }
  const radius = searchRadiusM(accuracyM);
  const close = out.filter((o) => o.meters <= radius).slice(0, max);
  return (close.length ? close : out.slice(0, 1)).map(({ name, meters, category }) => ({ name, meters: Math.round(meters / 10) * 10, ...(category ? { category } : {}) }));
}
