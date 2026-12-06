import { describe, expect, it } from 'vitest';
import { libraryCards, programs } from '../src/core/catalog';
import { buildCheatSheet, buildIcs, creditKey, creditsFor, kindFor, leakNeedles, reminderEvents, verdicts } from '../src/core/labs';
import type { RotatingFeed } from '../src/core/rotating';
import type { Transaction } from '../src/core/types';

const card = (id: string) => libraryCards.find((c) => c.id === id)!;
const tx = (description: string, amount: number, bankCategory = ''): Transaction => ({ date: null, description, amount, bankCategory, cardLabel: '' });

describe('credits data', () => {
  it('only names cards that are in the catalog, with unique credit ids', () => {
    const ids = new Set(libraryCards.map((c) => c.id));
    for (const id of ['amex-platinum', 'amex-gold', 'amex-green', 'chase-sapphire-reserve', 'capital-one-venture-x', 'wells-fargo-autograph-journey', 'chase-united-quest', 'bofa-premium-rewards']) {
      expect(ids.has(id)).toBe(true);
      const list = creditsFor(id);
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
    }
  });
});

describe('keep, downgrade or cancel', () => {
  it('sorts the verdict by fee-adjusted value', () => {
    expect(kindFor(10, 100)).toBe('keep');
    expect(kindFor(0, 100)).toBe('keep');
    expect(kindFor(-20, 100)).toBe('close');
    expect(kindFor(-90, 100)).toBe('rethink');
    expect(kindFor(-200, 695)).toBe('close');
  });

  it('counts credits the statement shows, capped at the credit, and annualizes them', () => {
    const gold = card('amex-gold');
    // $25 of Uber in 2 months is $150 a year, over the $120 credit.
    const out = verdicts({ held: [gold], adds: new Map([[gold.id, 300]]), transactions: [tx('UBER *TRIP', 25), tx('Whole Foods', 400, 'Groceries')], months: 2 });
    expect(out).toHaveLength(1);
    const uber = out[0].credits.find((c) => c.def.id === 'uber')!;
    expect(uber.seen).toBeCloseTo(150, 5);
    expect(uber.counted).toBe(120);
    expect(out[0].creditsValue).toBe(120);
    expect(out[0].net).toBeCloseTo(300 + 120 - gold.annualFee, 5);
    // Nothing for credits not in the statement.
    expect(out[0].credits.find((c) => c.def.id === 'dunkin')!.counted).toBe(0);
  });

  it('ignores refunds, and counts manual credits only once ticked', () => {
    const plat = card('amex-platinum');
    const base = { held: [plat], adds: new Map([[plat.id, 0]]), transactions: [tx('UBER CREDIT', -50)], months: 1 };
    expect(verdicts(base)[0].credits.find((c) => c.def.id === 'uber')!.counted).toBe(0);
    expect(verdicts(base)[0].credits.find((c) => c.def.id === 'hotel')!.counted).toBe(0);
    const ticked = verdicts({ ...base, confirmed: new Set([creditKey(plat.id, 'hotel')]) });
    expect(ticked[0].credits.find((c) => c.def.id === 'hotel')!.counted).toBe(600);
  });

  it('always counts automatic credits and skips no-fee cards', () => {
    const vx = card('capital-one-venture-x');
    const out = verdicts({ held: [vx, card('citi-double-cash')], adds: new Map(), transactions: [], months: 1 });
    expect(out.map((v) => v.card.id)).toEqual([vx.id]);
    expect(out[0].credits.find((c) => c.def.id === 'miles')!.counted).toBe(100);
  });

  it('matches short keywords on word boundaries', () => {
    const gr = card('amex-green');
    const hit = verdicts({ held: [gr], adds: new Map(), transactions: [tx('CLEAR SECURE INC', 100)], months: 12 });
    expect(hit[0].credits[0].counted).toBe(100);
    const miss = verdicts({ held: [gr], adds: new Map(), transactions: [tx('NUCLEAR PLANT GIFT SHOP', 100)], months: 12 });
    expect(miss[0].credits[0].counted).toBe(0);
  });
});

describe('cheat sheet', () => {
  const held = [card('citi-double-cash'), card('amex-gold')];
  it('names the best held card for each category, and for the biggest merchants in a statement', () => {
    const sheet = buildCheatSheet({
      held, mode: 'cash', programs,
      transactions: [tx('WHOLE FOODS MKT 123', 900, 'Groceries'), tx('Shell Oil 5744', 300, 'Gas'), tx('Starbucks 1', 50, 'Dining')],
      months: 1,
    });
    expect(sheet.merchants[0].label.toLowerCase()).toContain('whole foods');
    expect(sheet.merchants[0].pick.card.id).toBe('amex-gold');
    expect(sheet.merchants[0].spend).toBeCloseTo(900 * 12, 5);
    const groceries = sheet.categories.find((c) => c.label === 'Groceries')!;
    expect(groceries.pick.card.id).toBe('amex-gold');
    expect(sheet.categories.find((c) => c.label === 'Everything else')!.pick.card.id).toBe('citi-double-cash');
  });
  it('is empty without cards, and has categories but no merchants without a statement', () => {
    expect(buildCheatSheet({ held: [], mode: 'best' })).toEqual({ merchants: [], categories: [] });
    const s = buildCheatSheet({ held, mode: 'best' });
    expect(s.merchants).toHaveLength(0);
    expect(s.categories.length).toBeGreaterThan(8);
  });
});

describe('reminders calendar', () => {
  const feed: RotatingFeed = {
    checkedAt: '2026-11-27T00:00:00Z', changedAt: '2026-11-27T00:00:00Z',
    offers: { 'chase-freedom-flex': [{ quarter: '2026-Q4', start: '2026-10-01', end: '2026-12-31', title: 'Grocery Stores, Dining', categories: ['groceries', 'dining'], extras: [], activateBy: '2026-12-14', source: 'https://media.chase.com/x' }] },
  };
  const now = new Date(2026, 11, 6, 12);
  it('adds a start-of-quarter nudge for each upcoming quarter and a dated deadline when the issuer gave one', () => {
    const ev = reminderEvents([card('chase-freedom-flex'), card('citi-double-cash')], feed, now);
    expect(ev.some((e) => e.date === '2027-01-01' && /Q1 2027/.test(e.title))).toBe(true);
    expect(ev.some((e) => e.date === '2026-10-01')).toBe(false);
    expect(ev.find((e) => e.uid.includes('deadline'))?.date).toBe('2026-12-11');
    expect(ev.every((e) => e.uid.startsWith('chase-freedom-flex'))).toBe(true);
    expect(reminderEvents([card('citi-double-cash')], feed, now)).toEqual([]);
  });
  it('writes a valid calendar file with CRLF, escaped text and short lines', () => {
    const ics = buildIcs([{ uid: 'a@x', date: '2027-01-01', title: 'Activate, now; ok', detail: 'x'.repeat(200) }], new Date('2026-12-06T10:00:00Z'));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270101');
    expect(ics).toContain('DTEND;VALUE=DATE:20270102');
    expect(ics).toContain('DTSTAMP:20261206T100000Z');
    expect(ics).toContain('SUMMARY:Activate\\, now\; ok');
    for (const line of ics.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75);
  });
});

describe('privacy check', () => {
  it('turns statement merchants into short needles to look for in outgoing requests', () => {
    const n = leakNeedles(['WHOLE FOODS MKT #123', 'Shell Oil 5744', 'AMZN', 'Starbucks 08812']);
    expect(n).toEqual(['whole foods', 'shell oil', 'starbucks']);
    expect(leakNeedles([])).toEqual([]);
  });
});
