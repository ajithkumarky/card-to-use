import { useMemo } from 'react';
import { libraryCards, programs } from '../core/catalog';
import { combineFiles, missingColumns, monthsCovered, toTransactions } from '../core/parse';
import { buildPlan, earnedWith, yearlySpendByGroup } from '../core/recommend';
import { localQuarter, offerFor, quarterLabel, staleness, type RotatingFeed } from '../core/rotating';
import type { Card, CategoryId, PointMode } from '../core/types';
import { categorize, withoutMerchants } from '../core/categories';
import { applyChoices, type Choices } from '../core/choices';
import type { Statement } from './statements';

export const QUARTER = localQuarter();
/** Saved ticks are kept per quarter ("discover-it@2026-Q4") so last quarter's choices don't carry over. */
export const tickKey = (id: string) => `${id}@${QUARTER}`;

export interface AnalysisInput {
  statements: Statement[];
  held: string[];
  custom: Card[];
  rotating: Record<string, CategoryId[]>;
  choices: Choices;
  overrides: Record<string, CategoryId>;
  removed: string[];
  cardLabels: Record<string, string>;
  mode: PointMode;
  monthsOverride: number | null;
  feed: RotatingFeed;
  /** The person's own cents-per-point values. The catalog is updated in place, so this only tells the memos to recompute. */
  values?: Record<string, number>;
}

/** Everything derived from the person's statements, cards and settings: the card list, the plan and what each card adds. Pure memoized maths. */
export function useAnalysis({ statements, held, custom, rotating, choices, overrides, removed, cardLabels, mode, monthsOverride, feed, values }: AnalysisInput) {
  const allCards = useMemo(
    () =>
      [...libraryCards, ...custom].map((c) => {
        if (!c.rotating) return c;
        const offer = offerFor(feed, c.id, QUARTER);
        // Your own ticks for this quarter win, then the issuer's list, then older ticks saved before quarters were tracked.
        const categories = rotating[tickKey(c.id)] ?? offer?.categories ?? rotating[c.id] ?? c.rotating.categories;
        const stale = rotating[tickKey(c.id)] ? undefined : staleness(feed, c.id, QUARTER);
        return { ...c, rotating: { ...c.rotating, categories, offer, stale, quarter: quarterLabel(QUARTER) } };
      }),
    [custom, rotating, feed],
  );
  const perFile = useMemo(() => statements.map((s) => toTransactions(s.file, s.cols, s.negative)), [statements]);
  const combined = useMemo(() => combineFiles(perFile), [perFile]);
  const allTransactions = combined.transactions;
  const fileRows = statements.map((s, i) => ({ id: s.id, name: s.name, purchases: perFile[i] ?? [], needsColumns: missingColumns(s.cols).length > 0 }));
  // Merchants removed in the merchant table are left out of every total. The period still counts all of the file.
  const transactions = useMemo(() => withoutMerchants(allTransactions, removed), [allTransactions, removed]);
  // Spend by category, so a card that picks your top category itself (Citi Custom Cash) can be modeled.
  const spendByCat = useMemo(() => {
    const out: Partial<Record<CategoryId, number>> = {};
    for (const t of transactions) {
      const c = categorize(t.description, t.bankCategory, overrides);
      out[c] = (out[c] ?? 0) + t.amount;
    }
    return out;
  }, [transactions, overrides]);
  const heldCards = useMemo(
    () =>
      held
        .map((id) => allCards.find((c) => c.id === id))
        .filter((c): c is Card => !!c)
        .map((c) => applyChoices(c, choices[c.id], spendByCat)),
    [held, allCards, choices, spendByCat],
  );
  const months = monthsOverride ?? monthsCovered(allTransactions);
  const yearlySpend = useMemo(() => yearlySpendByGroup(transactions, months, overrides), [transactions, months, overrides]);
  const plan = useMemo(
    () => buildPlan({ transactions, months, held: heldCards, programs, mode, overrides, cardLabels }),
    [transactions, months, heldCards, mode, overrides, cardLabels, values],
  );
  // The same plan at the other point value, so the headline can say what it would be either way.
  const otherMode: PointMode = mode === 'cash' ? 'best' : 'cash';
  const otherPlan = useMemo(
    () => buildPlan({ transactions, months, held: heldCards, programs, mode: otherMode, overrides, cardLabels }),
    [transactions, months, heldCards, otherMode, overrides, cardLabels, values],
  );
  // What each held card adds over the rest of the wallet. My cards and the annual-fee check both judge fees by this.
  const adds = useMemo(() => {
    const all = earnedWith(yearlySpend, heldCards, programs, mode).total;
    return new Map(heldCards.map((c) => [c.id, all - earnedWith(yearlySpend, heldCards.filter((h) => h.id !== c.id), programs, mode).total]));
  }, [yearlySpend, heldCards, mode, values]);

  return { allCards, combined, allTransactions, fileRows, transactions, heldCards, months, yearlySpend, plan, otherMode, otherPlan, adds };
}
