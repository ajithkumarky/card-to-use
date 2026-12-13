import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;
let cats: typeof import('../src/core/categories');
let merchants: typeof import('../src/core/merchants');

beforeAll(async () => {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = 'in';
  cats = await import('../src/core/categories');
  merchants = await import('../src/core/merchants');
});
afterAll(() => {
  delete g.__TAPRIGHT_REGION__;
  vi.resetModules();
});

describe('India merchant search', () => {
  it('knows the legal names that appear on statements', () => {
    const cases: [string, string][] = [
      ['BUNDL TECHNOLOGIES BANGALORE', 'dining'], ['ETERNAL LIMITED GURGAON', 'dining'], ['BLINK COMMERCE PVT LTD', 'groceries'],
      ['KIRANAKART TECHNOLOGIES', 'groceries'], ['INNOVATIVE RETAIL CONCEPTS', 'groceries'], ['FSN E-COMMERCE VENTURES', 'online'],
      ['ANI TECHNOLOGIES', 'transit'], ['MMT INDIA PVT LTD', 'travel'], ['AMAZON.IN', 'amazon'], ['FLIPKART INTERNET', 'online'],
    ];
    for (const [text, category] of cases) expect(cats.categorize(text, ''), text).toBe(category);
  });

  it('finds fuel pumps, EV charging and utilities', () => {
    const cases: [string, string][] = [
      ['HP PAY MUMBAI', 'gas'], ['SHARMA PETROL PUMP', 'gas'], ['IOCL RETAIL OUTLET', 'gas'], ['BHARAT PETROLEUM CORP', 'gas'], ['HPCL SERVICE STATION', 'gas'],
      ['STATIQ CHARGING', 'gas'], ['BESCOM BANGALORE', 'utilities'], ['BSES RAJDHANI', 'utilities'], ['INDANE GAS', 'utilities'], ['BBPS BILL PAYMENT', 'utilities'],
    ];
    for (const [text, category] of cases) expect(cats.categorize(text, ''), text).toBe(category);
  });

  it('warns about rent, insurance, tax and UPI', () => {
    for (const [text, word] of [['CRED RENT PAY', 'Rent'], ['NOBROKER RENT', 'Rent'], ['LIC PREMIUM', 'Insurance'], ['INCOME TAX DEPT', 'Government'], ['PHONEPE UPI', 'RuPay']]) {
      const m = merchants.findMerchant(text.toLowerCase());
      expect(m, text).toBeTruthy();
      expect(m!.note, text).toContain(word);
      expect(m!.category).toBe('other');
    }
  });

  it('does not let new patterns swallow older ones', () => {
    for (const [text, category] of [['PAYTM WALLET LOAD', 'utilities'], ['AMAZON PAY INDIA', 'utilities'], ['PAYTM MALL', 'online'], ['BOOKMYSHOW', 'entertainment'], ['SHELL INDIA', 'gas']])
      expect(cats.categorize(text, ''), text).toBe(category);
  });
});
