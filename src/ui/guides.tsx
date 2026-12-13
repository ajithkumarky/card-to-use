import { CATEGORY_LABELS } from '../core/categories';
import { libraryCards } from '../core/catalog';
import { MERCHANTS } from '../core/merchants';
import type { CategoryId } from '../core/types';
import { CATEGORY_SLUGS, rank, slugify } from '../seo/pages';
import { multiplierText } from './format';
import { Mini } from './views';
import { GUIDE_BASE, REGION } from '../core/region';

const CATEGORIES: CategoryId[] = ['groceries', 'dining', 'gas', 'airfare', 'amazon', 'transit'];
/** Short tile titles; the guide pages keep the full names. */
const SHORT: Partial<Record<CategoryId, string>> = { gas: 'Gas', transit: 'Rideshare' };
const STORES_BY_REGION = {
  us: ['Costco', 'Whole Foods Market', 'Target', 'Uber Eats', 'Starbucks', 'Walmart'],
  uk: ['Tesco', 'Sainsbury’s', 'Amazon', 'Uber', 'Costa Coffee', 'easyJet'],
  in: ['Swiggy', 'Zomato', 'Amazon', 'Flipkart', 'BigBasket', 'IndiGo'],
};
const STORES = STORES_BY_REGION[REGION.id];

/** One guide tile: where, and the top card there from the same ranking the guide page uses. */
function tile(href: string, title: string, cat: CategoryId, store?: (typeof MERCHANTS)[number]) {
  const top = rank(cat, store)[0];
  return (
    <a className="guide-tile" href={href} key={href}>
      <b>{title}</b>
      {top && (
        <span>
          <Mini card={top.card} />
          <span>
            {top.card.name}
            <em>{(Math.round(top.cents * 10) / 10).toString()}% back</em>
            {multiplierText(top.card, top.rate) && <small>{multiplierText(top.card, top.rate)}</small>}
          </span>
        </span>
      )}
    </a>
  );
}

/**
 * "Best card for…": the guide pages as tiles with each one's top pick, so they're seen in the app, not only in the
 * footer. Same ranking as /best/ (about 100 cards, points at their best value).
 */
export function GuideTiles() {
  if (!REGION.guides) return null;
  const stores = STORES.map((n) => MERCHANTS.find((m) => m.name === n)).filter((m): m is (typeof MERCHANTS)[number] => !!m);
  return (
    <section className="guides" aria-labelledby="guides-h">
      <h2 id="guides-h">Best cards across every issuer</h2>
      <p className="note">
        Top market picks for popular stores and categories. The top card out of all {libraryCards.length} for each kind of purchase, whether you hold it or not. {REGION.id === 'us' ? 'These are everyday rates: they leave out rotating 5% quarterly categories, so a lookup above can show a different card when a quarterly bonus applies. ' : 'These are everyday rates and ignore welcome offers. '}Tap one for the full ranking with caps and fees.
      </p>
      <div className="guide-tiles">
        {CATEGORIES.map((c) => tile(`${GUIDE_BASE}/best/${CATEGORY_SLUGS[c]}`, SHORT[c] ?? CATEGORY_LABELS[c], c))}
        {stores.map((m) => tile(`${GUIDE_BASE}/best/${slugify(m.name)}`, m.name.replace(' Market', ''), m.category, m))}
      </div>
      <p className="row-links">
        <a className="btn ghost" href={`${GUIDE_BASE}/best/`}>All categories and stores</a>
        {REGION.id === 'us' && <a href="/rotating-categories">This quarter’s 5% categories</a>}
        <a href={`${GUIDE_BASE}/cards/`}>All cards: rates and fees</a>
      </p>
    </section>
  );
}
