import { applyChoices } from './choices';
import { centsPerPoint, earnedWith, type Programs } from './recommend';
import { CATEGORY_IDS, type Card, type CategoryId, type PointMode } from './types';
import { REGION } from './region';

/** Business cards need a business (a sole proprietorship counts), so they're left out unless asked for. */
export const isBusinessCard = (c: Card) => /business/i.test(c.name) || /^business card/i.test(c.notes ?? '');

export interface Welcome {
  /** Dollar value of the welcome offer at the chosen point value, including any credit. */
  value: number;
  /** Whether a year of your spending, at its usual pace, reaches the minimum in time. Undefined when there's no minimum. */
  reachable?: boolean;
  /** Your usual spending in the bonus window. */
  windowSpend: number;
}

export interface Suggestion {
  cards: Card[];
  /** Extra rewards a year over what you hold now (or over nothing, for a fresh wallet). */
  extraRewards: number;
  /** Extra annual fees. */
  extraFees: number;
  /** extraRewards minus extraFees: what it's worth every year. */
  ongoing: number;
  /** The first year: ongoing, plus welcome offers you'd reach, plus any first-year fee waiver. */
  firstYear: number;
  welcome?: Welcome;
}

export interface KeepOrCancel {
  card: Card;
  /** Rewards a year this card adds over what your other cards would earn on the same spending. */
  adds: number;
  fee: number;
}

export interface Advice {
  adds: Suggestion[];
  wallets: Suggestion[];
  current: { rewards: number; fees: number; net: number };
  keep: KeepOrCancel[];
}

interface AdviceInput {
  spend: Map<string, number>;
  held: Card[];
  library: Card[];
  programs: Programs;
  mode: PointMode;
  includeBusiness?: boolean;
}

/** Spend per top-level category, for picking the categories on choose-your-category cards. */
function spendByCategory(spend: Map<string, number>): Partial<Record<CategoryId, number>> {
  const out: Partial<Record<CategoryId, number>> = {};
  for (const [key, v] of spend) {
    const cat = key.split(':')[0] as CategoryId;
    if (CATEGORY_IDS.includes(cat)) out[cat] = (out[cat] ?? 0) + v;
  }
  return out;
}

export function welcomeValue(card: Card, yearlySpend: number, earnedOnCard: number, programs: Programs, mode: PointMode): Welcome | undefined {
  const b = card.bonus;
  if (!b) return undefined;
  const windowSpend = (yearlySpend / 12) * b.months;
  let value = (b.extraDollars ?? 0) + (b.unit === 'dollars' ? b.amount : b.unit === 'points' ? (b.amount * centsPerPoint(card, programs, mode)) / REGION.valueDivisor : 0);
  // A cash-back match doubles what the card earns in its first year.
  if (b.unit === 'match') value += earnedOnCard;
  return { value, reachable: b.spend ? windowSpend >= b.spend : undefined, windowSpend };
}

function firstYearExtra(card: Card, w: Welcome | undefined): number {
  const waiver = card.bonus?.firstYearFee !== undefined ? card.annualFee - card.bonus.firstYearFee : 0;
  return (w && w.reachable !== false ? w.value : 0) + waiver;
}

