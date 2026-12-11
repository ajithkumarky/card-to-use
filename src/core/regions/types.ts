import type { BrandId, CategoryId, Network } from '../types';

export interface BrandRule {
  name: string;
  pattern: RegExp;
  category: CategoryId;
}

/** What differs by country in how a statement line becomes a category, a brand and a label. The US set lives in categories.ts. */
export interface RegionRules {
  brands: Partial<Record<BrandId, BrandRule>>;
  /** Brands that take only some card networks. */
  accepts: Partial<Record<BrandId, Network[]>>;
  /** Name patterns tried after the directory, before the bank's own category. */
  merchantRules: [RegExp, CategoryId][];
  /** Bank category names in this country's exports. */
  bankRules: [RegExp, CategoryId][];
  /** Replacement category names ("Fuel" for gas). */
  labels: Partial<Record<CategoryId, string>>;
  /** Extra lines that are payments or money movement rather than purchases. */
  paymentPattern?: RegExp;
  notPurchasePattern?: RegExp;
}
