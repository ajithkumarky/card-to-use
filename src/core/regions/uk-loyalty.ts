/**
 * Shop loyalty schemes that earn on top of whatever card you pay with, so the two add up. `percent` is the value
 * back at the scheme's own point value (points per £1 × pence per point), not counting partner boosts.
 * Figures: Which? "Loyalty cards compared" (retrieved Dec 2026) and MoneySavingExpert's loyalty guide.
 */
export interface Loyalty {
  scheme: string;
  /** Plain words: "1 point per £1, worth 1p each". */
  earn: string;
  percent: number;
  /** Extra caution, e.g. that the scheme pays in vouchers. */
  note?: string;
}

const WHICH = 'https://www.which.co.uk/reviews/supermarkets/article/loyalty-cards-compared-a4ERY9a5NFJd';
export const LOYALTY_SOURCE = WHICH;

/** Keyed by the merchant's directory name. */
export const UK_LOYALTY: Record<string, Loyalty> = {
  Tesco: { scheme: 'Tesco Clubcard', earn: '1 point per £1, worth 1p each', percent: 1, note: 'Points become Clubcard vouchers or partner rewards. Scan or add the card at the till; the Tesco credit card’s own points are on top.' },
  "Sainsbury's": { scheme: 'Nectar', earn: 'at least 1 point per £1, worth 0.5p each', percent: 0.5, note: 'Amex Nectar and Sainsbury’s Bank cards add their own Nectar points on top.' },
  Boots: { scheme: 'Boots Advantage Card', earn: '3 points per £1, worth 1p each', percent: 3, note: 'Points are paid as vouchers to spend at Boots.' },
  Superdrug: { scheme: 'Superdrug Health and Beautycard', earn: '1 point per £1, worth 1p each', percent: 1, note: 'Points are redeemed in multiples of 100.' },
};
