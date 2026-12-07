import { programs } from '../core/catalog';

/**
 * Per-currency cents-per-point the person sets under Advanced on My cards. Kept in this browser only; Forget me removes it.
 * The shared catalog's "best" values are changed in place for this page, so every ranking and plan uses them. The static guide
 * pages are built ahead of time and keep the defaults.
 */
const KEY = 'card-to-use:cpp';

const DEFAULTS: Record<string, number> = Object.fromEntries(Object.entries(programs).map(([id, p]) => [id, p.bestCents]));
export const defaultCents = (id: string) => DEFAULTS[id];

/**
 * Points are only worth the typical transfer value if you hold a card that unlocks transfers or portal boosts. Chase UR from a
 * Freedom card alone, or Citi ThankYou from a Strata card alone, can only be cashed out. Currencies not listed here (Amex MR,
 * Capital One, Bilt, airline and hotel programs) transfer from every card in the catalog, so they keep the typical value.
 */
export const UNLOCKS: Record<string, { cards: Record<string, number | undefined>; names: string }> = {
  // Reserve's Points Boost reaches up to 2¢ (NerdWallet, The Points Guy, Chase); 1.7¢ is a conservative step above Preferred's 1.5¢.
  ur: { cards: { 'chase-sapphire-preferred': undefined, 'chase-sapphire-reserve': 1.7, 'chase-ink-preferred': undefined }, names: 'Sapphire Preferred, Sapphire Reserve or Ink Business Preferred' },
  ty: { cards: { 'citi-strata-premier': undefined, 'citi-strata-elite': undefined }, names: 'Strata Premier or Strata Elite' },
};
const CASH: Record<string, number> = Object.fromEntries(Object.entries(programs).map(([id, p]) => [id, p.cashCents]));

/** The card in your wallet that unlocks transfers for a currency, or null when none does. Undefined when the currency has no such rule. */
export function unlockingCard(id: string, heldIds: string[]): string | null | undefined {
  const rule = UNLOCKS[id];
  if (!rule) return undefined;
  const have = Object.keys(rule.cards).filter((c) => heldIds.includes(c));
  if (!have.length) return null;
  return have.reduce((best, c) => ((rule.cards[c] ?? DEFAULTS[id]) > (rule.cards[best] ?? DEFAULTS[id]) ? c : best));
}

/** The transfer value your best unlocking card supports. */
function unlockedCents(id: string, heldIds: string[]): number {
  const c = unlockingCard(id, heldIds);
  return (c && UNLOCKS[id].cards[c]) || DEFAULTS[id];
}

/** The value before any override: typical transfer value, or the cash-out value when your wallet can't transfer. No wallet keeps typical. */
export function baseCents(id: string, heldIds: string[]): number {
  if (!heldIds.length) return DEFAULTS[id];
  return unlockingCard(id, heldIds) === null ? CASH[id] : unlockedCents(id, heldIds);
}

/** A short reason shown beside a currency's value, or null when the plain default applies. */
export function valueHint(id: string, heldIds: string[], cardName: (cardId: string) => string): string | null {
  const u = unlockingCard(id, heldIds);
  if (u === undefined || !heldIds.length) return null;
  if (u) return `${unlockedCents(id, heldIds)}¢ because you hold ${cardName(u)}`;
  return `${CASH[id]}¢ cash-out only: add ${UNLOCKS[id].names} to transfer to partners (${DEFAULTS[id]}¢)`;
}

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

export function applyValues(values: Record<string, number>, heldIds: string[] = []): void {
  for (const [id, p] of Object.entries(programs)) p.bestCents = values[id] ?? baseCents(id, heldIds);
}

export function forgetValues(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
  applyValues({});
}
