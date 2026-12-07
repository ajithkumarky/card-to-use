import { afterEach, describe, expect, it } from 'vitest';
import { forget, recall, recallPoints, recallTheme, remember, rememberPoints, rememberTheme } from '../src/ui/memory';

function fakeStorage() {
  const data = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
  };
  return data;
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('memory', () => {
  it('rebuilds saved custom cards and drops ones with odd values', () => {
    const data = fakeStorage();
    const good = { id: 'custom-1', name: 'My card', issuer: 'Custom card', annualFee: 95, apr: 'Not entered', program: 'cash', base: 1.5, rates: { dining: { rate: 3 } }, color: '#0b7a75', aliases: ['my card'], custom: true };
    data.set('card-to-use:v1', JSON.stringify({ custom: [good, { ...good, id: 'custom-2', rates: { dining: { rate: 'lots' }, bogus: { rate: 2 } }, extra: '<img onerror=x>' }, { ...good, id: 'custom-3', program: 'nope' }, { ...good, id: 'custom-4', color: 'url(x)' }, { id: 'z', custom: true }] }));
    const got = recall()!.custom;
    expect(got.map((c) => c.id)).toEqual(['custom-1', 'custom-2', 'custom-4']);
    expect(got[0]).toEqual(good);
    expect(got[1].rates).toEqual({});
    expect(got[1]).not.toHaveProperty('extra');
    expect(got[2].color).toBe('#5b6b7f');
  });

  it('returns nothing when storage is unavailable', () => {
    expect(recall()).toBeNull();
    expect(() => remember({ held: [], custom: [], rotating: {}, choices: {}, overrides: {}, removed: [], mode: 'best' })).not.toThrow();
  });

  it('round-trips choices and forgets them', () => {
    fakeStorage();
    remember({ held: ['amex-gold'], custom: [], rotating: { 'discover-it': ['gas'] }, choices: { 'usbank-cash-plus': [['utilities', 'transit'], ['gas']] }, overrides: { 'corner bistro': 'dining' }, removed: ['venmo'], mode: 'cash' });
    expect(recall()).toEqual({ held: ['amex-gold'], custom: [], rotating: { 'discover-it': ['gas'] }, choices: { 'usbank-cash-plus': [['utilities', 'transit'], ['gas']] }, overrides: { 'corner bistro': 'dining' }, removed: ['venmo'], mode: 'cash' });
    forget();
    expect(recall()).toBeNull();
  });

  it('remembers the point-value choice under its own key, and forgets it', () => {
    const data = fakeStorage();
    expect(recallPoints()).toBeNull();
    rememberPoints('both');
    expect(data.get('card-to-use:points')).toBe('both');
    expect(recallPoints()).toBe('both');
    data.set('card-to-use:points', 'weird');
    expect(recallPoints()).toBeNull();
    rememberPoints('cash');
    forget();
    expect(recallPoints()).toBeNull();
  });

  it('remembers the theme choice under its own key, and forgets it', () => {
    const data = fakeStorage();
    expect(recallTheme()).toBeNull();
    rememberTheme('dark');
    expect(data.get('card-to-use:theme')).toBe('dark');
    expect(recallTheme()).toBe('dark');
    data.set('card-to-use:theme', 'neon');
    expect(recallTheme()).toBeNull();
    rememberTheme('light');
    forget();
    expect(recallTheme()).toBeNull();
  });

  it('drops malformed saved data', () => {
    const data = fakeStorage();
    data.set('card-to-use:v1', JSON.stringify({ held: ['a', 3], rotating: { x: ['gas', 'bogus'] }, overrides: { y: 'nope' }, custom: [{ id: 'z' }], removed: ['ok', 5], mode: 'weird' }));
    expect(recall()).toEqual({ held: ['a'], custom: [], rotating: { x: ['gas'] }, choices: {}, overrides: {}, removed: ['ok'], mode: 'cash' });
    data.set('card-to-use:v1', '{not json');
    expect(recall()).toBeNull();
  });
});