/** The single best card to add, the best two- and three-card wallets, and held cards whose fee outweighs what they add. */
export function advise({ spend, held, library, programs, mode, includeBusiness = false }: AdviceInput): Advice {
  const cats = spendByCategory(spend);
  const yearlySpend = [...spend.values()].reduce((a, v) => a + v, 0);
  // Choose-your-category cards are tried with the categories where you spend most.
  const tune = (c: Card) => (c.choice ? applyChoices({ ...c, choice: { ...c.choice, auto: true } }, undefined, cats) : c);
  const heldIds = new Set(held.map((c) => c.id));
  const pool = library.filter((c) => !c.custom && (includeBusiness || !isBusinessCard(c) || heldIds.has(c.id))).map((c) => (heldIds.has(c.id) ? held.find((h) => h.id === c.id)! : tune(c)));
  const fees = (cards: Card[]) => cards.reduce((a, c) => a + c.annualFee, 0);

  const now = earnedWith(spend, held, programs, mode);
  const current = { rewards: now.total, fees: fees(held), net: now.total - fees(held) };

  // 1. One card to add.
  const adds: Suggestion[] = pool
    .filter((c) => !heldIds.has(c.id))
    .map((c) => {
      const withIt = earnedWith(spend, [...held, c], programs, mode);
      const extraRewards = withIt.total - now.total;
      const ongoing = extraRewards - c.annualFee;
      const welcome = welcomeValue(c, yearlySpend, withIt.byCard.get(c.id) ?? 0, programs, mode);
      return { cards: [c], extraRewards, extraFees: c.annualFee, ongoing, firstYear: ongoing + firstYearExtra(c, welcome), welcome };
    })
    .sort((a, b) => b.ongoing - a.ongoing);

  // 2. Best wallet of two or three cards from the whole catalog, searched among the cards that do well alone or lead a category you spend in.
  const alone = pool.map((c) => ({ c, net: earnedWith(spend, [c], programs, mode).total - c.annualFee })).sort((a, b) => b.net - a.net);
  const shortlist = new Map<string, Card>(alone.slice(0, 18).map(({ c }) => [c.id, c]));
  for (const key of [...spend.keys()].filter((k) => (spend.get(k) ?? 0) >= 100)) {
    const only = new Map([[key, spend.get(key)!]]);
    pool
      .map((c) => ({ c, v: earnedWith(only, [c], programs, mode).total - c.annualFee * 0.25 }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 3)
      .forEach(({ c }) => shortlist.set(c.id, c));
  }
  const list = [...shortlist.values()];
  const wallets: Suggestion[] = [];
  for (const size of [2, 3]) {
    let best: Suggestion | undefined;
    const tryWallet = (cards: Card[]) => {
      const e = earnedWith(spend, cards, programs, mode);
      const net = e.total - fees(cards);
      if (!best || net > best.ongoing) {
        const firstYear =
          net +
          cards
            .filter((c) => !heldIds.has(c.id))
            .reduce((a, c) => a + firstYearExtra(c, welcomeValue(c, yearlySpend, e.byCard.get(c.id) ?? 0, programs, mode)), 0);
        best = { cards, extraRewards: e.total, extraFees: fees(cards), ongoing: net, firstYear };
      }
    };
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        if (size === 2) tryWallet([list[i], list[j]]);
        else for (let k = j + 1; k < list.length; k++) tryWallet([list[i], list[j], list[k]]);
      }
    if (best) wallets.push(best);
  }

  // 3. Held cards with a fee: what each adds over the rest of the wallet.
  const keep: KeepOrCancel[] = held
    .filter((c) => c.annualFee > 0)
    .map((c) => ({ card: c, adds: now.total - earnedWith(spend, held.filter((h) => h.id !== c.id), programs, mode).total, fee: c.annualFee }));

  return { adds, wallets, current, keep };
}

export type FeeCap = number | null;
export type WalletScope = 'held' | 'catalog';

export interface WalletFrontier {
  size: 1 | 2 | 3;
  cards: Card[];
  rewards: number;
  fees: number;
  net: number;
  /** Share of the reference net captured (0-100+, clamped at 0 when negative). */
  capturePct: number;
  deltaVsCurrent: number;
  feeSavings: number;
  /** Held cards left out when simplifying from your own wallet. */
  dropped: Card[];
  firstYear: number;
  /** Anonymized blended return percentage (rewards / yearlySpend * 100). */
  blendedPct: number;
}

export interface MinimalistResult {
  scope: WalletScope;
  maxFee: FeeCap;
  yearlySpend: number;
  current: { rewards: number; fees: number; net: number; count: number; blendedPct: number };
  rows: WalletFrontier[];
  referenceNet: number;
}

/**
 * Minimalist Wallet Solver: computes the optimal 1-, 2-, and 3-card Pareto frontier either from the
 * user's own held cards (simplification / sock-drawer mode) or the full catalog, respecting an optional annual-fee cap.
 */
