import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { libraryCards } from '../src/core/catalog';
import type { RotatingFeed } from '../src/core/rotating';
import { daysUntil, nextReset, periodKey, periodTodos } from '../src/core/todos';
import { forgetTodo, recallTodo, rememberTodo } from '../src/ui/todoState';

const card = (id: string) => libraryCards.find((c) => c.id === id)!;
const feed: RotatingFeed = {
  checkedAt: '2026-12-01T00:00:00Z',
  changedAt: '2026-12-01T00:00:00Z',
  offers: {
    'chase-freedom-flex': [{ quarter: '2026-Q4', start: '2026-10-01', end: '2026-12-31', title: 'Grocery Stores and Dining', categories: ['groceries', 'dining'], extras: [], activateBy: '2026-12-14', source: 'x' }],
  },
};
const dec7 = new Date(2026, 11, 7, 12);

describe('period to-dos', () => {
  it('lists rotating activations and category picks, with deadlines first', () => {
    const t = periodTodos([card('usbank-cash-plus'), card('chase-freedom-flex')], feed, dec7);
    expect(t.map((x) => x.card.id)).toEqual(['chase-freedom-flex', 'usbank-cash-plus']);
    expect(t[0].due).toBe('2026-12-14');
    expect(t[0].key).toBe('chase-freedom-flex:2026-Q4');
  });
  it('includes the original Chase Freedom with the same activation deadline as Freedom Flex', () => {
    const f: RotatingFeed = { ...feed, offers: { ...feed.offers, 'chase-freedom': feed.offers['chase-freedom-flex'] } };
    const t = periodTodos([card('chase-freedom')], f, dec7);
    expect(t).toHaveLength(1);
    expect(t[0].due).toBe('2026-12-14');
  });
  it('skips cards that need nothing, such as Citi Custom Cash and flat cash back', () => {
    expect(periodTodos([card('citi-custom-cash'), card('citi-double-cash')], feed, dec7)).toEqual([]);
  });
  it('keys each cadence to its own period so ticks reset on their own', () => {
    expect(periodKey('quarter', dec7)).toBe('2026-Q4');
    expect(periodKey('month', dec7)).toBe('2026-12');
    expect(periodKey('year', dec7)).toBe('2026');
    const jan = new Date(2027, 0, 2, 12);
    expect(periodTodos([card('usbank-cash-plus')], feed, jan)[0].key).toBe('usbank-cash-plus:2027-Q1');
  });
  it('counts days to a deadline and finds the next reset', () => {
    expect(daysUntil('2026-12-14', dec7)).toBe(7);
    expect(daysUntil('2026-12-01', dec7)).toBeLessThan(0);
    expect(nextReset(dec7).getMonth()).toBe(0);
    expect(nextReset(dec7).getFullYear()).toBe(2027);
  });
});

describe('saved ticks', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    (globalThis as { window?: unknown }).window = {
      localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) },
    };
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });
  it('saves, recalls and forgets', () => {
    rememberTodo(['a:2026-Q4']);
    expect(recallTodo()).toEqual(['a:2026-Q4']);
    forgetTodo();
    expect(recallTodo()).toEqual([]);
  });
});
