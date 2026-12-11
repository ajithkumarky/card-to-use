import { readFileSync } from 'node:fs';
import Papa from 'papaparse';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;
let parse: typeof import('../src/core/parse');
let pdf: typeof import('../src/core/pdf');
let cats: typeof import('../src/core/categories');

beforeAll(async () => {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = 'in';
  parse = await import('../src/core/parse');
  pdf = await import('../src/core/pdf');
  cats = await import('../src/core/categories');
});
afterAll(() => {
  delete g.__TAPRIGHT_REGION__;
  vi.resetModules();
});

const load = (name: string) => {
  const text = readFileSync(new URL(`./fixtures/in/${name}`, import.meta.url), 'utf8');
  const file = parse.readTable(Papa.parse<string[]>(text, { skipEmptyLines: true }).data);
  return { file, txns: parse.toTransactions(file) };
};
const day = (d: Date | null) => d?.toISOString().slice(0, 10);

describe('Indian CSV exports', () => {
  it('reads a Dr/Cr column, dd/mm dates and lakh amounts', () => {
    const { file, txns } = load('hdfc-drcr.csv');
    expect(file.columns.date).toBe(2);
    expect(file.columns.description).toBe(3);
    expect(file.columns.amount).toBe(4);
    const by = (s: string) => txns.find((t) => t.description.includes(s))!;
    expect(day(by('SWIGGY').date)).toBe('2026-04-03');
    expect(by('SWIGGY').amount).toBe(1245.5);
    expect(by('BIGBASKET').amount).toBe(310000);
    // Payments, refunds' direction and the tax line aren't purchases.
    expect(txns.some((t) => /payment received/i.test(t.description))).toBe(false);
    expect(txns.some((t) => /igst/i.test(t.description))).toBe(false);
    expect(by('FLIPKART REFUND').amount).toBe(-1000);
  });

  it('reads Narration-style headers, dd-Mon-yyyy dates and Rs./₹ with Dr/Cr in the amount', () => {
    const { file, txns } = load('axis-narration.csv');
    expect(file.columns.description).toBe(1);
    const by = (s: string) => txns.find((t) => t.description.includes(s))!;
    expect(day(by('ZOMATO').date)).toBe('2026-04-03');
    expect(by('ZOMATO').amount).toBe(560);
    expect(by('IRCTC').amount).toBe(1150);
    expect(txns.some((t) => /payment received/i.test(t.description))).toBe(false);
    expect(cats.categorize(by('ZOMATO').description, by('ZOMATO').bankCategory)).toBe('dining');
  });

  it('parses amounts with symbols and suffixes', () => {
    expect(parse.parseAmount('₹1,23,456.78')).toBe(123456.78);
    expect(parse.parseAmount('Rs. 1,234.00 Dr')).toBe(1234);
    expect(parse.parseAmount('1,234.00 Cr')).toBe(-1234);
    expect(parse.parseAmount('INR 500')).toBe(500);
  });
});

describe('Indian PDF statement lines', () => {
  it('reads dd/mm/yyyy dates with times, ₹ prefixes and Dr/Cr suffixes', () => {
    const lines = [
      'HDFC Bank Swiggy Credit Card Statement',
      '03/04/2026| 14:33 SWIGGY BANGALORE C 1,245.50',
      '05/04/2026 INDIAN OIL PETROL PUMP ₹ 2,500.00 Dr',
      '07-Apr-2026 BIGBASKET 3,10,000.00',
      '10/04/2026 FLIPKART REFUND 1,000.00 Cr',
      '11/04/2026 PAYMENT RECEIVED 20,000.00 Cr',
    ];
    const { table, cardName } = pdf.parsePdfLines(lines);
    const rows = table.slice(1);
    expect(cardName).toBe('Swiggy Credit Card');
    expect(rows.map((r) => [r[0], r[2]])).toEqual([
      ['2026-04-03', '1245.50'],
      ['2026-04-05', '2500.00'],
      ['2026-04-07', '310000.00'],
      ['2026-04-10', '-1000.00'],
    ]);
  });
});

describe('India sample data', () => {
  it('maps to cards in the India catalog', async () => {
    const sample = await import('../src/ui/sample');
    const cat = await import('../src/core/catalog');
    const rec = await import('../src/core/recommend');
    const held = sample.SAMPLE_HELD.map((id) => cat.libraryCards.find((c) => c.id === id)!);
    expect(held.every(Boolean)).toBe(true);
    const file = parse.readTable(sample.sampleTable());
    const txns = parse.toTransactions(file);
    expect(txns.length).toBeGreaterThan(50);
    const labels = rec.unmatchedLabels(txns, held);
    expect(labels).toEqual([]);
    const plan = rec.buildPlan({ transactions: txns, months: 3, held, programs: cat.programs, mode: 'cash' });
    expect(plan.total).toBeGreaterThan(plan.baseline);
  });
});
