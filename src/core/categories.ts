import { findMerchant } from './merchants';
import { REGION } from './region';
import { IN_RULES } from './regions/in';
import { UK_RULES } from './regions/uk';
import type { BrandRule, RegionRules } from './regions/types';
import type { BrandId, CategoryId, Network } from './types';

const US_LABELS: Record<CategoryId, string> = {
  dining: 'Dining',
  groceries: 'Groceries',
  gas: 'Gas and EV charging',
  airfare: 'Flights',
  hotels: 'Hotels',
  travel: 'Other travel',
  transit: 'Rideshare and transit',
  streaming: 'Streaming',
  entertainment: 'Entertainment',
  drugstore: 'Drugstores',
  amazon: 'Amazon',
  online: 'Online shopping',
  wholesale: 'Warehouse clubs',
  utilities: 'Bills and utilities',
  other: 'Everything else',
};

const US_BRANDS: Record<string, BrandRule> = {
  delta: { name: 'Delta', pattern: /delta air|delta\.com|\bdelta\s+\d{6,}/, category: 'airfare' },
  united: { name: 'United', pattern: /united air|united\.com|\bunited\s+\d{6,}/, category: 'airfare' },
  american: { name: 'American Airlines', pattern: /american air|\baa\.com|aa inflight|admirals club/, category: 'airfare' },
  southwest: { name: 'Southwest', pattern: /southwest air|southwest\.com|southwes\s+\d/, category: 'airfare' },
  jetblue: { name: 'JetBlue', pattern: /jetblue|jet blue/, category: 'airfare' },
  aircanada: { name: 'Air Canada', pattern: /air canada/, category: 'airfare' },
  avios: { name: 'British Airways, Aer Lingus, Iberia', pattern: /british a(ir|w)|aer lingus|iberia/, category: 'airfare' },
  marriott: {
    name: 'Marriott',
    pattern: /marriott|westin|sheraton|ritz.carlton|residence inn|fairfield inn|springhill suites|st\.? regis|le meridien|aloft|renaissance hotel|moxy|element by|four points|autograph collection/,
    category: 'hotels',
  },
  hilton: { name: 'Hilton', pattern: /hilton|hampton inn|doubletree|embassy suites|homewood suites|home2|conrad hotel|waldorf|tru by|canopy by/, category: 'hotels' },
  hyatt: { name: 'Hyatt', pattern: /hyatt|andaz|thompson hotel|alila/, category: 'hotels' },
  ihg: { name: 'IHG', pattern: /\bihg\b|holiday inn|intercontinental|crowne plaza|kimpton|candlewood|staybridge|hotel indigo|avid hotel/, category: 'hotels' },
  wyndham: { name: 'Wyndham', pattern: /wyndham|days inn|super 8|la quinta|ramada|microtel|baymont|howard johnson|travelodge/, category: 'hotels' },
  choice: { name: 'Choice Hotels', pattern: /choice hotel|comfort inn|comfort suites|quality inn|sleep inn|clarion|econo lodge|rodeway|cambria hotel|ascend hotel/, category: 'hotels' },
  wholefoods: { name: 'Whole Foods', pattern: /whole\s*foods|wholefds/, category: 'groceries' },
  doordash: { name: 'DoorDash', pattern: /doordash|caviar/, category: 'dining' },
  instacart: { name: 'Instacart', pattern: /instacart/, category: 'groceries' },
  costcogas: { name: 'Costco gas', pattern: /costco\s*(gas|fuel)/, category: 'gas' },
  costco: { name: 'Costco', pattern: /costco(?!\s*(gas|fuel|\.com))/, category: 'wholesale' },
};

/** US Costco warehouses take Visa only (Costco gas and costco.com take more). */
const US_ACCEPTS: Partial<Record<BrandId, Network[]>> = { costco: ['visa'] };

/** Whether a card can be used at a brand. A card whose network is unknown is given the benefit of the doubt. */
export function takesCard(card: { network?: Network }, brand?: BrandId): boolean {
  const only = brand && BRAND_ACCEPTS[brand];
  return !only || !card.network || only.includes(card.network);
}

