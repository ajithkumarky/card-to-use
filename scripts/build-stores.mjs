#!/usr/bin/env node
/**
 * Builds the static store files in public/stores/ from OpenStreetMap (Overpass API). Runs on the owner's side
 * (see .github/workflows/stores.yml); it handles no user data. One file per one-degree map square, e.g. 37_-122.json:
 *   { "v": 1, "b": ["Costco", ...], "s": [[brandIndex, lat*1e4, lon*1e4], ...] }
 * Coordinates are rounded to 4 decimals (about 10 m). Data © OpenStreetMap contributors, ODbL (public/stores/LICENSE.txt).
 *
 * Usage: node scripts/build-stores.mjs [--out public/stores] [--only Costco,Target] [--from-json file.json]
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRANDS } from './store-brands.mjs';

const OVERPASS = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
/** Lower 48, Alaska, Hawaii. */
const BOXES = ['24.3,-125.1,49.6,-66.8', '51,-170,72,-129', '18.5,-161,22.5,-154.5'];
const UA = 'TapRight-store-build (static store-file generator)';

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const out = opt('--out') ?? 'public/stores';
const only = opt('--only')?.split(',');
const fromJson = opt('--from-json');

const esc = (s) => s.replace(/[\\"]/g, '\\$&');

/** Overpass QL for one brand: places whose brand or name is one of its OSM names, as points (ways and areas by their center). */
export function queryFor(osm) {
  const re = `^(${osm.map((n) => esc(n).replace(/[.*+?^${}()|[\]]/g, '\\\\$&')).join('|')})$`;
  const parts = BOXES.flatMap((box) => [`nwr["brand"~"${re}"](${box});`, `nwr["name"~"${re}"]["shop"](${box});`, `nwr["name"~"${re}"]["amenity"](${box});`]);
  return `[out:json][timeout:180];(${parts.join('')});out center qt;`;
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

async function pull(brand) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(OVERPASS, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(queryFor(brand.osm))}` });
    if (res.ok) return (await res.json()).elements ?? [];
    console.warn(`${brand.merchant}: HTTP ${res.status}, attempt ${attempt}`);
    await new Promise((r) => setTimeout(r, 15000 * attempt));
  }
  throw new Error(`Overpass kept failing for ${brand.merchant}`);
}

async function main() {
  const byBrand = {};
  if (fromJson) {
    Object.assign(byBrand, Object.fromEntries(Object.entries(JSON.parse(readFileSync(fromJson, 'utf8'))).map(([m, els]) => [m, pointsOf(els)])));
  } else {
    for (const brand of BRANDS.filter((b) => !only || only.includes(b.merchant))) {
      byBrand[brand.merchant] = pointsOf(await pull(brand));
      console.log(`${brand.merchant}: ${byBrand[brand.merchant].length}`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  const total = Object.values(byBrand).reduce((n, p) => n + p.length, 0);
  // A pull that came back nearly empty is a failure, not a reason to wipe the site's data.
  if (!only && total < 20000) throw new Error(`Only ${total} stores came back; refusing to replace the files.`);
  if (!only) rmSync(out, { recursive: true, force: true }); // a partial run adds to what's there
  mkdirSync(out, { recursive: true });
  const tiles = toTiles(byBrand);
  for (const [id, tile] of tiles) writeFileSync(join(out, `${id}.json`), JSON.stringify(tile));
  writeFileSync(join(out, 'LICENSE.txt'), 'Store locations © OpenStreetMap contributors, available under the Open Database License (https://opendatacommons.org/licenses/odbl/1-0/).\nSee https://www.openstreetmap.org/copyright\n');
  console.log(`Wrote ${tiles.length} files, ${total} stores.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => (console.error(e), process.exit(1)));
