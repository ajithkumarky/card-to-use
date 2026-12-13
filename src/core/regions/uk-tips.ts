import type { CategoryId, Network } from '../types';

/** A short UK-only reminder shown under the answer, with where it comes from. */
export interface UkTip {
  id: 'section75' | 'section75-abroad' | 'curve';
  text: string;
  source: string;
}

const WHICH_S75 = 'https://www.which.co.uk/consumer-rights/regulation/section-75-of-the-consumer-credit-act-aZCUb9i8Kwfa';
const MSE_PROTECTION = 'https://www.moneysavingexpert.com/credit-cards/refunds-and-protection/';
const CURVE_TERMS = 'https://www.curve.com/terms';

/** Purchases where a single payment is often over £100 and a seller can fail to deliver. */
const BIG_TICKET: CategoryId[] = ['airfare', 'hotels', 'travel', 'online', 'amazon', 'entertainment', 'other'];

/**
 * Tips for the UK answer. Section 75 is the law (credit cards only, items over £100 up to £30,000, direct from the seller),
 * so the first tip applies whichever credit card ranks first. The Curve tip appears when the top card is on American
 * Express, the network people most often try to route around.
 */
export function ukTips(opts: { category: CategoryId; network?: Network; abroad?: boolean }): UkTip[] {
  const tips: UkTip[] = [];
  if (BIG_TICKET.includes(opts.category))
    tips.push({
      id: 'section75',
      text: 'Pay by credit card for Section 75: if an item over £100 (up to £30,000) never arrives or the seller goes bust, the card company is jointly liable. It does not cover debit cards, and paying through a middleman (some ticket sites, a logged-in PayPal) can break the link.',
      source: MSE_PROTECTION,
    });
  if (opts.abroad)
    tips.push({ id: 'section75-abroad', text: 'Section 75 still applies to card purchases made abroad, and to goods ordered from overseas sellers for delivery to the UK.', source: WHICH_S75 });
  if (opts.network === 'amex')
    tips.push({
      id: 'curve',
      text: 'If a shop won’t take Amex, an app like Curve can pay the shop for you, but Curve’s own terms say you are then not covered by Section 75. Check that Curve currently supports your Amex and what it charges.',
      source: CURVE_TERMS,
    });
  return tips;
}
