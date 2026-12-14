import { isStorePack, loadPack, type LoadedPack } from '../core/stores';
import { REGION } from '../core/region';

/**
 * Downloading and keeping the store packs (see src/core/stores.ts). The person picks an area once; its whole pack is
 * fetched from this site as one static file and kept in the browser's cache storage, so "Where am I?" afterwards
 * needs no network at all. Only the area's name is ever visible to the host, never a position.
 */

export interface AreaInfo {
  id: string;
  name: string;
  country: string;
  count: number;
  bytes: number;
}
export interface Manifest {
  v: 2;
  release: string | null;
  regions: AreaInfo[];
}

export const MANIFEST_URL = '/stores/packs/index.json';
/** A pack is gzipped JSON (about a quarter of its unpacked size), unpacked in the browser. */
export const packUrl = (id: string) => `/stores/packs/${id}.json.gz`;

/** The saved choice: which area, and which data release it was downloaded from. A display preference, kept out of Forget me's reach like the country and theme. */
const AREA_KEY = 'card-to-use:store-area';
const CACHE = 'tapright-store-packs-v2';

export interface SavedArea {
  id: string;
  release: string | null;
}

export function savedArea(): SavedArea | null {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(AREA_KEY) ?? 'null') as SavedArea | null;
    return v && typeof v.id === 'string' && /^(us-[a-z]{2}|uk|in)$/.test(v.id) ? { id: v.id, release: typeof v.release === 'string' ? v.release : null } : null;
  } catch {
    return null;
  }
}

function saveArea(a: SavedArea | null) {
  try {
    if (a) globalThis.localStorage?.setItem(AREA_KEY, JSON.stringify(a));
    else globalThis.localStorage?.removeItem(AREA_KEY);
  } catch {
    // Storage blocked: the pack still works for this visit, and the choice is asked again next time.
  }
}

export function isManifest(x: unknown): x is Manifest {
  const m = x as Manifest | null;
  return (
    !!m && m.v === 2 && Array.isArray(m.regions) &&
    m.regions.every((r) => typeof r.id === 'string' && typeof r.name === 'string' && typeof r.country === 'string' && Number.isFinite(r.count) && Number.isFinite(r.bytes))
  );
}

const isJson = (res: Response) => res.ok && (res.headers.get('content-type') ?? '').includes('json');

/** Gzip's two opening bytes: a missing file comes back as the app's own HTML page, which is not one. */
const isGzip = (b: Uint8Array) => b.length > 18 && b[0] === 0x1f && b[1] === 0x8b;

/** Unpacks gzipped bytes to text. */
async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

async function parsePack(bytes: Uint8Array, id?: string): Promise<LoadedPack | null> {
  // A host that already unpacked it (Content-Encoding) hands over plain JSON, which is just as good.
  const plain = bytes[0] === 0x7b;
  if (!plain && !isGzip(bytes)) return null;
  const data: unknown = JSON.parse(plain ? new TextDecoder().decode(bytes) : await gunzip(bytes));
  return isStorePack(data) && (!id || data.id === id) ? loadPack(data) : null;
}

/** The list of downloadable areas, or null when the site has none (the host answers a missing file with the app's own page). */
export async function loadManifest(): Promise<Manifest | null> {
  try {
    const res = await fetch(MANIFEST_URL, { cache: 'no-cache' });
    if (!isJson(res)) return null;
    const data: unknown = await res.json();
    return isManifest(data) ? data : null;
  } catch {
    return null;
  }
}

/** The areas that belong to the active country (the US has one per state; the UK and India one each). */
export const areasFor = (m: Manifest) => m.regions.filter((r) => r.country === REGION.id);

const cacheKey = (id: string, release: string | null) => `${packUrl(id)}?r=${encodeURIComponent(release ?? 'x')}`;
const memory = new Map<string, LoadedPack>();

/** The pack from this device's storage, if the saved choice has been downloaded. */
export async function cachedPack(a: SavedArea): Promise<LoadedPack | null> {
  const key = cacheKey(a.id, a.release);
  const hit = memory.get(key);
  if (hit) return hit;
  try {
    const res = await globalThis.caches?.open(CACHE).then((c) => c.match(key));
    if (!res) return null;
    const p = await parsePack(new Uint8Array(await res.arrayBuffer()), a.id);
    if (p) memory.set(key, p);
    return p;
  } catch {
    return null;
  }
}

/** Downloads an area's pack, keeps it for next time, remembers the choice, and drops any older pack. Null if the file is missing or damaged. */
export async function downloadPack(id: string, release: string | null): Promise<LoadedPack | null> {
  try {
    const res = await fetch(packUrl(id));
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const p = await parsePack(bytes, id);
    if (!p) return null;
    const key = cacheKey(id, release);
    try {
      const c = await globalThis.caches?.open(CACHE);
      if (c) {
        for (const k of await c.keys()) await c.delete(k);
        await c.put(key, new Response(bytes as BodyInit, { headers: { 'content-type': 'application/gzip' } }));
      }
    } catch {
      // No cache storage (private mode, plain http): the pack works for this visit only.
    }
    memory.clear();
    memory.set(key, p);
    saveArea({ id, release });
    return p;
  } catch {
    return null;
  }
}

/** Deletes the downloaded pack and the saved choice. */
export async function removePack(): Promise<void> {
  memory.clear();
  saveArea(null);
  try {
    await globalThis.caches?.delete(CACHE);
  } catch {
    // Nothing stored.
  }
}
