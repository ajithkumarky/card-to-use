import type { Card, PointMode } from '../core/types';
import { centsPerPoint, type Programs } from '../core/recommend';
import { REGION } from '../core/region';

const fmt = new Intl.NumberFormat(REGION.locale, { style: 'currency', currency: REGION.currency, maximumFractionDigits: 0 });
/** Whole currency units in the active country's format: $1,234, ₹1,23,456 or £1,234. */
export const money = (n: number) => fmt.format(Math.round(n));
/** Big figures short ("$30.2k"), whole units otherwise. */
export const moneyShort = (n: number) => (n >= 10000 ? `${REGION.symbol}${(n / 1000).toFixed(1)}k` : money(n));

/** A percentage without a trailing ".0": 8 → "8", 3.075 → "3.1". */
const pctNum = (n: number) => (Math.round(n * 10) / 10).toString();

/** A rate as money back per dollar, the one unit every card shares: "8% back · 4x points", or "2% back" for cash back. */
export function rateText(card: Card, rate: number, programs: Programs, mode: PointMode): string {
  if (card.program === 'cash') return `${pctNum(rate)}% cash`;
  if (REGION.rateUnit === 100) {
    const pts = `${pctNum(rate)} pts/₹100`;
    return `${pctNum(rate * centsPerPoint(card, programs, mode === 'cash' ? 'cash' : 'best'))}% ${mode === 'cash' ? 'cash' : 'pts'} · ${pts}`;
  }
  const best = rate * centsPerPoint(card, programs, 'best');
  const cash = rate * centsPerPoint(card, programs, 'cash');
  return mode === 'cash' ? `${pctNum(cash)}% cash · ${rate}x points` : `${pctNum(best)}% pts · ${rate}x points`;
}

/** "4x points" under a percent, so "8% back" on a points card isn't mistaken for cash back. Empty for cash-back cards. */
export const multiplierText = (card: Card, rate: number) =>
  card.program === 'cash' ? '' : REGION.rateUnit === 100 ? `${pctNum(rate)} pts per ₹100` : `${pctNum(rate)}x points`;

export const fullName = (c: Card) => (c.name.startsWith(c.issuer) ? c.name : `${c.issuer} ${c.name}`);

/** How each point value reads in a sentence, and in the picker. Amex and Bilt cash out below 1¢. */
export const MODE_TEXT: Record<PointMode, string> = {
  best: 'typical transfer-partner value (about 1.25–1.8¢ per point on the big bank programs)',
  cash: 'cash-out value (1¢ each or less)',
  both: 'typical transfer-partner value (about 1.25–1.8¢ per point), with cash-out value shown beside it',
};
/** Plain-language labels for the toggle, shared with the guide pages (src/seo/pages.ts). */
export const POINT_LABEL: Record<PointMode, string> = { best: 'Typical points value', cash: 'Cash back', both: 'Both' };
/** A point's value as written on screen: "1.25¢" in the US, "1p" in the UK, "₹0.5" in India. */
export const pointValue = (n: number) => (REGION.id === 'in' ? `₹${n}` : `${n}${REGION.valueSymbol}`);

export const POINT_HELP =
  REGION.id === 'in'
    ? 'Cash (the default) values points at what they are worth as a statement credit or voucher, about ₹0.20 to ₹0.50 each. Points values them at their best use, up to about ₹1 each on the premium cards’ travel portals. You can set your own values under More wallet tools on My cards.'
    : REGION.id === 'uk'
      ? 'Cash (the default) values points at cash-out value, about 0.5p to 1p each. Points values them at their best use, up to about 1.2p each for Avios and Virgin points on flights, and only if a card in your wallet can use them. You can set your own values under More wallet tools on My cards.'
      : 'Cash (the default) values points at cash-out value, about 1¢ or less each. Points values them at typical transfer-partner value (about 1.25–1.8¢ each for the big bank programs, and only if a card in your wallet can transfer them). You can set your own values under More wallet tools on My cards.';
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
