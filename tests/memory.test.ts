import { afterEach, describe, expect, it } from 'vitest';
import { forget, recall, recallPoints, remember, rememberPoints } from '../src/ui/memory';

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

  it('drops malformed saved data', () => {
    const data = fakeStorage();
    data.set('card-to-use:v1', JSON.stringify({ held: ['a', 3], rotating: { x: ['gas', 'bogus'] }, overrides: { y: 'nope' }, custom: [{ id: 'z' }], removed: ['ok', 5], mode: 'weird' }));
    expect(recall()).toEqual({ held: ['a'], custom: [], rotating: { x: ['gas'] }, choices: {}, overrides: {}, removed: ['ok'], mode: 'best' });
    data.set('card-to-use:v1', '{not json');
    expect(recall()).toBeNull();
  });
});
