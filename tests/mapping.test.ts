import { describe, expect, it } from 'vitest';
import { categorize, cleanDescriptor } from '../src/core/categories';
import { matchCardLabel } from '../src/core/recommend';
import { libraryCards as cards } from '../src/core/catalog';
import type { Card } from '../src/core/types';

const held = (...ids: string[]): Card[] => ids.map((id) => cards.find((c) => c.id === id)!).filter(Boolean);

describe('statement descriptors', () => {
  it.each([
    ['SQ *BLUE BOTTLE COFFEE 0412', 'blue bottle coffee'],
    ['TST* JOES PIZZERIA #12', "joes pizzeria"],
    ['PAYPAL *SPOTIFY 402-935-7733', 'spotify'],
    ['APLPAY SHELL OIL 57444 SAN JOSE CA', 'shell oil'],
    ['POS DEBIT WAL-MART #1234 AUSTIN TX', 'wal-mart'],
  ])('cleans %s', (raw, clean) => expect(cleanDescriptor(raw)).toBe(clean));

  it.each([
    ['SQ *BLUE BOTTLE COFFEE 0412', '', 'dining'],
    ['TST* JOES PIZZERIA #12', '', 'dining'],
    ['TST* NORTHSIDE', '', 'dining'],
    ['PAYPAL *SPOTIFY 402-935-7733', '', 'streaming'],
    ['APLPAY SHELL OIL 57444 SAN JOSE CA', '', 'gas'],
    ['SQ *LOCAL PLACE', 'Food & Drink', 'dining'],
    ['SOME SHOP 123 AUSTIN TX', 'Groceries', 'groceries'],
    ['COSTCO WHSE #0423 SEATTLE WA', '', 'wholesale'],
    ['AMZN Mktp US*2K4TT1', '', 'amazon'],
    ['WHOLEFDS MKT 10234', '', 'groceries'],
    ['UBER *EATS HELP.UBER.COM', '', 'dining'],
    ['UBER *TRIP HELP.UBER.COM', '', 'transit'],
    ['DD *DOORDASH CHIPOTLE', '', 'dining'],
    ['CITY WATER DEPT', 'Bills & Utilities', 'utilities'],
    ['SAMS CLUB #4412', '', 'wholesale'],
    ['UNKNOWN LLC', 'Shopping', 'other'],
    ['WARNER CABLE', 'Phone/Cable', 'utilities'],
    ['SOME CRUISE LINE', 'Travel/ Entertainment', 'travel'],
    ['LOCAL GYM', 'Warehouse Clubs', 'wholesale'],
  ] as const)('%s [%s] -> %s', (d, bank, cat) => expect(categorize(d, bank)).toBe(cat));
});

describe('card labels', () => {
  const wallet = held('chase-sapphire-preferred', 'citi-double-cash', 'amex-gold');
  it('ignores trademark signs and punctuation', () => {
    expect(matchCardLabel('Chase Sapphire® Preferred (…1234)', wallet)?.id).toBe('chase-sapphire-preferred');
    expect(matchCardLabel('SAPPHIRE-PREFERRED', wallet)?.id).toBe('chase-sapphire-preferred');
  });
  it('matches words in any order', () => {
    expect(matchCardLabel('Preferred Sapphire Visa', wallet)?.id).toBe('chase-sapphire-preferred');
  });
  it('matches an issuer-only label when one held card comes from that issuer', () => {
    expect(matchCardLabel('CITI', wallet)?.id).toBe('citi-double-cash');
    expect(matchCardLabel('Amex Card 1007', wallet)?.id).toBe('amex-gold');
  });
  it('does not guess when several held cards share the issuer', () => {
    expect(matchCardLabel('Chase 1234', held('chase-sapphire-preferred', 'chase-freedom-unlimited'))).toBeUndefined();
  });
  it('leaves last-4-only labels unmatched', () => {
    expect(matchCardLabel('1234', wallet)).toBeUndefined();
  });
});

describe('unmatched labels', () => {
  it('lists labels no held card matches, biggest first', async () => {
    const { unmatchedLabels } = await import('../src/core/recommend');
    const w = held('chase-sapphire-preferred');
    const t = (cardLabel: string) => ({ cardLabel });
    expect(unmatchedLabels([t('Sapphire Preferred'), t('1234'), t('5678'), t('5678'), t('')], w)).toEqual([
      { label: '5678', count: 2 },
      { label: '1234', count: 1 },
    ]);
    expect(unmatchedLabels([t('5678')], w, { '5678': 'chase-sapphire-preferred' })).toEqual([]);
  });
});

describe('names that collide with Object.prototype', () => {
  it('categorizes a merchant called "constructor" instead of throwing', () => {
    expect(categorize('CONSTRUCTOR', '')).toBe('other');
    expect(categorize('constructor', '', {})).toBe('other');
  });
});

describe('abbreviated card labels', () => {
  it('reads "pref" as Preferred', () => {
    const csp = cards.find((c) => c.name === 'Sapphire Preferred')!;
    expect(matchCardLabel('chase sapphire pref visa ending 1234', [csp])?.id).toBe(csp.id);
  });
});
