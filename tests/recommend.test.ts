import { describe, expect, it } from 'vitest';
import { libraryCards, programs } from '../src/core/catalog';
import { buildPlan, rankForPurchase, rateFor, rotatingBonus } from '../src/core/recommend';
import { applyChoices, pickedCategories } from '../src/core/choices';
import type { Transaction } from '../src/core/types';
import { loadFixture } from './helpers';

const card = (id: string) => libraryCards.find((c) => c.id === id)!;
const tx = (description: string, amount: number, cardLabel = ''): Transaction => ({ date: null, description, amount, bankCategory: '', cardLabel });

describe('rates', () => {
  it('falls back from flights to travel to base', () => {
    expect(rateFor(card('chase-sapphire-preferred'), 'airfare').rate).toBe(2);
    expect(rateFor(card('chase-freedom-unlimited'), 'airfare').rate).toBe(1.5);
  });
});

describe('plan', () => {
  it('picks the card that pays most per dollar at best point values', () => {
    const plan = buildPlan({
      transactions: [tx('THE CORNER BISTRO', 100)],
      months: 12,
      held: [card('amex-gold'), card('citi-double-cash')],
      programs,
      mode: 'best',
    });
    expect(plan.categories[0].segments[0].card.id).toBe('amex-gold');
    expect(plan.total).toBeCloseTo(5.2, 5);
  });

  it('switches when points are valued at cash-out', () => {
    const plan = buildPlan({
      transactions: [tx('ACME HARDWARE', 100)],
      months: 12,
      held: [card('amex-gold'), card('citi-double-cash')],
      programs,
      mode: 'cash',
    });
    expect(plan.categories[0].segments[0].card.id).toBe('citi-double-cash');
  });

  it('moves spending past a cap to the next best card', () => {
    const plan = buildPlan({
      transactions: [tx('SAFEWAY 1234', 10000)],
      months: 12,
      held: [card('amex-blue-cash-preferred'), card('citi-double-cash')],
      programs,
      mode: 'best',
    });
    const segs = plan.categories[0].segments;
    expect(segs.map((s) => [s.card.id, s.spend])).toEqual([
      ['amex-blue-cash-preferred', 6000],
      ['citi-double-cash', 4000],
    ]);
    expect(plan.total).toBeCloseTo(360 + 80, 5);
  });

  it('annualizes from the months covered', () => {
    const plan = buildPlan({ transactions: [tx('ACME', 100)], months: 3, held: [card('citi-double-cash')], programs, mode: 'best' });
    expect(plan.categories[0].yearlySpend).toBe(400);
  });

  it('compares against the cards actually used when the file has a card column', () => {
    const { txns } = loadFixture('combined-with-card.csv');
    const plan = buildPlan({
      transactions: txns,
      months: 3,
      held: [card('amex-gold'), card('chase-freedom-unlimited'), card('citi-double-cash')],
      programs,
      mode: 'best',
    });
    expect(plan.baselineKind).toBe('actual');
    expect(plan.matchedShare).toBe(1);
    expect(plan.total).toBeGreaterThan(plan.baseline);
  });

  it('uses card labels the person mapped, like last-four numbers', () => {
    const plan = buildPlan({
      transactions: [tx('THE CORNER BISTRO', 100, '1234')],
      months: 12,
      held: [card('amex-gold'), card('citi-double-cash')],
      programs,
      mode: 'best',
      cardLabels: { '1234': 'citi-double-cash' },
    });
    expect(plan.baseline).toBeCloseTo(2, 5);
    expect(plan.matchedShare).toBe(1);
  });

  it('ignores a card column when no label matches a held card', () => {
    const plan = buildPlan({ transactions: [tx('ACME', 100, '1234')], months: 12, held: [card('citi-double-cash')], programs, mode: 'best' });
    expect(plan.baselineKind).toBe('single');
  });

  it('falls back to the single best card when there is no card column', () => {
    const plan = buildPlan({
      transactions: [tx('THE CORNER BISTRO', 100), tx('ACME', 100)],
      months: 12,
      held: [card('amex-gold'), card('citi-double-cash')],
      programs,
      mode: 'best',
    });
    expect(plan.baselineKind).toBe('single');
    expect(plan.singleBest?.card.id).toBe('amex-gold');
  });

  it('reports each card net of its fee', () => {
    const plan = buildPlan({ transactions: [tx('ACME', 100)], months: 12, held: [card('amex-platinum'), card('citi-double-cash')], programs, mode: 'best' });
    expect(plan.cards.find((c) => c.card.id === 'amex-platinum')!.net).toBe(-895);
  });

  it('estimates the rotating 5% bonus over the planned card, capped per quarter', () => {
    const flex = { ...card('chase-freedom-flex'), rotating: { ...card('chase-freedom-flex').rotating!, categories: ['amazon' as const] } };
    const plan = buildPlan({ transactions: [tx('AMAZON.COM', 12000)], months: 12, held: [flex, card('citi-double-cash')], programs, mode: 'cash' });
    // 3000 a quarter, capped at 1500, 5% vs Double Cash's 2%.
    expect(rotatingBonus(flex, plan, programs, 'cash')).toBeCloseTo(45, 5);
  });
});

