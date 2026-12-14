/**
 * Countries the app can work in. One country is active per page load: it picks the card catalog, the merchant directory,
 * the currency and the date order, and it is chosen before anything else loads, so the rest of the code reads `REGION`
 * as a constant. Changing country saves the choice and reloads the page (`switchRegion`).
 */
export type RegionId = 'us' | 'in' | 'uk';

export interface Region {
  id: RegionId;
  /** Name in the country menu. */
  name: string;
  flag: string;
  currency: 'USD' | 'INR' | 'GBP';
  /** BCP 47 locale for numbers and dates (en-IN groups lakhs: ₹1,23,456). */
  locale: 'en-US' | 'en-IN' | 'en-GB';
  /** Currency symbol, for labels such as "Annual fee (₹)". */
  symbol: string;
  /** "03/04/2026" is 3 April, not 4 March. */
  dayFirst: boolean;
  /**
   * What a card's `rate` is per: 1 means "points per $1" (US, UK), 100 means "points per ₹100" (India, where cards
   * publish "5 points per ₹150", stored as 3.33). A program's point value is in the minor unit (¢, p) for rate unit 1
   * and in whole rupees for rate unit 100, so `rate × value` is always a percentage back.
   */
  rateUnit: 1 | 100;
  /** The number a program's `bestCents`/`cashCents` is divided by to get currency units (¢→$ is 100, ₹→₹ is 1). */
  valueDivisor: 1 | 100;
  /** Unit of a point's value as written on screen: "1.25¢ per point", "₹0.5 per point". */
  valueSymbol: string;
  /** Home's "Where am I?" button: needs store packs built for this country (scripts/build-packs.ts). */
  nearby: boolean;
  /** Static /best/ and /cards/ guide pages and the rotating 5% feed exist for this country. */
  guides: boolean;
  /** False while the country's card data is still being built: it shows in the menu as "coming soon" and can't be chosen. */
  ready: boolean;
  /** Stores to suggest as examples in search boxes and quick-pick pills, first three also shown as sample answers. */
  examples: string[];
  /** A card name to show as the example in the card search box. */
  cardExample: string;
  /** The middle choice of the annual-fee budget buttons, in the currency. */
  feeBudget: number;
  /** Yearly spend above which we show a sanity check warning ("looks high for one household"), in this currency. */
  highSpend: number;
  /** Starting figures for the welcome-bonus tracker: spend needed and what the bonus is worth, in this currency. */
  subDefaults: { spend: number; bonus: number };
}

export const REGIONS: Record<RegionId, Region> = {
  us: { id: 'us', name: 'United States', flag: '🇺🇸', currency: 'USD', locale: 'en-US', symbol: '$', dayFirst: false, rateUnit: 1, valueDivisor: 100, valueSymbol: '¢', nearby: true, guides: true, ready: true, feeBudget: 150, highSpend: 500_000, subDefaults: { spend: 4000, bonus: 500 }, examples: ['Costco', 'Starbucks', 'Delta', 'Whole Foods', 'Uber', 'Amazon'], cardExample: 'Sapphire' },
  in: { id: 'in', name: 'India', flag: '🇮🇳', currency: 'INR', locale: 'en-IN', symbol: '₹', dayFirst: true, rateUnit: 100, valueDivisor: 1, valueSymbol: '₹', nearby: true, guides: true, ready: true, feeBudget: 2500, highSpend: 40_000_000, subDefaults: { spend: 50000, bonus: 2000 }, examples: ['Swiggy', 'Amazon', 'Flipkart', 'BigBasket', 'IndiGo', 'Uber'], cardExample: 'Millennia' },
  uk: { id: 'uk', name: 'United Kingdom', flag: '🇬🇧', currency: 'GBP', locale: 'en-GB', symbol: '£', dayFirst: true, rateUnit: 1, valueDivisor: 100, valueSymbol: 'p', nearby: true, guides: true, ready: true, feeBudget: 100, highSpend: 400_000, subDefaults: { spend: 3000, bonus: 100 }, examples: ['Tesco', 'Sainsbury’s', 'Costa', 'Amazon', 'Uber', 'easyJet'], cardExample: 'Amex Gold' },
};
export const REGION_IDS = Object.keys(REGIONS) as RegionId[];
export const DEFAULT_REGION: RegionId = 'us';

/** The saved country, shared by the app and the static guide pages (public/seo/*.js). Kept out of Forget me: it's a display preference like the theme. */
export const REGION_KEY = 'card-to-use:region';

export const isRegionId = (v: unknown): v is RegionId => typeof v === 'string' && (REGION_IDS as string[]).includes(v);

/**
 * Which country to use: `?country=in` in the address (so a link can open the right one), else the saved choice, else the US.
 * Tests and the build set `globalThis.__TAPRIGHT_REGION__` instead.
 */
export function resolveRegion(): RegionId {
  const forced = (globalThis as { __TAPRIGHT_REGION__?: unknown }).__TAPRIGHT_REGION__;
  if (isRegionId(forced)) return forced;
  try {
    const asked = new URLSearchParams(globalThis.location?.search ?? '').get('country')?.toLowerCase();
    const id = asked === 'gb' ? 'uk' : asked;
    if (isRegionId(id) && REGIONS[id].ready) {
      globalThis.localStorage?.setItem(REGION_KEY, id);
      return id;
    }
    const saved = globalThis.localStorage?.getItem(REGION_KEY);
    if (isRegionId(saved) && REGIONS[saved].ready) return saved;
  } catch {
    // Storage or the address is unavailable (private mode, tests): use the default.
  }
  return DEFAULT_REGION;
}

export const REGION: Region = REGIONS[resolveRegion()];

/** Saves the country and reloads, so every module starts again with the new catalog. */
export function switchRegion(id: RegionId) {
  if (!REGIONS[id].ready || id === REGION.id) return;
  try {
    globalThis.localStorage?.setItem(REGION_KEY, id);
  } catch {
    // Storage blocked: the ?country= address still works.
  }
  const url = new URL(globalThis.location.href);
  url.searchParams.delete('country');
  // Going to an address that differs only by its #fragment is not a page load, so the old country would stay on screen: reload instead.
  if (url.toString() === globalThis.location.href) globalThis.location.reload();
  else globalThis.location.assign(url.toString());
}

/** Per-country browser storage: the US keeps its original keys, so nobody's saved cards move. */
export const regionKey = (base: string, region: Region = REGION) => (region.id === 'us' ? base : `${base}:${region.id}`);

/** Folder of this country's guide pages: the US ones sit at the site root, the others under /in/ and /uk/. */
export const GUIDE_BASE = REGION.id === 'us' ? '' : `/${REGION.id}`;
