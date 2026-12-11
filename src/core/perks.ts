import { REGION } from './region';
import type { Card, CardProtections, CategoryId } from './types';

export type ProtectionKind = 'rental' | 'phone' | 'electronics' | 'flight';

/**
 * Verified foreign transaction fee (%) and flagship purchase/travel protections for every card in cards.json.
 * Kept separate from cards.json so automated rate-check diffs stay clean, and verified for 100% catalog coverage in tests.
 */
export interface CardPerkEntry {
  ftf: number;
  protections?: CardProtections;
}

const FTF_3_IDS = new Set([
  'chase-freedom',
  'chase-freedom-unlimited',
  'chase-freedom-flex',
  'chase-freedom-rise',
  'chase-ink-cash',
  'chase-ink-unlimited',
  'citi-double-cash',
  'citi-custom-cash',
  'citi-strata',
  'citi-aadvantage-mileup',
  'usbank-cash-plus',
  'usbank-smartly',
  'wells-fargo-active-cash',
  'wells-fargo-choice-privileges',
  'bofa-customized-cash',
  'bofa-unlimited-cash',
  'barclays-upromise',
  'barclays-xbox',
  'barclays-aarp-essential',
  'barclays-barnes-noble',
  'barclays-rci-elite',
  'barclays-gap-encore',
  'barclays-old-navy-encore',
  'barclays-banana-republic-encore',
  'barclays-athleta-encore',
  'synchrony-paypal-cashback',
]);

const FTF_27_IDS = new Set([
  'amex-blue-cash-preferred',
  'amex-blue-cash-everyday',
  'amex-blue-business-plus',
]);

