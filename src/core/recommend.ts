import { CATEGORY_IDS, type BrandId, type Card, type CategoryId, type Network, type PointMode, type Program, type ProgramId, type SubTarget, type Transaction } from './types';
import { BRANDS, PARENT, brandOf, categorize, takesCard } from './categories';
import { protectionSummary, type ProtectionKind } from './perks';

export type Programs = Record<ProgramId, Program>;

export function centsPerPoint(card: Card, programs: Programs, mode: PointMode): number {
  const p = programs[card.program];
  return mode === 'cash' ? p.cashCents : p.bestCents;
}

/**
 * The rate a card earns in a category, following parent categories (flights -> travel) before the base rate.
 * For a brand's purchases (Delta flights), the card's brand rate applies when it beats the category rate.
 */
export function rateFor(card: Card, cat: CategoryId, brand?: BrandId): { rate: number; cap: number } {
  let general = { rate: card.base, cap: 0 };
  let c: CategoryId | undefined = cat;
  while (c) {
    const r = card.rates[c];
    if (r) {
      general = { rate: r.rate, cap: r.cap ?? 0 };
      break;
    }
    c = PARENT[c];
  }
  const b = brand && card.brands?.[brand];
  if (b && b.rate > general.rate) return { rate: b.rate, cap: b.cap ?? 0 };
  return general;
}

export interface Segment {
  card: Card;
  rate: number;
  /** Cents earned per dollar. */
  cents: number;
  /** Yearly dollars routed to this card at this rate. */
  spend: number;
  earned: number;
}

export interface CategoryPlan {
  category: CategoryId;
  /** Set when this row is one brand's purchases within the category (Delta within flights). */
  brand?: BrandId;
  yearlySpend: number;
  segments: Segment[];
  earned: number;
  runnerUp?: { card: Card; rate: number; cents: number };
  /** What this category earns today (actual cards used) or on the single best card. */
  baseline: number;
}

export interface CardSummary {
  card: Card;
  earned: number;
  categories: CategoryId[];
  net: number;
}

export interface Plan {
  categories: CategoryPlan[];
  /** Yearly purchases (net of refunds) the plan covers. */
  yearlySpend: number;
  total: number;
  baseline: number;
  baselineKind: 'actual' | 'single' | 'none';
  singleBest?: { card: Card; earned: number };
  /** Share of purchases whose card label matched a held card (actual baseline only). */
  matchedShare: number;
  fees: number;
  cards: CardSummary[];
}

export interface PlanInput {
  transactions: Transaction[];
  months: number;
  held: Card[];
  programs: Programs;
  mode: PointMode;
  overrides?: Record<string, CategoryId>;
  /** Card label in the file -> held card id. */
  cardLabels?: Record<string, string>;
}

/** Fills each category from the best-paying card down, respecting yearly caps. */
function allocate(spend: number, cat: CategoryId, brand: BrandId | undefined, held: Card[], programs: Programs, mode: PointMode): Segment[] {
  type Option = { card: Card; rate: number; cents: number; cap: number; afterCap: boolean };
  const options: Option[] = [];
  for (const card of held) {
    // A card the merchant won't take (Mastercard at Costco) can't earn anything there.
    if (!takesCard(card, brand)) continue;
    const cpp = centsPerPoint(card, programs, mode);
    const r = rateFor(card, cat, brand);
    options.push({ card, rate: r.rate, cents: r.rate * cpp, cap: r.cap, afterCap: false });
    if (r.cap) options.push({ card, rate: card.base, cents: card.base * cpp, cap: 0, afterCap: true });
  }
  // On a tie, prefer cash back (its value is certain) over points.
  options.sort((a, b) => b.cents - a.cents || Number(a.card.program !== 'cash') - Number(b.card.program !== 'cash'));
  const segments: Segment[] = [];
  const used = new Set<string>();
  let remaining = spend;
  for (const o of options) {
    if (remaining <= 0) break;
    if (o.afterCap && !used.has(o.card.id)) continue;
    const take = o.cap ? Math.min(remaining, o.cap) : remaining;
    segments.push({ card: o.card, rate: o.rate, cents: o.cents, spend: take, earned: (take * o.cents) / 100 });
    used.add(o.card.id);
    remaining -= take;
  }
  return segments;
}

