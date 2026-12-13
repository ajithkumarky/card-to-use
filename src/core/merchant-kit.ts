import type { CategoryId, Network } from './types';
import type { Loyalty } from './regions/uk-loyalty';

/**
 * Common merchants, the category card issuers usually give them, and anything worth knowing at the register.
 * Issuers go by the merchant category code (MCC) the store's payment processor assigns, not by what you buy,
 * so a supermarket inside a superstore still codes as the superstore. Checked in order: specific names first.
 */
export interface Merchant {
  name: string;
  pattern: RegExp;
  category: CategoryId;
  /** Networks the merchant takes, when it takes only some of them. */
  accepts?: Network[];
  note?: string;
  /** What the business charges for paying by credit card, if it does. Only filled in from the business's own published page. */
  /** A shop loyalty scheme that earns on top of the card (UK Clubcard, Nectar). */
  loyalty?: Loyalty;
  surcharge?: { text: string; source: string; checked: string };
}

/** A name like "Chick-fil-A" or "Arby's" as a pattern that also matches "CHICKFILA" or "ARBYS #123". */
export function namePattern(name: string): RegExp {
  const words = name
    .toLowerCase()
    .replace(/[.+]/g, ' ')
    .split(/[^a-z0-9&]+/)
    .filter(Boolean)
    .map((w) => w.replace(/&/g, '\\s*&?\\s*'));
  return new RegExp(`\\b${words.join("[\\s'’.-]*")}(?![a-z0-9])`);
}

export const simple = (category: CategoryId, names: string[]): Merchant[] => names.map((name) => ({ name, pattern: namePattern(name), category }));

