import type { Card, PointMode } from '../core/types';
import { centsPerPoint, type Programs } from '../core/recommend';

const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const usd = (n: number) => fmt.format(Math.round(n));

/** A percentage without a trailing ".0": 8 → "8", 3.075 → "3.1". */
const pctNum = (n: number) => (Math.round(n * 10) / 10).toString();

/** A rate as money back per dollar, the one unit every card shares: "8% back · 4x points", or "2% back" for cash back. */
export function rateText(card: Card, rate: number, programs: Programs, mode: PointMode): string {
  if (card.program === 'cash') return `${pctNum(rate)}% back`;
  const best = rate * centsPerPoint(card, programs, 'best');
  const cash = rate * centsPerPoint(card, programs, 'cash');
  if (mode === 'both' && pctNum(best) !== pctNum(cash)) return `${pctNum(best)}% back at best value · ${pctNum(cash)}% as cash · ${rate}x points`;
  return `${pctNum(mode === 'cash' ? cash : best)}% back · ${rate}x points`;
}

/** "4x points" under a percent, so "8% back" on a points card isn't mistaken for cash back. Empty for cash-back cards. */
export const multiplierText = (card: Card, rate: number) => (card.program === 'cash' ? '' : `${pctNum(rate)}x points`);

export const fullName = (c: Card) => (c.name.startsWith(c.issuer) ? c.name : `${c.issuer} ${c.name}`);

/** How each point value reads in a sentence, and in the picker. Amex and Bilt cash out below 1¢. */
export const MODE_TEXT: Record<PointMode, string> = {
  best: 'transfer-partner value (about 2¢ each)',
  cash: 'cash-out value (1¢ each or less)',
  both: 'transfer-partner value (about 2¢ each), with cash-out value shown beside it',
};
/** Plain-language labels for the toggle, shared with the guide pages (src/seo/pages.ts). */
export const POINT_LABEL: Record<PointMode, string> = { best: 'Max points value', cash: 'Cash back', both: 'Both' };
export const POINT_HELP =
  'Max points value counts points at what they are worth when used well, such as on travel. Cash back counts them at what you get by cashing out, usually 1¢ or less. Both shows the two side by side.';
export const POINT_MODES: PointMode[] = ['best', 'cash', 'both'];

/** A bank's merchant text without store numbers and reference codes: "Amazon.com*2K4L1" → "Amazon.com", "Shell Oil 5744" → "Shell Oil". */
export function cleanMerchant(name: string): string {
  const out = name
    .replace(/\*\s*[A-Z0-9]{4,}$/i, '')
    .replace(/\s+(#|no\.?\s*|store\s*|T-)\s*\d+\s*$/i, '')
    .replace(/\s+#?\d{3,}\s*$/, '')
    .trim();
  return out || name;
}
