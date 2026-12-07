import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { programs } from '../src/core/catalog';
import { applyValues, baseCents, defaultCents, forgetValues, recallValues, rememberValues, valueHint } from '../src/ui/valueOverrides';

function fakeStorage() {
  const data = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
  };
}

describe('per-currency point values', () => {
  beforeEach(() => {
    fakeStorage();
    forgetValues();
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('ships typical, conservative defaults for the big bank programs', () => {
    for (const id of ['ur', 'mr', 'ty', 'c1', 'bilt'] as const) {
      expect(defaultCents(id)).toBeGreaterThanOrEqual(1.25);
      expect(defaultCents(id)).toBeLessThanOrEqual(1.8);
    }
  });

  it('applies an override to the shared catalog and restores the default', () => {
    applyValues({ ur: 2 });
    expect(programs.ur.bestCents).toBe(2);
    applyValues({});
    expect(programs.ur.bestCents).toBe(defaultCents('ur'));
  });

  it('saves, recalls and drops invalid or unknown entries', () => {
    rememberValues({ ur: 1.8 });
    expect(recallValues()).toEqual({ ur: 1.8 });
    window.localStorage.setItem('card-to-use:cpp', JSON.stringify({ ur: 99, nope: 1, mr: 'x', bilt: 1.2 }));
    expect(recallValues()).toEqual({ bilt: 1.2 });
    forgetValues();
    expect(window.localStorage.getItem('card-to-use:cpp')).toBeNull();
  });
});

describe('wallet-aware point values', () => {
  const typical = (id: string) => defaultCents(id);
  it('values Chase UR at cash-out when no card can transfer, and at typical with a Sapphire', () => {
    expect(baseCents('ur', ['chase-freedom-flex'])).toBe(1);
    expect(baseCents('ur', ['chase-freedom-flex', 'chase-sapphire-preferred'])).toBe(typical('ur'));
    expect(baseCents('ur', ['chase-ink-preferred'])).toBe(typical('ur'));
  });
  it('tiers Sapphire Reserve above Preferred', () => {
    expect(baseCents('ur', ['chase-sapphire-reserve'])).toBe(1.6);
    expect(baseCents('ur', ['chase-sapphire-reserve', 'chase-sapphire-preferred'])).toBe(1.6);
  });
  it('gates Citi ThankYou on Strata Premier or Elite', () => {
    expect(baseCents('ty', ['citi-strata'])).toBe(typical('ty'));
    expect(baseCents('ty', ['citi-strata-premier'])).toBe(1.7);
  });
  it('keeps typical values with no wallet and for currencies that always transfer', () => {
    expect(baseCents('ur', [])).toBe(typical('ur'));
    expect(baseCents('mr', ['amex-gold'])).toBe(typical('mr'));
    expect(baseCents('c1', ['capital-one-venture'])).toBe(typical('c1'));
  });
  it('lets an override win and explains the value', () => {
    applyValues({ ur: 2 }, ['chase-freedom-flex']);
    expect(programs.ur.bestCents).toBe(2);
    applyValues({}, ['chase-freedom-flex']);
    expect(programs.ur.bestCents).toBe(1);
    expect(valueHint('ur', ['chase-sapphire-reserve'], () => 'Sapphire Reserve')).toBe('1.6¢ because you hold Sapphire Reserve');
    expect(valueHint('ur', ['chase-freedom-flex'], () => 'x')).toContain('cash-out only');
    expect(valueHint('mr', ['amex-gold'], () => 'x')).toBeNull();
  });
});
