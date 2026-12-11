import { useMemo, useState } from 'react';
import { BRANDS, brandOf, categorize, merchantKey } from '../../core/categories';
import { programs } from '../../core/catalog';
import { centsPerPoint, rateFor } from '../../core/recommend';
import { CATEGORY_IDS, type BrandId, type Card, type CategoryId, type PointMode, type Transaction } from '../../core/types';
import { cleanMerchant, rateText, money } from '../format';
import { label, Mini } from './shared';
import { REGION } from '../../core/region';

interface MerchantsProps {
  transactions: Transaction[];
  held: Card[];
  mode: PointMode;
  overrides: Record<string, CategoryId>;
  onOverride: (key: string, c: CategoryId) => void;
  /** Merchant keys left out of every total. */
  removed: string[];
  onRemove: (key: string) => void;
  /** Puts one merchant back, or all of them when no key is given. */
  onRestore: (key?: string) => void;
}

/** The held card that pays most per dollar for one merchant, ignoring caps. */
function bestFor(held: Card[], cat: CategoryId, brand: BrandId | undefined, mode: PointMode) {
  let best: { card: Card; rate: number; cents: number } | undefined;
  for (const card of held) {
    const rate = rateFor(card, cat, brand).rate;
    const cents = rate * centsPerPoint(card, programs, mode);
    if (!best || cents > best.cents || (cents === best.cents && card.program === 'cash' && best.card.program !== 'cash')) best = { card, rate, cents };
  }
  return best;
}

export function MerchantsView({ transactions, held, mode, overrides, onOverride, removed, onRemove, onRestore }: MerchantsProps) {
  const [query, setQuery] = useState('');
  const merchants = useMemo(() => {
    const groups = new Map<string, { key: string; name: string; count: number; spend: number; bank: string }>();
    for (const t of transactions) {
      const key = merchantKey(t.description);
      const g = groups.get(key) ?? { key, name: t.description, count: 0, spend: 0, bank: t.bankCategory };
      g.count++;
      g.spend += t.amount;
      groups.set(key, g);
    }
    return [...groups.values()].sort((a, b) => b.spend - a.spend);
  }, [transactions]);
  const gone = new Set(removed);
  const hidden = merchants.filter((m) => gone.has(m.key));
  const kept = merchants.filter((m) => !gone.has(m.key));
  const q = query.trim().toLowerCase();
  const matches = q ? kept.filter((m) => m.name.toLowerCase().includes(q) || m.key.includes(q)) : kept;
  const shown = q ? matches : matches.slice(0, 60);
  return (
    <section>
      <h2>Which card to use at each merchant</h2>
      <p className="sub">
        Issuers reward by a merchant code that bank exports leave out, so the app sorts by merchant name and your bank’s category. Fix any merchant and every
        purchase from it moves. The best card ignores yearly caps; the Which card where tab accounts for them.
      </p>
      <label className="find">
        Find a merchant
        <input type="search" value={query} placeholder={`Like ${REGION.examples.slice(0, 3).join(', ')}`} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <p className="note">
        {q
          ? `${matches.length} of ${kept.length} merchants match.`
          : kept.length > 60
            ? `Showing your top 60 of ${kept.length} merchants by spend. Search to find the rest.`
            : `${kept.length} merchants.`}
        {' '}Remove a line to leave that merchant out of every total, like a transfer or a one-off purchase.
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr><th>Merchant</th><th className="n">Purchases</th><th className="n">Spent</th><th>Category</th><th>Best card</th><th><span className="sr-only">Remove</span></th></tr>
          </thead>
          <tbody>
            {shown.map((m) => {
              const cat = categorize(m.name, m.bank, overrides);
              const brand = brandOf(m.name, cat);
              const best = bestFor(held, cat, brand, mode);
              return (
                <tr key={m.key}>
                  <td>
                    <span title={m.name}>{cleanMerchant(m.name)}</span>
                    {brand && <small className="tag" title={`Counts toward ${BRANDS[brand].name} bonuses`}>{BRANDS[brand].name}</small>}
                  </td>
                  <td className="n">{m.count}</td>
                  <td className="n">{money(m.spend)}</td>
                  <td>
                    <select aria-label={`Category for ${m.name}`} value={cat} onChange={(e) => onOverride(m.key, e.target.value as CategoryId)}>
                      {CATEGORY_IDS.map((k) => <option key={k} value={k}>{label(k)}</option>)}
                    </select>
                  </td>
                  <td>
                    {best ? (
                      <span className="bestcard">
                        <Mini card={best.card} />
                        <span>
                          {best.card.name}
                          <small>{rateText(best.card, best.rate, programs, mode)}</small>
                        </span>
                      </span>
                    ) : (
                      <span className="note">Add your cards</span>
                    )}
                  </td>
                  <td>
                    <button className="rm" title="Remove this line" aria-label={`Remove ${m.name}`} onClick={() => onRemove(m.key)}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {q && !matches.length && <p className="note">No merchant in your file matches “{query}”.</p>}
      {hidden.length > 0 && (
        <details className="removed">
          <summary>
            {hidden.length} removed merchant{hidden.length === 1 ? '' : 's'}, {money(hidden.reduce((a, m) => a + m.spend, 0))} left out of the totals
          </summary>
          <ul>
            {hidden.map((m) => (
              <li key={m.key}>
                <span>{m.name} <small>{money(m.spend)}</small></span>
                <button className="linkish" onClick={() => onRestore(m.key)}>Put back</button>
              </li>
            ))}
          </ul>
          <button className="btn ghost" onClick={() => onRestore()}>Put them all back</button>
        </details>
      )}
    </section>
  );
}
