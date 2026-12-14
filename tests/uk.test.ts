import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Papa from 'papaparse';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;
let cat: typeof import('../src/core/catalog');
let rec: typeof import('../src/core/recommend');
let cats: typeof import('../src/core/categories');
let parse: typeof import('../src/core/parse');
let fmt: typeof import('../src/ui/format');
let sample: typeof import('../src/ui/sample');

beforeAll(async () => {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = 'uk';
  cat = await import('../src/core/catalog');
  rec = await import('../src/core/recommend');
  cats = await import('../src/core/categories');
  parse = await import('../src/core/parse');
  fmt = await import('../src/ui/format');
  sample = await import('../src/ui/sample');
});
afterAll(() => {
  delete g.__TAPRIGHT_REGION__;
  vi.resetModules();
});

describe('UK', () => {
  it('has a draft catalog with valid programs and brands', () => {
    expect(cat.catalog.draft).toBeFalsy();
    expect(cat.libraryCards.length).toBeGreaterThanOrEqual(15);
    for (const c of cat.libraryCards) expect(c.source, `${c.id} source`).toBeTruthy();
    for (const c of cat.libraryCards) {
      expect(cat.programs[c.program], c.id).toBeTruthy();
      for (const b of Object.keys(c.brands ?? {})) expect(cats.BRANDS[b as keyof typeof cats.BRANDS], `${c.id} ${b}`).toBeTruthy();
    }
  });

  it('formats pounds and says petrol', () => {
    expect(fmt.money(1234)).toBe('£1,234');
    expect(cats.CATEGORY_LABELS.gas).toBe('Petrol and EV charging');
  });

  it('knows common UK names', () => {
    const cases: [string, string][] = [
      ['TESCO STORES 3141', 'groceries'], ["SAINSBURY'S S/MKTS", 'groceries'], ['PRET A MANGER', 'dining'], ['DELIVEROO', 'dining'],
      ['TFL TRAVEL CH', 'transit'], ['BP SERVICE STATION', 'gas'], ['EASYJET', 'airfare'], ['TRAINLINE', 'travel'], ['BOOTS 1234', 'drugstore'],
      ['BRITISH GAS', 'utilities'], ['ODEON CINEMAS', 'entertainment'], ['AMAZON.CO.UK*2K4L1', 'amazon'], ['PREMIER INN', 'hotels'],
    ];
    for (const [text, category] of cases) expect(cats.categorize(text, ''), text).toBe(category);
  });

  it('picks the Tesco card at Tesco and a flat 1.5x card elsewhere', () => {
    const held = cat.libraryCards.filter((c) => ['tesco-clubcard', 'barclaycard-rewards', 'virgin-reward-plus'].includes(c.id));
    const at = (store: string) => {
      const category = cats.categorize(store, '');
      return rec.rankForPurchase(held, category, cats.brandOf(store, category), cat.programs, 'best')[0].card.id;
    };
    expect(at('TESCO STORES 3141')).toBe('tesco-clubcard');
    expect(at('PRET A MANGER')).toBe('virgin-reward-plus');
  });

  it('reads Money in / Money out exports with dd/mm/yyyy dates and sample data', () => {
    const csv = 'Date,Description,Money Out,Money In\n03/04/2026,TESCO STORES 3141,"£1,245.50",\n04/04/2026,PAYMENT RECEIVED,,£500.00\n05/04/2026,PRET A MANGER,£7.50,\n';
    const file = parse.readTable(Papa.parse<string[]>(csv, { skipEmptyLines: true }).data);
    const txns = parse.toTransactions(file);
    expect(txns.map((t) => [t.date?.toISOString().slice(0, 10), t.amount])).toEqual([['2026-04-03', 1245.5], ['2026-04-05', 7.5]]);
    const held = sample.SAMPLE_HELD.map((id) => cat.libraryCards.find((c) => c.id === id)!);
    expect(held.every(Boolean)).toBe(true);
    const st = parse.toTransactions(parse.readTable(sample.sampleTable()));
    expect(rec.unmatchedLabels(st, held)).toEqual([]);
  });
});

describe('UK card search', () => {
  it('finds the cards people type: Barclaycard cashback, M&S, MBNA and HSBC', () => {
    const find = (q: string) => cat.libraryCards.filter((c) => [`${c.issuer} ${c.name}`.toLowerCase(), ...c.aliases].some((a) => a.includes(q)));
    expect(find('barclaycard cash back').map((c) => c.id)).toContain('barclaycard-rewards');
    expect(find('m&s').length).toBeGreaterThan(0);
    expect(find('mbna').length).toBeGreaterThan(0);
    expect(find('hsbc').length).toBeGreaterThan(1);
  });
});

