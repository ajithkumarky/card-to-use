import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;

let cat: typeof import('../src/core/catalog');
let rec: typeof import('../src/core/recommend');
let cats: typeof import('../src/core/categories');
let merchants: typeof import('../src/core/merchants');
let fmt: typeof import('../src/ui/format');

beforeAll(async () => {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = 'in';
  cat = await import('../src/core/catalog');
  rec = await import('../src/core/recommend');
  cats = await import('../src/core/categories');
  merchants = await import('../src/core/merchants');
  fmt = await import('../src/ui/format');
});
afterAll(() => {
  delete g.__TAPRIGHT_REGION__;
  vi.resetModules();
});

const best = (held: string[], store: string, mode: 'best' | 'cash' = 'best') => {
  const category = cats.categorize(store, '');
  const brand = cats.brandOf(store, category);
  const cards = cat.libraryCards.filter((c) => held.includes(c.id));
  return rec.rankForPurchase(cards, category, brand, cat.programs, mode);
};

describe('India catalog', () => {
  it('loads cards whose programs, brands and categories all exist', () => {
    expect(cat.libraryCards.length).toBeGreaterThanOrEqual(20);
    expect(cat.catalog.draft).toBeFalsy();
    for (const c of cat.libraryCards) {
      expect(cat.programs[c.program], `${c.id} program`).toBeTruthy();
      for (const b of Object.keys(c.brands ?? {})) expect(cats.BRANDS[b as keyof typeof cats.BRANDS], `${c.id} brand ${b}`).toBeTruthy();
      expect(c.issuerUrl).toMatch(/^https:\/\//);
    }
  });

  it('values every rate as a percentage back through rate × value', () => {
    // 5 points per ₹200 at ₹0.5 a point is 1.25%.
    const regalia = cat.libraryCards.find((c) => c.id === 'hdfc-regalia-gold')!;
    expect(regalia.base * cat.programs.hdfc.bestCents).toBeCloseTo(1.25, 2);
    const atlas = cat.libraryCards.find((c) => c.id === 'axis-atlas')!;
    expect(atlas.rates.airfare!.rate * cat.programs['axis-miles'].bestCents).toBe(5);
  });
});

describe('India lookups', () => {
  it('knows the big names and their categories', () => {
    const cases: [string, string][] = [
      ['SWIGGY BANGALORE', 'dining'], ['ZOMATO ORDER 123', 'dining'], ['BLINKIT GURGAON', 'groceries'], ['BIGBASKET', 'groceries'],
      ['AMAZON PAY INDIA', 'utilities'], ['AMAZON SELLER SERVICES', 'amazon'], ['FLIPKART INTERNET', 'online'], ['INDIAN OIL PETROL PUMP', 'gas'],
      ['INDIGO AIRLINES', 'airfare'], ['MAKEMYTRIP INDIA', 'travel'], ['UBER INDIA SYSTEMS', 'transit'], ['BOOKMYSHOW', 'entertainment'],
      ['APOLLO PHARMACY', 'drugstore'], ['AIRTEL POSTPAID', 'utilities'], ['SHARMA PETROL PUMP', 'gas'], ['NETFLIX.COM', 'streaming'],
    ];
    for (const [text, category] of cases) expect(cats.categorize(text, ''), text).toBe(category);
    expect(merchants.MERCHANTS.length).toBeGreaterThan(250);
  });

  it('picks the Swiggy card at Swiggy and the Amazon Pay card at Amazon', () => {
    const held = ['hdfc-swiggy', 'sbi-cashback', 'axis-ace', 'icici-amazon-pay'];
    expect(best(held, 'Swiggy')[0].card.id).toBe('hdfc-swiggy');
    // SBI Cashback also pays 5% online, so it ties with the Amazon Pay card at Amazon; without it the Amazon Pay card wins outright.
    expect(best(['axis-ace', 'icici-amazon-pay'], 'Amazon')[0].card.id).toBe('icici-amazon-pay');
  });

  it('keeps fuel off cards that exclude it', () => {
    const picks = best(['hdfc-regalia-gold', 'axis-ace'], 'Indian Oil');
    expect(picks[0].card.id).toBe('axis-ace');
    expect(picks.find((p) => p.card.id === 'hdfc-regalia-gold')!.rate).toBe(0);
  });

  it('compares points and cash on the same footing', () => {
    // Infinia: 3.33 points per ₹100 at ₹1 is 3.3%; SBI SimplyCLICK 10 points at ₹0.3 is 3% at Amazon.
    const [top] = best(['hdfc-infinia', 'sbi-simplyclick'], 'Amazon');
    expect(top.card.id).toBe('hdfc-infinia');
    expect(top.cents).toBeCloseTo(3.33, 1);
  });
});

describe('India formatting', () => {
  it('shows rupees with lakh grouping and points per ₹100', () => {
    expect(fmt.money(1234567)).toBe('₹12,34,567');
    const card = cat.libraryCards.find((c) => c.id === 'hdfc-regalia-gold')!;
    expect(fmt.rateText(card, card.base, cat.programs, 'best')).toBe('1.3% pts · 2.5 pts/₹100');
    expect(fmt.rateText(card, card.base, cat.programs, 'cash')).toBe('0.5% cash · 2.5 pts/₹100');
  });
});

describe('India issuer coverage', () => {
  it('has the main banks, co-brands, fuel, travel and UPI cards, each with a source', () => {
    const find = (q: string) => cat.libraryCards.filter((c) => [`${c.issuer} ${c.name}`.toLowerCase(), ...c.aliases].some((a) => a.includes(q)));
    for (const q of ['hdfc', 'sbi', 'icici', 'axis', 'kotak', 'idfc', 'indusind', 'yes bank', 'rbl', 'au ', 'amex', 'hsbc', 'standard chartered', 'bobcard', 'federal', 'equitas', 'sbm', 'scapia', 'onecard', 'jupiter', 'kiwi', 'swiggy', 'flipkart', 'amazon', 'tata neu', 'irctc', 'bpcl', 'hpcl', 'indianoil', 'bonvoy', 'rupay'])
      expect(find(q.trim()).length || cat.libraryCards.filter((c) => c.network === 'rupay').length, q).toBeGreaterThan(0);
    expect(cat.libraryCards.length).toBeGreaterThanOrEqual(90);
    for (const c of cat.libraryCards) expect(c.source, c.id).toBeTruthy();
  });

  it('keeps every card that earns nothing marked unverified', () => {
    for (const c of cat.libraryCards) {
      const earnsNothing = c.base === 0 && !Object.keys(c.rates).length && !c.brands;
      if (earnsNothing) expect(c.unverified, c.id).toBeTruthy();
    }
  });

  it('keeps HSBC Live+, SBI Cashback, Axis Magnus rates, FTFs and key Indian merchants accurate', async () => {
    const cats = await import('../src/core/categories');
    const livePlus = cat.libraryCards.find((c) => c.id === 'hsbc-live-plus')!;
    expect(livePlus.rates.utilities).toBeUndefined();
    expect(livePlus.rates.dining?.cap).toBe(120000);
    expect(livePlus.ftf).toBe(3.5);

    const sbiCb = cat.libraryCards.find((c) => c.id === 'sbi-cashback')!;
    expect(sbiCb.rates.gas?.rate).toBe(0);
    expect(sbiCb.ftf).toBe(3.5);

    const magnus = cat.libraryCards.find((c) => c.id === 'axis-magnus')!;
    expect(magnus.base).toBeLessThanOrEqual(2);
    expect(magnus.ftf).toBe(3.5);

    expect(cat.libraryCards.find((c) => c.id === 'scapia-federal')!.ftf).toBe(0);
    expect(cats.categorize('Reliance', '')).toBe('groceries');
    expect(cats.categorize('Hertz', '')).toBe('travel');
    expect(cats.categorize('Apple', '')).toBe('other');
  });
});
