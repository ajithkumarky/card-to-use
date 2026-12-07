import { programs } from '../core/catalog';

/**
 * Per-currency cents-per-point the person sets under Advanced on My cards. Kept in this browser only; Forget me removes it.
 * The shared catalog's "best" values are changed in place for this page, so every ranking and plan uses them. The static guide
 * pages are built ahead of time and keep the defaults.
 */
const KEY = 'card-to-use:cpp';

const DEFAULTS: Record<string, number> = Object.fromEntries(Object.entries(programs).map(([id, p]) => [id, p.bestCents]));
export const defaultCents = (id: string) => DEFAULTS[id];

export function recallValues(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, number> = {};
    for (const [id, n] of Object.entries(v as Record<string, unknown>)) {
      if (id in DEFAULTS && typeof n === 'number' && Number.isFinite(n) && n >= 0.1 && n <= 10) out[id] = n;
    }
    return out;
  } catch {
    return {};
  }
}

export function rememberValues(values: Record<string, number>): void {
  try {
    if (Object.keys(values).length) window.localStorage.setItem(KEY, JSON.stringify(values));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked: the values last for this visit.
  }
}

export function applyValues(values: Record<string, number>): void {
  for (const [id, p] of Object.entries(programs)) p.bestCents = values[id] ?? DEFAULTS[id];
}

export function forgetValues(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
  applyValues({});
}
