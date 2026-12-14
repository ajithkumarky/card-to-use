#!/usr/bin/env node
/**
 * Builds the static store files in public/stores/ from OpenStreetMap (Overpass API). Runs on the owner's side
 * (see .github/workflows/stores.yml); it handles no user data. One file per one-degree map square, e.g. 37_-122.json:
 *   { "v": 1, "b": ["Costco", ...], "s": [[brandIndex, lat*1e4, lon*1e4], ...] }
 * Coordinates are rounded to 4 decimals (about 10 m). Data © OpenStreetMap contributors, ODbL (public/stores/LICENSE.txt).
 *
 * Usage: node scripts/build-stores.mjs [--out public/stores] [--only Costco,Target] [--from-json file.json]
 *   In CI the pull is split so each job finishes quickly: `--shard 2/8 --points-out shards/2.json` pulls one slice,
 *   then `--merge shards` combines every slice into the tile files.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { BRANDS } from './store-brands.mjs';

/** Public Overpass servers, tried in turn: when one is overloaded (HTTP 502/504/429) the next takes over. */
const MIRRORS = process.env.OVERPASS_URL
  ? [process.env.OVERPASS_URL]
  : ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
/** Lower 48, Alaska, Hawaii. */
const BOXES = ['24.3,-125.1,49.6,-66.8', '51,-170,72,-129', '18.5,-161,22.5,-154.5'];
const UA = 'TapRight-store-build (static store-file generator)';
const BATCH = 4;
const T0 = Date.now();
/** Progress line with elapsed time, written straight away so a running job's log shows it. */
const log = (msg) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s] ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const out = opt('--out') ?? 'public/stores';
const only = opt('--only')?.split(',');
const fromJson = opt('--from-json');
const shard = opt('--shard'); // "2/8": the second of eight slices of the chains
const pointsOut = opt('--points-out') ?? 'shard.json';
const reportFile = opt('--report'); // where to write a short markdown summary of the run
const mergeDir = opt('--merge'); // a folder of the shards' files

const esc = (s) => s.replace(/[\\"]/g, '\\$&');

/**
 * Overpass QL for some brands: places whose brand tag, or whose name on a shop or amenity, is exactly one of their
 * OSM names, as points (ways and areas by their center). Exact matches use the tag index, which is far lighter on
 * the public servers than a regular expression.
 */
export function queryFor(osm) {
  const parts = BOXES.flatMap((box) => osm.flatMap((n) => [`nwr["brand"="${esc(n)}"](${box});`, `nwr["name"="${esc(n)}"]["shop"](${box});`, `nwr["name"="${esc(n)}"]["amenity"](${box});`]));
  return `[out:json][timeout:240];(${parts.join('')});out center qt;`;
}

/** Elements to [lat, lon] points, skipping anything marked as not a working store. */
export function pointsOf(elements) {
  const pts = [];
  for (const e of elements) {
    const t = e.tags ?? {};
    if (t['disused'] || t['abandoned'] || t['disused:shop'] || t['disused:amenity'] || t['opening_hours'] === 'off') continue;
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    pts.push([Math.round(lat * 1e4), Math.round(lon * 1e4)]);
  }
  return pts;
}

/** Groups { merchant: points } into tiles, dropping duplicates (same brand within the same 1e-4 cell). */
export function toTiles(byBrand) {
  const tiles = new Map();
  for (const [merchant, pts] of Object.entries(byBrand)) {
    for (const [la, lo] of pts) {
      const id = `${Math.floor(la / 1e4)}_${Math.floor(lo / 1e4)}`;
      if (!tiles.has(id)) tiles.set(id, { v: 1, b: [], s: [], seen: new Set() });
      const t = tiles.get(id);
      const key = `${merchant}|${la}|${lo}`;
      if (t.seen.has(key)) continue;
      t.seen.add(key);
      let bi = t.b.indexOf(merchant);
      if (bi < 0) bi = t.b.push(merchant) - 1;
      t.s.push([bi, la, lo]);
    }
  }
  return [...tiles].map(([id, t]) => [id, { v: 1, b: t.b, s: t.s.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]) }]);
}

/** Which merchant an element belongs to, by its brand or name tag. */
export function merchantOf(el, index) {
  const t = el.tags ?? {};
  return index.get(String(t.brand ?? '').toLowerCase()) ?? index.get(String(t.name ?? '').toLowerCase());
}