function earnedOnOneCard(card: Card, spend: number, cat: CategoryId, brand: BrandId | undefined, programs: Programs, mode: PointMode): number {
  // Where the card isn't taken, assume another card pays, at the same 1 cent per dollar as unmatched purchases.
  if (!takesCard(card, brand)) return spend / 100;
  const cpp = centsPerPoint(card, programs, mode);
  const r = rateFor(card, cat, brand);
  const atRate = r.cap ? Math.min(spend, r.cap) : spend;
  return ((atRate * r.rate + (spend - atRate) * card.base) * cpp) / 100;
}

/** A saved choice for a file label, ignoring Object.prototype names such as a card label "constructor". */
const savedCard = (cardLabels: Record<string, string>, label: string) => (Object.prototype.hasOwnProperty.call(cardLabels, label) ? cardLabels[label] : '');

const FILLER = /\b(credit|card|cards|visa|mastercard|master|amex|signature|world|elite|account|acct|ending|in|no|number|the|my|personal)\b/g;
const ISSUER_WORDS: Record<string, string[]> = {
  Chase: ['chase'],
  'American Express': ['amex', 'american express'],
  Citi: ['citi', 'citibank'],
  'Capital One': ['capital one', 'capitalone', 'cap one'],
  'U.S. Bank': ['us bank', 'usbank', 'u s bank'],
  'Wells Fargo': ['wells fargo', 'wellsfargo'],
  'Bank of America': ['bank of america', 'bofa', 'boa'],
  Discover: ['discover'],
  Barclays: ['barclays', 'barclaycard'],
};

/** Lowercase, no ®/™ or punctuation, single spaces: "Chase Sapphire® Preferred - 1234" becomes "chase sapphire preferred 1234". */
const plainLabel = (s: string) =>
  s.toLowerCase().replace(/[®™©]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(pref|prefd|prfd)\b/g, 'preferred').trim();
const words = (s: string) => plainLabel(s).replace(FILLER, ' ').split(' ').filter(Boolean);

/**
 * Guesses which held card a label from the file means, by the card's name and aliases.
 * Punctuation and trademark signs are ignored; a name whose words all appear in any order counts; and a label that only
 * names the issuer ("Chase", "Amex Card ...1234") matches when exactly one held card comes from that issuer.
 */
export function matchCardLabel(label: string, held: Card[]): Card | undefined {
  const l = plainLabel(label);
  if (!l) return undefined;
  const lw = new Set(words(label));
  // The longest matching name wins, so "Delta SkyMiles Gold" picks the Delta card over the Amex Gold Card.
  let best: Card | undefined;
  let bestLen = 0;
  for (const c of held) {
    for (const a of [c.name, ...c.aliases]) {
      const pa = plainLabel(a);
      if (!pa) continue;
      let len = 0;
      if (` ${l} `.includes(` ${pa} `) || (pa.length > 3 && l.includes(pa))) len = pa.length;
      else {
        const aw = words(a).filter((w) => w.length > 1);
        // Needs two or more distinctive words, so "Gold" alone never pulls in every Gold card.
        if (aw.length >= 2 && aw.every((w) => lw.has(w))) len = pa.length - 1;
      }
      if (len > bestLen) {
        best = c;
        bestLen = len;
      }
    }
  }
  if (best) return best;
  const byIssuer = held.filter((c) => (ISSUER_WORDS[c.issuer] ?? [c.issuer.toLowerCase()]).some((w) => ` ${l} `.includes(` ${w} `)));
  return byIssuer.length === 1 ? byIssuer[0] : undefined;
}

