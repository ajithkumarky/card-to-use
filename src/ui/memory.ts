import type { Choices } from '../core/choices';
import { CATEGORY_IDS, type Card, type CategoryId, type PointMode } from '../core/types';

/**
 * What the app remembers in this browser between visits: the cards you hold, cards you added yourself,
 * this quarter's rotating categories, the categories picked on choose-your-category cards, merchant category fixes, merchants you removed and the point-value setting.
 * Transactions, file contents and card-number labels are never saved.
 */
export interface Memory {
  held: string[];
  custom: Card[];
  rotating: Record<string, CategoryId[]>;
  choices: Choices;
  overrides: Record<string, CategoryId>;
  /** Merchant keys left out of every total, from the merchant table's Remove button. */
  removed: string[];
  mode: PointMode;
}

const KEY = 'card-to-use:v1';
/** The point-value choice has its own key so the static guide pages (public/seo/points.js) can read and write it too. */
const POINTS_KEY = 'card-to-use:points';

const asMode = (v: unknown): PointMode => (v === 'cash' || v === 'both' ? v : 'best');

const isCategory = (c: unknown): c is CategoryId => CATEGORY_IDS.includes(c as CategoryId);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Reads saved choices, or null if there are none or storage is blocked. Anything malformed is dropped. */
export function recall(): Memory | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const m: unknown = JSON.parse(raw);
    if (!isObject(m)) return null;
    const held = Array.isArray(m.held) ? m.held.filter((x): x is string => typeof x === 'string') : [];
    const custom = Array.isArray(m.custom) ? (m.custom.filter((c) => isObject(c) && typeof c.id === 'string' && c.custom === true) as unknown as Card[]) : [];
    const rotating: Record<string, CategoryId[]> = {};
    if (isObject(m.rotating))
      for (const [k, v] of Object.entries(m.rotating)) if (Array.isArray(v)) rotating[k] = v.filter(isCategory);
    const choices: Choices = {};
    if (isObject(m.choices))
      for (const [k, v] of Object.entries(m.choices))
        if (Array.isArray(v)) choices[k] = v.map((tier) => (Array.isArray(tier) ? tier.filter(isCategory) : []));
    const overrides: Record<string, CategoryId> = {};
    if (isObject(m.overrides)) for (const [k, v] of Object.entries(m.overrides)) if (isCategory(v)) overrides[k] = v;
    const removed = Array.isArray(m.removed) ? m.removed.filter((x): x is string => typeof x === 'string') : [];
    const mode = asMode(m.mode);
    return { held, custom, rotating, choices, overrides, removed, mode };
  } catch {
    return null;
  }
}

export function remember(m: Memory): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    // Storage is blocked or full: the app still works for this visit.
  }
}

/** The saved point-value choice, or null when none was made. */
export function recallPoints(): PointMode | null {
  try {
    const v = window.localStorage.getItem(POINTS_KEY);
    return v === 'best' || v === 'cash' || v === 'both' ? v : null;
  } catch {
    return null;
  }
}

export function rememberPoints(mode: PointMode): void {
  try {
    window.localStorage.setItem(POINTS_KEY, mode);
  } catch {
    // Storage is blocked: the choice lasts for this visit.
  }
}

export function forget(): void {
  try {
    window.localStorage.removeItem(KEY);
    window.localStorage.removeItem(POINTS_KEY);
    // The date of the last counted visit (src/ui/usage.ts).
    window.localStorage.removeItem('card-to-use:counted');
  } catch {
    // Nothing to clear.
  }
}
