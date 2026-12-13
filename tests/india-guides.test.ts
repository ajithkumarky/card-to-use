import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type G = { __TAPRIGHT_REGION__?: string };
const g = globalThis as G;
let m: typeof import('../src/core/merchants');

beforeAll(async () => {
  vi.resetModules();
  g.__TAPRIGHT_REGION__ = 'in';
  m = await import('../src/core/merchants');
});
afterAll(() => {
  delete g.__TAPRIGHT_REGION__;
  vi.resetModules();
});

describe('India guide pages and demo', () => {
  it('has a /in/best/ page for every shop in the popular list, and every name is a real directory entry', () => {
    const src = readFileSync(new URL('../src/seo/pages.ts', import.meta.url), 'utf8');
    const list = src.match(/\n  in: \[(.*)\],\n/)![1];
    const names = [...list.matchAll(/'((?:[^'\\]|\\.)+)'/g)].map((x) => x[1].replace(/\\'/g, "'"));
    expect(names.length).toBeGreaterThan(50);
    for (const n of names) expect(m.MERCHANTS.some((x) => x.name === n), n).toBe(true);
    expect(names).toEqual(expect.arrayContaining(['Swiggy', 'Zepto', 'Bharat Petroleum', 'HDFC SmartBuy', 'IRCTC']));
  });

  it('ships the narrated India video, captions and poster, and the home page picks them by country', () => {
    for (const f of ['tapright-demo-in.mp4', 'tapright-demo-in.vtt', 'tapright-demo-in-poster.jpg']) expect(() => readFileSync(new URL(`../public/demo/${f}`, import.meta.url)), f).not.toThrow();
    expect(readFileSync(new URL('../public/demo/tapright-demo-in.vtt', import.meta.url), 'utf8')).toContain('Swiggy');
    expect(readFileSync(new URL('../src/ui/landing.tsx', import.meta.url), 'utf8')).toContain('tapright-demo-${REGION.id}');
  });
});
