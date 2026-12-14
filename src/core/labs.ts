import credits from '../data/credits.json';
import periodic from '../data/periodic.json';
import { BRANDS, CATEGORY_LABELS, brandOf, categorize, merchantKey } from './categories';
import { programs as catalogPrograms } from './catalog';
import { REGION } from './region';
import { localQuarter, nextQuarter, offerFor, quarterBounds, quarterLabel, issuerPage, type RotatingFeed } from './rotating';
import { rankForPurchase, type Programs, type PurchasePick } from './recommend';
import { type Card, type CategoryId, type PointMode, type Transaction } from './types';

/** TapRight Labs: preview features. Everything here is pure and runs in the browser; nothing is sent anywhere. */

// ---------- Keep, downgrade or cancel ----------

export interface CreditDef {
  id: string;
  name: string;
  /** Dollars a year. */
  amount: number;
  /** Lowercase words that show a purchase counts toward this credit. */
  keywords?: string[];
  /** Or a spending category whose purchases count. */
  categories?: CategoryId[];
  /** Can't be seen in a statement (hotel credits, portal credits): counted only when the person ticks it. */
  manual?: boolean;
  /** Arrives by itself, such as anniversary points: always counted. */
  auto?: boolean;
}

export const creditsFor = (cardId: string): CreditDef[] => ((credits.cards as Record<string, CreditDef[]>)[cardId] ?? []);
export const creditsAsOf = credits.asOf;
export const creditKey = (cardId: string, creditId: string) => `${cardId}:${creditId}`;

export interface CreditResult {
  def: CreditDef;
  /** Yearly spend in the statement that matches this credit. Undefined for credits that can't be seen. */
  seen?: number;
  /** Dollars of this credit counted in the verdict. */
  counted: number;
  /** Counted because the person ticked it rather than because the statement shows it. */
  confirmed: boolean;
}

function matchedSpend(def: CreditDef, transactions: Transaction[], months: number, overrides: Record<string, CategoryId>): number {
  if (!def.keywords?.length && !def.categories?.length) return 0;
  const yearly = 12 / Math.max(0.5, months);
  let sum = 0;
  for (const t of transactions) {
    if (t.amount <= 0) continue;
    const d = t.description.toLowerCase();
    const byWord = def.keywords?.some((k) => (k.length <= 5 ? new RegExp(`\\b${k.replace(/[.+]/g, '\\$&')}\\b`).test(d) : d.includes(k)));
    const byCat = def.categories?.includes(categorize(t.description, t.bankCategory, overrides));
    if (byWord || byCat) sum += t.amount;
  }
  return sum * yearly;
}

export type VerdictKind = 'keep' | 'close' | 'rethink';

export interface Verdict {
  card: Card;
  fee: number;
  /** Rewards a year this card adds over the rest of the wallet. */
  adds: number;
  credits: CreditResult[];
  creditsValue: number;
  /** adds + creditsValue - fee. */
  net: number;
  kind: VerdictKind;
}

/** A card keeps its place when it pays for itself; within about a third of its fee it's a close call. */
export function kindFor(net: number, fee: number): VerdictKind {
  if (net >= 0) return 'keep';
  return net > -Math.max(50, fee * 0.35) ? 'close' : 'rethink';
}

export function verdicts(input: {
  held: Card[];
  adds: Map<string, number>;
  transactions: Transaction[];
  months: number;
  overrides?: Record<string, CategoryId>;
  /** Credits the person says they use in full, as creditKey(). */
  confirmed?: Set<string>;
}): Verdict[] {
  const { held, adds, transactions, months, overrides = {}, confirmed = new Set<string>() } = input;
  return held
    .filter((c) => c.annualFee > 0)
    .map((card) => {
      const results: CreditResult[] = creditsFor(card.id).map((def) => {
        const ticked = confirmed.has(creditKey(card.id, def.id));
        const detectable = !def.manual && !def.auto;
        const seen = detectable ? matchedSpend(def, transactions, months, overrides) : undefined;
        const counted = def.auto || ticked ? def.amount : detectable ? Math.min(def.amount, seen ?? 0) : 0;
        return { def, seen, counted, confirmed: ticked && !def.auto };
      });
      const creditsValue = results.reduce((a, r) => a + r.counted, 0);
      const a = adds.get(card.id) ?? 0;
      const net = a + creditsValue - card.annualFee;
      return { card, fee: card.annualFee, adds: a, credits: results, creditsValue, net, kind: kindFor(net, card.annualFee) };
    })
    .sort((x, y) => x.net - y.net);
}

// ---------- Cheat sheet ----------

export interface CheatRow {
  label: string;
  /** The category a row stands for, when it is one (so a tile can open that category's ranking). */
  cat?: CategoryId;
  pick: PurchasePick;
  /** Yearly spend at this merchant or category, when it comes from a statement. */
  spend?: number;
  /** On the folded "Everything else" row: the categories it stands in for, because the same card wins them at the same rate. */
  folds?: string[];
}

