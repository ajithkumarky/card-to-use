import type { CategoryId, Network } from '../types';

/** A short India-only reminder shown under the answer, with where it comes from. */
export interface InTip {
  id: 'smartbuy' | 'edge' | 'ishop' | 'fuel-excluded' | 'bills-fee' | 'rupay-upi';
  text: string;
  source: string;
}

const SMARTBUY = 'https://offers.smartbuy.hdfc.bank.in/v2/accelerated-earn-rules';
const PORTALS = 'https://cardadvisor.in/portals';
const EXCLUSIONS = 'https://cardtrail.in/rewards/credit-card-category-exclusions-india/';
const HDFC_FEES = 'https://www.business-standard.com/finance/personal-finance/hdfc-credit-card-users-alert-new-fees-reward-caps-introduced-from-july-1-125062400890_1.html';
const RUPAY_UPI = 'https://rupay.co.in/rupay-credit-card-on-upi';

const TRAVEL: CategoryId[] = ['airfare', 'hotels', 'travel'];

/**
 * Tips for the Indian answer: the bank booking portals that pay extra points (HDFC SmartBuy, Axis Travel EDGE, ICICI iShop),
 * categories most issuers leave out of rewards, and the RuPay-on-UPI caveat. Each depends on what the top card or the category
 * is, so a tip only appears where it applies. Figures change often, so each tip names its source and tells people to check.
 */
export function inTips(opts: { category: CategoryId; issuer?: string; network?: Network }): InTip[] {
  const tips: InTip[] = [];
  const issuer = (opts.issuer ?? '').toLowerCase();
  if (TRAVEL.includes(opts.category)) {
    if (issuer.includes('hdfc'))
      tips.push({
        id: 'smartbuy',
        text: 'Book through HDFC SmartBuy for accelerated points: 5X on flights for premium cards and 10X on hotels for Infinia and Diners, up to a monthly cap (15,000 points on Infinia, 7,500 on Diners Black, 4,000 on Regalia). On Infinia and Diners Black a point is worth ₹1 there, ₹0.50 on Regalia.',
        source: SMARTBUY,
      });
    else if (issuer.includes('axis'))
      tips.push({ id: 'edge', text: 'Axis pays extra EDGE points or miles on bookings made through Travel EDGE, with a multiplier and a yearly cap that depend on the card. Compare the portal price with the airline’s own site before you book.', source: PORTALS });
    else if (issuer.includes('icici'))
      tips.push({ id: 'ishop', text: 'ICICI iShop and ICICI’s travel booking pay extra reward points on partner brands and bookings, with a cap that depends on the card. Compare the portal price with the airline’s or hotel’s own site first.', source: PORTALS });
  }
  if (opts.category === 'gas')
    tips.push({
      id: 'fuel-excluded',
      text: 'Many Indian cards give no rewards on fuel, or cap them (HDFC Infinia and Diners at ₹15,000 a month and Axis Magnus at ₹10,000 are examples). Fuel earns the points of the best-matching card only if your issuer’s terms count it, so check its exclusions list.',
      source: EXCLUSIONS,
    });
  if (opts.category === 'utilities')
    tips.push({
      id: 'bills-fee',
      text: 'Bills and recharges are often capped or excluded from rewards. HDFC, for one, charges 1% (at most ₹4,999) on utility payments once a month’s card spend passes ₹50,000, and on wallet loads over ₹10,000. Check your own card’s terms.',
      source: HDFC_FEES,
    });
  if (opts.network === 'rupay')
    tips.push({
      id: 'rupay-upi',
      text: 'RuPay credit cards can be linked to UPI and pay at any UPI QR code. Whether those payments earn rewards depends on the card and the merchant, so look for UPI in the card’s reward terms before you rely on it.',
      source: RUPAY_UPI,
    });
  return tips;
}
