import type { Card, PointMode } from '../core/types';
import { centsPerPoint, type Programs } from '../core/recommend';

const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const usd = (n: number) => fmt.format(Math.round(n));

/** A percentage without a trailing ".0": 8 → "8", 3.075 → "3.1". */
const pctNum = (n: number) => (Math.round(n * 10) / 10).toString();

/** A rate as money back per dollar, the one unit every card shares: "8% back · 4x points", or "2% back" for cash back. */
export function rateText(card: Card, rate: number, programs: Programs, mode: PointMode): string {
  if (card.program === 'cash') return `${pctNum(rate)}% back`;
  return `${pctNum(rate * centsPerPoint(card, programs, mode))}% back · ${rate}x points`;
}

export const fullName = (c: Card) => (c.name.startsWith(c.issuer) ? c.name : `${c.issuer} ${c.name}`);

/** How each point value reads in a sentence, and in the picker. Amex and Bilt cash out below 1¢. */
export const MODE_TEXT: Record<PointMode, string> = { best: 'transfer-partner value (about 2¢ each)', cash: 'cash-out value (1¢ each or less)' };
export const MODE_OPTION: Record<PointMode, string> = { best: 'Transfer partners (about 2¢ a point)', cash: 'Cash out (1¢ a point or less)' };

/** A bank's merchant text without store numbers and reference codes: "Amazon.com*2K4L1" → "Amazon.com", "Shell Oil 5744" → "Shell Oil". */
export function cleanMerchant(name: string): string {
  const out = name
    .replace(/\*\s*[A-Z0-9]{4,}$/i, '')
    .replace(/\s+(#|no\.?\s*|store\s*|T-)\s*\d+\s*$/i, '')
    .replace(/\s+#?\d{3,}\s*$/, '')
    .trim();
  return out || name;
}
