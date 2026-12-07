import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { programs } from '../src/core/catalog';
import { applyValues, defaultCents, forgetValues, recallValues, rememberValues } from '../src/ui/valueOverrides';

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
      expect(defaultCents(id)).toBeLessThanOrEqual(1.5);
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