export interface CheatSheet {
  merchants: CheatRow[];
  categories: CheatRow[];
}

const cleanName = (name: string) => {
  const out = name.replace(/\*\s*[A-Z0-9]{4,}$/i, '').replace(/\s+(#|no\.?\s*|store\s*|T-)\s*\d+\s*$/i, '').replace(/\s+#?\d{3,}\s*$/, '').trim();
  const s = out || name;
  return s.length > 28 ? `${s.slice(0, 27)}…` : s;
};

const CHEAT_CATEGORIES: CategoryId[] = ['dining', 'groceries', 'gas', 'airfare', 'hotels', 'transit', 'streaming', 'drugstore', 'amazon', 'online', 'wholesale', 'utilities', 'other'];
export const CHEAT_LABELS: Partial<Record<CategoryId, string>> = {
  dining: 'Restaurants', groceries: 'Groceries', gas: CATEGORY_LABELS.gas, airfare: 'Flights', hotels: 'Hotels', transit: 'Rideshare and transit',
  streaming: 'Streaming', drugstore: CATEGORY_LABELS.drugstore, amazon: 'Amazon', online: 'Online shopping', wholesale: CATEGORY_LABELS.wholesale, utilities: CATEGORY_LABELS.utilities,
  other: 'Everything else',
};

/**
 * One card per place you pay: your biggest merchants when a statement is loaded, and every spending category.
 * Rows come from the same ranking as the store lookup, so rotating categories you've set count.
 */
export function buildCheatSheet(input: {
  held: Card[];
  mode: PointMode;
  transactions?: Transaction[];
  months?: number;
  overrides?: Record<string, CategoryId>;
  programs?: Programs;
  maxMerchants?: number;
}): CheatSheet {
  const { held, mode, transactions = [], months = 1, overrides = {}, programs = catalogPrograms, maxMerchants = 8 } = input;
  if (!held.length) return { merchants: [], categories: [] };
  const yearly = 12 / Math.max(0.5, months);
  const groups = new Map<string, { name: string; spend: number; desc: string; bank: string }>();
  for (const t of transactions) {
    if (t.amount <= 0) continue;
    const key = merchantKey(t.description);
    if (!key) continue;
    const g = groups.get(key) ?? { name: t.description, spend: 0, desc: t.description, bank: t.bankCategory };
    g.spend += t.amount;
    groups.set(key, g);
  }
  const merchants = [...groups.values()]
    .sort((a, b) => b.spend - a.spend)
    .slice(0, maxMerchants)
    .map((g): CheatRow => {
      const cat = categorize(g.desc, g.bank, overrides);
      const brand = brandOf(g.desc, cat);
      const label = brand ? BRANDS[brand].name : cleanName(g.name);
      return { label, pick: rankForPurchase(held, cat, brand, programs, mode)[0], spend: g.spend * yearly };
    });
  const categories = CHEAT_CATEGORIES.flatMap((cat): CheatRow[] => {
    const row: CheatRow = { label: CHEAT_LABELS[cat] ?? cat, cat, pick: rankForPurchase(held, cat, undefined, programs, mode)[0] };
    if (REGION.id !== 'us' || cat !== 'wholesale' || row.pick.card.network === 'visa') return [row];
    // US Costco warehouses take Visa only, so when the best warehouse card isn't a Visa, say which card to hand over there.
    const visa = rankForPurchase(held, cat, undefined, programs, mode, ['visa']).find((p) => p.accepted !== false);
    return visa ? [row, { label: 'Costco in store (Visa only)', cat, pick: visa }] : [row];
  });
  return { merchants, categories };
}

/**
 * Folds the category rows around the catch-all card. A category the same card wins at the same rate as "Everything else" says nothing new,
 * so it joins that row; a category with a different winner (a bonus card, or a network restriction like Costco's Visa-only) keeps its own.
 */
export function foldCheatRows(rows: CheatRow[]): CheatRow[] {
  const other = rows.find((r) => r.cat === 'other');
  if (!other) return rows;
  const same = (r: CheatRow) => !!r.cat && r.cat !== 'other' && r.pick.card.id === other.pick.card.id && Math.abs(r.pick.cents - other.pick.cents) < 0.005;
  const folded = rows.filter(same).map((r) => r.label);
  return rows.filter((r) => !same(r)).map((r) => (r === other ? { ...r, folds: folded } : r));
}

// ---------- Activation reminders (.ics) ----------

const escapeText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** RFC 5545 lines are folded at 75 octets; this folds by characters, which is enough for the ASCII text used here. */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ` ${rest.slice(74)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}

const compact = (d: string) => d.replace(/-/g, '');
const dayAfter = (d: string) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
};
const dayBefore = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() - n);
  return x.toISOString().slice(0, 10);
};

export interface ReminderEvent {
  uid: string;
  date: string;
  title: string;
  detail: string;
  /** A repeat rule such as "FREQ=MONTHLY;COUNT=12", for reminders that come round again. */
  rrule?: string;
}

export type Cadence = 'quarter' | 'month' | 'year';
export interface PeriodicEntry { cadence: Cadence; action: string; detail: string }
export const PERIODIC = periodic.cards as Record<string, PeriodicEntry>;

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Calendar reminders for cards that need something regular from you. Rotating 5% cards: a nudge on the first day of each quarter
 * to read the new categories and activate them, and, where the issuer has published it, the exact last day to activate, for this
 * quarter and the next three. Pick-your-category cards (U.S. Bank Cash+, BofA Customized Cash and others in `periodic.json`): a
 * reminder to re-pick each quarter, month or year. Cards that choose for you (Citi Custom Cash) need none.
 */
export function reminderEvents(held: Card[], feed: RotatingFeed | null, now: Date = new Date(), quarters = 4): ReminderEvent[] {
  const events: ReminderEvent[] = [];
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  for (const card of held.filter((c) => !c.rotating && PERIODIC[c.id])) {
    const entry = PERIODIC[card.id];
    const name = card.name.startsWith(card.issuer) ? card.name : `${card.issuer} ${card.name}`;
    const page = card.issuerUrl ? ` ${card.issuerUrl}` : '';
    const y = now.getFullYear();
    const m = now.getMonth();
    const iso = (yy: number, mm: number) => `${yy}-${String(mm + 1).padStart(2, '0')}-01`;
    if (entry.cadence === 'quarter') {
      let q = localQuarter(now);
      // One extra step, because the current quarter has usually started already.
      for (let i = 0; i <= quarters; i++, q = nextQuarter(q)) {
        const { start } = quarterBounds(q);
        if (start >= today)
          events.push({ uid: `${card.id}-${q}-pick@tapright`, date: start, title: `${entry.action}: ${name} (${quarterLabel(q)})`, detail: `${entry.detail}${page}` });
      }
    } else if (entry.cadence === 'month') {
      // The first of next month, or today when it is the 1st; the repeat rule carries it on for a year.
      const first = iso(y, m) >= today ? iso(y, m) : m === 11 ? iso(y + 1, 0) : iso(y, m + 1);
      events.push({ uid: `${card.id}-monthly@tapright`, date: first, title: `${entry.action} (${name}, monthly)`, detail: `${entry.detail}${page}`, rrule: 'FREQ=MONTHLY;COUNT=12' });
    } else {
      const jan = iso(y, 0) >= today ? iso(y, 0) : iso(y + 1, 0);
      events.push({ uid: `${card.id}-yearly@tapright`, date: jan, title: `${entry.action} (${name}, ${MONTH_NAMES[0]} check)`, detail: `${entry.detail}${page}`, rrule: 'FREQ=YEARLY;COUNT=3' });
    }
  }
  for (const card of held.filter((c) => c.rotating)) {
    const name = card.name.startsWith(card.issuer) ? card.name : `${card.issuer} ${card.name}`;
    const page = issuerPage(card.id) ?? card.issuerUrl ?? '';
    let q = localQuarter(now);
    for (let i = 0; i < quarters; i++, q = nextQuarter(q)) {
      const { start } = quarterBounds(q);
      const offer = offerFor(feed, card.id, q);
      const label = quarterLabel(q);
      if (start >= today)
        events.push({
          uid: `${card.id}-${q}-start@tapright`,
          date: start,
          title: `Activate ${name} 5% categories (${label})`,
          detail: `A new quarter has started. Read the ${label} categories and activate them on the issuer's site before spending.${page ? ` ${page}` : ''} Set by TapRight; the issuer's own page has the exact deadline.`,
        });
      if (offer?.activateBy && offer.activateBy >= today)
        events.push({
          uid: `${card.id}-${q}-deadline@tapright`,
          date: dayBefore(offer.activateBy, 3),
          title: `3 days left to activate ${name} (${label})`,
          detail: `The issuer lists ${offer.activateBy} as the last day to activate ${offer.title}.${offer.source ? ` ${offer.source}` : ''}`,
        });
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

export function buildIcs(events: ReminderEvent[], now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TapRight//Labs reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:TapRight card reminders'];
  for (const e of events)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      `DTEND;VALUE=DATE:${compact(dayAfter(e.date))}`,
      ...(e.rrule ? [`RRULE:${e.rrule}`] : []),
      `SUMMARY:${escapeText(e.title)}`,
      `DESCRIPTION:${escapeText(e.detail)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(e.title)}`,
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT',
    );
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/**
 * Short strings to look for in outgoing requests, from the merchants in a statement: the first two words of each merchant
 * ("whole foods" from "WHOLE FOODS MKT #123"), or a single long word. A request that contains one carried statement text.
 */
export function leakNeedles(descriptions: string[]): string[] {
  const out = new Set<string>();
  for (const d of descriptions) {
    const words = merchantKey(d).split(' ').filter(Boolean);
    const needle = words.length >= 2 ? words.slice(0, 2).join(' ') : words[0] ?? '';
    if (needle.length >= 5) out.add(needle);
    if (out.size >= 2000) break;
  }
  return [...out];
}