/** A plan row's name: the category, or the brand within it ("Flights: Delta"). */
export function groupLabel(category: CategoryId, brand?: BrandId): string {
  return brand ? `${CATEGORY_LABELS[category]}: ${BRANDS[brand].name}` : CATEGORY_LABELS[category];
}

/** When a card has no rate for a category, the parent category's rate applies before the base rate. */
export const PARENT: Partial<Record<CategoryId, CategoryId>> = {
  airfare: 'travel',
  hotels: 'travel',
  transit: 'travel',
  amazon: 'online',
};

const US_MERCHANT_RULES: [RegExp, CategoryId][] = [
  [/uber\W*eats|doordash|grubhub|seamless|postmates/, 'dining'],
  [/amazon|amzn/, 'amazon'],
  [/costco|sam'?s\s*club|bj'?s\s*wholesale/, 'wholesale'],
  [/netflix|prime video|spotify|hulu|disney\s*\+|disneyplus|hbo|max\.com|youtube\s*(premium|tv)|apple\s*music|peacock|paramount|sirius/, 'streaming'],
  [/\buber\b|lyft|\bmta\b|metro|transit|bart\b|clipper|parking|toll|e-?zpass|fastrak/, 'transit'],
  [/airline|airways|delta air|united air|american air|southwest air|jetblue|alaska air|spirit air|frontier/, 'airfare'],
  [/marriott|hilton|hyatt|\bihg\b|holiday inn|westin|sheraton|airbnb|vrbo|hotel|motel|resort/, 'hotels'],
  [/expedia|booking\.com|priceline|hertz|avis|enterprise rent|national car|amtrak|cruise/, 'travel'],
  [/whole\s*foods|wholefds|trader joe|safeway|kroger|publix|aldi|wegmans|h-e-b|\bheb\b|grocery|sprouts|albertsons|food lion|giant eagle|harris teeter|meijer|instacart/, 'groceries'],
  [/shell|chevron|exxon|mobil|valero|arco|sunoco|speedway|wawa|citgo|marathon petro|fuel|supercharg|chargepoint|electrify america|\bbp\b|quiktrip|racetrac|circle k/, 'gas'],
  [/brewery|brewing|taphouse|tap house|tavern|\bpub\b|brass tap|sweets\b/, 'dining'],
  [/\b(food )?(mart|market)\b|sendik|supermarket/, 'groceries'],
  [/restaurant|(?<!school)cafe|coffee|starbucks|dunkin|mcdonald|chipotle|pizza|taco|sushi|burger|bistro|diner|bakery|panera|sweetgreen|chick-fil|wendy|subway|kitchen|grill/, 'dining'],
  [/ticketmaster|\bamc\b|regal|cinema|theat(er|re)|stubhub|live nation|bowling|museum/, 'entertainment'],
  [/cvs|walgreens|rite aid|pharmacy/, 'drugstore'],
  [/comcast|xfinity|verizon|at&t|t-mobile|spectrum|pg&e|con ?ed|electric|utilit|water dept|internet/, 'utilities'],
  [/etsy|ebay|wayfair|target\.com|walmart\.com|best buy\.com|shopify/, 'online'],
];

/** Bank category names (Chase, Amex, Capital One, Discover, Citi) to our categories. */
const US_BANK_RULES: [RegExp, CategoryId][] = [
  [/restaurant|dining|food\s*&\s*drink|fast food|\bbars?\b|caf/, 'dining'],
  [/grocer|supermarket/, 'groceries'],
  [/gas|fuel/, 'gas'],
  [/airline|air travel|airfare/, 'airfare'],
  [/hotel|lodging/, 'hotels'],
  [/rideshare|taxi|parking|transport|transit/, 'transit'],
  [/travel/, 'travel'],
  [/entertain/, 'entertainment'],
  [/pharma|drug/, 'drugstore'],
  [/utilit|bills|phone|internet|cable|telecom|wireless|electric|water\b/, 'utilities'],
  [/warehouse/, 'wholesale'],
  [/car rental|cruise|vacation|rail|bus\b|travel agenc/, 'travel'],
  [/streaming|subscription|music|video/, 'streaming'],
  [/amusement|movie|theat|recreation|sporting event/, 'entertainment'],
];

