import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string; location?: unknown; localStorage?: unknown };
const g = globalThis as G;

function stubBrowser(href: string) {
  const store = new Map<string, string>();
  const location = { href, search: new URL(href).search, assign: vi.fn(), reload: vi.fn() };
  g.location = location;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  return { location, store };
}

beforeEach(() => vi.resetModules());
afterEach(() => {
  delete g.__TAPRIGHT_REGION__;
  delete g.location;
  delete g.localStorage;
});

describe('switching country', () => {
  it('reloads the page when the address only has a #fragment, so the content changes', async () => {
    const { location, store } = stubBrowser('https://cards.kidiyoor.com/#cards');
    const { switchRegion } = await import('../src/core/region');
    switchRegion('in');
    expect(store.get('card-to-use:region')).toBe('in');
    expect(location.reload).toHaveBeenCalledTimes(1);
    expect(location.assign).not.toHaveBeenCalled();
  });

  it('drops ?country= and navigates when that is what differs', async () => {
    const { location, store } = stubBrowser('https://cards.kidiyoor.com/?country=us#home');
    const { switchRegion } = await import('../src/core/region');
    switchRegion('uk');
    expect(store.get('card-to-use:region')).toBe('uk');
    expect(location.assign).toHaveBeenCalledWith('https://cards.kidiyoor.com/#home');
    expect(location.reload).not.toHaveBeenCalled();
  });

  it('does nothing for the country already showing', async () => {
    const { location } = stubBrowser('https://cards.kidiyoor.com/');
    const { switchRegion, REGION } = await import('../src/core/region');
    switchRegion(REGION.id);
    expect(location.reload).not.toHaveBeenCalled();
    expect(location.assign).not.toHaveBeenCalled();
  });
});