describe('brand bonuses', () => {
  it('pays an airline card its bonus on that airline only', () => {
    const plan = buildPlan({
      transactions: [tx('DELTA AIR LINES 0062345678901', 1000), tx('UNITED 0162345678901', 1000)],
      months: 12,
      held: [card('amex-delta-platinum'), card('chase-united-quest'), card('citi-double-cash')],
      programs,
      mode: 'best',
    });
    const delta = plan.categories.find((p) => p.brand === 'delta')!;
    const united = plan.categories.find((p) => p.brand === 'united')!;
    expect(delta.category).toBe('airfare');
    expect(delta.segments[0].card.id).toBe('amex-delta-platinum');
    expect(delta.segments[0].rate).toBe(3);
    expect(united.segments[0].card.id).toBe('chase-united-quest');
    expect(united.segments[0].rate).toBe(4);
  });

  it('uses the category rate when it beats the brand rate', () => {
    // Sapphire Reserve's 4x flights at 2.05¢ beats Delta Gold's 2x at 1.2¢.
    expect(rateFor(card('amex-delta-gold'), 'airfare', 'delta').rate).toBe(2);
    const plan = buildPlan({ transactions: [tx('DELTA AIR LINES', 1000)], months: 12, held: [card('amex-delta-gold'), card('chase-sapphire-reserve')], programs, mode: 'best' });
    expect(plan.categories[0].segments[0].card.id).toBe('chase-sapphire-reserve');
  });

  it('keeps a hotel card bonus to its own chain', () => {
    const aspire = card('amex-hilton-aspire');
    expect(rateFor(aspire, 'hotels', 'hilton').rate).toBe(14);
    expect(rateFor(aspire, 'hotels', 'marriott').rate).toBe(7);
    expect(rateFor(aspire, 'hotels').rate).toBe(7);
  });

  it('applies a brand cap and then the base rate', () => {
    const plan = buildPlan({ transactions: [tx('INSTACART', 8000)], months: 12, held: [card('chase-instacart')], programs, mode: 'cash' });
    const segs = plan.categories[0].segments;
    expect(segs.map((s) => [s.rate, s.spend])).toEqual([[5, 6000], [1, 2000]]);
  });

  it('drops the brand when a merchant is moved to another category', () => {
    const plan = buildPlan({
      transactions: [tx('HILTON GARDEN INN', 500)],
      months: 12,
      held: [card('amex-hilton-surpass')],
      programs,
      mode: 'best',
      overrides: { 'hilton garden inn': 'dining' },
    });
    expect(plan.categories[0].category).toBe('dining');
    expect(plan.categories[0].brand).toBeUndefined();
  });
});

describe('what do I use', () => {
  it('ranks held cards for one purchase, using brand bonuses', () => {
    const held = [card('amex-hilton-surpass'), card('chase-sapphire-preferred'), card('citi-double-cash')];
    const hilton = rankForPurchase(held, 'hotels', 'hilton', programs, 'best');
    expect(hilton[0].card.id).toBe('amex-hilton-surpass');
    expect(hilton[0].source).toBe('brand');
    const marriott = rankForPurchase(held, 'hotels', 'marriott', programs, 'best');
    expect(marriott[0].card.id).toBe('chase-sapphire-preferred');
    expect(marriott[0].source).toBe('category');
    expect(marriott[0].via).toBe('travel');
  });

  it('counts a rotating category once it is set', () => {
    const flex = card('chase-freedom-flex');
    const set = { ...flex, rotating: { ...flex.rotating!, categories: ['gas' as const] } };
    expect(rankForPurchase([flex, card('citi-double-cash')], 'gas', undefined, programs, 'cash')[0].card.id).toBe('citi-double-cash');
    const top = rankForPurchase([set, card('citi-double-cash')], 'gas', undefined, programs, 'cash')[0];
    expect([top.card.id, top.source, top.rate, top.cap]).toEqual(['chase-freedom-flex', 'rotating', 5, 1500]);
  });
});

