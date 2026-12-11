import type { Choices } from '../core/choices';
import type { CardOwner, HouseholdConfig } from '../core/household';
import { CATEGORY_IDS, PROGRAM_IDS, type Card, type CategoryId, type Network, type PointMode, type ProgramId, type SubTarget } from '../core/types';
import { regionKey } from '../core/region';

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
  /** Active or paused sign-up bonus spend trackers. */
  subTargets?: SubTarget[];
  /** Whether "Traveling abroad" FX mode is currently enabled on Home. */
  abroad?: boolean;
  /** Optional Household (P1 + P2) card ownership & duplicate fee settings. */
  household?: HouseholdConfig;
}

const KEY = regionKey('card-to-use:v1');
/** The point-value choice has its own key so the static guide pages (public/seo/points.js) can read and write it too. */
const POINTS_KEY = 'card-to-use:points';
/** The manual light/dark override, shared with public/theme.js across the app and static guide pages. */
export const THEME_KEY = 'card-to-use:theme';
export type ThemeChoice = 'light' | 'dark';

const asMode = (v: unknown): PointMode => (v === 'best' || v === 'both' ? v : 'cash');

const NETWORKS: Network[] = ['visa', 'mastercard', 'amex', 'discover', 'rupay', 'diners'];
const isCategory = (c: unknown): c is CategoryId => CATEGORY_IDS.includes(c as CategoryId);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const num = (v: unknown, max = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const str = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

/**
 * Rebuilds a custom card from what was saved, keeping only the fields the "Add a card" form makes and checking each one,
 * so a damaged or hand-edited entry can't put odd values (a non-numeric rate, a long string) on screen. Null when unusable.
 */
function asCustomCard(c: unknown): Card | null {
  if (!isObject(c) || c.custom !== true || !str(c.id, 60) || !str(c.name) || !num(c.annualFee) || !num(c.base, 100)) return null;
  if (!PROGRAM_IDS.includes(c.program as ProgramId) || !isObject(c.rates)) return null;
  const rates: Card['rates'] = {};
  for (const [k, v] of Object.entries(c.rates)) if (isCategory(k) && isObject(v) && num(v.rate, 100)) rates[k] = { rate: v.rate };
  return {
    id: c.id,
    name: c.name,
    issuer: str(c.issuer) ? c.issuer : 'Custom card',
    annualFee: c.annualFee,
    apr: str(c.apr) ? c.apr : 'Not entered',
    program: c.program as ProgramId,
    base: c.base,
    rates,
    color: typeof c.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(c.color) ? c.color : '#5b6b7f',
    aliases: Array.isArray(c.aliases) ? c.aliases.filter((a): a is string => str(a)) : [],
    ...(NETWORKS.includes(c.network as Network) ? { network: c.network as Network } : {}),
    ...(num(c.ftf, 10) ? { ftf: c.ftf } : {}),
    custom: true,
  };
}

function asSubTarget(s: unknown): SubTarget | null {
  if (!isObject(s) || !str(s.cardId, 80) || !num(s.targetSpend) || !num(s.spentSoFar) || !num(s.bonusValueUsd)) return null;
  const deadline = typeof s.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.deadline) ? s.deadline : undefined;
  return {
    cardId: s.cardId,
    targetSpend: s.targetSpend,
    spentSoFar: s.spentSoFar,
    bonusValueUsd: s.bonusValueUsd,
    ...(deadline ? { deadline } : {}),
    active: s.active !== false,
  };
}

function asHousehold(h: unknown): HouseholdConfig | undefined {
  if (!isObject(h) || h.enabled !== true) return undefined;
  const partnerLabel = str(h.partnerLabel, 20) ? h.partnerLabel.trim() : 'Partner';
  const owners: Record<string, CardOwner> = {};
  if (isObject(h.owners)) {
    for (const [k, v] of Object.entries(h.owners)) {
      if (str(k, 80) && (v === 'me' || v === 'partner' || v === 'both')) owners[k] = v;
    }
  }
  const duplicates = Array.isArray(h.duplicates) ? h.duplicates.filter((x): x is string => str(x, 80)) : [];
  return { enabled: true, partnerLabel: partnerLabel || 'Partner', owners, duplicates };
}

/** Reads saved choices, or null if there are none or storage is blocked. Anything malformed is dropped. */
export function recall(): Memory | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const m: unknown = JSON.parse(raw);
    if (!isObject(m)) return null;
    const held = Array.isArray(m.held) ? m.held.filter((x): x is string => typeof x === 'string') : [];
    const custom = Array.isArray(m.custom) ? m.custom.map(asCustomCard).filter((c): c is Card => !!c) : [];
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
    const subTargets = Array.isArray(m.subTargets) ? m.subTargets.map(asSubTarget).filter((x): x is SubTarget => !!x) : [];
    const abroad = m.abroad === true;
    const household = asHousehold(m.household);
    return {
      held,
      custom,
      rotating,
      choices,
      overrides,
      removed,
      mode,
      ...(subTargets.length ? { subTargets } : {}),
      ...(abroad ? { abroad } : {}),
      ...(household ? { household } : {}),
    };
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

/** Cash is the default; people who want points value choose it, and that choice is remembered. */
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

export function recallTheme(): ThemeChoice | null {
  try {
    const v = window.localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export function rememberTheme(theme: ThemeChoice): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage is blocked: the choice lasts for this visit.
  }
}

export function forget(): void {
  try {
    window.localStorage.removeItem(KEY);
    window.localStorage.removeItem(POINTS_KEY);
    window.localStorage.removeItem(THEME_KEY);
    // The date of the last counted visit (src/ui/usage.ts).
    window.localStorage.removeItem('card-to-use:counted');
  } catch {
    // Nothing to clear.
  }
}
