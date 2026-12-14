import type { RotatingOffer, Staleness } from './rotating';

export const CATEGORY_IDS = [
  'dining', 'groceries', 'gas', 'airfare', 'hotels', 'travel', 'transit', 'streaming',
  'entertainment', 'drugstore', 'amazon', 'online', 'wholesale', 'utilities', 'other',
] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export const PROGRAM_IDS = [
  'ur', 'mr', 'ty', 'c1', 'bilt', 'wf', 'usb', 'bofa',
  'delta', 'united', 'aa', 'southwest', 'jetblue', 'aeroplan', 'avios',
  'marriott', 'hilton', 'hyatt', 'ihg', 'wyndham', 'choice', 'breeze', 'frontier', 'emirates', 'lufthansa', 'luxury', 'luxury-titanium', 'luxury-gold', 'cash',
  // India
  'hdfc', 'hdfc-premium', 'axis-miles', 'axis-rp', 'icici', 'sbi', 'amexin', 'rbl', 'hsbc', 'idfc', 'yes', 'indus', 'bonvoy-in', 'miles-in',
  // United Kingdom
  'amexuk', 'clubcard', 'virgin', 'nectar', 'avios-uk', 'jlp', 'hsbcuk', 'mands', 'yonder', 'bonvoy-uk',
] as const;
/** Merchants whose own cards pay a bonus there (an airline, a hotel chain, a store). */
export const BRAND_IDS = [
  'delta', 'united', 'american', 'southwest', 'jetblue', 'aircanada', 'avios',
  'marriott', 'hilton', 'hyatt', 'ihg', 'wyndham', 'choice',
  'wholefoods', 'doordash', 'instacart', 'costcogas', 'costco',
  // India
  'flipkart', 'myntra', 'swiggy', 'zomato', 'tataneu', 'bpcl', 'iocl', 'hpcl', 'irctc',
  // United Kingdom
  'tesco', 'virgin', 'ba', 'asda', 'johnlewis', 'waitrose', 'mands', 'sainsburys',
] as const;
export type BrandId = (typeof BRAND_IDS)[number];

export type Network = 'visa' | 'mastercard' | 'amex' | 'discover' | 'rupay' | 'diners';

export type ProgramId = (typeof PROGRAM_IDS)[number];
/**
 * How points are valued: 'best' at a realistic transfer-partner or award value, 'cash' at cash-out value, or 'both'.
 * 'both' ranks by best value like the default and shows the cash-out value next to it.
 */
export type PointMode = 'best' | 'cash' | 'both';

export interface Program {
  id: ProgramId;
  name: string;
  /** Cents per point at a typical good redemption, such as transfers to partners or award stays (rounded-down published estimates). A person can override it in the app. */
  bestCents: number;
  /** Cents per point when cashed out or used as a statement credit, or for airline and hotel programs a typical low-effort redemption. */
  cashCents: number;
  /** Where the value comes from and how firm it is, shown beside the value. */
  note?: string;
}

export interface Rate {
  /** Points per dollar, or percent cash back for cash programs. */
  rate: number;
  /** Yearly spending cap in dollars for this rate; above it the base rate applies. */
  cap?: number;
}

export interface Rotating {
  rate: number;
  quarterlyCap: number;
  quarter: string;
  categories: CategoryId[];
  /** This quarter's categories as read from the issuer's site, when the crawler has them. */
  offer?: RotatingOffer;
  /** Set when the crawler has nothing for this quarter and you haven't ticked categories yourself. */
  stale?: Staleness;
}

/** One tier of a pick-your-category card: `count` categories chosen from `options` earn `rate`. */
export interface ChoiceTier {
  rate: number;
  count: number;
  options: CategoryId[];
  /** Used until the cardholder picks. */
  defaults: CategoryId[];
  /** Yearly cap in dollars for each chosen category (a quarterly or monthly cap times 4 or 12). */
  cap?: number;
}

/** Cards where you choose the bonus categories (U.S. Bank Cash+), or the card picks your top one (Citi Custom Cash). */
export interface Choice {
  tiers: ChoiceTier[];
  /** The card applies its bonus to your top eligible category automatically. */
  auto?: boolean;
  /** How often the choice can change, for the wallet tile. */
  period: string;
}

