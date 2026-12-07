import { describe, expect, it } from 'vitest';
import { catalog } from '../src/core/catalog';
import jsQR from 'jsqr';
import { makeQrMatrix, qrSvgPath } from '../src/core/qr';
import { applySyncPayload, buildSyncUrl, decodeSync, encodeSync } from '../src/core/sync';
import type { Card } from '../src/core/types';

const KNOWN = new Set(catalog.cards.map((c) => c.id));

describe('zero-account #sync transfer', () => {
  it('round-trips held cards, point mode, rotating picks, choices and custom cards', () => {
    const custom: Card = {
      id: 'custom-1',
      name: 'Local Credit Union 3%',
      issuer: 'Local CU',
      annualFee: 0,
      apr: 'Not entered',
      program: 'cash',
      base: 2,
      rates: { groceries: { rate: 3 } },
      color: '#2b5d82',
      aliases: ['local cu'],
      network: 'visa',
      custom: true,
    };
    const token = encodeSync({
      held: ['chase-sapphire-preferred', 'amex-gold', 'custom-1', 'chase-sapphire-preferred'],
      mode: 'cash',
      rotating: { 'chase-freedom-flex@2026-Q4': ['groceries', 'dining'] },
      choices: { 'citi-custom-cash': [['dining']] },
      custom: [custom],
    });
    const url = buildSyncUrl('https://cards.kidiyoor.com', token);
    expect(url.startsWith('https://cards.kidiyoor.com/#sync=')).toBe(true);
    expect(url).not.toContain('?');

    const decoded = decodeSync(`#sync=${token}`, KNOWN);
    expect(decoded).not.toBeNull();
    expect(decoded?.h).toEqual(['chase-sapphire-preferred', 'amex-gold', 'custom-1']);
    expect(decoded?.m).toBe('cash');
    expect(decoded?.r).toEqual({ 'chase-freedom-flex@2026-Q4': ['groceries', 'dining'] });
    expect(decoded?.c).toEqual({ 'citi-custom-cash': [['dining']] });
    expect(decoded?.u?.[0]?.name).toBe('Local Credit Union 3%');
  });

  it('drops unknown card IDs and rejects malformed or oversized tokens', () => {
    expect(decodeSync('#sync=not-valid-base64!!!', KNOWN)).toBeNull();
    expect(decodeSync('#sync=' + 'a'.repeat(5000), KNOWN)).toBeNull();
    const badOnly = encodeSync({ held: ['nonexistent-card'] });
    expect(decodeSync(`#sync=${badOnly}`, KNOWN)).toBeNull();
  });

  it('supports both replace and merge strategies cleanly', () => {
    const current = {
      held: ['chase-freedom-unlimited'],
      custom: [],
      rotating: {},
      choices: {},
      mode: 'best' as const,
    };
    const incoming = decodeSync(`#sync=${encodeSync({ held: ['amex-gold'], mode: 'cash' })}`, KNOWN)!;
    const replaced = applySyncPayload(current, incoming, 'replace');
    expect(replaced.held).toEqual(['amex-gold']);
    expect(replaced.mode).toBe('cash');

    const merged = applySyncPayload(current, incoming, 'merge');
    expect(merged.held).toEqual(['chase-freedom-unlimited', 'amex-gold']);
    expect(merged.mode).toBe('cash');
  });
});

function scan(text: string): string | null {
  const m = makeQrMatrix(text)!;
  const scale = 4, quiet = 4, w = (m.length + quiet * 2) * scale;
  const px = new Uint8ClampedArray(w * w * 4).fill(255);
  for (let r = 0; r < m.length; r++)
    for (let c = 0; c < m.length; c++)
      if (m[r][c])
        for (let y = 0; y < scale; y++)
          for (let x = 0; x < scale; x++) {
            const i = (((r + quiet) * scale + y) * w + (c + quiet) * scale + x) * 4;
            px[i] = px[i + 1] = px[i + 2] = 0;
          }
  return jsQR(px, w, w)?.data ?? null;
}

describe('local SVG QR generator', () => {
  // Regression: the format-info bits were transposed, so every code looked fine but no phone could read it.
  it('produces codes a real QR reader decodes, at every version up to V15', () => {
    for (const len of [5, 20, 40, 60, 80, 100, 130, 170, 210, 250, 290, 340, 380, 412]) {
      const text = 'https://cards.kidiyoor.com/#sync=' + 'aB3-_'.repeat(100).slice(0, Math.max(0, len - 33));
      expect(scan(text.slice(0, len)), `length ${len}`).toBe(text.slice(0, len));
    }
    const token = encodeSync({ held: ['chase-sapphire-preferred', 'amex-gold'], mode: 'cash' });
    const url = buildSyncUrl('https://cards.kidiyoor.com', token);
    expect(scan(url)).toBe(url);
  });

  it('encodes short and typical sync URLs into valid square QR matrices with finder patterns', () => {
    const token = encodeSync({ held: ['chase-sapphire-preferred', 'amex-gold', 'citi-double-cash', 'capital-one-savor'] });
    const url = buildSyncUrl('https://cards.kidiyoor.com', token);
    const matrix = makeQrMatrix(url);
    expect(matrix).not.toBeNull();
    const n = matrix!.length;
    expect(n).toBeGreaterThanOrEqual(21);
    expect((n - 17) % 4).toBe(0);
    // Top-left 7x7 finder outer border must be dark, inner 5x5 ring light, center 3x3 dark
    expect(matrix![0][0]).toBe(true);
    expect(matrix![0][6]).toBe(true);
    expect(matrix![1][1]).toBe(false);
    expect(matrix![3][3]).toBe(true);
    // Top-right and bottom-left finder centers
    expect(matrix![3][n - 4]).toBe(true);
    expect(matrix![n - 4][3]).toBe(true);
    // Dark module fixed at (n - 8, 8)
    expect(matrix![n - 8][8]).toBe(true);

    const path = qrSvgPath(matrix!, 4);
    expect(path.startsWith('M')).toBe(true);
    expect(path.length).toBeGreaterThan(200);
  });

  it('returns null gracefully when payload exceeds V15 capacity', () => {
    expect(makeQrMatrix('x'.repeat(500))).toBeNull();
  });
});
