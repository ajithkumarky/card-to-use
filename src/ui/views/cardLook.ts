import type { Card } from '../../core/types';

/**
 * How a card looks as a small tactile swatch: multi-stop metallic/jewel finish, clean short card label,
 * EMV chip finish (gold or silver), and a subtle geometric motif. Pure CSS/SVG with zero external assets
 * or copyrighted issuer art, tuned to feel physical and stay unmistakably distinct in dark and light mode.
 */
export interface Look {
  /** CSS background (supports layered gradients & subtle metallic sheen). */
  bg: string;
  /** Text colour on the swatch. */
  ink: string;
  /** Short readable card label, bottom-left. */
  mono: string;
  /** Metallic EMV chip finish. */
  chip?: 'gold' | 'silver';
  /** Optional rim tint for light/metallic cards. */
  rim?: string;
  /** A CSS class for a signature geometric accent drawn in pure CSS. */
  motif?: 'facet' | 'edge' | 'bar' | 'frame' | 'vx';
}

const g = (a: string, b: string) => `linear-gradient(135deg, ${a}, ${b})`;

/** Hand-tuned finishes for the cards people mostly hold. */
const LOOKS: Record<string, Look> = {
  'amex-gold': {
    bg: 'repeating-linear-gradient(90deg, rgba(255,255,255,.04) 0 1px, transparent 1px 3px), linear-gradient(135deg, #f6e29c 0%, #d4a63a 38%, #9b7016 74%, #c99c34 100%)',
    ink: '#241802',
    mono: 'GOLD',
    chip: 'gold',
    rim: 'rgba(254, 243, 199, .58)',
    motif: 'frame',
  },
  'amex-platinum': {
    bg: 'repeating-linear-gradient(135deg, rgba(255,255,255,.06) 0 1px, transparent 1px 4px), linear-gradient(135deg, #f8fafc 0%, #cbd5e1 44%, #94a3b8 82%, #e2e8f0 100%)',
    ink: '#0f172a',
    mono: 'PLATINUM',
    chip: 'silver',
    rim: 'rgba(255, 255, 255, .68)',
    motif: 'frame',
  },
  'amex-green': {
    bg: 'linear-gradient(135deg, #16a34a 0%, #15803d 50%, #14532d 100%)',
    ink: '#f0fdf4',
    mono: 'GREEN',
    chip: 'gold',
    motif: 'frame',
  },
  'amex-blue-cash-preferred': {
    bg: 'radial-gradient(circle at 80% 25%, rgba(125,211,252,.35), transparent 55%), linear-gradient(135deg, #0284c7 0%, #0369a1 55%, #0c4a6e 100%)',
    ink: '#f0f9ff',
    mono: 'Blue Cash',
    chip: 'silver',
  },
  'amex-blue-cash-everyday': {
    bg: 'radial-gradient(circle at 80% 25%, rgba(186,230,253,.4), transparent 55%), linear-gradient(135deg, #38bdf8 0%, #0284c7 60%, #075985 100%)',
    ink: '#f0f9ff',
    mono: 'Blue Cash',
    chip: 'silver',
  },
  'chase-sapphire-preferred': {
    bg: 'linear-gradient(115deg, transparent 35%, rgba(96,165,250,.3) 35.5%, rgba(96,165,250,.06) 58%, transparent 58.5%), linear-gradient(245deg, transparent 48%, rgba(147,197,253,.22) 48.5%, transparent 72%), linear-gradient(135deg, #2563eb 0%, #1d4ed8 48%, #172554 100%)',
    ink: '#eff6ff',
    mono: 'Sapphire',
    chip: 'silver',
    motif: 'facet',
  },
  'chase-sapphire-reserve': {
    bg: 'linear-gradient(115deg, transparent 35%, rgba(59,130,246,.32) 35.5%, rgba(59,130,246,.05) 58%, transparent 58.5%), linear-gradient(245deg, transparent 48%, rgba(96,165,250,.22) 48.5%, transparent 72%), linear-gradient(135deg, #1e40af 0%, #172554 55%, #091330 100%)',
    ink: '#dbeafe',
    mono: 'Reserve',
    chip: 'silver',
    motif: 'facet',
  },
  'chase-freedom-unlimited': {
    bg: 'radial-gradient(circle at 85% 20%, rgba(125,211,252,.32), transparent 55%), linear-gradient(135deg, #0ea5e9 0%, #1d4ed8 60%, #1e3a8a 100%)',
    ink: '#f0f9ff',
    mono: 'Freedom',
    chip: 'silver',
  },
  'chase-freedom': {
    bg: 'radial-gradient(circle at 85% 20%, rgba(186,230,253,.34), transparent 55%), linear-gradient(135deg, #0ea5e9 0%, #1e40af 60%, #0c1e4a 100%)',
    ink: '#eef2ff',
    mono: 'Free',
    chip: 'silver',
  },
  'chase-freedom-flex': {
    bg: 'radial-gradient(circle at 85% 20%, rgba(165,180,252,.32), transparent 55%), linear-gradient(135deg, #4f46e5 0%, #1d4ed8 58%, #172554 100%)',
    ink: '#eef2ff',
    mono: 'Flex',
    chip: 'silver',
  },
  'capital-one-venture-x': {
    bg: 'radial-gradient(circle at 85% 25%, rgba(99,102,241,.24), transparent 55%), linear-gradient(140deg, #272e3f 0%, #111520 52%, #1d2433 100%)',
    ink: '#f8fafc',
    mono: 'Venture X',
    chip: 'silver',
    rim: 'rgba(148, 163, 184, .38)',
    motif: 'vx',
  },
  'capital-one-venture': {
    bg: 'radial-gradient(circle at 85% 25%, rgba(56,189,248,.22), transparent 55%), linear-gradient(140deg, #1e3a5f 0%, #0f172a 60%, #1e293b 100%)',
    ink: '#f8fafc',
    mono: 'Venture',
    chip: 'silver',
  },
  'capital-one-savor': {
    bg: 'radial-gradient(circle at 80% 25%, rgba(251,146,60,.28), transparent 55%), linear-gradient(135deg, #b45309 0%, #9a3412 52%, #5c190a 100%)',
    ink: '#fff7ed',
    mono: 'Savor',
    chip: 'gold',
  },
  'capital-one-quicksilver': {
    bg: 'linear-gradient(135deg, #cbd5e1 0%, #94a3b8 55%, #475569 100%)',
    ink: '#0f172a',
    mono: 'Quicksilver',
    chip: 'silver',
  },
  'costco-anywhere-visa': {
    bg: 'linear-gradient(180deg, rgba(255,255,255,.12), transparent 50%), linear-gradient(135deg, #475569 0%, #1e293b 65%, #0f172a 100%)',
    ink: '#f8fafc',
    mono: 'Costco',
    chip: 'silver',
    motif: 'edge',
  },
  'bilt-palladium': {
    bg: 'repeating-linear-gradient(135deg, rgba(255,255,255,.05) 0 1px, transparent 1px 4px), linear-gradient(135deg, #e2e8f0 0%, #94a3b8 44%, #475569 84%, #64748b 100%)',
    ink: '#0f172a',
    mono: 'BILT',
    chip: 'silver',
    rim: 'rgba(241, 245, 249, .55)',
  },
  'bilt-obsidian': {
    bg: 'linear-gradient(140deg, #27272a 0%, #09090b 58%, #18181b 100%)',
    ink: '#fafafa',
    mono: 'BILT',
    chip: 'silver',
    rim: 'rgba(161, 161, 170, .35)',
  },
  'bilt-blue': {
    bg: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 58%, #1e3a8a 100%)',
    ink: '#eff6ff',
    mono: 'BILT',
    chip: 'silver',
  },
  'chase-prime-visa': {
    bg: 'radial-gradient(circle at 80% 20%, rgba(245,158,11,.18), transparent 55%), linear-gradient(135deg, #1e293b 0%, #0b1120 65%, #020617 100%)',
    ink: '#f8fafc',
    mono: 'prime',
    chip: 'gold',
    motif: 'bar',
  },
  'citi-double-cash': {
    bg: 'radial-gradient(circle at 85% 25%, rgba(45,212,191,.28), transparent 55%), linear-gradient(135deg, #0d9488 0%, #0f766e 55%, #134e4a 100%)',
    ink: '#f0fdfa',
    mono: '2% Cash',
    chip: 'silver',
  },
  'citi-custom-cash': {
    bg: 'radial-gradient(circle at 85% 25%, rgba(56,189,248,.3), transparent 55%), linear-gradient(135deg, #0284c7 0%, #0e7490 55%, #164e63 100%)',
    ink: '#ecfeff',
    mono: 'Custom',
    chip: 'silver',
  },
  'discover-it': {
    bg: 'radial-gradient(circle at 80% 25%, rgba(253,186,116,.32), transparent 55%), linear-gradient(135deg, #fb923c 0%, #ea580c 52%, #9a3412 100%)',
    ink: '#fff7ed',
    mono: 'Discover',
    chip: 'silver',
  },
  'wells-fargo-active-cash': {
    bg: 'linear-gradient(135deg, #dc2626 0%, #991b1b 58%, #450a0a 100%)',
    ink: '#fef2f2',
    mono: 'Active',
    chip: 'gold',
  },
  'apple-card': {
    bg: 'linear-gradient(135deg, #ffffff 0%, #e2e8f0 65%, #cbd5e1 100%)',
    ink: '#0f172a',
    mono: 'Apple',
    chip: 'silver',
    rim: 'rgba(255, 255, 255, .75)',
  },
};