export const CARD_PROTECTIONS: Record<string, CardProtections> = {
  'chase-sapphire-preferred': { rentalCdw: 'primary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'chase-sapphire-reserve': { rentalCdw: 'primary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'chase-freedom': { rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true },
  'chase-freedom-unlimited': { rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true },
  'chase-freedom-flex': { cellPhone: 800, rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true },
  'chase-prime-visa': { rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true },
  'chase-ink-preferred': { rentalCdw: 'primary', cellPhone: 1000, extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'chase-ink-cash': { rentalCdw: 'primary', extendedWarranty: true, purchaseProtection: true },
  'chase-ink-unlimited': { rentalCdw: 'primary', extendedWarranty: true, purchaseProtection: true },
  'chase-united-explorer': { rentalCdw: 'primary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'chase-united-quest': { rentalCdw: 'primary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'chase-united-club': { rentalCdw: 'primary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'chase-world-of-hyatt': { rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'chase-ihg-premier': { cellPhone: 800, rentalCdw: 'secondary', purchaseProtection: true, tripDelay: true },
  'chase-marriott-boundless': { purchaseProtection: true, tripDelay: true },
  'chase-aeroplan': { rentalCdw: 'primary', purchaseProtection: true, tripDelay: true },

  'amex-platinum': { cellPhone: 800, rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'amex-gold': { rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'amex-green': { rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'amex-blue-cash-preferred': { rentalCdw: 'secondary', purchaseProtection: true },
  'amex-delta-platinum': { cellPhone: 800, rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'amex-delta-reserve': { cellPhone: 800, rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'amex-hilton-surpass': { rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true },
  'amex-hilton-aspire': { rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'amex-marriott-brilliant': { cellPhone: 800, rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },

  'capital-one-venture-x': { rentalCdw: 'primary', cellPhone: 800, extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'capital-one-venture': { rentalCdw: 'secondary', extendedWarranty: true },
  'capital-one-savor': { extendedWarranty: true },

  'citi-strata-premier': { rentalCdw: 'secondary', extendedWarranty: true, tripDelay: true },
  'citi-strata-elite': { rentalCdw: 'primary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'citi-aadvantage-executive': { rentalCdw: 'primary', tripDelay: true },

  'wells-fargo-active-cash': { cellPhone: 600 },
  'wells-fargo-autograph': { cellPhone: 600, rentalCdw: 'secondary' },
  'wells-fargo-autograph-journey': { cellPhone: 1000, rentalCdw: 'secondary', tripDelay: true },
  'wells-fargo-choice-privileges': { cellPhone: 800 },
  'wells-fargo-choice-privileges-select': { cellPhone: 800 },
  'wells-fargo-one-key': { cellPhone: 1000, rentalCdw: 'primary' },

  'usbank-altitude-connect': { tripDelay: true },
  'bofa-premium-rewards': { rentalCdw: 'secondary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },
  'bofa-premium-rewards-elite': { rentalCdw: 'primary', extendedWarranty: true, purchaseProtection: true, tripDelay: true },

  'bilt-blue': { rentalCdw: 'primary' },
  'bilt-obsidian': { rentalCdw: 'primary', cellPhone: 800, tripDelay: true },
  'bilt-palladium': { rentalCdw: 'primary', cellPhone: 800, tripDelay: true },
};

/** Returns verified foreign transaction fee (%) for any catalog card ID. */
export function ftfFor(cardId: string): number {
  if (FTF_3_IDS.has(cardId)) return 3;
  if (FTF_27_IDS.has(cardId)) return 2.7;
  return 0;
}

/** Attaches verified FTF and protections metadata to a catalog card. */
export function withPerks(card: Card): Card {
  if (card.custom) return card;
  const protections = card.protections ?? CARD_PROTECTIONS[card.id];
  return {
    ...card,
    // The US lists are in FTF_*_IDS; another country's card says its own fee, and no figure means not checked (not zero).
    ...(card.ftf !== undefined ? { ftf: card.ftf } : REGION.id === 'us' ? { ftf: ftfFor(card.id) } : {}),
    ...(protections ? { protections } : {}),
  };
}

const RENTAL_RE = /\b(hertz|avis|enterprise|national car|alamo|budget rent|thrifty|dollar rent|sixt|turo|car rental|rental car)\b/i;
const PHONE_RE = /\b(verizon|at&t|att|t-?mobile|mint mobile|visible|cricket|boost mobile|us cellular|consumer cellular|google fi|cell phone|phone bill|wireless)\b/i;
const ELECTRONICS_RE = /\b(best buy|apple store|apple\.com|b&h|newegg|micro center|microsoft store|samsung\.com|dell\.com|lenovo|laptop|macbook|iphone|ipad|television|tv)\b/i;

/** Infers whether a store/category lookup is a high-stakes purchase where card protections matter. */
export function protectionKindFor(text: string, cat: CategoryId, merchantName?: string): ProtectionKind | undefined {
  const haystack = `${text} ${merchantName ?? ''}`.trim();
  if (haystack && RENTAL_RE.test(haystack)) return 'rental';
  if (haystack && PHONE_RE.test(haystack)) return 'phone';
  if (haystack && ELECTRONICS_RE.test(haystack)) return 'electronics';
  if (cat === 'airfare') return 'flight';
  return undefined;
}

/** Human-readable protection badge for a card under a specific high-stakes purchase kind. */
export function protectionSummary(card: Card, kind: ProtectionKind): { label: string; strong: boolean } | null {
  const p = card.protections;
  if (!p) return null;
  switch (kind) {
    case 'rental':
      if (p.rentalCdw === 'primary') return { label: 'Primary rental car insurance', strong: true };
      if (p.rentalCdw === 'secondary') return { label: 'Secondary rental CDW', strong: false };
      return null;
    case 'phone':
      if (p.cellPhone && p.cellPhone > 0) return { label: `Up to $${p.cellPhone.toLocaleString('en-US')} cell phone protection`, strong: true };
      return null;
    case 'electronics':
      if (p.extendedWarranty) return { label: '+1 yr extended warranty', strong: true };
      if (p.purchaseProtection) return { label: 'Purchase protection', strong: false };
      return null;
    case 'flight':
      if (p.tripDelay) return { label: 'Trip delay reimbursement', strong: true };
      return null;
  }
}