describe('Costco Anywhere Visa', () => {
  it('pays 5% on Costco gas, 4% other gas, 2% at Costco and never more than 5%', async () => {
    const { brandOf, categorize } = await import('../src/core/categories');
    const costco = card('costco-anywhere-visa');
    const at = (d: string) => {
      const cat = categorize(d, '');
      return rateFor(costco, cat, brandOf(d, cat)).rate;
    };
    expect(at('COSTCO GAS #0412')).toBe(5);
    expect(at('SHELL OIL 5744')).toBe(4);
    expect(at('COSTCO WHSE #0412')).toBe(2);
    expect(at('CHIPOTLE 2291')).toBe(3);
    expect(at('ACME HARDWARE')).toBe(1);
  });

  it('keeps every catalog rate within what any card pays', () => {
    for (const c of libraryCards) {
      for (const r of [...Object.values(c.rates), ...Object.values(c.brands ?? {})]) {
        const max = c.program === 'cash' ? 10 : 20;
        expect(r!.rate, c.id).toBeLessThanOrEqual(max);
      }
    }
  });
});

describe('pick-your-category cards', () => {
  const byId = (id: string) => libraryCards.find((c) => c.id === id)!;
  it('uses the picks, then the defaults', () => {
    const cash = byId('usbank-cash-plus');
    expect(applyChoices(cash, undefined).rates).toMatchObject({ utilities: { rate: 5 }, streaming: { rate: 5 }, groceries: { rate: 2 } });
    const mine = applyChoices(cash, [['transit', 'entertainment'], ['gas']]);
    expect(mine.rates.transit?.rate).toBe(5);
    expect(mine.rates.gas?.rate).toBe(2);
    expect(mine.rates.utilities).toBeUndefined();
    expect(rateFor(mine, 'transit').rate).toBe(5);
  });
  it('ignores picks that are not offered or repeat', () => {
    const cash = byId('usbank-cash-plus');
    expect(pickedCategories(cash, [['gas', 'transit', 'transit'], []])).toEqual([['transit'], ['groceries']]);
  });
  it('gives Custom Cash your top eligible category', () => {
    const cc = byId('citi-custom-cash');
    expect(applyChoices(cc, undefined, { groceries: 900, other: 5000, gas: 200 }).picked).toEqual(['groceries']);
    expect(applyChoices(cc, [['gas']], { groceries: 900 }).picked).toEqual(['gas']);
  });
});

describe('typed store names', () => {
  it('reads a bare brand name as that brand, but not a longer bank line', async () => {
    const { brandOf, categorize } = await import('../src/core/categories');
    expect(categorize('Delta', '')).toBe('airfare');
    expect(brandOf('Delta', 'airfare')).toBe('delta');
    expect(brandOf(' united ', 'airfare')).toBe('united');
    expect(categorize('DELTA DENTAL INS', '')).not.toBe('airfare');
  });
});

describe('Costco takes only Visa', () => {
  const held = [card('bilt-palladium'), card('costco-anywhere-visa'), card('citi-double-cash')];
  it('never routes Costco purchases to a Mastercard', () => {
    const plan = buildPlan({ transactions: [tx('COSTCO WHSE #123', 500)], months: 12, held, programs, mode: 'best' });
    const row = plan.categories.find((c) => c.brand === 'costco')!;
    expect(row.segments.map((s) => s.card.network)).toEqual(['visa']);
    const bilt = plan.cards.find((s) => s.card.id === 'bilt-palladium')!;
    expect(bilt.categories).not.toContain('wholesale');
  });
  it('leaves a row empty, not misallocated, when no held card is Visa', () => {
    const plan = buildPlan({ transactions: [tx('COSTCO WHSE #123', 500)], months: 12, held: [card('bilt-palladium'), card('citi-double-cash')], programs, mode: 'best' });
    expect(plan.categories.find((c) => c.brand === 'costco')!.segments).toEqual([]);
  });
  it("still lets Sam's Club and Costco gas take any card", () => {
    const plan = buildPlan({ transactions: [tx("SAM'S CLUB #1", 100), tx('COSTCO GAS #1', 100)], months: 12, held: [card('citi-double-cash')], programs, mode: 'best' });
    expect(plan.categories.every((c) => c.segments.length === 1)).toBe(true);
  });
});