/** Short readable labels for cards that keep their catalog colour. */
const MONO: Record<string, string> = {
  'chase-freedom-rise': 'Rise',
  'chase-amazon-visa': 'Amazon',
  'citi-strata': 'Strata',
  'citi-strata-premier': 'Strata',
  'usbank-cash-plus': 'Cash+',
  'bofa-customized-cash': 'Custom',
};

/** India and UK cards: short card labels, and the Amex finishes for the cards that share one. */
Object.assign(MONO, {
  'hdfc-swiggy': 'Swiggy', 'hdfc-millennia': 'Millennia', 'hdfc-tata-neu-infinity': 'Neu Inf.', 'hdfc-tata-neu-plus': 'Neu Plus', 'axis-flipkart': 'Flipkart', 'axis-ace': 'ACE',
  'sbi-cashback': 'Cashback', 'icici-amazon-pay': 'Amazon', 'hsbc-live-plus': 'Live+', 'kotak-cashback-plus': 'Cashback+', 'hdfc-regalia-gold': 'Regalia', 'hdfc-regalia': 'Regalia',
  'hdfc-infinia': 'Infinia', 'hdfc-diners-black': 'Diners', 'hdfc-moneyback-plus': 'MoneyBack', 'axis-atlas': 'Atlas', 'axis-magnus': 'Magnus', 'axis-airtel': 'Airtel',
  'axis-indianoil': 'IndianOil', 'axis-privilege': 'Privilege', 'sbi-pulse': 'PULSE', 'sbi-simplysave': 'Simply', 'sbi-simplyclick': 'Click', 'sbi-bpcl-octane': 'Octane',
  'sbi-elite': 'Elite', 'sbi-prime': 'Prime', 'rbl-indianoil-xtra': 'XTRA', 'hsbc-travelone': 'TravelOne', 'icici-coral': 'Coral', 'icici-sapphiro': 'Sapphiro',
  'icici-emeralde': 'Emeralde', 'sc-ultimate': 'Ultimate', 'sc-super-value': 'Value', 'scapia-federal': 'Scapia', 'amex-mrcc': 'MRCC', 'idfc-select': 'Select',
  'amex-rewards-uk': 'Rewards', 'amex-cashback-everyday': 'Cashback', 'amex-cashback-uk': 'Cashback', 'amex-nectar': 'Nectar', 'ba-amex': 'BA', 'ba-amex-premium-plus': 'BA Plus',
  'barclaycard-rewards': 'Rewards', 'barclaycard-avios': 'Avios', 'barclaycard-avios-plus': 'Avios+', 'tesco-clubcard': 'Clubcard', 'virgin-reward-plus': 'Reward+',
  'virgin-reward': 'Reward', 'lloyds-ultra': 'Ultra', 'santander-all-in-one': 'All-in-1', 'santander-rewards': 'Rewards', 'asda-money': 'Asda', 'jlp-card': 'JL',
  'hsbc-rewards': 'Rewards', 'amazon-barclaycard': 'Amazon', 'halifax-clarity': 'Clarity', 'nationwide-credit': 'Nationwide', 'natwest-reward': 'Reward', 'ms-rewards': 'M&S', 'ms-purchase-plus': 'M&S Plus', 'mbna-platinum': 'MBNA', 'hsbc-cashback': 'Cashback', 'idfc-wealth': 'Wealth', 'idfc-ashva': 'Ashva', 'idfc-millennia': 'Millennia', 'idfc-digital': 'Digital', 'idfc-wow-black': 'WOW Black', 'idfc-earn': 'EARN', 'idfc-power-plus': 'Power+', 'idfc-hpcl-power': 'HPCL', 'idfc-quantum-plus': 'Quantum+', 'idfc-private': 'Private', 'yes-paisasave': 'PaisaSave', 'yes-marquee': 'Marquee', 'yes-private': 'Private', 'hdfc-swiggy-blck': 'BLCK', 'hdfc-irctc': 'IRCTC', 'hdfc-bonvoy': 'Bonvoy', 'hdfc-regalia-first': 'Regalia 1st', 'axis-horizon': 'Horizon', 'axis-select': 'Select', 'axis-fibe': 'Fibe', 'axis-neo': 'Neo', 'axis-my-zone': 'My Zone', 'axis-reserve': 'Reserve', 'axis-burgundy-private': 'Burgundy', 'axis-magnus-burgundy': 'Magnus', 'sbi-bpcl': 'BPCL', 'sbi-miles-prime': 'Miles', 'sbi-aurum': 'Aurum', 'sbi-eternal': 'Eternal', 'sbi-irctc': 'IRCTC', 'hsbc-visa-platinum': 'Platinum', 'sc-easemytrip': 'EaseMyTrip', 'amex-smartearn': 'SmartEarn', 'icici-mmt': 'MMT', 'icici-mmt-signature': 'MMT Sign.', 'icici-1838-reserve': '1838', 'rbl-duet': 'Duet', 'rbl-play': 'Play', 'au-ixigo': 'ixigo', 'au-zenith-plus': 'Zenith+', 'au-lit': 'LIT', 'indus-tiger': 'Tiger', 'indus-avios': 'Avios', 'indus-eazydiner': 'EazyDiner', 'indus-cred': 'CRED', 'kotak-pvr-inox': 'PVR INOX', 'bob-cashback': 'Cashback', 'bob-etihad': 'Etihad', 'bob-eterna': 'Eterna', 'federal-paisaback': 'Paisaback', 'equitas-powermiles': 'PowerMiles', 'sbm-paisa-plus': 'Paisa+', 'sbm-zet': 'ZET', 'utkarsh-supercard': 'SuperCard', 'onecard': 'OneCard', 'jupiter-edge': 'Edge', 'kiwi-rupay': 'Kiwi', 'barclaycard-platinum': 'Platinum', 'lloyds-platinum': 'Platinum', 'natwest-platinum': 'Platinum', 'capital-one-classic-uk': 'Cap One', 'aqua-classic': 'Aqua', 'vanquis-chrome': 'Vanquis',
});
/** Cards in another country that carry the same metal finish as a US Amex. */
const SHARED_LOOK: Record<string, string> = {
  'amex-preferred-gold': 'amex-gold', 'amex-platinum-uk': 'amex-platinum', 'amex-platinum-in': 'amex-platinum', 'amex-platinum-travel-in': 'amex-platinum',
};

