import { describe, expect, it } from 'vitest';
import { catalog, libraryCards, programs } from '../src/core/catalog';
import { cardsForPerson, detectHouseholdOverlaps, swapHouseholdForPartner, type HouseholdConfig } from '../src/core/household';
import { applySyncPayload, decodeSync, encodeSync } from '../src/core/sync';

const card = (id: string) => libraryCards.find((c) => c.id === id)!;
const KNOWN = new Set(catalog.cards.map((c) => c.id));

describe('Household P1 + P2 mode', () => {
  const held = [card('amex-gold'), card('chase-sapphire-preferred'), card('citi-double-cash'), card('amex-platinum')];
  const household: HouseholdConfig = {
    enabled: true,
    partnerLabel: 'Alex',
    owners: {
      'amex-gold': 'me',
      'chase-sapphire-preferred': 'both',
      'citi-double-cash': 'partner',
      'amex-platinum': 'partner',
    },
    duplicates: ['chase-sapphire-preferred'],
  };

  it('filters cards accurately per person while keeping shared cards in both wallets', () => {
    expect(cardsForPerson(held, household, 'all').map((c) => c.id)).toEqual([
      'amex-gold',
      'chase-sapphire-preferred',
      'citi-double-cash',
      'amex-platinum',
    ]);
    expect(cardsForPerson(held, household, 'me').map((c) => c.id)).toEqual(['amex-gold', 'chase-sapphire-preferred']);
    expect(cardsForPerson(held, household, 'partner').map((c) => c.id)).toEqual([
      'chase-sapphire-preferred',
      'citi-double-cash',
      'amex-platinum',
    ]);
  });

  it('detects both exact duplicate annual-fee accounts and redundant cross-partner fee cards', () => {
    const spend = new Map([
      ['dining', 6000],
      ['groceries', 9000],
      ['other', 8000],
    ]);
    const overlaps = detectHouseholdOverlaps(held, household, spend, programs, 'best');
    const dup = overlaps.find((o) => o.kind === 'duplicate' && o.cards[0].id === 'chase-sapphire-preferred');
    expect(dup).toBeDefined();
    expect(dup!.feeWaste).toBe(95);

    const redundantPlat = overlaps.find((o) => o.kind === 'redundant' && o.cards[0].id === 'amex-platinum');
    expect(redundantPlat).toBeDefined();
    expect(redundantPlat!.feeWaste).toBeGreaterThan(500);
  });

  it('swaps Me <-> Partner cleanly when generating a QR sync link for Partner’s phone', () => {
    const swapped = swapHouseholdForPartner(household);
    expect(swapped.owners['amex-gold']).toBe('partner');
    expect(swapped.owners['citi-double-cash']).toBe('me');
    expect(swapped.owners['chase-sapphire-preferred']).toBe('both');

    const token = encodeSync({
      held: held.map((c) => c.id),
      household,
      swapForPartner: true,
    });
    const decoded = decodeSync(`#sync=${token}`, KNOWN)!;
    const applied = applySyncPayload(
      { held: [], custom: [], rotating: {}, choices: {}, mode: 'best' },
      decoded,
      'replace',
    );
    expect(applied.household?.enabled).toBe(true);
    // On Partner's phone, their Double Cash & Platinum now default to 'me', while Gold is 'partner'
    expect(applied.household?.owners['amex-gold']).toBe('partner');
    expect(applied.household?.owners['chase-sapphire-preferred']).toBe('both');
    expect(applied.household?.owners['citi-double-cash']).toBeUndefined(); // defaults to 'me'
    expect(applied.household?.duplicates).toEqual(['chase-sapphire-preferred']);
  });
});
