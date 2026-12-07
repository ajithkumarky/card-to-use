import type { Card } from '../../core/types';

/**
 * How a card looks as a small swatch: a gradient, a short monogram, a plain-text network label and sometimes a geometric motif.
 * These are stylized colour swatches, not issuer or network logos and not official card art, so they stay distinguishable at
 * thumbnail size, especially in dark mode where many real cards are near-black.
 */
export interface Look {
  /** CSS background. */
  bg: string;
  /** Text colour on the swatch. */
  ink: string;
  /** Two to five characters, bottom-left. */
  mono: string;
  /** A CSS class for a geometric accent drawn in pure CSS. */
  motif?: 'slash' | 'edge' | 'bar' | 'frame';
}

const g = (a: string, b: string) => `linear-gradient(135deg, ${a}, ${b})`;

/** Hand-tuned looks for the cards people mostly hold. */
const LOOKS: Record<string, Look> = {
  'amex-gold': { bg: g('#C9A23F', '#8C6818'), ink: '#2b1d00', mono: 'GOLD', motif: 'frame' },
  'amex-platinum': { bg: g('#CBD5E1', '#64748B'), ink: '#0F172A', mono: 'PLAT' },
  'chase-sapphire-preferred': { bg: g('#1D4ED8', '#1E3A8A'), ink: '#fff', mono: 'CSP', motif: 'slash' },
  'chase-sapphire-reserve': { bg: g('#1D4ED8', '#1E3A8A'), ink: '#fff', mono: 'CSR', motif: 'slash' },
  'capital-one-venture-x': { bg: g('#18181B', '#3F3F46'), ink: '#fff', mono: 'VX', motif: 'slash' },
  'costco-anywhere-visa': { bg: g('#334155', '#1E293B'), ink: '#fff', mono: 'COST', motif: 'edge' },
  'bilt-palladium': { bg: g('#94A3B8', '#475569'), ink: '#fff', mono: 'BILT' },
  'chase-prime-visa': { bg: g('#0F172A', '#1E293B'), ink: '#fff', mono: 'PRME', motif: 'bar' },
  'citi-double-cash': { bg: g('#0F766E', '#155E75'), ink: '#fff', mono: '2%' },
  'citi-custom-cash': { bg: g('#0F766E', '#155E75'), ink: '#fff', mono: 'CUST' },
  'discover-it': { bg: g('#EA580C', '#9A3412'), ink: '#fff', mono: 'DISC' },
};

/** Monograms for cards that keep their catalog colour. */
const MONO: Record<string, string> = {
  'chase-freedom-unlimited': 'CFU',
  'chase-freedom-flex': 'CFF',
  'chase-freedom-rise': 'RISE',
  'chase-amazon-visa': 'AMZN',
  'amex-green': 'GRN',
  'amex-blue-cash-preferred': 'BCP',
  'amex-blue-cash-everyday': 'BCE',
  'capital-one-venture': 'VENT',
  'capital-one-savor': 'SAVOR',
  'capital-one-quicksilver': 'QS',
  'bilt-blue': 'BLUE',
  'bilt-obsidian': 'OBSD',
  'citi-strata': 'STRA',
  'wells-fargo-active-cash': 'WFAC',
  'apple-card': 'APPL',
};

const STOP = new Set(['card', 'visa', 'mastercard', 'world', 'elite', 'rewards', 'credit', 'the', 'by', 'and', '&', 'miles', 'more']);

function initials(c: Card): string {
  const words = c.name.split(/\s+/).filter((w) => !STOP.has(w.toLowerCase()) && /[a-z0-9]/i.test(w));
  if (words.length === 0) return c.issuer.slice(0, 3).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return words.map((w) => w[0]).join('').slice(0, 4).toUpperCase();
}

/** 0 to 1 perceived brightness of a #rrggbb colour. */
function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.3;
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

export function lookOf(card: Card): Look {
  const known = LOOKS[card.id];
  if (known) return known;
  const light = luminance(card.color) > 0.62;
  // Lift the top-left of dark cards so they never read as a blank dark rectangle; the bottom-right keeps the catalog colour.
  const top = `color-mix(in srgb, ${card.color} ${luminance(card.color) < 0.3 ? 62 : 82}%, #fff)`;
  return { bg: g(top, card.color), ink: light ? '#0F172A' : '#fff', mono: MONO[card.id] ?? initials(card) };
}

/** The network as plain text: "V" or "VISA", "MC", "AX" or "AMEX", "D" or "DISC". Empty when the card has none. */
export function networkMark(card: Card, large: boolean): string {
  switch (card.network) {
    case 'visa': return large ? 'VISA' : 'V';
    case 'mastercard': return 'MC';
    case 'amex': return large ? 'AMEX' : 'AX';
    case 'discover': return large ? 'DISC' : 'D';
    default: return '';
  }
}

/** "Capital One · Visa", "Bilt · MC", "Amex": the muted line under a card name. */
export function cardMeta(card: Card): string {
  if (card.network === 'amex' || card.issuer === 'American Express') return 'Amex';
  const net = card.network === 'visa' ? 'Visa' : card.network === 'mastercard' ? 'MC' : card.network === 'discover' ? 'Discover' : '';
  return net && net !== card.issuer ? `${card.issuer} · ${net}` : card.issuer;
}