/** A public welcome offer, as listed on the date given. Offers change often. */
export interface Bonus {
  /** Points or miles in the card's program, or dollars. Zero for a first-year cash-back match. */
  amount: number;
  unit: 'points' | 'dollars' | 'match';
  /** Minimum spend in dollars, within `months` of opening. */
  spend: number;
  months: number;
  /** Statement or travel credit that comes with the bonus, in dollars. */
  extraDollars?: number;
  /** Annual fee in the first year, where it differs (0 when waived). */
  firstYearFee?: number;
  asOf: string;
  source: string;
}

export interface CardProtections {
  /** Primary rental car CDW waives filing with personal auto insurance; secondary covers deductibles. */
  rentalCdw?: 'primary' | 'secondary';
  /** Max reimbursement in USD per claim when paying your monthly wireless bill with this card. */
  cellPhone?: number;
  /** Adds +1 year to eligible U.S. manufacturer warranties. */
  extendedWarranty?: boolean;
  /** Covers accidental damage or theft shortly after purchase. */
  purchaseProtection?: boolean;
  /** Reimburses meals/lodging after qualifying flight or carrier delays. */
  tripDelay?: boolean;
}

/** Active sign-up bonus (welcome offer) spend tracker for a held card. */
export interface SubTarget {
  cardId: string;
  targetSpend: number;
  spentSoFar: number;
  bonusValueUsd: number;
  /** Optional ISO YYYY-MM-DD deadline to calculate weekly pace. */
  deadline?: string;
  active: boolean;
}

export interface Card {
  id: string;
  name: string;
  issuer: string;
  annualFee: number;
  apr: string;
  program: ProgramId;
  base: number;
  rates: Partial<Record<CategoryId, Rate>>;
  /** Bonus rates at one brand's own merchants (Delta flights, Hilton hotels). The better of this and the category rate applies. */
  brands?: Partial<Record<BrandId, Rate>>;
  rotating?: Rotating;
  choice?: Choice;
  bonus?: Bonus;
  /** Categories now earning a chosen-category rate, filled in when choices are applied. */
  picked?: CategoryId[];
  /** The same, per tier of `choice`. */
  pickedTiers?: CategoryId[][];
  /** Payment network, where it is the same for every cardholder. */
  network?: Network;
  /** Foreign transaction fee percentage (e.g. 0 for no FTF, 2.7 or 3 for typical domestic cards). */
  ftf?: number;
  /** Key travel & purchase protections from issuer Guide to Benefits. */
  protections?: CardProtections;
  /** Categories whose bonus rate applies to online purchases only (online groceries), so it is flagged as conditional. */
  onlineOnly?: CategoryId[];
  color: string;
  light?: boolean;
  /** Lowercase words that identify this card in a bank export's card column. */
  aliases: string[];
  notes?: string;
  /** Bonus details the ranking doesn't use (welcome offers, intro rates, portal multipliers, caps, perks), shown on the card as "Also earns". */
  extras?: string[];
  /** Where the rates were checked and on what date, "barclaycard.co.uk, 2026-12-11". Cards in the US catalog are checked monthly instead (docs/card-check.md). */
  source?: string;
  /** The card's terms have not been compared with the issuer's page yet; screens say so next to its rates. */
  unverified?: boolean;
  /** The issuer's own public page for this card, used for the official link and for the monthly check (docs/card-check.md). */
  issuerUrl?: string;
  custom?: boolean;
}

export interface Catalog {
  /** Month the rates were last reviewed, "2026-11". The monthly check keeps it equal to the month of `lastChecked`. */
  asOf: string;
  /** The day the monthly check last compared the catalog with the issuers' pages, "2026-11-29". Shown on every page that gives rates. */
  lastChecked: string;
  /** Set while the card data has been written but not yet compared with the issuers' pages: screens say so instead of "Rates checked". */
  draft?: boolean;
  programs: Program[];
  cards: Card[];
}

export interface Transaction {
  date: Date | null;
  description: string;
  /** Positive for purchases, negative for refunds. Payments are removed. */
  amount: number;
  bankCategory: string;
  cardLabel: string;
}
