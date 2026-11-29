import type { Card } from './types';

/**
 * Each issuer's own credit card page, for "check the current terms" links. Plain links: Card to Use isn't
 * affiliated with any issuer and earns nothing from them. Checked November 2026.
 */
export const ISSUER_SITES: Record<string, string> = {
  Chase: 'https://creditcards.chase.com/all-credit-cards',
  'American Express': 'https://www.americanexpress.com/us/credit-cards/',
  Citi: 'https://www.citi.com/credit-cards/view-all-credit-cards',
  'Capital One': 'https://www.capitalone.com/credit-cards/compare/',
  'U.S. Bank': 'https://www.usbank.com/credit-cards.html',
  'Wells Fargo': 'https://www.wellsfargo.com/credit-cards/',
  'Bank of America': 'https://www.bankofamerica.com/credit-cards/',
  Discover: 'https://www.discover.com/credit-cards/',
  Barclays: 'https://cards.barclaycardus.com/banking/cards/',
  Bilt: 'https://www.bilt.com/card',
  Synchrony: 'https://www.synchrony.com/',
  Elan: 'https://www.fidelity.com/',
  'Goldman Sachs': 'https://www.apple.com/apple-card/',
};

/** Cards whose own page on the issuer's site is known; the rest link to the issuer's card list. */
const CARD_SITES: Record<string, string> = {
  'bilt-blue': 'https://www.bilt.com/card/blue',
  'bilt-obsidian': 'https://www.bilt.com/card/obsidian',
  'bilt-palladium': 'https://www.bilt.com/card/palladium',
  'apple-card': 'https://www.apple.com/apple-card/',
};

/**
 * Where to check a card's current rates, fees and offer, or undefined for a card someone added themselves.
 * The card's own `issuerUrl` from cards.json wins when the catalog has one.
 */
export const officialSite = (card: Card & { issuerUrl?: string }): string | undefined =>
  card.custom ? undefined : card.issuerUrl ?? CARD_SITES[card.id] ?? ISSUER_SITES[card.issuer];