describe('Beyond % Back: abroad FTF, protections and welcome bonus routing', () => {
  it('subtracts foreign transaction fees abroad so a no-FTF card beats a 3% FTF card', () => {
    // Citi Double Cash earns 2% cash but has a 3% FTF (-1% net abroad); Capital One Quicksilver earns 1.5% with 0% FTF.
    const held = [card('citi-double-cash'), card('capital-one-quicksilver')];
    const home = rankForPurchase(held, 'other', undefined, programs, 'cash');
    expect(home[0].card.id).toBe('citi-double-cash');

    const abroad = rankForPurchase(held, 'other', undefined, programs, 'cash', undefined, { abroad: true });
    expect(abroad[0].card.id).toBe('capital-one-quicksilver');
    expect(abroad[1].ftfPenalty).toBe(3);
    expect(abroad[1].cents).toBeCloseTo(-1, 5);
    expect(abroad[1].warnings).toContain('−3% foreign fee');
  });

  it('flags Amex and Discover for lower international acceptance abroad and marks unchecked FTF explicitly', () => {
    const unchecked = { ...card('chase-sapphire-preferred'), id: 'unchecked-visa', ftf: undefined };
    const abroad = rankForPurchase([card('amex-gold'), unchecked], 'dining', undefined, programs, 'best', undefined, { abroad: true });
    const amex = abroad.find((p) => p.card.id === 'amex-gold')!;
    expect(amex.warnings).toContain('Lower acceptance abroad');
    const unk = abroad.find((p) => p.card.id === 'unchecked-visa')!;
    expect(unk.ftfUnknown).toBe(true);
    expect(unk.warnings).toContain('Foreign fee not checked');
  });

  it('surfaces protection badges and re-ranks when prioritizeProtection is enabled', async () => {
    const { protectionKindFor } = await import('../src/core/perks');
    expect(protectionKindFor('Enterprise Rent-A-Car', 'travel')).toBe('rental');
    expect(protectionKindFor('Verizon', 'utilities')).toBe('phone');
    expect(protectionKindFor('Best Buy', 'other')).toBe('electronics');

    // At Verizon (utilities), Ink Cash earns 5x (no cell phone protection) vs Freedom Flex 1x ($800 cell phone protection)
    const held = [card('chase-ink-cash'), card('chase-freedom-flex')];
    const normal = rankForPurchase(held, 'utilities', undefined, programs, 'cash', undefined, { protectionKind: 'phone' });
    expect(normal[0].card.id).toBe('chase-ink-cash');
    expect(normal[1].protection?.strong).toBe(true);

    const protectedFirst = rankForPurchase(held, 'utilities', undefined, programs, 'cash', undefined, {
      protectionKind: 'phone',
      prioritizeProtection: true,
    });
    expect(protectedFirst[0].card.id).toBe('chase-freedom-flex');
  });

  it('prioritizes a card chasing an active welcome bonus until spentSoFar reaches targetSpend', () => {
    const held = [card('amex-gold'), card('chase-sapphire-preferred')];
    // Normally Amex Gold (4x dining) beats Sapphire Preferred (3x dining).
    const active = rankForPurchase(held, 'dining', undefined, programs, 'best', undefined, {
      subTargets: [{ cardId: 'chase-sapphire-preferred', targetSpend: 4000, spentSoFar: 1200, bonusValueUsd: 750, active: true }],
    });
    expect(active[0].card.id).toBe('chase-sapphire-preferred');
    expect(active[0].source).toBe('sub');
    expect(active[0].subRemaining).toBe(2800);

    // Once target is met or paused, normal ranking resumes.
    const done = rankForPurchase(held, 'dining', undefined, programs, 'best', undefined, {
      subTargets: [{ cardId: 'chase-sapphire-preferred', targetSpend: 4000, spentSoFar: 4000, bonusValueUsd: 750, active: true }],
    });
    expect(done[0].card.id).toBe('amex-gold');
  });
});
