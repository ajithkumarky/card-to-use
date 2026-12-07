import raw from '../data/cards.json';
import { withPerks } from './perks';
import type { Card, Catalog, ProgramId, Program } from './types';

const baseCatalog = raw as Catalog;
export const catalog: Catalog = { ...baseCatalog, cards: baseCatalog.cards.map(withPerks) };
export const programs = Object.fromEntries(catalog.programs.map((p) => [p.id, p])) as Record<ProgramId, Program>;
export const libraryCards: Card[] = catalog.cards;

/** "2026-11-29" → "November 2026". The full day stays in the data; the page only needs the month. Formatted by hand so the build, the browser and the tests never differ by time zone. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const checkedOn = (() => {
  const [y, m] = catalog.lastChecked.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
})();
