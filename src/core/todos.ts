import { PERIODIC, type Cadence } from './labs';
import { localQuarter, offerFor, quarterLabel, type RotatingFeed } from './rotating';
import type { Card } from './types';

/** One thing a held card needs from you this period: activate its rotating 5%, or choose categories. */
export interface PeriodTodo {
  /** `cardId:period`, so a quarterly item is fresh again next quarter, a monthly one next month, a yearly one next year. */
  key: string;
  card: Card;
  title: string;
  detail: string;
  cadence: Cadence;
  /** Last day to act, YYYY-MM-DD, when the issuer publishes it. */
  due?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const todayIso = (now: Date) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export function periodKey(cadence: Cadence, now: Date): string {
  if (cadence === 'quarter') return localQuarter(now);
  if (cadence === 'month') return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  return String(now.getFullYear());
}

const CADENCE_TEXT: Record<Cadence, string> = { quarter: 'this quarter', month: 'this month', year: 'this year' };

/** The to-do list for the current period. Cards that pick for you (Citi Custom Cash) never appear. */
export function periodTodos(held: Card[], feed: RotatingFeed | null, now: Date = new Date()): PeriodTodo[] {
  const q = localQuarter(now);
  const out: PeriodTodo[] = [];
  for (const card of held) {
    if (card.rotating) {
      const offer = offerFor(feed, card.id, q);
      out.push({
        key: `${card.id}:${q}`,
        card,
        cadence: 'quarter',
        title: `Activate your ${card.rotating.rate}% categories`,
        detail: offer ? `${offer.title}. Activate before you spend.` : 'Check the new categories and activate them before you spend.',
        due: offer?.activateBy,
      });
    } else if (PERIODIC[card.id]) {
      const e = PERIODIC[card.id];
      out.push({ key: `${card.id}:${periodKey(e.cadence, now)}`, card, cadence: e.cadence, title: e.action, detail: `Needed ${CADENCE_TEXT[e.cadence]}.` });
    }
  }
  // Deadlines first, soonest first; then the rest in wallet order.
  return out.sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
}

/** Whole days from today to a YYYY-MM-DD date: 0 is today, negative is past. */
export function daysUntil(date: string, now: Date = new Date()): number {
  const a = Date.parse(`${todayIso(now)}T00:00:00Z`);
  const b = Date.parse(`${date}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

/** "Q4 2026" for the header. */
export const periodHeading = (now: Date = new Date()) => quarterLabel(localQuarter(now));

/** When the next calendar quarter begins, for "Resets on Jan 1". */
export function nextReset(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3 + 3, 1);
}