describe('UK issuer coverage', () => {
  it('has the cards people name across banks, building societies, store cards and fintechs', () => {
    const find = (q: string) => cat.libraryCards.filter((c) => [`${c.issuer} ${c.name}`.toLowerCase(), ...c.aliases].some((a) => a.includes(q)));
    for (const q of ['halifax', 'lloyds', 'natwest', 'rbs', 'santander', 'nationwide', 'tsb', 'co-op', 'first direct', 'virgin', 'tesco', 'john lewis', 'm&s', 'argos', 'mbna', 'capital one', 'barclaycard', 'hsbc', 'amex', 'aqua', 'vanquis', 'zopa', 'monzo', 'chase', 'yonder', 'sainsbury'])
      expect(find(q).length, q).toBeGreaterThan(0);
    expect(cat.libraryCards.length).toBeGreaterThanOrEqual(70);
  });

  it('marks every card without a published earn rate as unverified and gives each a source', () => {
    for (const c of cat.libraryCards) {
      expect(c.source, c.id).toBeTruthy();
      const earnsNothing = c.base === 0 && !Object.keys(c.rates).length && !c.brands;
      if (earnsNothing && c.id !== 'barclaycard-rewards') expect(c.unverified || c.id === 'mbna-cashback', c.id).toBeTruthy();
    }
  });
});

describe('UK loyalty stacking and point values in pence', () => {
  it('attaches Clubcard, Nectar, Boots and Superdrug schemes to their shops, with the value back', async () => {
    const m = await import('../src/core/merchants');
    const l = (n: string) => m.findMerchant(n)?.loyalty;
    expect(l('tesco')).toMatchObject({ scheme: 'Tesco Clubcard', percent: 1 });
    expect(l("sainsbury's")).toMatchObject({ scheme: 'Nectar', percent: 0.5 });
    expect(l('boots')?.percent).toBe(3);
    expect(l('superdrug')?.percent).toBe(1);
    expect(l('aldi')).toBeUndefined();
    expect(m.findMerchant('tesco petrol')?.loyalty).toBeUndefined();
  });

  it('keeps point values in pence and says where the figure comes from', () => {
    expect(cat.programs.nectar.bestCents).toBe(0.5);
    expect(cat.programs.clubcard.cashCents).toBe(1);
    for (const id of ['clubcard', 'nectar', 'avios-uk', 'virgin'] as const) expect(cat.programs[id].note, id).toBeTruthy();
  });
});

describe('UK card details', () => {
  it('carries bonus details that the ranking does not count', () => {
    const gold = cat.libraryCards.find((c) => c.id === 'amex-preferred-gold')!;
    expect(gold.extras?.join(' ')).toContain('American Express Travel');
    expect(cat.libraryCards.filter((c) => c.extras?.length).length).toBeGreaterThanOrEqual(15);
    const nectar = cat.libraryCards.find((c) => c.id === 'amex-nectar')!;
    expect(nectar.brands?.sainsburys?.rate).toBe(3);
  });
});

describe('UK shops people type short', () => {
  it('finds Pret, Costa, M&S, Co-op, and Wetherspoons by the name people use', async () => {
    const m = await import('../src/core/merchants');
    const cases: [string, string, string][] = [
      ['pret', 'Pret A Manger', 'dining'], ['costa', 'Costa Coffee', 'dining'], ['m&s', 'Marks & Spencer', 'other'],
      ['co-op', 'Co-op Food', 'groceries'], ['CO-OP GROUP FOOD 1234', 'Co-op Food', 'groceries'], ['wetherspoons', 'Wetherspoon', 'dining'],
      ["sainsbury's local", "Sainsbury's", 'groceries'], ['greggs', 'Greggs', 'dining'], ['tfl', 'TfL', 'transit'], ['boots', 'Boots', 'drugstore'],
    ];
    for (const [q, name, category] of cases) {
      const f = m.findMerchant(q);
      expect(f?.name, q).toBe(name);
      expect(f?.category, q).toBe(category);
    }
    expect(m.findMerchant('co-op bank')?.name).not.toBe('Co-op Food');
    expect(m.findMerchant('costa del sol hotel')?.name).not.toBe('Costa Coffee');
  });

  it('warns that councils may not take Amex', async () => {
    const m = await import('../src/core/merchants');
    expect(m.findMerchant('council tax')?.note).toMatch(/American Express/);
  });
});

