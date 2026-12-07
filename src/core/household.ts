import { earnedWith, type Programs } from './recommend';
import type { Card, PointMode } from './types';

export type CardOwner = 'me' | 'partner' | 'both';
export type HouseholdView = 'all' | 'me' | 'partner';

/**
 * Household (Player 1 + Player 2) configuration. Completely opt-in so solo users never see extra UI.
 */
export interface HouseholdConfig {
  enabled: boolean;
  /** Friendly label for Player 2 (default "Partner", max 20 chars). */
  partnerLabel: string;
  /** Ownership per held card ID. Missing entries default to 'me'. */
  owners: Record<string, CardOwner>;
  /** Card IDs held as TWO separate accounts (e.g. both pay the annual fee rather than 1 primary + AU). */
  duplicates: string[];
}

export const DEFAULT_HOUSEHOLD: HouseholdConfig = {
  enabled: false,
  partnerLabel: 'Partner',
  owners: {},
  duplicates: [],
};

export function ownerOf(h: HouseholdConfig, cardId: string): CardOwner {
  return h.owners[cardId] ?? 'me';
}

/** Filters held cards to a single household member's physical wallet, or returns all cards for combined views. */
export function cardsForPerson(held: Card[], h: HouseholdConfig, who: HouseholdView): Card[] {
  if (!h.enabled || who === 'all') return held;
  return held.filter((c) => {
    const o = ownerOf(h, c.id);
    return o === 'both' || o === who;
  });
}

/**
 * Swaps 'me' <-> 'partner' across card ownership so scanning a QR code on Partner's phone
 * immediately aligns "Me" to their own physical wallet.
 */
export function swapHouseholdForPartner(h: HouseholdConfig): HouseholdConfig {
  const owners: Record<string, CardOwner> = {};
  for (const [id, owner] of Object.entries(h.owners)) {
    owners[id] = owner === 'me' ? 'partner' : owner === 'partner' ? 'me' : 'both';
  }
  return {
    enabled: h.enabled,
    partnerLabel: 'Partner',
    owners,
    duplicates: [...h.duplicates],
  };
}

export interface HouseholdOverlap {
  kind: 'duplicate' | 'redundant';
  cards: Card[];
  feeWaste: number;
  message: string;
}

/**
 * Detects duplicate or overlapping annual fees across a 2-person household:
 * 1. Exact duplicate fee-paying accounts (both hold separate accounts of the same card).
 * 2. Cross-partner redundant fee cards whose incremental household value is below their annual fee
 *    because the other person already carries a strong card in the same categories.
 */
export function detectHouseholdOverlaps(
  held: Card[],
  h: HouseholdConfig,
  spend: Map<string, number>,
  programs: Programs,
  mode: PointMode,
): HouseholdOverlap[] {
  if (!h.enabled || held.length < 2) return [];
  const out: HouseholdOverlap[] = [];
  const p2 = h.partnerLabel || 'Partner';

  // 1. Exact duplicate annual-fee accounts
  for (const c of held) {
    if (c.annualFee > 0 && ownerOf(h, c.id) === 'both' && h.duplicates.includes(c.id)) {
      out.push({
        kind: 'duplicate',
        cards: [c],
        feeWaste: c.annualFee,
        message: `Both you and ${p2} pay $${c.annualFee}/yr for ${c.name}. Consolidating to one account + an authorized user can save up to $${c.annualFee}/yr.`,
      });
    }
  }

  // 2. Cross-partner redundant annual-fee cards (when spend data is available)
  if (spend.size > 0) {
    const full = earnedWith(spend, held, programs, mode).total;
    const meCards = held.filter((c) => ownerOf(h, c.id) === 'me');
    const p2Cards = held.filter((c) => ownerOf(h, c.id) === 'partner');
    if (meCards.length && p2Cards.length) {
      for (const c of held) {
        const owner = ownerOf(h, c.id);
        if (c.annualFee <= 0 || owner === 'both') continue;
        const without = earnedWith(
          spend,
          held.filter((x) => x.id !== c.id),
          programs,
          mode,
        ).total;
        const adds = full - without;
        if (adds < c.annualFee) {
          const otherHasBetter = (owner === 'me' ? p2Cards : meCards).some((other) => {
            const sharedCats = Object.keys(c.rates).filter((k) => (other.rates[k as keyof typeof other.rates]?.rate ?? 0) > 0);
            return sharedCats.length > 0 || other.base >= c.base;
          });
          if (otherHasBetter) {
            const short = Math.round(c.annualFee - adds);
            const who = owner === 'me' ? 'Your' : `${p2}’s`;
            out.push({
              kind: 'redundant',
              cards: [c],
              feeWaste: short,
              message: `${who} ${c.name} ($${c.annualFee}/yr) only adds $${Math.round(adds)}/yr over the rest of your household wallet — roughly $${short}/yr short of its fee.`,
            });
          }
        }
      }
    }
  }

  return out;
}