const STOP = new Set(['card', 'visa', 'mastercard', 'world', 'elite', 'rewards', 'credit', 'the', 'by', 'and', '&', 'miles', 'more']);

function shortLabel(c: Card): string {
  const words = c.name.split(/\s+/).filter((w) => !STOP.has(w.toLowerCase()) && /[a-z0-9]/i.test(w));
  if (words.length === 0) return c.issuer.slice(0, 7);
  if (words[0].length <= 8) return words[0];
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
  const known = LOOKS[card.id] ?? LOOKS[SHARED_LOOK[card.id]];
  if (known) return known;
  const lum = luminance(card.color);
  const light = lum > 0.62;
  const top = `color-mix(in srgb, ${card.color} ${lum < 0.3 ? 68 : 84}%, #fff)`;
  const bot = `color-mix(in srgb, ${card.color} 86%, #000)`;
  return {
    bg: g(top, bot),
    ink: light ? '#0F172A' : '#fff',
    mono: MONO[card.id] ?? shortLabel(card),
    chip: light ? 'silver' : 'gold',
  };
}

/** The network label: "VISA", "MC", "AMEX", "DISC". Empty when the card has none. */
export function networkMark(card: Card, large: boolean): string {
  switch (card.network) {
    case 'visa': return 'VISA';
    case 'mastercard': return 'MC';
    case 'amex': return large ? 'AMEX' : 'AMEX';
    case 'discover': return 'DISC';
    case 'rupay': return 'RuPay';
    case 'diners': return 'DINERS';
    default: return '';
  }
}

/** "Capital One · Visa", "Bilt · MC", "Amex": the muted line under a card name. */
export function cardMeta(card: Card): string {
  if (card.network === 'amex' || card.issuer === 'American Express') return 'Amex';
  const net = card.network === 'visa' ? 'Visa' : card.network === 'mastercard' ? 'MC' : card.network === 'discover' ? 'Discover' : card.network === 'rupay' ? 'RuPay' : card.network === 'diners' ? 'Diners' : '';
  return net && net !== card.issuer ? `${card.issuer} · ${net}` : card.issuer;
}
