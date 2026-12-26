/**
 * Static landing pages for search engines, built from the card catalog: one per spending category
 * (/best/groceries), one per popular merchant (/best/costco), one per card (/cards/chase-sapphire-preferred),
 * hubs at /best/ and /cards/, and this quarter's rotating 5% categories (/rotating-categories).
 *
 * The vite plugin in vite.config.ts writes every page except the rotating one into dist/ at build time,
 * plus sitemap.xml. The Worker renders /rotating-categories on each request from the crawled feed in KV,
 * so that page is current the day an issuer announces. Pages are plain HTML and CSS with no scripts,
 * and use the CSP-safe stylesheet at /seo/pages.css.
 */
import { esc } from '../core/html';
import { catalog, checkedOn, libraryCards, programs } from '../core/catalog';
import { BRANDS, CATEGORY_LABELS, brandOf } from '../core/categories';
import { isBusinessCard } from '../core/advisor';
import { applyChoices } from '../core/choices';
import { MERCHANTS, type Merchant } from '../core/merchants';
import { officialSite } from '../core/issuers';
import { POINT_HELP } from '../ui/format';
import { REGION, regionKey } from '../core/region';
import { ukTips } from '../core/regions/uk-tips';
import { inTips } from '../core/regions/in-tips';
import { LOYALTY_SOURCE } from '../core/regions/uk-loyalty';
import { rankForPurchase, type PurchasePick } from '../core/recommend';
import { SOURCES, issuerPage, offerFor, quarterLabel, quarterOf, type RotatingFeed, type RotatingOffer } from '../core/rotating';
import { CATEGORY_IDS, type Card, type CategoryId, type Network } from '../core/types';

export const SITE = 'https://cards.kidiyoor.com';
const TOP = 10;

// ---- Small helpers ----

export const slugify = (s: string) =>
  s.toLowerCase().replace(/\.com\b/g, ' com').replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Country-specific wording. The US pages stay at the site root; the other countries live under /uk/ and /in/. */