/** Words that mean the same everywhere, used after a country's own rules. */
const GENERIC_MERCHANT_RULES: [RegExp, CategoryId][] = [
  [/netflix|prime video|spotify|youtube\s*(premium|tv)|apple\s*music|disney\s*\+|disneyplus|hotstar/, 'streaming'],
  [/airline|airways|air lines/, 'airfare'],
  [/airbnb|hotel|motel|resort/, 'hotels'],
  [/restaurant|(?<!school)cafe|coffee|pizza|sushi|burger|bistro|bakery|kitchen|grill/, 'dining'],
  [/supermarket|grocer/, 'groceries'],
  [/pharmacy|chemist/, 'drugstore'],
  [/cinema|theat(er|re)|museum/, 'entertainment'],
  [/electric|broadband|internet|water (dept|board)/, 'utilities'],
];

const RULES: Record<string, RegionRules> = {
  us: { brands: US_BRANDS, accepts: US_ACCEPTS, merchantRules: US_MERCHANT_RULES, bankRules: US_BANK_RULES, labels: {} },
  in: IN_RULES,
  uk: UK_RULES,
};
const ACTIVE = RULES[REGION.id];

export const CATEGORY_LABELS: Record<CategoryId, string> = { ...US_LABELS, ...ACTIVE.labels };

/** Brand names, the purchases they cover, and their category. Checked before the merchant rules. */
export const BRANDS = ACTIVE.brands as Record<BrandId, BrandRule>;

/** Brands that take only some card networks. */
export const BRAND_ACCEPTS: Partial<Record<BrandId, Network[]>> = ACTIVE.accepts;

/** Merchant name patterns, checked in order. Specific merchants come before broad words. */
const MERCHANT_RULES: [RegExp, CategoryId][] = [...ACTIVE.merchantRules, ...(REGION.id === 'us' ? [] : GENERIC_MERCHANT_RULES)];
/** Bank category names to our categories. */
const BANK_RULES: [RegExp, CategoryId][] = [...ACTIVE.bankRules, ...US_BANK_RULES];

const BASE_PAYMENT = /payment|autopay|thank you|pymt|\bpmt\b|balance transfer/i;
export const PAYMENT_PATTERN = ACTIVE.paymentPattern ? new RegExp(`${BASE_PAYMENT.source}|${ACTIVE.paymentPattern.source}`, 'i') : BASE_PAYMENT;

/** Rows that move money but aren't purchases and earn no rewards: transfers, pay, interest and card fees. */
const BASE_NOT_PURCHASE =
  /\btransfer\b|\bxfer\b|rewards? redeemed|(?:cash ?back|rewards?|points?|miles)\s+(?:bonus\s+)?(?:redemption|credit|redeemed)|\bredemption\b|statement credit|daily cash|membership fee|finance charge|purchases? interest|interest charged|zelle|direct dep|payroll|interest charge|interest paid|late fee|annual (membership )?fee|cash advance|atm withdrawal|foreign transaction fee/i;
export const NOT_PURCHASE_PATTERN = ACTIVE.notPurchasePattern ? new RegExp(`${BASE_NOT_PURCHASE.source}|${ACTIVE.notPurchasePattern.source}`, 'i') : BASE_NOT_PURCHASE;

/** Bank or budgeting-app categories that aren't card purchases. */
export const NOT_PURCHASE_CATEGORY = /^(payments?|transfers?|credit card payment|income|paycheck|salary|investments?|interest|savings?\b|fees?\b|fees & adjustments|loan)/i;

