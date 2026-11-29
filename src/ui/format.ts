import type { Card, PointMode } from '../core/types';
import { centsPerPoint, type Programs } from '../core/recommend';

const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const usd = (n: number) => fmt.format(Math.round(n));

export function rateText(card: Card, rate: number, programs: Programs, mode: PointMode): string {
  if (card.program === 'cash') return `${rate}%`;
  return `${rate}x · ${(rate * centsPerPoint(card, programs, mode)).toFixed(1)}¢ per $`;
}

export const fullName = (c: Card) => (c.name.startsWith(c.issuer) ? c.name : `${c.issuer} ${c.name}`);

/** How each point value reads in a sentence, and in the picker. Amex and Bilt cash out below 1¢. */
export const MODE_TEXT: Record<PointMode, string> = { best: 'transfer-partner value (about 2¢ each)', cash: 'cash-out value (1¢ each or less)' };
export const MODE_OPTION: Record<PointMode, string> = { best: 'Transfer partners (about 2¢ a point)', cash: 'Cash out (1¢ a point or less)' };