/** One Overpass request, walking through the mirrors with growing waits. Overpass can answer 200 with a "remark" and no data when it gives up, which counts as a failure. */
async function request(query, label) {
  let lastError = 'no attempt';
  for (let round = 0; round < 3; round++) {
    for (const url of MIRRORS) {
      try {
        const started = Date.now();
        log(`${label}: asking ${new URL(url).host}`);
        const res = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(query)}`, signal: AbortSignal.timeout(300_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (/error|timed out|out of memory/i.test(json.remark ?? '')) throw new Error(`Overpass remark: ${json.remark}`);
        log(`${label}: ${json.elements?.length ?? 0} elements in ${Math.round((Date.now() - started) / 1000)}s`);
        return json.elements ?? [];
      } catch (e) {
        lastError = `${new URL(url).host}: ${e.message}`;
        log(`${label}: failed (${lastError})`);
        await sleep(5000 + Math.random() * 5000);
      }
    }
    await sleep(30_000 * 2 ** round); // everything is busy: wait 30 s, 60 s, then 120 s
  }
  throw new Error(`${label}: ${lastError}`);
}

/** Pulls a group of brands in one request, or one by one if the group fails. Returns { merchant: points } and the merchants that failed. */
async function pullGroup(group) {
  const index = new Map(group.flatMap((b) => b.osm.map((n) => [n.toLowerCase(), b.merchant])));
  const result = {};
  const failed = [];
  try {
    const els = await request(queryFor(group.flatMap((b) => b.osm)), group.map((b) => b.merchant).join(', '));
    const per = {};
    for (const el of els) {
      const m = merchantOf(el, index);
      if (m) (per[m] ??= []).push(el);
    }
    for (const b of group) result[b.merchant] = pointsOf(per[b.merchant] ?? []);
  } catch {
    if (group.length === 1) failed.push(group[0].merchant);
    else
      for (const b of group) {
        const r = await pullGroup([b]);
        Object.assign(result, r.result);
        failed.push(...r.failed);
      }
  }
  return { result, failed };
}

/** Points already in the tiles on disk, per merchant, so a brand that fails this month keeps last month's stores. */
function readExisting(dir, merchants) {
  const byBrand = {};
  if (!existsSync(dir)) return byBrand;
  for (const f of readdirSync(dir).filter((f) => /^-?\d+_-?\d+\.json$/.test(f))) {
    try {
      const t = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      for (const [bi, la, lo] of t.s) if (merchants.has(t.b[bi])) (byBrand[t.b[bi]] ??= []).push([la, lo]);
    } catch {}
  }
  return byBrand;
}

/** Pulls every brand given, with one more try at the end for those that failed. Returns { byBrand, failed }. */
async function pullAll(brands, onProgress = () => {}) {
  const byBrand = {};
  let failed = [];
  for (let i = 0; i < brands.length; i += BATCH) {
    const r = await pullGroup(brands.slice(i, i + BATCH));
    Object.assign(byBrand, r.result);
    failed.push(...r.failed);
    for (const [m, p] of Object.entries(r.result)) log(`${m}: ${p.length} stores${p.length < 50 ? '  <-- very few, check its OSM spelling' : ''}`);
    log(`${Math.min(i + BATCH, brands.length)} of ${brands.length} chains done`);
    onProgress(byBrand, failed);
    await sleep(3000);
  }
  if (failed.length) {
    console.warn(`Retrying ${failed.length} brands after a pause: ${failed.join(', ')}`);
    await sleep(120_000);
    const again = [];
    for (const m of failed) {
      const r = await pullGroup(brands.filter((b) => b.merchant === m));
      Object.assign(byBrand, r.result);
      again.push(...r.failed);
    }
    failed = again;
  }
  return { byBrand, failed };
}

/** Writes the tile files from per-brand points. Brands in `failed` keep what the files on disk already hold. */
function writeTiles(byBrand, failed, brands, partial) {
  const kept = [];
  const old = readExisting(out, new Set([...failed, ...(partial ? BRANDS.map((b) => b.merchant).filter((m) => !(m in byBrand)) : [])]));
  for (const m of failed) if (old[m]) (byBrand[m] = old[m], kept.push(m));
  // A run limited to some chains (--only) refreshes just those and carries every other chain over unchanged.
  if (partial) for (const [m, p] of Object.entries(old)) if (!(m in byBrand)) byBrand[m] = p;
  if (failed.length) console.warn(`Could not refresh ${failed.length} chains (${failed.join(', ')}); kept the previous stores for ${kept.length}.`);
  const total = Object.values(byBrand).reduce((n, p) => n + p.length, 0);
  // A pull that mostly failed or came back nearly empty is an error, not a reason to wipe the site's data.
  if (!partial && failed.length > brands.length * 0.25) throw new Error(`${failed.length} of ${brands.length} chains failed; refusing to replace the files.`);
  if (!partial && total < 20000) throw new Error(`Only ${total} stores came back; refusing to replace the files.`);
  if (!partial) rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const tiles = toTiles(byBrand);
  // Tiles from a partial run replace the old ones, which is safe because the old stores were carried over above.
  for (const [id, tile] of tiles) writeFileSync(join(out, `${id}.json`), JSON.stringify(tile));
  writeFileSync(join(out, 'LICENSE.txt'), 'Store locations © OpenStreetMap contributors, available under the Open Database License (https://opendatacommons.org/licenses/odbl/1-0/).\nSee https://www.openstreetmap.org/copyright\n');
  console.log(`Wrote ${tiles.length} files, ${total} stores${failed.length ? `; ${failed.length} chains not refreshed: ${failed.join(', ')}` : ''}.`);
  const empty = BRANDS.map((b) => b.merchant).filter((m) => !byBrand[m]?.length);
  const stale = failed.filter((m) => !empty.includes(m));
  const lines = [
    `Store refresh: ${tiles.length} files, ${total} stores, ${BRANDS.length - empty.length} of ${BRANDS.length} chains have stores.`,
    '',
    empty.length ? `**NO STORES for ${empty.length} chains** (their pull failed and there was nothing earlier to keep, or OSM has none): ${empty.join(', ')}.` : 'Every chain has stores.',
    stale.length ? `**NOT REFRESHED this run, previous stores kept:** ${stale.join(', ')}. Re-run the workflow with these in the "chains" box to retry just them.` : 'Every chain was refreshed this run.',
  ];
  if (reportFile) writeFileSync(reportFile, lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

async function main() {
  let brands = BRANDS.filter((b) => !only || only.includes(b.merchant));
  if (shard) {
    // Pull one slice of the chains and save the raw points, for the matrix job in .github/workflows/stores.yml.
    const [i, n] = shard.split('/').map(Number);
    brands = brands.filter((_, k) => k % n === i - 1);
    mkdirSync(dirname(pointsOut), { recursive: true });
    // Saved after every batch, so a job that is cut off by its time limit still hands over what it finished.
    const save = (points, failed) => writeFileSync(pointsOut, JSON.stringify({ points, failed }));
    const { byBrand, failed } = await pullAll(brands, save);
    save(byBrand, failed);
    console.log(`Shard ${shard}: ${Object.keys(byBrand).length} brands, ${failed.length} failed.`);
  } else if (mergeDir) {
    // Combine the shards' files. A chain whose shard never reported counts as failed.
    const byBrand = {};
    const failed = new Set();
    for (const f of (existsSync(mergeDir) ? readdirSync(mergeDir, { recursive: true }) : []).filter((f) => f.endsWith('.json'))) {
      const part = JSON.parse(readFileSync(join(mergeDir, f), 'utf8'));
      Object.assign(byBrand, part.points);
      for (const m of part.failed) failed.add(m);
    }
    for (const b of brands) if (!(b.merchant in byBrand)) failed.add(b.merchant);
    for (const m of failed) delete byBrand[m];
    writeTiles(byBrand, [...failed], brands, !!only);
  } else if (fromJson) {
    const byBrand = Object.fromEntries(Object.entries(JSON.parse(readFileSync(fromJson, 'utf8'))).map(([m, els]) => [m, pointsOf(els)]));
    writeTiles(byBrand, [], brands, !!only);
  } else {
    const { byBrand, failed } = await pullAll(brands);
    writeTiles(byBrand, failed, brands, !!only);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => (console.error(e), process.exit(1)));