const NON_US = REGION.id !== 'us';
export const PFX = NON_US ? `/${REGION.id}` : '';
const SYM = REGION.symbol;
const DEMONYM = { us: 'US', in: 'Indian', uk: 'UK' }[REGION.id];
const UNIT_WORD = { us: 'dollar', in: 'rupee', uk: 'pound' }[REGION.id];
/** The flat-rate card the fee sections compare against, in percent back. */
const FLAT = { us: 2, in: 1.5, uk: 1 }[REGION.id];
const money = (n: number) => `${SYM}${n.toLocaleString(REGION.locale)}`;
/** A point's value: "1¢" in the US, "1p" in the UK, "₹0.5" in India. */
const pv = (n: number) => (REGION.id === 'in' ? `₹${n}` : `${n}${REGION.valueSymbol}`);
/** A rate for one category: "5x" for points, "5%" for cash; India's points are per ₹100. */
const unitOf = (rate: number, isCash: boolean) => (isCash ? `${rate}%` : REGION.id === 'in' ? `${rate} pts per ₹100` : `${rate}x`);
const POINTS_NOTE = {
  us: 'about 1¢ a point on most programs, less on Amex, Bilt and hotel points',
  uk: 'about 1p a point on most programs, less on Amex Membership Rewards and Nectar',
  in: 'about ₹0.25 to ₹0.50 a point on most bank programs',
}[REGION.id];
const POINTS_BEST_NOTE = {
  us: 'about 1.25–1.8¢ per point on the big bank programs',
  uk: 'up to about 1.2p per Avios or Virgin point on flights',
  in: 'up to about ₹1 per point on the premium cards’ travel portals',
}[REGION.id];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-11" → "November 2026". */
const monthYear = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
};
const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${d}, ${y}`;
};
const AS_OF = monthYear(catalog.asOf);
/** Same date the app shows (src/core/catalog.ts), so the site and the pages never disagree. */
const CHECKED = checkedOn;

export const CATEGORY_SLUGS: Record<CategoryId, string> = {
  dining: 'dining',
  groceries: 'groceries',
  gas: 'gas',
  airfare: 'flights',
  hotels: 'hotels',
  travel: 'travel',
  transit: 'rideshare-and-transit',
  streaming: 'streaming',
  entertainment: 'entertainment',
  drugstore: 'drugstores',
  amazon: 'amazon',
  online: 'online-shopping',
  wholesale: 'warehouse-clubs',
  utilities: 'bills-and-utilities',
  other: 'everyday-spending',
};

/** How each category reads in a sentence: "the best credit card for groceries". */
const CATEGORY_PHRASE: Record<CategoryId, string> = {
  dining: 'dining and restaurants',
  groceries: 'groceries',
  gas: 'gas and EV charging',
  airfare: 'flights',
  hotels: 'hotels',
  travel: 'travel',
  transit: 'Uber, Lyft and transit',
  streaming: 'streaming services',
  entertainment: 'entertainment',
  drugstore: 'drugstores',
  amazon: 'Amazon',
  online: 'online shopping',
  wholesale: 'warehouse clubs',
  utilities: 'bills and utilities',
  other: 'everyday spending',
};

if (REGION.id === 'in') Object.assign(CATEGORY_PHRASE, { gas: 'fuel', transit: 'cabs and transit', drugstore: 'pharmacies', wholesale: 'wholesale and cash and carry', utilities: 'bills and recharges' });
if (REGION.id === 'uk') Object.assign(CATEGORY_PHRASE, { gas: 'petrol and EV charging', transit: 'Uber and transit', drugstore: 'chemists', wholesale: 'cash and carry', utilities: 'bills and utilities' });

/** Merchants with their own page, by the name in MERCHANTS. Picked for how often people search for them. */
const MERCHANT_PAGES_BY_REGION: Record<string, string[]> = {
  in: ['Swiggy', 'Zomato', 'Amazon', 'Flipkart', 'BigBasket', 'Blinkit', 'Myntra', 'IndiGo', 'MakeMyTrip', 'Uber', 'Ola', 'BookMyShow', 'Indian Oil', 'Reliance Digital', 'Apollo Pharmacy', 'Netflix', 'Airtel', 'Zepto', 'Nykaa', 'Croma', 'DMart', 'Cleartrip', 'IRCTC', 'Swiggy Instamart', 'Amazon Pay', 'Ajio', 'Meesho', 'Tata CLiQ', 'Lenskart', 'Bharat Petroleum', 'Hindustan Petroleum', 'Shell', 'Air India', 'Akasa Air', 'Taj Hotels', 'OYO', 'Goibibo', 'EaseMyTrip', 'Rapido', 'Hotstar', 'Spotify', 'Tata 1mg', 'PharmEasy', 'JioMart', 'Reliance Smart', 'Domino\'s', 'McDonald\'s', 'Starbucks', 'Cafe Coffee Day', 'Decathlon', 'Jio', 'Tata Power', 'HDFC SmartBuy'],
  uk: ['Tesco', "Sainsbury's", 'Asda', 'Morrisons', 'Waitrose', 'Aldi', 'Lidl', 'Amazon', 'Uber', 'Deliveroo', 'Costa Coffee', 'Greggs', 'Pret A Manger', 'Netflix', 'Trainline', 'easyJet', 'British Airways', 'Ryanair', 'Jet2', 'Virgin Atlantic', 'Premier Inn', 'Boots', 'Superdrug', 'TfL', 'Shell', 'BP', 'John Lewis', "Marks & Spencer", 'Primark', 'Just Eat', 'Co-op Food', 'Iceland', 'Ocado', 'Wetherspoon', 'Argos', 'Currys', 'B&Q', 'Spotify', 'Ticketmaster'],
};
const MERCHANT_PAGES_US = [
  'Costco', 'Costco.com', 'Costco gas', "Sam's Club", 'Walmart', 'Walmart.com', 'Target', 'Target.com', 'Amazon', 'Whole Foods Market', "Trader Joe's", 'Kroger', 'Safeway',
  'Publix', 'H-E-B', 'Aldi', 'Instacart', 'Shell', 'Chevron', 'Exxon', 'Tesla Supercharger', 'Uber', 'Lyft', 'Uber Eats', 'DoorDash',
  'Starbucks', "McDonald's", 'Chipotle', 'Netflix', 'Spotify', 'Disney+', 'CVS', 'Walgreens', 'Airbnb', 'Expedia', 'Home Depot',
  'Best Buy', 'Apple Store', 'Verizon', 'Comcast Xfinity', 'Ticketmaster',
];
const MERCHANT_PAGES = NON_US ? MERCHANT_PAGES_BY_REGION[REGION.id] : MERCHANT_PAGES_US;

// ---- Ranking ----

/**
 * Cards set up as they would be at their best for this category: choice cards with it picked. Rotating 5%
 * categories are left out, because these pages are built once and the quarter changes; each page links to
 * /rotating-categories instead, which the Worker renders live.
 */
function cardsFor(cat: CategoryId): Card[] {
  return libraryCards.map((card) => {
    if (!card.choice) return card;
    return applyChoices(card, card.choice.tiers.map((t) => (t.options.includes(cat) ? [cat] : [])));
  });
}

export interface Ranked extends PurchasePick {
  cashCents: number;
  /** Position when points are valued as cash instead of at their best value (0 is first). The array itself is in best-value order. */
  cashRank: number;
  why: string;
}

/** Every card that takes this purchase, best value first. Each row also carries its cash-out value and where it ranks at that value. */
export function rank(cat: CategoryId, merchant?: Merchant): Ranked[] {
  const brand = merchant ? brandOf(merchant.name.toLowerCase(), cat) : undefined;
  const cards = cardsFor(cat);
  const accepts = merchant?.accepts as Network[] | undefined;
  const best = rankForPurchase(cards, cat, brand, programs, 'best', accepts).filter((p) => p.accepted !== false);
  const cash = rankForPurchase(cards, cat, brand, programs, 'cash', accepts).filter((p) => p.accepted !== false);
  const cashAt = new Map(cash.map((p, i) => [p.card.id, { cents: p.cents, rank: i }]));
  return best.map((p) => ({ ...p, cashCents: cashAt.get(p.card.id)?.cents ?? p.cents, cashRank: cashAt.get(p.card.id)?.rank ?? best.length, why: whyText(p, cat) }));
}

/** The same rows in cash-out order, with `cents` set to the cash-out value, so the best-value helpers work on them unchanged. */
const asCash = (rows: Ranked[]): Ranked[] => [...rows].sort((a, b) => a.cashRank - b.cashRank).map((p) => ({ ...p, cents: p.cashCents }));

const rankCache = new Map<CategoryId, Ranked[]>();
const rankCategory = (cat: CategoryId) => {
  let r = rankCache.get(cat);
  if (!r) rankCache.set(cat, (r = rank(cat)));
  return r;
};

/** A flat-rate card earns the same everywhere; others fall back to a base rate outside their bonus categories. */
const isFlat = (c: Card) => !Object.keys(c.rates).length && !c.brands && !c.choice && !c.rotating;

const ROTATING_NOTE_COSTCO_US = `<p class="note"><b>Rotating 5% note:</b> Chase Freedom Flex (Mastercard) and Discover it (Discover) can earn 5% during warehouse quarters, but <b>online at Costco.com only</b>, since US Costco warehouses take Visa exclusively. See <a href="/rotating-categories">this quarter’s 5% categories</a>.</p>`;

const ROTATING_NOTE_US = `<p class="note">Chase Freedom Flex and Discover it can earn 5% here in quarters when this is one of their rotating categories. See <a href="/rotating-categories">this quarter’s 5% categories</a>.</p>`;

const ROTATING_NOTE_COSTCO = NON_US ? '' : ROTATING_NOTE_COSTCO_US;
const ROTATING_NOTE = NON_US ? '' : ROTATING_NOTE_US;

function rateText(p: PurchasePick): string {
  if (p.card.program === 'cash') return `${p.rate}% back`;
  const word = MILES.has(p.card.program) ? 'mile' : 'point';
  if (REGION.id === 'in') return `${p.rate} ${word}s per ₹100`;
  return `${p.rate}x ${p.rate === 1 ? word : `${word}s`}`;
}

function whyText(p: PurchasePick, cat: CategoryId): string {
  const parts: string[] = [];
  if (isBusinessCard(p.card)) parts.push('Business card');
  if (p.source === 'brand') parts.push('Brand bonus at this merchant');
  else if (p.source === 'base') parts.push(isFlat(p.card) ? 'Flat rate on everything' : 'Base rate');
  else if (p.card.choice && p.card.picked?.includes(cat))
    parts.push(p.card.choice.auto ? `When ${CATEGORY_PHRASE[cat]} is your top category` : `If you choose ${CATEGORY_PHRASE[cat]} as your category`);
  else if (p.via && p.via !== cat) parts.push(`${CATEGORY_PHRASE[p.via]} rate`);
  if (p.cap) parts.push(`up to ${money(p.cap)} a year`);
  return parts.join(', ');
}

// ---- Layout ----

interface Page {
  path: string;
  title: string;
  description: string;
  body: string;
  jsonLd?: object[];
  crumbs?: [string, string][];
  /** Adds the find-as-you-type box script (public/seo/filter.js) for a hub page. */
  filter?: boolean;
  /** Adds the point-value choice script (public/seo/points.js) for a page with a points toggle. */
  points?: boolean;
  /** Adds the "your best card" script (public/seo/mine.js), which reads the saved cards in the browser. Needs a rank-data block in the body. */
  mine?: boolean;
}

/** A search box that narrows a hub's links as you type; the script lives in public/seo/filter.js (no inline scripts under the CSP). */
const findBox = (label: string, placeholder: string) =>
  `<form class="find" role="search" action="#" data-filter><label for="hub-find">${esc(label)}</label><input id="hub-find" type="search" autocomplete="off" placeholder="${esc(placeholder)}"><p class="no-match" hidden>No guide matches that yet. <a href="/#use">Look up any store</a> to see which of your cards wins there.</p></form>`;

/** Puts the country's folder on the guide links and the app's country on the home links, for the pages of a country other than the US. */
function localize(html: string): string {
  if (!NON_US) return html;
  return html
    .replace(/href="\/(best|cards|compare)(?=[\/"])/g, `href="${PFX}/$1`)
    .replace(new RegExp(`${SITE}/(best|cards|compare)(?=[/"])`, 'g'), `${SITE}${PFX}/$1`)
    .replace(/href="\/#/g, `href="/?country=${REGION.id}#`)
    .replace(/href="\/"/g, `href="/?country=${REGION.id}"`);
}

