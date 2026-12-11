import usRaw from '../data/cards.json';
import inRaw from '../data/in/cards.json';
import ukRaw from '../data/uk/cards.json';
import { withPerks } from './perks';
import { REGION, type RegionId } from './region';
import type { Card, Catalog, ProgramId, Program } from './types';

const RAW: Record<RegionId, unknown> = { us: usRaw, in: inRaw, uk: ukRaw };

/** One country's catalog, with perks attached. The app uses `catalog` (the active country); tests and the build can ask for any. */
export function catalogFor(region: RegionId): Catalog {
  const base = RAW[region] as Catalog;
  return { ...base, cards: base.cards.map(withPerks) };
}

export const catalog: Catalog = catalogFor(REGION.id);
export const programs = Object.fromEntries(catalog.programs.map((p) => [p.id, p])) as Record<ProgramId, Program>;
export const libraryCards: Card[] = catalog.cards;

/** "2026-11-29" → "November 2026". The full day stays in the data; the page only needs the month. Formatted by hand so the build, the browser and the tests never differ by time zone. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const checkedOn = (() => {
  const [y, m] = catalog.lastChecked.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
})();

/** What to print where rates carry a date: the month, or a plain warning while the data is an unchecked draft. */
export const ratesStamp = catalog.draft ? 'Draft rates, not yet checked against the issuers' : `Rates checked ${checkedOn}`;