/** A short, stable key that groups a merchant's transactions ("STARBUCKS STORE 08812" -> "starbucks store"). */
export function merchantKey(description: string): string {
  return description
    .toLowerCase()
    .replace(/[#*\d]+/g, ' ')
    .replace(/[^a-z&'.+ -]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
}

/**
 * A brand matches its own pattern, or a search that is just its name ("Delta", "united"): a store typed by hand
 * rarely says "Delta Air Lines". Only the whole text counts, so a bank line like "DELTA DENTAL" stays unmatched.
 */
const isBrand = (b: { name: string; pattern: RegExp }, d: string) => b.pattern.test(d) || d.trim() === b.name.split(',')[0].toLowerCase();

/** The brand a purchase belongs to, if any, for cards that pay a bonus at that brand. */
export function brandOf(description: string, category: CategoryId): BrandId | undefined {
  const d = description.toLowerCase();
  for (const [id, b] of Object.entries(BRANDS) as [BrandId, (typeof BRANDS)[BrandId]][]) {
    // A merchant moved to another category no longer counts as the brand.
    if (b.category === category && isBrand(b, d)) return id;
  }
  return undefined;
}

/**
 * A statement line without the processor noise in front of and behind the merchant name:
 * "SQ *BLUE BOTTLE COFFEE", "TST* PIZZERIA 12", "PAYPAL *SPOTIFY", "APLPAY SHELL OIL 5744 SAN JOSE CA", "POS DEBIT WAL-MART #1234".
 * Returns the original text too, so a pattern that wants the prefix ("sq *") still sees it.
 */
export function cleanDescriptor(description: string): string {
  let d = description.toLowerCase().replace(/\s+/g, ' ').trim();
  // Wallet, point-of-sale and payment-processor prefixes.
  d = d.replace(/^(aplpay|apple pay|google pay|gpay|pos debit|pos purchase|pos|debit card purchase|recurring payment|checkcard|visa purchase)\s+/, '');
  d = d.replace(/^(sq|tst|sp|pp|paypal|py|dd|ic|sumup|zettle|bt|gf)\s*\*\s*/, '').replace(/^(paypal|sq|tst)\s+(?=[a-z])/, '');
  // Trailing store numbers, phone numbers, "CITY ST" and card reference numbers.
  d = d
    .replace(/\s+(#|no\.?\s*|store\s*)\d+.*$/, '')
    .replace(/\s+\d{3,}$/, '')
    .replace(/\s+\d{3}[- .]?\d{3}[- .]?\d{4}.*$/, '')
    .replace(/\s+\d{4,}(\s+[a-z .'-]+)?\s+[a-z]{2}$/, '')
    .replace(/\s+[a-z .'-]{3,}\s+[a-z]{2}$/, (m) => (/\b(ca|ny|tx|fl|wa|il|pa|oh|ga|nc|nj|va|ma|az|co|mi|tn|mo|md|wi|mn|or|sc|al|la|ky|ok|ct|ut|ia|nv|ar|ks|ms|nm|ne|id|hi|me|nh|ri|mt|de|sd|nd|ak|dc|vt|wv|wy)$/.test(m) ? '' : m));
  return d.trim();
}

export function categorize(
  description: string,
  bankCategory: string,
  overrides: Record<string, CategoryId> = {},
): CategoryId {
  const key = merchantKey(description);
  // Own keys only: a merchant called "constructor" must not pick up Object.prototype members.
  if (Object.prototype.hasOwnProperty.call(overrides, key) && overrides[key]) return overrides[key];
  const raw = description.toLowerCase();
  // Try the line as written, then without processor prefixes and city/state suffixes.
  for (const d of new Set([raw, cleanDescriptor(description)])) {
    for (const b of Object.values(BRANDS)) if (isBrand(b, d)) return b.category;
    const known = findMerchant(d);
    if (known) return known.category;
    for (const [re, cat] of MERCHANT_RULES) if (re.test(d)) return cat;
  }
  // Toast point-of-sale is restaurants, and nearly every "TST*" line is one.
  if (/^tst\s*\*/.test(raw)) return 'dining';
  const b = bankCategory.toLowerCase();
  for (const [re, cat] of BANK_RULES) if (re.test(b)) return cat;
  return 'other';
}

/** Leaves out every purchase from the merchants removed in the merchant table. */
export function withoutMerchants<T extends { description: string }>(transactions: T[], removed: string[]): T[] {
  if (!removed.length) return transactions;
  const gone = new Set(removed);
  return transactions.filter((t) => !gone.has(merchantKey(t.description)));
}