export function solveMinimalistWallets({
  spend,
  held,
  library,
  programs,
  mode,
  scope,
  maxFee = null,
  includeBusiness = false,
}: AdviceInput & { scope: WalletScope; maxFee?: FeeCap }): MinimalistResult {
  const cats = spendByCategory(spend);
  const yearlySpend = [...spend.values()].reduce((a, v) => a + v, 0);
  const tune = (c: Card) => (c.choice ? applyChoices({ ...c, choice: { ...c.choice, auto: true } }, undefined, cats) : c);
  const heldIds = new Set(held.map((c) => c.id));
  const fees = (cards: Card[]) => cards.reduce((a, c) => a + c.annualFee, 0);
  const withinFee = (cards: Card[]) => maxFee === null || fees(cards) <= maxFee;

  const now = earnedWith(spend, held, programs, mode);
  const curFees = fees(held);
  const curNet = now.total - curFees;
  const current = {
    rewards: now.total,
    fees: curFees,
    net: curNet,
    count: held.length,
    blendedPct: yearlySpend > 0 ? (now.total / yearlySpend) * 100 : 0,
  };

  // Candidate pool: either only held cards or the full catalog filtered by business + single-card fee cap.
  const basePool =
    scope === 'held'
      ? held.filter((c) => maxFee === null || c.annualFee <= maxFee)
      : library
          .filter((c) => !c.custom && (includeBusiness || !isBusinessCard(c) || heldIds.has(c.id)) && (maxFee === null || c.annualFee <= maxFee))
          .map((c) => (heldIds.has(c.id) ? held.find((h) => h.id === c.id)! : tune(c)));

  // Shortlist when pool is large so 3-card combinations stay fast (< 5ms).
  let list = basePool;
  if (list.length > 20) {
    const alone = basePool.map((c) => ({ c, net: earnedWith(spend, [c], programs, mode).total - c.annualFee })).sort((a, b) => b.net - a.net);
    const shortlist = new Map<string, Card>(alone.slice(0, 18).map(({ c }) => [c.id, c]));
    for (const key of [...spend.keys()].filter((k) => (spend.get(k) ?? 0) >= 100)) {
      const only = new Map([[key, spend.get(key)!]]);
      basePool
        .map((c) => ({ c, v: earnedWith(only, [c], programs, mode).total - c.annualFee * 0.25 }))
        .sort((a, b) => b.v - a.v)
        .slice(0, 3)
        .forEach(({ c }) => shortlist.set(c.id, c));
    }
    list = [...shortlist.values()];
  }

  const rawRows: Omit<WalletFrontier, 'capturePct'>[] = [];
  for (const size of [1, 2, 3] as const) {
    if (list.length < size) continue;
    let best: Omit<WalletFrontier, 'capturePct'> | undefined;
    const consider = (cards: Card[]) => {
      if (!withinFee(cards)) return;
      const e = earnedWith(spend, cards, programs, mode);
      const totalFees = fees(cards);
      const net = e.total - totalFees;
      if (!best || net > best.net) {
        const chosenIds = new Set(cards.map((c) => c.id));
        const firstYear =
          net +
          cards
            .filter((c) => !heldIds.has(c.id))
            .reduce((a, c) => a + firstYearExtra(c, welcomeValue(c, yearlySpend, e.byCard.get(c.id) ?? 0, programs, mode)), 0);
        best = {
          size,
          cards,
          rewards: e.total,
          fees: totalFees,
          net,
          deltaVsCurrent: net - curNet,
          feeSavings: curFees - totalFees,
          dropped: scope === 'held' ? held.filter((h) => !chosenIds.has(h.id)) : [],
          firstYear,
          blendedPct: yearlySpend > 0 ? (e.total / yearlySpend) * 100 : 0,
        };
      }
    };
    if (size === 1) {
      for (let i = 0; i < list.length; i++) consider([list[i]]);
    } else if (size === 2) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) consider([list[i], list[j]]);
    } else {
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) for (let k = j + 1; k < list.length; k++) consider([list[i], list[j], list[k]]);
    }
    if (best) rawRows.push(best);
  }

  const maxFoundNet = rawRows.reduce((m, r) => Math.max(m, r.net), 0);
  const referenceNet = Math.max(curNet, maxFoundNet, 1);
  const rows: WalletFrontier[] = rawRows.map((r) => ({
    ...r,
    capturePct: r.net <= 0 ? 0 : Math.min(100, Math.round((r.net / referenceNet) * 100)),
  }));

  return { scope, maxFee, yearlySpend, current, rows, referenceNet };
}
