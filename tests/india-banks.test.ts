import { readFileSync } from 'node:fs';
import Papa from 'papaparse';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;
let parse: typeof import('../src/core/parse');
let cats: typeof import('../src/core/categories');

beforeAll(async () => {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = 'in';
  parse = await import('../src/core/parse');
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

describe('ICICI Bank export', () => {
  it('reads the transaction date, the details and the rupee amount, skipping payments and GST', () => {
    const { file, txns } = load('icici.csv');
    expect(file.columns.description).toBe(2);
    expect(txns.map((t) => t.description.split(' ')[0])).toEqual(['SWIGGY', 'AMAZON', 'INDIAN', 'UBER', 'FLIPKART']);
    const by = (s: string) => txns.find((t) => t.description.includes(s))!;
    expect(day(by('SWIGGY').date)).toBe('2026-04-03');
    expect(by('SWIGGY').amount).toBe(1245.5);
    expect(by('INDIAN OIL').amount).toBe(2500);
    expect(by('FLIPKART').amount).toBe(-1000);
    expect(cats.categorize(by('AMAZON PAY').description, '')).toBe('utilities');
  });
});

describe('SBI Card export', () => {
  it('reads "03 Apr 26" dates and D/C suffixes, skipping payments and fuel surcharge waivers', () => {
    const { txns } = load('sbi.csv');
    expect(txns.map((t) => t.description.split(' ')[0])).toEqual(['ZOMATO', 'BIGBASKET', 'HP', 'MYNTRA']);
    expect(day(txns[0].date)).toBe('2026-04-03');
    expect(txns[1].amount).toBe(310000);
    expect(cats.categorize(txns[2].description, '')).toBe('gas');
  });
});

describe('HDFC Bank export with separate Debit and Credit columns', () => {
  it('reads times in dates, skips autopay and keeps refunds negative', () => {
    const { txns } = load('hdfc-split.csv');
    expect(txns.map((t) => t.description.split(' ')[0])).toEqual(['BLINKIT', 'IRCTC', 'SWIGGY']);
    expect(day(txns[0].date)).toBe('2026-04-03');
    expect(txns[1].amount).toBe(1150);
    expect(txns[2].amount).toBe(-250);
  });
});

describe('Axis Bank export with Debit and Credit columns', () => {
  it('reads the debit column and skips the payment', () => {
    const { txns } = load('axis-split.csv');
    expect(txns.map((t) => t.amount)).toEqual([1245.5, 8400]);
    expect(cats.categorize(txns[0].description, txns[0].bankCategory)).toBe('dining');
    expect(cats.categorize(txns[1].description, txns[1].bankCategory)).toBe('travel');
  });
});