/** Card labels in the file that match none of the held cards, most purchases first. Blank labels are left out. */
export function unmatchedLabels(transactions: { cardLabel: string }[], held: Card[], cardLabels: Record<string, string> = {}): { label: string; count: number }[] {
  const byId = new Set(held.map((c) => c.id));
  const counts = new Map<string, number>();
  for (const t of transactions) {
    if (!t.cardLabel) continue;
    if (byId.has(savedCard(cardLabels, t.cardLabel)) || matchCardLabel(t.cardLabel, held)) continue;
    counts.set(t.cardLabel, (counts.get(t.cardLabel) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
}

const groupKey = (cat: CategoryId, brand?: BrandId) => (brand ? `${cat}:${brand}` : cat);

/** Every category, each followed by the brands within it, in a stable order. */
const ALL_GROUPS: { key: string; cat: CategoryId; brand?: BrandId }[] = CATEGORY_IDS.flatMap((cat) => [
  { key: cat, cat },
  ...(Object.keys(BRANDS) as BrandId[]).filter((b) => BRANDS[b].category === cat).map((brand) => ({ key: groupKey(cat, brand), cat, brand })),
]);

export function buildPlan(input: PlanInput): Plan {
  const { transactions, held, programs, mode, overrides = {}, cardLabels = {} } = input;
  const months = Math.max(0.5, input.months);
  const yearly = 12 / months;
  // Spending is grouped by category, and within a category by brand where a brand applies.
  // Caps are applied per group, so a card's category cap can be counted once for the brand's row and once for the rest.
  const spend = new Map<string, number>();
  const tagged = transactions.map((t) => {
    const cat = categorize(t.description, t.bankCategory, overrides);
    return { t, cat, brand: brandOf(t.description, cat) };
  });
  for (const { t, cat, brand } of tagged) spend.set(groupKey(cat, brand), (spend.get(groupKey(cat, brand)) ?? 0) + t.amount * yearly);

  // Actual baseline: what each purchase earned on the card the file says was used.
  const byId = new Map(held.map((c) => [c.id, c]));
  const hasLabels = tagged.some(({ t }) => t.cardLabel);
  let actualByCat: Map<string, number> | null = null;
  let matched = 0;
  if (hasLabels && held.length) {
    actualByCat = new Map();
    for (const { t, cat, brand } of tagged) {
      const card = byId.get(savedCard(cardLabels, t.cardLabel)) ?? matchCardLabel(t.cardLabel, held);
      if (card) matched++;
      // Unmatched purchases are assumed to earn 1 cent per dollar.
      const cents = card ? rateFor(card, cat, brand).rate * centsPerPoint(card, programs, mode) : 1;
      const key = groupKey(cat, brand);
      actualByCat.set(key, (actualByCat.get(key) ?? 0) + (t.amount * yearly * cents) / 100);
    }
    // If no label matches a held card, the comparison would be meaningless: fall back to the single best card.
    if (!matched) actualByCat = null;
  }

  const groups = ALL_GROUPS.filter((g) => (spend.get(g.key) ?? 0) >= 1);
  let singleBest: Plan['singleBest'];
  for (const card of held) {
    const earned = groups.reduce((a, g) => a + earnedOnOneCard(card, spend.get(g.key)!, g.cat, g.brand, programs, mode), 0);
    if (!singleBest || earned > singleBest.earned) singleBest = { card, earned };
  }

  const summaries = new Map<string, CardSummary>(held.map((c) => [c.id, { card: c, earned: 0, categories: [], net: -c.annualFee }]));
  const categories: CategoryPlan[] = groups.map(({ key, cat, brand }) => {
    const s = spend.get(key)!;
    const segments = allocate(s, cat, brand, held, programs, mode);
    const earned = segments.reduce((a, g) => a + g.earned, 0);
    for (const g of segments) {
      const sum = summaries.get(g.card.id)!;
      sum.earned += g.earned;
      sum.net += g.earned;
      if (!sum.categories.includes(cat)) sum.categories.push(cat);
    }
    const top = segments[0]?.card.id;
    const runner = held
      .filter((c) => c.id !== top && takesCard(c, brand))
      .map((c) => {
        const r = rateFor(c, cat, brand);
        return { card: c, rate: r.rate, cents: r.rate * centsPerPoint(c, programs, mode) };
      })
      .sort((a, b) => b.cents - a.cents)[0];
    const baseline = actualByCat
      ? actualByCat.get(key) ?? 0
      : singleBest
        ? earnedOnOneCard(singleBest.card, s, cat, brand, programs, mode)
        : 0;
    return { category: cat, brand, yearlySpend: s, segments, earned, runnerUp: segments.length === 1 ? runner : undefined, baseline };
  });
  categories.sort((a, b) => b.yearlySpend - a.yearlySpend);

  const total = categories.reduce((a, c) => a + c.earned, 0);
  const baseline = categories.reduce((a, c) => a + c.baseline, 0);
  return {
    categories,
    yearlySpend: categories.reduce((a, c) => a + c.yearlySpend, 0),
    total,
    baseline,
    baselineKind: actualByCat ? 'actual' : singleBest ? 'single' : 'none',
    singleBest,
    matchedShare: transactions.length ? matched / transactions.length : 0,
    fees: held.reduce((a, c) => a + c.annualFee, 0),
    cards: [...summaries.values()],
  };
}

/**
 * Extra dollars this quarter from a rotating 5% card compared with the plan's best card for
 * each active category, filling the quarterly cap in order. Not part of the yearly totals.
 */
export function rotatingBonus(card: Card, plan: Plan, programs: Programs, mode: PointMode): number {
  if (!card.rotating || !card.rotating.categories.length) return 0;
  const cents = card.rotating.rate * centsPerPoint(card, programs, mode);
  let room = card.rotating.quarterlyCap;
  let extra = 0;
  for (const c of card.rotating.categories) {
    for (const p of plan.categories.filter((x) => x.category === c)) {
      if (room <= 0) break;
      const spend = Math.min(room, p.yearlySpend / 4);
      const current = p.segments[0]?.cents ?? 0;
      if (cents > current) extra += (spend * (cents - current)) / 100;
      room -= spend;
    }
  }
  return extra;
}

export interface PurchaseContext {
  /** Traveling outside the U.S.: subtracts foreign transaction fees and flags lower-acceptance networks. */
  abroad?: boolean;
  /** High-stakes purchase type (car rental, phone bill, electronics, flight) for protection badges & overrides. */
  protectionKind?: ProtectionKind;
  /** When true, ranks strongly protected cards ahead of slightly higher-earning unprotected cards. */
  prioritizeProtection?: boolean;
  /** Active sign-up bonus spend targets. */
  subTargets?: SubTarget[];
}

export interface PurchasePick {
  card: Card;
  rate: number;
  /** Effective cents earned per dollar (after FTF penalty when abroad and SUB boost when active). */
  cents: number;
  /** Raw cents earned per dollar before FTF or SUB adjustments. */
  rawCents?: number;
  /** Foreign transaction fee subtracted when abroad (cents per dollar, e.g. 3 for 3%). */
  ftfPenalty?: number;
  /** True when abroad mode is active and this card's foreign transaction fee hasn't been checked yet. */
  ftfUnknown?: boolean;
  /** Effective cents per dollar added while chasing an active sign-up bonus. */
  subBoostCents?: number;
  /** Dollars left to spend on an active sign-up bonus. */
  subRemaining?: number;
  /** Why this rate applies: a brand bonus, this quarter's rotating category, a category rate, a welcome bonus target, or the base rate. */
  source: 'brand' | 'rotating' | 'category' | 'base' | 'sub';
  /** The category whose rate applied (may be a parent, like travel for flights). */
  via?: CategoryId;
  /** Yearly cap on this rate in dollars, or the quarterly cap for a rotating category. 0 when uncapped. */
  cap: number;
  /** False when the merchant doesn't take the card's network; undefined when unknown or the merchant takes all. */
  accepted?: boolean;
  /** Contextual warnings (e.g. foreign fee, lower international acceptance). */
  warnings?: string[];
  /** Relevant purchase/travel protection when the merchant triggers a high-stakes category. */
  protection?: { label: string; strong: boolean };
}

/** Ranks held cards for a single purchase at a merchant in a category, best first. Rotating categories count only once set. */
export function rankForPurchase(
  held: Card[],
  cat: CategoryId,
  brand: BrandId | undefined,
  programs: Programs,
  mode: PointMode,
  accepts?: Network[],
  ctx?: PurchaseContext,
): PurchasePick[] {
  const activeSubs = new Map<string, SubTarget>();
  for (const s of ctx?.subTargets ?? []) {
    if (s.active && s.targetSpend > s.spentSoFar) activeSubs.set(s.cardId, s);
  }
  const picks = held.map((card): PurchasePick => {
    let pick: Pick<PurchasePick, 'rate' | 'source' | 'via' | 'cap'> = { rate: card.base, source: 'base', cap: 0 };
    for (let c: CategoryId | undefined = cat; c; c = PARENT[c]) {
      const r = card.rates[c];
      if (r) {
        pick = { rate: r.rate, source: 'category', via: c, cap: r.cap ?? 0 };
        break;
      }
    }
    const b = brand && card.brands?.[brand];
    if (b && b.rate > pick.rate) pick = { rate: b.rate, source: 'brand', cap: b.cap ?? 0 };
    const rot = card.rotating;
    if (rot && rot.rate > pick.rate && (rot.categories.includes(cat) || (PARENT[cat] && rot.categories.includes(PARENT[cat]!))))
      pick = { rate: rot.rate, source: 'rotating', cap: rot.quarterlyCap };
    const accepted = accepts && card.network ? accepts.includes(card.network) : undefined;
    const rawCents = pick.rate * centsPerPoint(card, programs, mode);

    let cents = rawCents;
    let ftfPenalty: number | undefined;
    let ftfUnknown: boolean | undefined;
    let subBoostCents: number | undefined;
    let subRemaining: number | undefined;
    const warnings: string[] = [];

    if (ctx?.abroad) {
      if (card.ftf === undefined) {
        ftfUnknown = true;
        warnings.push('Foreign fee not checked');
      } else if (card.ftf > 0) {
        ftfPenalty = card.ftf;
        cents -= card.ftf;
        warnings.push(`−${card.ftf}% foreign fee`);
      }
      if (card.network === 'amex' || card.network === 'discover') {
        warnings.push('Lower acceptance abroad');
      }
    }

    const sub = activeSubs.get(card.id);
    if (sub) {
      subRemaining = Math.max(0, sub.targetSpend - sub.spentSoFar);
      subBoostCents = sub.targetSpend > 0 ? (sub.bonusValueUsd / sub.targetSpend) * 100 : 15;
      cents += subBoostCents;
      pick = { ...pick, source: 'sub' };
    }

    const protection = ctx?.protectionKind ? protectionSummary(card, ctx.protectionKind) ?? undefined : undefined;

    return {
      card,
      ...pick,
      cents,
      rawCents,
      ...(ftfPenalty ? { ftfPenalty } : {}),
      ...(ftfUnknown ? { ftfUnknown } : {}),
      ...(subBoostCents ? { subBoostCents, subRemaining } : {}),
      ...(warnings.length ? { warnings } : {}),
      ...(protection ? { protection } : {}),
      accepted,
    };
  });

  const abroadNetworkPenalty = (c: Card) => (ctx?.abroad && (c.network === 'amex' || c.network === 'discover') ? 1 : 0);

  // Cards the merchant won't take go last, whatever they would earn.
  return picks.sort(
    (a, b) =>
      Number(a.accepted === false) - Number(b.accepted === false) ||
      (ctx?.prioritizeProtection ? Number(!a.protection?.strong) - Number(!b.protection?.strong) : 0) ||
      b.cents - a.cents ||
      abroadNetworkPenalty(a.card) - abroadNetworkPenalty(b.card) ||
      Number(a.card.program !== 'cash') - Number(b.card.program !== 'cash'),
  );
}

/** Yearly spend per category, and per brand within a category, from a file's purchases. */
export function yearlySpendByGroup(transactions: Transaction[], months: number, overrides: Record<string, CategoryId> = {}): Map<string, number> {
  const yearly = 12 / Math.max(0.5, months);
  const spend = new Map<string, number>();
  for (const t of transactions) {
    const cat = categorize(t.description, t.bankCategory, overrides);
    const key = groupKey(cat, brandOf(t.description, cat));
    spend.set(key, (spend.get(key) ?? 0) + t.amount * yearly);
  }
  return spend;
}

/** Yearly rewards in dollars from routing each group to the best of `held`, and each card's share. Fast enough to try thousands of wallets. */
export function earnedWith(spend: Map<string, number>, held: Card[], programs: Programs, mode: PointMode): { total: number; byCard: Map<string, number> } {
  const byCard = new Map<string, number>();
  let total = 0;
  if (!held.length) return { total, byCard };
  for (const g of ALL_GROUPS) {
    const s = spend.get(g.key) ?? 0;
    if (s < 1) continue;
    for (const seg of allocate(s, g.cat, g.brand, held, programs, mode)) {
      total += seg.earned;
      byCard.set(seg.card.id, (byCard.get(seg.card.id) ?? 0) + seg.earned);
    }
  }
  return { total, byCard };
}
