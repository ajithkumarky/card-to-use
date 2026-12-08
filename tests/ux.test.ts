import { describe, expect, it } from 'vitest';
import { readTable } from '../src/core/parse';
import { cleanMerchant, rateText } from '../src/ui/format';
import { libraryCards, programs } from '../src/core/catalog';

describe('date column by content', () => {
  it('finds a date column whose header does not say "date"', () => {
    const f = readTable([
      ['When', 'Payee Name', 'Txn Amt'],
      ['11/02/2026', 'STARBUCKS 123', '-5.40'],
      ['11/20/2026', 'COSTCO WHSE', '-120.00'],
    ]);
    expect(f.columns.date).toBe(0);
  });
  it('reads "Posted On" as the date', () => {
    expect(readTable([['Posted On', 'Description', 'Amount'], ['11/02/2026', 'Shell', '5.00']]).columns.date).toBe(0);
  });
  it('never takes a column of plain numbers', () => {
    expect(readTable([['A', 'Description', 'Amount'], ['12', 'Shell', '5.00'], ['40', 'Target', '9.00']]).columns.date).toBe(-1);
  });
});

describe('cleanMerchant', () => {
  it.each([
    ['Amazon.com*2K4L1', 'Amazon.com'],
    ['Whole Foods Market #10234', 'Whole Foods Market'],
    ['Shell Oil 5744', 'Shell Oil'],
    ['Starbucks Store 08812', 'Starbucks'],
    ['Target T-1402', 'Target'],
    ['Netflix.com', 'Netflix.com'],
    ['7-Eleven', '7-Eleven'],
  ])('%s → %s', (raw, clean) => expect(cleanMerchant(raw)).toBe(clean));
});

describe('rateText', () => {
  it('labels the unit: pts, or cash', () => {
    const gold = libraryCards.find((c) => c.program === 'mr')!;
    expect(rateText(gold, 4, programs, 'best')).toBe('5.2% pts · 4x points'); expect(rateText(gold, 4, programs, 'cash')).toMatch(/% cash · 4x points/);
    const cash = libraryCards.find((c) => c.program === 'cash')!;
    expect(rateText(cash, 2, programs, 'best')).toBe('2% cash');
  });
});

import { MERCHANTS as SURCHARGE_MERCHANTS } from '../src/core/merchants';
describe('card surcharges', () => {
  it('only lists surcharges that cite an https source', () => {
    const withFee = SURCHARGE_MERCHANTS.filter((m) => m.surcharge);
    expect(withFee.length).toBeGreaterThan(0);
    for (const m of withFee) expect(m.surcharge!.source).toMatch(/^https:\/\//);
  });
});
