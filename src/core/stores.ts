/**
 * Nearby-store matching, done entirely on the device. The app downloads a static file for the one-degree map
 * square the person is in (about 110 km across), so the server only ever learns a rough region, never a point.
 * The position itself is compared against that file in the browser and is never sent, stored or logged.
 *
 * Store files are built by scripts/build-stores.mjs from OpenStreetMap (© OpenStreetMap contributors, ODbL).
 * They hold only a brand name and a coordinate rounded to about 10 m, and stay separate from the card data.
 */

/** One map square's stores: `b` is the brand names (merchant names the app already knows), `s` is [brand index, lat×1e4, lon×1e4]. */
export interface StoreTile {
  v: 1;
  b: string[];
  s: [number, number, number][];
}

export interface NearbyStore {
  name: string;
  meters: number;
}

/** How close counts as "at" a store, and how far to look when nothing is that close. */
export const AT_STORE_M = 150;
export const MAX_SEARCH_M = 400;

const sq = (n: number) => n * n;

/** The map square a point is in, e.g. "37_-122" for 37.7N, 121.9W. */
export const tileId = (lat: number, lon: number) => `${Math.floor(lat)}_${Math.floor(lon)}`;
export const tileUrl = (id: string) => `/stores/${id}.json`;

/** The square itself, plus a neighbor when the point is within `marginDeg` of that edge, so a store just across the line still shows. */
export function tileIdsFor(lat: number, lon: number, marginDeg = 0.01): string[] {
  const ids = new Set<string>();
  for (const dLat of [-marginDeg, 0, marginDeg]) for (const dLon of [-marginDeg, 0, marginDeg]) ids.add(tileId(lat + dLat, lon + dLon));
  return [...ids];
}

/** Distance in meters between two points (haversine). */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a = sq(Math.sin(((lat2 - lat1) * r) / 2)) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * sq(Math.sin(((lon2 - lon1) * r) / 2));
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Whether a downloaded file looks like a store tile. A missing tile can come back as the app's own HTML page, which must not be trusted. */
export function isStoreTile(x: unknown): x is StoreTile {
  const t = x as StoreTile | null;
  return (
    !!t && t.v === 1 && Array.isArray(t.b) && t.b.every((n) => typeof n === 'string') && Array.isArray(t.s) &&
    t.s.every((r) => Array.isArray(r) && r.length === 3 && r.every((n) => Number.isFinite(n)) && !!t.b[r[0]])
  );
}

/** How far around the position to list stores: twice the GPS error, between AT_STORE_M and MAX_AROUND_M. Indoors a phone is often 50 m or more off, and the store you're in can be farther away than a neighbor. */
export const MAX_AROUND_M = 300;
export const searchRadiusM = (accuracyM?: number) => Math.min(MAX_AROUND_M, Math.max(AT_STORE_M, 2 * (accuracyM && Number.isFinite(accuracyM) ? accuracyM : 0)));

/**
 * The stores around a point, nearest first, up to `max`: every store within the search radius (see searchRadiusM),
 * one entry per brand-and-place (the same chain mapped twice, say as a building and a point, shows once). If none is
 * that close, the single nearest within MAX_SEARCH_M.
 */
export function nearbyStores(tiles: StoreTile[], lat: number, lon: number, accuracyM?: number, max = 5): NearbyStore[] {
  const found: { name: string; lat: number; lon: number; meters: number }[] = [];
  for (const t of tiles)
    for (const [bi, la, lo] of t.s) {
      const slat = la / 1e4;
      const slon = lo / 1e4;
      const meters = distanceM(lat, lon, slat, slon);
      if (meters <= MAX_SEARCH_M) found.push({ name: t.b[bi], lat: slat, lon: slon, meters });
    }
  found.sort((a, b) => a.meters - b.meters);
  const out: typeof found = [];
  for (const f of found) {
    if (out.some((o) => o.name === f.name && distanceM(o.lat, o.lon, f.lat, f.lon) < 60)) continue;
    out.push(f);
  }
  const radius = searchRadiusM(accuracyM);
  const close = out.filter((o) => o.meters <= radius).slice(0, max);
  return (close.length ? close : out.slice(0, 1)).map(({ name, meters }) => ({ name, meters: Math.round(meters / 10) * 10 }));
}