export function layout(page: Page): string {
  return localize(layoutHtml(page));
}

function layoutHtml({ path, title, description, body, jsonLd = [], crumbs = [], filter = false, points = false, mine = false }: Page): string {
  const url = `${SITE}${PFX}${path}`;
  const trail = [['TapRight', '/'] as [string, string], ...crumbs];
  const ld = [
    ...jsonLd,
    ...(crumbs.length
      ? [{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: trail.map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${href}` })),
        }]
      : []),
  ];
  return `<!DOCTYPE html>
<html lang="${REGION.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#0f172a">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/tokens.css">${path !== '/rotating-categories' ? '\n<script src="/theme.js"></script>' : ''}
<link rel="stylesheet" href="/seo/nav.css">
<link rel="stylesheet" href="/seo/pages.css">${filter ? '\n<script src="/seo/filter.js" defer></script>' : ''}${points ? '\n<script src="/seo/points.js"></script>' : ''}${mine ? '\n<script src="/seo/mine.js" defer></script>' : ''}
<meta property="og:type" content="article">
<meta property="og:site_name" content="TapRight">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
${ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body${NON_US ? ` data-held-key="${regionKey('card-to-use:v1')}" data-sym="${SYM}"` : ''}>
<nav class="topnav" aria-label="Pages"><div class="wrap"><a class="brand" href="/#home"><img src="/logo-on-dark.svg" alt="" width="24" height="24">TapRight</a>
<div class="navtabs"><a href="/#home">Home</a><a href="/#cards">My cards</a><a href="/#plan">Statement</a><a href="/best/" aria-current="page">Guides</a></div>${points || path !== '/rotating-categories' ? `<div class="hdr-tools">${points ? HEADER_MODE : ''}${path !== '/rotating-categories' ? HEADER_THEME : ''}</div>` : ''}</div></nav>
<main class="wrap">
${crumbs.length > 1 ? `<p class="crumbs">${trail.slice(0, -1).map(([n, h]) => `<a href="${h}">${esc(n)}</a>`).join(' › ')}</p>` : ''}
${/^\/(best|cards|compare)(\/|$)/.test(path) ? body.replace('</h1>', `</h1>\n<p class="note checked">Rates checked ${CHECKED}</p>`) : body}
</main>
<footer class="foot"><div class="wrap">
<p><b>Not financial advice.</b> Rates, caps, fees and point values are approximate, were last checked in ${CHECKED}, and can change at any time. Check the issuer’s current terms before you decide.</p>
<p>Card names belong to their issuers. TapRight is not affiliated with or endorsed by any of them and earns nothing from them.</p>
<p>© 2026 TapRight. All rights reserved.</p>
<p class="foot-links"><a href="/#plan">Check my own cards</a> <a href="/legal/privacy">Privacy policy</a> <a href="/legal/terms">Terms of use</a></p>
</div></footer>
</body>
</html>
`;
}

const cta = (text = 'See which of your own cards wins', store?: string) =>
  `<div class="cta"><p>Everyone’s wallet is different. Tick the cards you hold, or add a transaction export, and TapRight shows which one to use for each purchase. Your file never leaves your browser.</p><a class="btn" href="${store ? `/#home?q=${encodeURIComponent(store)}` : '/'}">${esc(text)}</a></div>`;

/**
 * The point-value choice: best value (the default), cash-out value or both. Hidden until public/seo/points.js runs,
 * since without the script there is nothing to switch.
 */
/** The Points | Cash choice, in the top header of pages that re-rank (public/seo/points.js shows it and keeps it in sync). */
const HEADER_MODE = `<div class="hdr-mode" data-pts-toggle hidden><div class="seg" role="group" aria-label="Value points as"><button type="button" data-pts="best" aria-pressed="false">Points</button><button type="button" data-pts="cash" aria-pressed="true">Cash</button></div><button type="button" class="help" aria-expanded="false" aria-label="What’s the difference?" title="${esc(POINT_HELP)}">?</button><p class="tip hdr-tip" hidden>${esc(POINT_HELP)}</p></div>`;
const HEADER_THEME = `<button type="button" class="theme-btn" data-theme-toggle data-state="light" aria-label="Switch to dark mode" title="Switch to dark mode" hidden><svg class="ic-sun" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg><svg class="ic-moon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg></button>`;

/** Whether two rankings list different cards in a different order. */
const differs = (a: Ranked[], b: Ranked[]) => a.map((p) => p.card.id).join() !== b.map((p) => p.card.id).join();

/**
 * The ranking table. Rows are in best-value order, which is what the page shows and what search engines read. Each row carries its
 * position at cash-out value, so public/seo/points.js can re-rank it without a new request. Cards that make the top 10 only at
 * cash-out value are included but hidden until then.
 */
function table(all: Ranked[], bizDefault = false): string {
  const pts = (p: Ranked) => p.card.program !== 'cash';
  const fee = (c: Card) => (c.annualFee ? `${money(c.annualFee)} annual fee` : 'No annual fee');
  // A few more than the ten shown, so the filters (business cards, annual fee, my cards) still have a full list to draw from.
  const rows = all.filter((p, i) => i < TOP + 8 || p.cashRank < TOP + 8);
  const filters = `<div class="fchips" data-filters${bizDefault ? ' data-biz-default="1"' : ''} role="group" aria-label="Filter the list" hidden><button type="button" data-f="biz" aria-pressed="false"><span class="long">Hide business cards</span><span class="short">Hide business</span></button><button type="button" data-f="nofee" aria-pressed="false"><span class="long">No annual fee</span><span class="short">No fee</span></button><button type="button" data-f="mine" aria-pressed="false" hidden>My cards</button></div>`;
  return `<p class="scope-label" data-scope>All cards (overall)</p><div class="tbar">${filters}</div><div class="scroll"><table data-top="${TOP}">
<thead><tr><th>Card</th><th>Earns</th><th>Per ${SYM}100</th></tr></thead>
<tbody>
${[...rows]
  .sort((a, b) => a.cashRank - b.cashRank)
  .map(
    (p, j) => `<tr data-best="${all.indexOf(p)}" data-cash="${p.cashRank}" data-id="${esc(p.card.id)}" data-biz="${isBusinessCard(p.card) ? 1 : 0}" data-fee="${p.card.annualFee ? 1 : 0}"${j < TOP ? '' : ' hidden'}><td><span class="n">${j + 1}.</span> <a href="/cards/${p.card.id}">${esc(cardName(p.card))}</a><span class="tag yours" hidden>Yours</span>${isBusinessCard(p.card) ? '<span class="tag">Business</span>' : ''}<small>${[fee(p.card), p.why].filter(Boolean).map(esc).join(' · ')}</small></td><td>${rateText(p)}</td><td data-vb="${SYM}${p.cents.toFixed(2)}" data-vc="${SYM}${p.cashCents.toFixed(2)}"><span class="v">${SYM}${p.cashCents.toFixed(2)}</span>${pts(p) && Math.abs(p.cashCents - p.cents) > 0.005 ? `<small class="c" hidden>${SYM}${p.cashCents.toFixed(2)} as cash</small>` : ''}</td></tr>`,
  )
  .join('\n')}
</tbody></table></div>
<p class="note nomatch" hidden>No cards match these filters.</p>
<p class="note" data-pm="best both" hidden>“Per ${SYM}100” counts points at a typical transfer-partner value (${POINTS_BEST_NOTE}); the smaller figure is what they’re worth as cash. Welcome offers and credits aren’t included.</p>
<p class="note" data-pm="cash">“Per ${SYM}100” counts points at what they’re worth as cash (a statement credit or cash out: ${POINTS_NOTE}). Welcome offers and credits aren’t included.</p>`;
}

/** Programs that call their currency miles. */
const MILES = new Set(['axis-miles', 'avios-uk', 'virgin', 'c1', 'delta', 'united', 'aa', 'southwest', 'jetblue', 'aeroplan', 'frontier', 'emirates', 'lufthansa']);

const cardName = (c: Card) => (c.name.toLowerCase().startsWith(c.issuer.toLowerCase().split(' ')[0].toLowerCase()) ? c.name : `${c.issuer} ${c.name}`);

function itemList(name: string, rows: Ranked[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    itemListElement: rows.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: cardName(p.card), url: `${SITE}/cards/${p.card.id}` })),
  };
}

/** Best no-fee pick and best overall, for the summary sentence. */
function summary(rows: Ranked[], what: string, attrs = ''): string {
  const top = rows[0];
  const free = rows.find((p) => !p.card.annualFee);
  let s = `<p class="lede"${attrs}>The top earner for ${esc(what)} is the <b>${esc(cardName(top.card))}</b>${isBusinessCard(top.card) ? ' (a business card)' : ''}, at ${rateText(top)} (about ${SYM}${top.cents.toFixed(2)} per ${SYM}100 spent${top.card.annualFee ? `, with a ${money(top.card.annualFee)} annual fee` : ', with no annual fee'}).`;
  if (free && free !== top) s += ` The best card with no annual fee is the <b>${esc(cardName(free.card))}</b>, at ${rateText(free)}.`;
  const cash = rows.find((p) => p.card.program === 'cash');
  if (cash && cash !== top && cash !== free) s += ` For simple cash back, the <b>${esc(cardName(cash.card))}</b> pays ${rateText(cash)}${cash.card.annualFee ? ` (${money(cash.card.annualFee)} fee)` : ' with no annual fee'}.`;
  return `${s}</p>`;
}

/** The summary at best value (shown by default and with "both") and again at cash-out value, which public/seo/points.js swaps in. */
function summaries(rows: Ranked[], what: string): string {
  const cash = asCash(rows);
  if (!differs(rows.slice(0, TOP), cash.slice(0, TOP)) && !rows.some((p) => p.card.program !== 'cash' && Math.abs(p.cashCents - p.cents) > 0.005)) return summary(rows, what);
  return `${summary(cash, what, ' data-pm="cash"').replace(`per ${SYM}100 spent`, `per ${SYM}100 spent when points are cashed out`)}\n${summary(rows, what, ' data-pm="best both" hidden')}`;
}

// ---- Guide layout: channel tabs, "your best card", quick picks ----

/** Pages that share a merchant but differ by how you pay (in store, online, at the pump), shown as tabs. */
const CHANNELS: { group: string; tabs: [string, string][] }[] = [
  { group: 'Costco', tabs: [['Costco', 'Warehouse (Visa)'], ['Costco.com', 'Costco.com'], ['Costco gas', 'Costco gas']] },
  { group: 'Walmart', tabs: [['Walmart', 'In store'], ['Walmart.com', 'Walmart.com']] },
  { group: 'Target', tabs: [['Target', 'In store'], ['Target.com', 'Target.com']] },
];

/** Links between the channels of one merchant. Plain links to real pages, so each one stays indexable. */
function channelTabs(m: Merchant): string {
  const g = CHANNELS.find((c) => c.tabs.some(([n]) => n === m.name));
  if (!g) return '';
  const link = ([n, label]: [string, string]) => `<a href="/best/${slugify(n)}"${n === m.name ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  return `<nav class="tabs" aria-label="Where you shop at ${esc(g.group)}">${g.tabs.map(link).join('')}</nav>`;
}

/** One line for phones: the first sentence of the note, plus which network the store takes when it takes only one. */
function shortNote(m: Merchant): string {
  const first = (m.note ?? '').split(/(?<=\.)\s/)[0].replace(/\.$/, '');
  const only = m.accepts?.length === 1 ? ` ${m.accepts[0] === 'visa' ? 'Visa' : m.accepts[0]} only.` : '';
  return `${first}.${only}`;
}

/** The three quick picks for one valuation: best overall, best with no annual fee, best simple cash back. Personal cards only, so a business card doesn't lead. */
function picks(rows: Ranked[], attrs: string): string {
  const personal = rows.filter((p) => !isBusinessCard(p.card));
  const fee = (c: Card) => (c.annualFee ? `${money(c.annualFee)} a year` : 'No annual fee');
  const tile = (label: string, p?: Ranked) =>
    p ? `<a class="pick" href="/cards/${p.card.id}"><span class="k">${label}</span><b>${esc(cardName(p.card))}</b><span class="s">${rateText(p)} · ${fee(p.card)}</span><span class="v">${SYM}${p.cents.toFixed(2)}<small> per ${SYM}100</small></span></a>` : '';
  const tiles = [
    tile('Best overall', personal[0]),
    tile('Best no annual fee', personal.find((p) => !p.card.annualFee)),
    tile('Best cash back', personal.find((p) => p.card.program === 'cash')),
  ].join('');
  return tiles ? `<div class="picks"${attrs}>${tiles}</div>` : '';
}

/** Quick picks at best value and, when the toggle changes the answer, again at cash-out value. */
function quickPicks(all: Ranked[]): string {
  const cash = asCash(all);
  if (!differs(all.slice(0, TOP), cash.slice(0, TOP)) && !all.some((p) => p.card.program !== 'cash' && Math.abs(p.cashCents - p.cents) > 0.005)) return picks(all, '');
  return `${picks(cash, ' data-pm="cash"')}${picks(all, ' data-pm="best both" hidden')}`;
}

/** The ranking as data for public/seo/mine.js, plus the cards this merchant refuses, so it can say why a card of yours is missing. */
function rankData(all: Ranked[], refused: Card[]): string {
  const data = {
    rows: all.map((p) => ({ id: p.card.id, n: cardName(p.card), r: rateText(p), b: +p.cents.toFixed(2), c: +p.cashCents.toFixed(2) })),
    refused: refused.map((c) => ({ id: c.id, n: cardName(c) })),
  };
  return `<script type="application/json" id="rank-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

interface GuideParts {
  title: string;
  kicker: string;
  tabs?: string;
  note?: string;
  all: Ranked[];
  what: string;
  tail: string;
  refused?: Card[];
  /** Merchant guides start with business cards hidden. */
  bizDefault?: boolean;
}

/**
 * The body of a /best/ page: tabs, the "your best card" box (a static prompt that public/seo/mine.js replaces from the saved cards),
 * quick picks, the points toggle and table, then the summary sentences. Everything a search engine needs is in the HTML as sent.
 */
function guide({ title, kicker, tabs = '', note = '', all, what, tail, refused = [], bizDefault = false }: GuideParts): string {
  return `<div class="guide"><div class="main">
<h1>${title}</h1>
${kicker}
${tabs}
${note}
<div class="mine" data-mine><p class="mt">Which of your cards wins here?</p><p class="ms">Tell TapRight which cards you hold and the answer shows up on this page.</p><a class="btn" href="/#cards">Check your cards →</a></div>
${quickPicks(all)}
${table(all, bizDefault)}
<h2>In short</h2>
${summaries(all, what)}
${tail}
</div>
<aside class="rail" data-rail hidden aria-label="Your cards"></aside></div>
${rankData(all, refused)}`;
}

// ---- Pages ----

function categoryPage(cat: CategoryId): Page {
  const what = CATEGORY_PHRASE[cat];
  const all = rank(cat);
  const rows = all.slice(0, TOP);
  const title = `Best credit card for ${what} (${AS_OF})`;
  const merchants = MERCHANT_PAGES.map((n) => MERCHANTS.find((m) => m.name === n)).filter((m): m is Merchant => !!m && m.category === cat);
  return {
    path: `/best/${CATEGORY_SLUGS[cat]}`,
    title,
    description: `The ${TOP} credit cards that earn the most on ${what}, ranked by value per ${UNIT_WORD}, with caps and annual fees. From ${libraryCards.length} ${DEMONYM} cards, checked ${AS_OF}.`,
    crumbs: [['Best cards', '/best/'], [CATEGORY_LABELS[cat], `/best/${CATEGORY_SLUGS[cat]}`]],
    jsonLd: [itemList(title, rows)],
    points: true,
    mine: true,
    body: guide({
      title: `Best credit card for ${esc(what)}`,
      kicker: '',
      all,
      what,
      tail: `${ROTATING_NOTE}
${merchants.length ? `<h2>Specific stores</h2><p class="links">${merchants.map((m) => `<a href="/best/${slugify(m.name)}">${esc(m.name)}</a>`).join('')}</p>` : ''}
${cta()}`,
    }),
  };
}

function merchantPage(m: Merchant): Page {
  const all = rank(m.category, m);
  const rows = all.slice(0, TOP);
  const title = `Best credit card for ${m.name} (${AS_OF})`;
  const slug = slugify(m.name);
  return {
    path: `/best/${slug}`,
    title,
    description: `Which credit card earns the most at ${m.name}? ${m.accepts?.length === 1 ? `${m.name} takes only ${m.accepts[0] === 'visa' ? 'Visa' : m.accepts[0]} credit cards. ` : ''}The top ${TOP} cards ranked by value per ${UNIT_WORD}, with caps and fees.`,
    crumbs: [['Best cards', '/best/'], [CATEGORY_LABELS[m.category], `/best/${CATEGORY_SLUGS[m.category]}`], [m.name, `/best/${slug}`]],
    jsonLd: [itemList(title, rows)],
    points: true,
    mine: true,
    body: guide({
      title: `Best credit card for ${esc(m.name)}`,
      kicker: `<p class="kicker">Card issuers count ${esc(m.name)} as <a href="/best/${CATEGORY_SLUGS[m.category]}">${esc(CATEGORY_LABELS[m.category].toLowerCase())}</a>.</p>`,
      tabs: channelTabs(m),
      note: (m.note ? `<p class="callout hide-phone">${esc(m.note)}</p><p class="callout-short">${esc(shortNote(m))}</p>` : '') + (m.loyalty ? `<p class="callout">🛍️ <b>Stack it with ${esc(m.loyalty.scheme)}.</b> ${esc(m.loyalty.earn)} (about ${m.loyalty.percent}% back). Scan it at the till and it adds to what the card earns. ${esc(m.loyalty.note ?? '')} <a href="${LOYALTY_SOURCE}" rel="noopener">Source: Which?</a></p>` : ''),
      all,
      what: m.name,
      refused: m.accepts ? libraryCards.filter((c) => !all.some((p) => p.card.id === c.id)) : [],
      bizDefault: true,
      tail: `${REGION.id === 'uk' ? ukTips({ category: m.category }).map((t) => `<p class="note">💷 ${esc(t.text)} <a href="${t.source}" rel="noopener">Source</a></p>`).join('') : ''}${REGION.id === 'in' ? inTips({ category: m.category }).map((t) => `<p class="note">💡 ${esc(t.text)} <a href="${t.source}" rel="noopener">Source</a></p>`).join('') : ''}${m.name === 'Costco' ? ROTATING_NOTE_COSTCO : ROTATING_NOTE}
${cta(`Check your cards for ${m.name}`, m.name)}`,
    }),
  };
}

function cardPage(card: Card): Page {
  const prog = programs[card.program];
  const isCash = card.program === 'cash';
  const unit = (r: number) => unitOf(r, isCash);
  const lines: string[] = [];
  for (const cat of CATEGORY_IDS) {
    const r = card.rates[cat];
    if (r) lines.push(`<li><b>${unit(r.rate)}</b> on <a href="/best/${CATEGORY_SLUGS[cat]}">${esc(CATEGORY_PHRASE[cat])}</a>${r.cap ? `, up to ${money(r.cap)} a year` : ''}</li>`);
  }
  for (const [b, r] of Object.entries(card.brands ?? {})) if (r) lines.push(`<li><b>${unit(r.rate)}</b> at ${esc(BRANDS[b as keyof typeof BRANDS].name)}${r.cap ? `, up to ${money(r.cap)} a year` : ''}</li>`);
  if (card.rotating)
    lines.push(`<li><b>${unit(card.rotating.rate)}</b> on rotating categories that change each quarter, up to ${money(card.rotating.quarterlyCap)} a quarter after activation (<a href="/rotating-categories">this quarter’s categories</a>)</li>`);
  for (const t of card.choice?.tiers ?? [])
    lines.push(`<li><b>${unit(t.rate)}</b> on ${t.count === 1 ? 'one category' : `${t.count} categories`} ${card.choice!.auto ? 'it picks for you (your top one)' : 'you choose'} from ${t.options.map((o) => esc(CATEGORY_PHRASE[o])).join(', ')}${t.cap ? `, up to ${money(t.cap)} a year` : ''}</li>`);
  lines.push(`<li><b>${unit(card.base)}</b> on everything else</li>`);
  const best = CATEGORY_IDS.filter((cat) => rankCategory(cat).slice(0, 3).some((p) => p.card.id === card.id));
  const bestCash = CATEGORY_IDS.filter((cat) => asCash(rankCategory(cat)).slice(0, 3).some((p) => p.card.id === card.id));
  const topLinks = (cats: CategoryId[]) => `<p class="links">${cats.map((c) => `<a href="/best/${CATEGORY_SLUGS[c]}">${esc(CATEGORY_LABELS[c])}</a>`).join('')}</p>`;
  const topSection = (cats: CategoryId[], attrs: string) => (cats.length ? `<div${attrs}><h2>Where it’s a top-3 card</h2>${topLinks(cats)}</div>` : '');
  const topDiffers = best.join() !== bestCash.join() && !isCash;
  const name = cardName(card);
  // Details that are unique to this card, so each page says something the others don't.
  const bestRow = CATEGORY_IDS.map((cat) => ({ cat, p: rankCategory(cat).find((r) => r.card.id === card.id) })).filter((x): x is { cat: CategoryId; p: Ranked } => !!x.p).sort((a, b) => b.p.cashCents - a.p.cashCents)[0];
  const flatCents = FLAT;
  const feeText = (() => {
    if (!card.annualFee) return `The ${esc(name)} has no annual fee, so there is no minimum spend to make it worth keeping.`;
    const gain = bestRow ? bestRow.p.cashCents - flatCents : 0;
    if (isFlat(card) && bestRow && gain > 0) {
      const needFlat = Math.ceil((card.annualFee / (gain / 100)) / 100) * 100;
      return `The ${esc(name)} charges a ${money(card.annualFee)} annual fee. Compared with a flat ${FLAT}% card, you would need to spend about ${money(needFlat)} a year on everyday purchases (${rateText({ card, rate: card.base } as PurchasePick)}, worth about ${bestRow.p.cashCents.toFixed(1)}% back as cash) for the extra rewards alone to cover the fee, before counting any credits or perks.`;
    }
    if (!bestRow || gain <= 0) return `The ${esc(name)} charges a ${money(card.annualFee)} annual fee. At its rewards rates it does not beat a flat ${FLAT}% card on rewards alone, so its value comes from perks and credits rather than everyday earning.`;
    const need = Math.ceil((card.annualFee / (gain / 100)) / 100) * 100;
    return `The ${esc(name)} charges a ${money(card.annualFee)} annual fee. Compared with a flat ${FLAT}% card, you would need to spend about ${money(need)} a year on ${esc(CATEGORY_PHRASE[bestRow.cat])} (its best category, worth about ${bestRow.p.cashCents.toFixed(1)}% back as cash) for the extra rewards alone to cover the fee, before counting any credits or perks.`;
  })();
  const sameIssuer = libraryCards.filter((c) => c.issuer === card.issuer && c.id !== card.id).slice(0, 6);
  const feeSection = `<h2>Is the annual fee worth it?</h2>\n<p>${feeText}</p>`;
  const compares = pairCards().filter(({ pair }) => pair.includes(card.id));
  const compareSection = compares.length ? `<h2>Compare it</h2><p class="links">${compares.map(({ pair, a, b }) => `<a href="${comparePath(pair)}">${esc(cardName(a))} vs ${esc(cardName(b))}</a>`).join('')}</p>` : '';
  const alsoSection = sameIssuer.length ? `<h2>Other ${esc(card.issuer)} cards</h2><p class="links">${sameIssuer.map((c) => `<a href="/cards/${c.id}">${esc(c.name)}</a>`).join('')}</p>` : '';
  return {
    path: `/cards/${card.id}`,
    title: `${name}: annual fee, rewards rates and caps (${AS_OF})`,
    description: `${name} earns ${lines.length > 1 ? 'bonus rewards on ' + Object.keys(card.rates).slice(0, 3).map((c) => CATEGORY_PHRASE[c as CategoryId]).join(', ') : `${unit(card.base)} on everything`}. Annual fee ${card.annualFee ? money(card.annualFee) : 'none'}. See where it beats other cards.`,
    crumbs: [['All cards', '/cards/'], [name, `/cards/${card.id}`]],
    points: true,
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'FinancialProduct', name, provider: { '@type': 'Organization', name: card.issuer }, feesAndCommissionsSpecification: card.annualFee ? `${money(card.annualFee)} annual fee` : 'No annual fee', url: `${SITE}/cards/${card.id}` }],
    body: `<h1>${esc(name)}</h1>
<p class="kicker">${esc(card.issuer)}${card.network ? ` · ${card.network === 'amex' ? 'American Express' : card.network[0].toUpperCase() + card.network.slice(1)}` : ''} · ${esc(prog.name)}</p>
<div class="facts"><div><span>Annual fee</span><b>${card.annualFee ? money(card.annualFee) : 'None'}</b></div><div><span>APR</span><b>${esc(card.apr)}</b></div>${isCash ? '' : `<div><span>Point value (our estimate)</span><b>${pv(prog.cashCents)} to ${pv(prog.bestCents)}</b></div>`}</div>
<h2>What it earns</h2>
<ul class="rates">${lines.join('')}</ul>
${card.notes ? `<p class="callout">${esc(card.notes)}</p>` : ''}
${card.extras?.length ? `<h2>Also earns</h2><ul class="rates">${card.extras.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="note">Details the ranking doesn’t count.</p>` : ''}
${feeSection}
${officialSite(card) ? `<p class="official"><a href="${officialSite(card)}" rel="noopener nofollow" target="_blank">Check current rates, fees and offers on ${esc(card.issuer)}’s site ↗</a><br><small>TapRight isn’t affiliated with ${esc(card.issuer)} and earns nothing from this link.</small></p>` : ''}
${card.bonus ? `<p>Welcome offer seen ${monthYear(card.bonus.asOf)}: ${card.bonus.unit === 'match' ? 'cash back matched at the end of the first year' : card.bonus.unit === 'dollars' ? `${money(card.bonus.amount)}` : `${card.bonus.amount.toLocaleString(REGION.locale)} bonus ${MILES.has(card.program) ? 'miles' : 'points'}`}${card.bonus.spend ? ` after ${money(card.bonus.spend)} in purchases in ${card.bonus.months} months` : ''}. Offers change often; check the issuer.</p>` : ''}
${topDiffers ? `${topSection(bestCash, ' data-pm="cash"')}${topSection(best, ' data-pm="best both" hidden')}${bestCash.length ? '' : '<p class="note" data-pm="cash">Valued as cash, this card isn’t a top-3 pick in any category.</p>'}` : topSection(best, '')}
${compareSection}
${alsoSection}
${cta('See if it fits your spending')}`,
  };
}

function bestHub(merchants: Merchant[]): Page {
  return {
    path: '/best/',
    title: `Best credit card for every category and store (${AS_OF})`,
    description: 'Which credit card to use for groceries, gas, dining, travel, Amazon, Costco and more. Rankings from ${libraryCards.length} ${DEMONYM} cards by value per ${UNIT_WORD}.',
    crumbs: [['Best cards', '/best/']],
    filter: true,
    body: `<h1>Best credit card for every purchase</h1>
<p class="lede"><b>Best cards across every issuer.</b> Compare all ${libraryCards.length} cards to see if you’re leaving rewards on the table. Ranked by what they earn per ${UNIT_WORD}, with caps and annual fees.</p>
${findBox('Find a store or category', (NON_US ? `Like ${REGION.examples[0]}, groceries or ${REGION.examples[2]}` : 'Like Costco, groceries or Delta'))}
<h2>By category</h2><p class="links">${CATEGORY_IDS.map((c) => `<a href="/best/${CATEGORY_SLUGS[c]}">${esc(CATEGORY_LABELS[c])}</a>`).join('')}</p>
<h2>By store</h2><p class="links">${merchants.map((m) => `<a href="/best/${slugify(m.name)}">${esc(m.name)}</a>`).join('')}</p>
${NON_US ? '' : '<h2>Compare cards</h2><p><a href="/compare/">Popular cards head to head, like Sapphire Preferred vs Amex Platinum</a></p>'}
${NON_US ? '' : '<h2>Rotating 5% categories</h2><p><a href="/rotating-categories">This quarter’s 5% categories for Chase Freedom Flex and Discover it</a></p>'}
${cta()}`,
  };
}

function cardsHub(): Page {
  const byIssuer = new Map<string, Card[]>();
  for (const c of libraryCards) byIssuer.set(c.issuer, [...(byIssuer.get(c.issuer) ?? []), c]);
  return {
    path: '/cards/',
    title: `Credit card rewards rates, caps and fees for ${libraryCards.length} cards (${AS_OF})`,
    description: `Rewards rates, spending caps, annual fees and APRs for ${libraryCards.length} ${DEMONYM} credit cards from ${REGION.id === 'us' ? 'Chase, American Express, Citi, Capital One' : REGION.id === 'uk' ? 'Barclaycard, American Express, Tesco Bank, Virgin Money' : 'HDFC Bank, Axis Bank, SBI Card, ICICI Bank'} and more.`,
    crumbs: [['All cards', '/cards/']],
    filter: true,
    body: `<h1>All cards</h1>
<p class="lede">Rewards rates, caps, fees and APRs for ${libraryCards.length} ${DEMONYM} credit cards.</p>
${findBox('Find a card', (NON_US ? `Like ${REGION.cardExample}` : 'Like Sapphire, Gold or Venture'))}
${[...byIssuer].map(([issuer, cards]) => `<h2>${esc(issuer)}</h2><p class="links">${cards.map((c) => `<a href="/cards/${c.id}">${esc(c.name)}</a>`).join('')}</p>`).join('\n')}
${cta()}`,
  };
}


// ---- Head-to-head comparisons ----

/** Popular pairs people search for as "X vs Y", picked from Google Trends. Pairs with an id not in the catalog are skipped. */
export const COMPARE_PAIRS: [string, string][] = [
  ['chase-sapphire-preferred', 'amex-platinum'],
  ['chase-sapphire-preferred', 'capital-one-venture'],
  ['chase-sapphire-reserve', 'amex-platinum'],
  ['capital-one-venture-x', 'chase-sapphire-reserve'],
  ['amex-gold', 'chase-sapphire-preferred'],
  ['citi-double-cash', 'wells-fargo-active-cash'],
  ['chase-freedom-unlimited', 'citi-double-cash'],
  ['costco-anywhere-visa', 'citi-double-cash'],
];
const PAIRS_BY_REGION: Record<string, [string, string][]> = {
  uk: [['amex-preferred-gold', 'barclaycard-avios'], ['barclaycard-rewards', 'lloyds-ultra'], ['amex-cashback-everyday', 'amex-rewards-uk'], ['virgin-reward-plus', 'ba-amex-premium-plus'], ['tesco-clubcard', 'amex-nectar']],
  in: [['hdfc-swiggy', 'hdfc-millennia'], ['axis-ace', 'sbi-cashback'], ['axis-flipkart', 'icici-amazon-pay'], ['hdfc-infinia', 'axis-atlas'], ['hdfc-regalia-gold', 'axis-magnus']],
};
const comparePath = ([a, b]: [string, string]) => `/compare/${a}-vs-${b}`;
const pairCards = () =>
  (NON_US ? PAIRS_BY_REGION[REGION.id] : COMPARE_PAIRS).map((pair) => ({ pair, a: libraryCards.find((c) => c.id === pair[0]), b: libraryCards.find((c) => c.id === pair[1]) })).filter(
    (x): x is { pair: [string, string]; a: Card; b: Card } => !!x.a && !!x.b,
  );

function comparePage(pair: [string, string], a: Card, b: Card): Page {
  const na = cardName(a);
  const nb = cardName(b);
  const rowFor = (card: Card, cat: CategoryId) => rankCategory(cat).find((r) => r.card.id === card.id);
  const fee = (c: Card) => (c.annualFee ? money(c.annualFee) : 'None');
  const cats = CATEGORY_IDS.map((cat) => ({ cat, ra: rowFor(a, cat), rb: rowFor(b, cat) })).filter((x) => x.ra && x.rb);
  const cell = (r?: Ranked) => (r ? `${rateText(r)} <small>${SYM}${r.cashCents.toFixed(2)} per ${SYM}100</small>` : '');
  const winsA = cats.filter((x) => x.ra!.cashCents > x.rb!.cashCents + 0.005).map((x) => x.cat);
  const winsB = cats.filter((x) => x.rb!.cashCents > x.ra!.cashCents + 0.005).map((x) => x.cat);
  const list = (cs: CategoryId[]) => (cs.length ? cs.map((c) => `<a href="/best/${CATEGORY_SLUGS[c]}">${esc(CATEGORY_PHRASE[c])}</a>`).join(', ') : 'no category');
  const feeLine = (c: Card, n: string) => `The ${esc(n)} has ${c.annualFee ? `a ${money(c.annualFee)} annual fee` : 'no annual fee'}`;
  const few = (cs: CategoryId[]) => cs.slice(0, 3).map((c) => `<a href="/best/${CATEGORY_SLUGS[c]}">${esc(CATEGORY_PHRASE[c])}</a>`).join(', ');
  const verdict = (() => {
    const fa = a.annualFee ?? 0;
    const fb = b.annualFee ?? 0;
    const parts: string[] = [];
    if (winsA.length) parts.push(`Pick the <b>${esc(a.name)}</b> if much of your spending is on ${few(winsA)}.`);
    if (winsB.length) parts.push(`Pick the <b>${esc(b.name)}</b> if much of your spending is on ${few(winsB)}.`);
    if (fa !== fb) {
      const [cheap, dear, gap] = fa < fb ? [a, b, fb - fa] : [b, a, fa - fb];
      parts.push(`The ${esc(dear.name)} costs ${money(gap)} a year more in fees, so it only comes out ahead if its extra rewards (or perks you would use) are worth more than that. If you want to keep fees low, the ${esc(cheap.name)} is the safer choice.`);
    } else parts.push('The annual fees are the same, so the choice comes down to where you spend.');
    if (!winsA.length && !winsB.length) parts.length = 1, parts[0] = `Their rewards rates match in every category, so compare the fees and perks.`;
    return parts.join(' ');
  })();
  return {
    path: comparePath(pair),
    title: `${na} vs ${nb}: fees, rewards and which to pick (${AS_OF})`,
    description: `${na} vs ${nb}: annual fee (${fee(a)} vs ${fee(b)}), rewards rate in every category, and where each one wins. Checked ${AS_OF}.`,
    crumbs: [['Compare cards', '/compare/'], [`${a.name} vs ${b.name}`, comparePath(pair)]],
    body: `<h1>${esc(na)} vs ${esc(nb)}</h1>
<p class="lede">${feeLine(a, na)}; ${feeLine(b, nb).replace(/^The /, 'the ')}. The ${esc(a.name)} earns more on ${list(winsA)}. The ${esc(b.name)} earns more on ${list(winsB)}.</p>
<h2>Which should you pick?</h2>
<p>${verdict}</p>
<div class="scroll"><table>
<thead><tr><th></th><th><a href="/cards/${a.id}">${esc(a.name)}</a></th><th><a href="/cards/${b.id}">${esc(b.name)}</a></th></tr></thead>
<tbody>
<tr><td>Annual fee</td><td>${fee(a)}</td><td>${fee(b)}</td></tr>
<tr><td>APR</td><td>${esc(a.apr)}</td><td>${esc(b.apr)}</td></tr>
${cats.map((x) => `<tr><td><a href="/best/${CATEGORY_SLUGS[x.cat]}">${esc(CATEGORY_LABELS[x.cat])}</a></td><td>${cell(x.ra)}</td><td>${cell(x.rb)}</td></tr>`).join('\n')}
</tbody></table></div>
<p class="note">Per ${SYM}100 counts points at what they’re worth as cash (${POINTS_NOTE}); transferring to airline or hotel partners can be worth more. Welcome offers and credits are not included. Rates checked ${CHECKED}.</p>
<p>Read each card in full: <a href="/cards/${a.id}">${esc(na)}</a> and <a href="/cards/${b.id}">${esc(nb)}</a>.</p>
${cta('See which one fits your spending')}`,
  };
}

function compareHub(): Page {
  return {
    path: '/compare/',
    title: `Credit card comparisons: popular cards head to head (${AS_OF})`,
    description: 'Side-by-side comparisons of popular credit cards: annual fees, rewards rates in every category and where each card wins.',
    crumbs: [['Compare cards', '/compare/']],
    body: `<h1>Compare credit cards</h1>
<p class="lede">Popular cards side by side, with annual fees and rewards rates in every spending category.</p>
<p class="links">${pairCards().map(({ pair, a, b }) => `<a href="${comparePath(pair)}">${esc(cardName(a))} vs ${esc(cardName(b))}</a>`).join('')}</p>
${cta()}`,
  };
}

/** /rotating-categories, rendered by the Worker from the live feed so it changes the day issuers announce. */
export function rotatingPage(feed: RotatingFeed, now = new Date()): string {
  const quarter = quarterOf(now);
  const blocks = Object.values(SOURCES).flatMap((s) =>
    s.cards.map((id) => {
      const card = libraryCards.find((c) => c.id === id);
      if (!card) return '';
      const offer: RotatingOffer | undefined = offerFor(feed, id, quarter);
      const next = (feed.offers[id] ?? []).find((o) => o.quarter > quarter);
      const name = cardName(card);
      const one = (o: RotatingOffer, label: string) =>
        `<p><b>${label} (${longDate(o.start)} to ${longDate(o.end)}):</b> ${esc(o.title)}.${o.activateBy ? ` Activate by ${longDate(o.activateBy)}.` : ' Activation required.'} Up to ${money(card.rotating?.quarterlyCap ?? 1500)} in combined purchases earns 5%.</p>`;
      return `<section class="rot"><h2><a href="/cards/${id}">${esc(name)}</a></h2>
${offer ? one(offer, quarterLabel(quarter)) : `<p>${esc(card.issuer)} hasn’t announced ${quarterLabel(quarter)} yet, or we haven’t read it. <a href="${esc(issuerPage(id) ?? s.page)}" rel="nofollow">Check ${esc(card.issuer)}’s page</a>.</p>`}
${next ? one(next, `Next: ${quarterLabel(next.quarter)}`) : ''}
</section>`;
    }),
  );
  return layout({
    path: '/rotating-categories',
    title: `5% rotating categories for ${quarterLabel(quarter)}: Chase Freedom Flex and Discover it`,
    description: `This quarter’s 5% cash back categories for Chase Freedom Flex and Discover it, with dates and activation deadlines, read from the issuers’ own announcements.`,
    crumbs: [['5% categories', '/rotating-categories']],
    body: `<h1>5% rotating categories, ${quarterLabel(quarter)}</h1>
<p class="lede">Chase Freedom Flex and Discover it pay 5% on categories that change every quarter, up to a cap, once you activate. These are read from the issuers’ own pages and checked daily.</p>
${blocks.join('\n')}
<p class="note">Last checked ${longDate(feed.checkedAt.slice(0, 10))}. Only purchases the issuer codes in these categories count, and some exclusions apply.</p>
${cta('See which card to use this quarter')}`,
  });
}

/** Every static page as [path, html]. The rotating page is rendered by the Worker, but still listed in the sitemap. */
export function buildPages(): { files: [string, string][]; urls: string[] } {
  const merchants = MERCHANT_PAGES.map((n) => MERCHANTS.find((m) => m.name === n)).filter((m): m is Merchant => !!m);
  const pages = [
    bestHub(merchants),
    cardsHub(),
    ...CATEGORY_IDS.map(categoryPage),
    ...merchants.filter((m) => !CATEGORY_IDS.some((c) => CATEGORY_SLUGS[c] === slugify(m.name))).map(merchantPage),
    ...libraryCards.map(cardPage),
    compareHub(),
    ...pairCards().map(({ pair, a, b }) => comparePage(pair, a, b)),
  ];
  const at = (path: string) => `${PFX}${path}`;
  const files = pages.map((p): [string, string] => [p.path.endsWith('/') ? at(`${p.path}index.html`) : at(`${p.path}.html`), layout(p)]);
  return { files, urls: [...(NON_US ? [] : ['/']), ...pages.map((p) => at(p.path)), ...(NON_US ? [] : ['/rotating-categories'])] };
}

export function sitemap(urls: string[], lastmod: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
}