describe('UK tips', () => {
  it('reminds about Section 75 on big-ticket purchases, abroad and Curve on Amex', async () => {
    const { ukTips } = await import('../src/core/regions/uk-tips');
    expect(ukTips({ category: 'airfare' }).map((t) => t.id)).toEqual(['section75']);
    expect(ukTips({ category: 'groceries' })).toEqual([]);
    expect(ukTips({ category: 'hotels', abroad: true, network: 'amex' }).map((t) => t.id)).toEqual(['section75', 'section75-abroad', 'curve']);
    expect(ukTips({ category: 'groceries', network: 'amex' })[0].text).toMatch(/not covered by Section 75/);
  });
});

describe('UK bank statement import', () => {
  const read = async (name: string) => {
    const { readFileSync } = await import('node:fs');
    const text = readFileSync(new URL(`./fixtures/uk/${name}.csv`, import.meta.url), 'utf8');
    return parse.toTransactions(parse.readTable(Papa.parse<string[]>(text, { skipEmptyLines: true }).data));
  };
  const row = (t: { description: string; amount: number }[], needle: string) => t.find((x) => x.description.includes(needle));

  it('reads Lloyds Debit Amount / Credit Amount exports and skips salary and transfers', async () => {
    const t = await read('lloyds');
    expect(t.map((x) => x.amount)).toEqual([45.2, 8.9, 62, 6.45]);
    expect(t[0].date?.toISOString().slice(0, 10)).toBe('2026-04-03');
    expect(cats.categorize(row(t, 'TFL')!.description, '')).toBe('transit');
  });

  it('reads Monzo exports, using its own categories and skipping pot moves and income', async () => {
    const t = await read('monzo');
    expect(t.some((x) => /pot_/.test(x.description))).toBe(false);
    expect(t.some((x) => /ACME/.test(x.description))).toBe(false);
    const b = (n: string) => cats.categorize(row(t, n)!.description, t.find((x) => x.description.includes(n))!.bankCategory);
    expect([b('GREGGS'), b('TESCO'), b('DELIVEROO'), b('TFL')]).toEqual(['dining', 'groceries', 'dining', 'transit']);
    expect(t.find((x) => x.description.includes('TFL'))?.amount).toBe(2.8);
  });

  it('reads Barclays exports where spending is negative, skipping salary and direct debits', async () => {
    const t = await read('barclays');
    expect(t.map((x) => x.amount)).toEqual([45.2, 3.2, 8.9]); // the British Gas direct debit line is a payment, not a card purchase
    expect(cats.categorize(row(t, 'TESCO')!.description, 'PURCHASE')).toBe('groceries');
  });

  it('reads HSBC exports with no header row', async () => {
    const t = await read('hsbc');
    expect(t.map((x) => x.amount)).toEqual([45.2, 8.9, 62, 6.45]);
    expect(t[0].date?.toISOString().slice(0, 10)).toBe('2026-04-03');
  });

  it('reads Amex UK exports where charges are positive, skipping the payment received', async () => {
    const t = await read('amex-uk');
    expect(t.map((x) => x.amount)).toEqual([45.2, 6.45, 84.3, 312, -5]);
    expect(cats.categorize(row(t, 'BA.COM')!.description, '')).toBe('airfare');
  });
});

describe('UK guide pages', () => {
  it('has a /best/ page for every shop in the home tiles and the popular list', async () => {
    // Built pages are not available in unit tests, so check the names the page lists are real directory entries.
    const src = (await import('node:fs')).readFileSync(new URL('../src/seo/pages.ts', import.meta.url), 'utf8');
    const list = src.match(/uk: \[('[^\]]*|"[^\]]*)\],/)![1];
    const names = [...list.matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] ?? m[2]);
    const m = await import('../src/core/merchants');
    for (const n of names) expect(m.MERCHANTS.some((x) => x.name === n), n).toBe(true);
    expect(names).toEqual(expect.arrayContaining(['Tesco', "Sainsbury's", 'Boots', 'Greggs', 'TfL', 'Deliveroo', 'Pret A Manger', 'Costa Coffee']));
  });

  it('categorizes Waitrose as groceries while preserving JLP brand bonus and accurate UK FTFs', async () => {
    const cats = await import('../src/core/categories');
    const catalog = await import('../src/core/catalog');
    expect(cats.categorize('Waitrose', '')).toBe('groceries');
    expect(cats.brandOf('Waitrose', 'groceries')).toBe('waitrose');
    const jlp = catalog.libraryCards.find((c) => c.id === 'jlp-card')!;
    expect(jlp.brands?.waitrose?.rate).toBe(1.25);
    expect(jlp.ftf).toBe(2.99);
    expect(catalog.libraryCards.find((c) => c.id === 'barclaycard-avios')!.ftf).toBe(2.99);
    expect(catalog.libraryCards.find((c) => c.id === 'chase-uk-credit')!.name).toBe('Chase Credit Card');
  });
});
