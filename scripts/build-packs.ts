/**
 * Step 2 of the store-pack build: turns the raw files from scripts/overture/extract.py into the packs the app downloads,
 * public/stores/packs/<area>.json.gz (gzipped JSON; a US state `us-ca`, `uk` or `in`), plus index.json listing them for the area picker.
 * Run on the owner's side (see .github/workflows/stores.yml); it handles no user data.
 *
 *   npx vite-node scripts/build-packs.ts -- --country us --raw raw --out public/stores/packs [--report report.md]
 *
 * It fails loudly instead of shipping a thin pack: after writing everything it can, it exits non-zero when an area is
 * missing, is much smaller than last month, cannot be made small enough, or when an expected chain has no places.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildPack, countryOf, MAX_PACK_BYTES, MAX_PACK_JSON_BYTES, regionName, type Built, type Country, type Row } from './overture/packs';
import { makeMatcher } from './overture/packs';
import { BRANDS } from './store-brands.mjs';
import expected from './overture/expected.json';
import extraAliases from './overture/aliases.json';

const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const country = (opt('--country') ?? 'us') as Country;
const gzip = (json: string) => gzipSync(json, { level: 9 });
const rawDir = opt('--raw') ?? 'raw';
const out = opt('--out') ?? 'public/stores/packs';
const reportFile = opt('--report');
const meta = existsSync(join(rawDir, 'meta.json')) ? JSON.parse(readFileSync(join(rawDir, 'meta.json'), 'utf8')) : {};

/** The areas that must exist for a country. */
const US_AREAS = 'al ak az ar ca co ct de dc fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy'.split(' ').map((s) => `us-${s}`);
const AREAS = country === 'us' ? US_AREAS : [country];
/** A pack with fewer places than this is treated as a broken extract, not a small state. */
const MIN_PLACES = country === 'us' ? 1500 : 50_000;
/** A pack that shrank by more than this against last month's is held back for a look. */
const MAX_SHRINK = 0.3;

async function main() {
  (globalThis as { __TAPRIGHT_REGION__?: string }).__TAPRIGHT_REGION__ = country;
  const { findMerchant } = await import('../src/core/merchants');
  const aliases: Record<string, string[]> = country === 'us' ? Object.fromEntries(BRANDS.map((b: { merchant: string; osm: string[] }) => [b.merchant, b.osm])) : (extraAliases as unknown as Record<string, Record<string, string[]>>)[country] ?? {};
  const match = makeMatcher((t) => findMerchant(t), aliases);
  const mustHave: string[] = country === 'us' ? BRANDS.map((b: { merchant: string }) => b.merchant) : (expected as Record<string, string[]>)[country];

  const manifestPath = join(out, 'index.json');
  const previous: { regions: { id: string; count: number }[] } = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { regions: [] };
  const before = new Map(previous.regions.map((r) => [r.id, r.count]));
  mkdirSync(out, { recursive: true });

  const problems: string[] = [];
  const built = new Map<string, Built>();
  const chainTotals: Record<string, number> = {};
  for (const id of AREAS) {
    const file = join(rawDir, `${id}.jsonl`);
    if (!existsSync(file)) {
      problems.push(`**${regionName(id)}** has no raw data at all.`);
      continue;
    }
    const rows: Row[] = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const b = buildPack(id, rows, match, { measure: (json) => gzip(json).length });
    if (!b) {
      problems.push(`**${regionName(id)}** cannot fit in ${MAX_PACK_BYTES / 1048576} MB (${MAX_PACK_JSON_BYTES / 1048576} MB unpacked) even at the highest confidence floor.`);
      continue;
    }
    if (b.places < MIN_PLACES) problems.push(`**${regionName(id)}** has only ${b.places} places (needs ${MIN_PLACES}).`);
    const was = before.get(id);
    if (was && b.places < was * (1 - MAX_SHRINK)) problems.push(`**${regionName(id)}** shrank from ${was} to ${b.places} places.`);
    writeFileSync(join(out, `${id}.json.gz`), gzip(b.json));
    built.set(id, b);
    for (const [m, n] of Object.entries(b.chainCounts)) chainTotals[m] = (chainTotals[m] ?? 0) + n;
    console.log(`${id}: ${b.places} places (${b.chains} chain), ${(b.bytes / 1e6).toFixed(1)} MB gzipped (${(b.jsonBytes / 1e6).toFixed(1)} MB unpacked), confidence ≥ ${b.floor}`);
  }

  const noStores = mustHave.filter((m) => !chainTotals[m]);
  if (noStores.length) problems.push(`**NO STORES for ${noStores.length} chains:** ${noStores.join(', ')}.`);

  // The area list covers every country that has packs: this run's areas replace theirs, others are kept.
  const mine = (id: string) => countryOf(id) === country;
  const kept = previous.regions.filter((r) => !mine(r.id));
  const regions = [...kept, ...[...built].map(([id, b]) => ({ id, name: regionName(id), country, count: b.places, bytes: b.bytes }))];
  // An area that failed this run keeps its old file and entry so the picker never lists a pack that is not there.
  for (const r of previous.regions) if (mine(r.id) && !built.has(r.id) && existsSync(join(out, `${r.id}.json.gz`))) regions.push(r as (typeof regions)[number]);
  regions.sort((a, b) => (a.id < b.id ? -1 : 1));
  const release = (meta as { release?: string }).release;
  writeFileSync(manifestPath, JSON.stringify({ v: 2, release: release ?? (previous as { release?: string }).release ?? null, regions }));
  writeFileSync(join(out, 'LICENSE.txt'), 'Place data © Overture Maps Foundation, made available under the Community Data License Agreement – Permissive, Version 2.0 (https://cdla.dev/permissive-2-0/).\nSee https://docs.overturemaps.org/attribution/\n');
  // Packs for areas no longer listed are removed.
  for (const f of readdirSync(out)) if (/^(us-[a-z]{2}|uk|in)\.json(\.gz)?$/.test(f) && !regions.some((r) => `${r.id}.json.gz` === f)) rmSync(join(out, f));

  const total = [...built.values()].reduce((n, b) => n + b.places, 0);
  const lines = [
    `Store packs (${country.toUpperCase()}, Overture release ${release ?? 'unknown'}): ${built.size} of ${AREAS.length} areas, ${total} places.`,
    '',
    problems.length ? `**PROBLEMS:**\n${problems.map((p) => `- ${p}`).join('\n')}` : 'Every area and every expected chain is present.',
  ];
  if (reportFile) writeFileSync(reportFile, lines.join('\n') + '\n');
  console.log(lines.join('\n'));
  if (problems.length) process.exit(1);
}

main().catch((e) => (console.error(e), process.exit(1)));
