import { useMemo, useState } from 'react';
import { advise, solveMinimalistWallets, type FeeCap, type Suggestion, type WalletScope } from '../core/advisor';
import { programs } from '../core/catalog';
import { detectHouseholdOverlaps, type HouseholdConfig } from '../core/household';
import type { Card, PointMode } from '../core/types';
import { fullName, usd } from './format';
import { ShareSetupButton } from './setupCard';
import { track } from './usage';
import { Mini } from './views';

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${usd(Math.abs(n))}`;
const monthName = (asOf: string) => new Date(`${asOf}-15T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

function offerText(c: Card): string {
  const b = c.bonus!;
  const amount = b.unit === 'match' ? 'Cash back matched at the end of the first year' : b.unit === 'dollars' ? usd(b.amount) : `${b.amount.toLocaleString('en-US')} ${c.program === 'cash' ? 'points' : 'points or miles'}`;
  const extra = b.extraDollars ? ` plus a ${usd(b.extraDollars)} credit` : '';
  const spend = b.spend ? ` after ${usd(b.spend)} in ${b.months} months` : '';
  return `${amount}${extra}${spend}`;
}

function AddRow({ s, rank }: { s: Suggestion; rank: number }) {
  const c = s.cards[0];
  const w = s.welcome;
  return (
    <li className="sug">
      <Mini card={c} />
      <div>
        <p className="sug-head">
          <b>
            {rank}. {fullName(c)}
          </b>
          <span className={`sug-v ${s.ongoing >= 0 ? 'pos' : 'neg'}`}>{signed(s.ongoing)} a year</span>
        </p>
        <p className="sug-why">
          Earns {usd(s.extraRewards)} more a year than your current cards would on the same spending
          {s.extraFees ? `, less its ${usd(s.extraFees)} annual fee` : ', with no annual fee'}.
        </p>
        {c.bonus && w ? (
          <p className="sug-why">
            <b>First year {signed(s.firstYear)}.</b> Welcome offer: {offerText(c)}, worth about {usd(w.value)}
            {c.bonus.firstYearFee === 0 ? ', and no fee the first year' : ''}.{' '}
            {w.reachable === false
              ? `Your usual spending in ${c.bonus.months} months is about ${usd(w.windowSpend)}, short of the minimum, so it isn’t counted.`
              : w.reachable
                ? `Your usual spending in ${c.bonus.months} months, about ${usd(w.windowSpend)}, covers the minimum if it goes on this card.`
                : ''}{' '}
            <a href={c.bonus.source} target="_blank" rel="noopener noreferrer">
              Offer as listed {monthName(c.bonus.asOf)}
            </a>
            .
          </p>
        ) : (
          <p className="sug-why">No public welcome offer on file for this card.</p>
        )}
      </div>
    </li>
  );
}

export function SuggestionsView({ spend, held, library, mode, household }: { spend: Map<string, number>; held: Card[]; library: Card[]; mode: PointMode; household?: HouseholdConfig }) {
  const [business, setBusiness] = useState(false);
  const [order, setOrder] = useState<'ongoing' | 'firstYear'>('ongoing');
  const [scope, setScopeState] = useState<WalletScope>(() => (held.length >= 3 ? 'held' : 'catalog'));
  const [maxFee, setMaxFeeState] = useState<FeeCap>(null);
  const [focusSize, setFocusSize] = useState<1 | 2 | 3 | 'all'>('all');

  const setScope = (next: WalletScope) => {
    setScopeState(next);
    track({ event: 'solver', detail: next });
  };
  const setMaxFee = (next: FeeCap) => {
    setMaxFeeState(next);
    if (next === 0) track({ event: 'solver', detail: 'fee0' });
    else if (next === 150) track({ event: 'solver', detail: 'fee150' });
  };

  const advice = useMemo(() => advise({ spend, held, library, programs, mode, includeBusiness: business }), [spend, held, library, mode, business]);
  const minimalist = useMemo(
    () => solveMinimalistWallets({ spend, held, library, programs, mode, scope, maxFee, includeBusiness: business }),
    [spend, held, library, mode, scope, maxFee, business],
  );
  const overlaps = useMemo(
    () => (household?.enabled ? detectHouseholdOverlaps(held, household, spend, programs, mode) : []),
    [household, held, spend, mode],
  );
  const shownRows = focusSize === 'all' ? minimalist.rows : minimalist.rows.filter((r) => r.size === focusSize);
  const sweetSpot = minimalist.rows.find((r) => r.size === 2) ?? minimalist.rows[0];
  const adds = [...advice.adds].sort((a, b) => b[order] - a[order]).slice(0, 5);
  const yearly = [...spend.values()].reduce((a, v) => a + v, 0);
  const worthIt = adds.filter((s) => s[order] > 0);

  return (
    <section className="suggest">
      <h2>Cards to consider</h2>
      <p className="sub">
        Worked out in your browser from about {usd(yearly)} a year of spending and the {library.length} cards in the catalog. “A year” is what a card is worth
        every year: the extra rewards over your current cards, less its annual fee. The first year adds a welcome offer when your usual spending reaches its
        minimum in time.
      </p>
      <div className="modebar">
        <label htmlFor="sug-order">Rank by</label>
        <select id="sug-order" value={order} onChange={(e) => setOrder(e.target.value as 'ongoing' | 'firstYear')}>
          <option value="ongoing">Value every year</option>
          <option value="firstYear">First-year value, with welcome offers</option>
        </select>
        <label className="ck">
          <input type="checkbox" checked={business} onChange={(e) => setBusiness(e.target.checked)} />
          Include business cards
        </label>
      </div>

      <h3>Best card to add</h3>
      {worthIt.length ? (
        <ol className="suglist">
          {adds.map((s, i) => <AddRow key={s.cards[0].id} s={s} rank={i + 1} />)}
        </ol>
      ) : (
        <p className="note">At your spending, no listed card adds more than its annual fee to the cards you hold.</p>
      )}

      {overlaps.length > 0 && (
        <div className="hh-overlaps" role="region" aria-label="Household annual-fee overlaps">
          <h3>Household fee overlaps</h3>
          <ul>
            {overlaps.map((o, i) => (
              <li key={`${o.kind}-${o.cards[0]?.id ?? i}`}>
                <b>{o.kind === 'duplicate' ? 'Duplicate annual fee:' : 'Overlapping household fee:'}</b> {o.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <h3>Minimalist wallet solver</h3>
      <p className="note">
        See how few cards you actually need to carry. Your current {held.length} card{held.length === 1 ? '' : 's'} net <b>{usd(advice.current.net)} a year</b> after{' '}
        {usd(advice.current.fees)} in fees ({minimalist.current.blendedPct.toFixed(1)}% back).
      </p>
      <div className="solver-controls">
        <div className="seg" role="group" aria-label="Card pool">
          <button type="button" className={scope === 'held' ? 'on' : ''} onClick={() => setScope('held')} disabled={held.length === 0}>
            From my cards
          </button>
          <button type="button" className={scope === 'catalog' ? 'on' : ''} onClick={() => setScope('catalog')}>
            Whole catalog
          </button>
        </div>
        <div className="seg" role="group" aria-label="Annual fee budget">
          <button type="button" className={maxFee === 0 ? 'on' : ''} onClick={() => setMaxFee(0)}>
            $0 fees
          </button>
          <button type="button" className={maxFee === 150 ? 'on' : ''} onClick={() => setMaxFee(150)}>
            Up to $150
          </button>
          <button type="button" className={maxFee === null ? 'on' : ''} onClick={() => setMaxFee(null)}>
            Any fee
          </button>
        </div>
        <div className="seg" role="group" aria-label="Number of cards to carry">
          <button type="button" className={focusSize === 'all' ? 'on' : ''} onClick={() => setFocusSize('all')}>
            Compare 1–3
          </button>
          {([1, 2, 3] as const).map((n) => (
            <button key={n} type="button" className={focusSize === n ? 'on' : ''} onClick={() => setFocusSize(n)}>
              {n}
            </button>
          ))}
        </div>
      </div>

      {sweetSpot && scope === 'held' && held.length > sweetSpot.size && (
        <p className="solver-hero" role="status">
          Carry <b>{sweetSpot.size} card{sweetSpot.size === 1 ? '' : 's'}</b> instead of {held.length}: capture <b>{sweetSpot.capturePct}%</b> of your best net value
          {sweetSpot.feeSavings > 0 ? ` while cutting ${usd(sweetSpot.feeSavings)}/yr in annual fees` : ''}.
        </p>
      )}

      {minimalist.rows.length > 0 && (
        <div className="pareto" aria-label="Net rewards by wallet size">
          {minimalist.rows.map((r) => (
            <div className="pareto-row" key={`bar-${r.size}`}>
              <span className="pareto-lbl">{r.size} card{r.size === 1 ? '' : 's'}</span>
              <span className="pareto-track">
                <span className="pareto-fill" style={{ width: `${Math.max(4, r.capturePct)}%` }} />
              </span>
              <span className="pareto-val">
                <b>{usd(r.net)}/yr</b> <small>({r.capturePct}%)</small>
              </span>
            </div>
          ))}
          {held.length > 0 && (
            <div className="pareto-row current">
              <span className="pareto-lbl">Current ({held.length})</span>
              <span className="pareto-track">
                <span
                  className="pareto-fill cur"
                  style={{ width: `${Math.max(4, Math.min(100, Math.round((Math.max(0, minimalist.current.net) / minimalist.referenceNet) * 100)))}%` }}
                />
              </span>
              <span className="pareto-val">
                <b>{usd(minimalist.current.net)}/yr</b> <small>({usd(minimalist.current.fees)} fees)</small>
              </span>
            </div>
          )}
        </div>
      )}

      {shownRows.length > 0 ? (
        <div className="wallets">
          {shownRows.map((w) => (
            <div className="wallet" key={`${scope}-${maxFee ?? 'any'}-${w.size}`}>
              <div className="wallet-head">
                <p className="eyebrow">
                  {w.size} card{w.size === 1 ? '' : 's'} · {w.capturePct}% of max
                </p>
                <ShareSetupButton
                  cards={w.cards}
                  mode={mode}
                  title={`My ${w.size}-Card Setup`}
                  blendedPct={w.blendedPct}
                  capturePct={w.capturePct}
                  label="Share PNG"
                  compact
                />
              </div>
              <ul>
                {w.cards.map((c) => (
                  <li key={c.id}>
                    <Mini card={c} /> {fullName(c)}
                    {scope === 'catalog' && held.some((h) => h.id === c.id) && <small> (you have it)</small>}
                  </li>
                ))}
              </ul>
              <p>
                <b>{usd(w.net)} a year</b> after {usd(w.fees)} in fees ({signed(w.deltaVsCurrent)} vs now · {w.blendedPct.toFixed(1)}% back)
                {scope === 'catalog' && w.firstYear > w.net ? `. About ${usd(w.firstYear)} first year with reachable bonuses.` : '.'}
              </p>
              {w.dropped.length > 0 && (
                <p className="note wallet-dropped">
                  Skip or sock-drawer: {w.dropped.map((c) => c.name).join(', ')}
                  {w.feeSavings > 0 ? ` (saves ${usd(w.feeSavings)}/yr in fees)` : ''}.
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="note">
          No {focusSize === 'all' ? '' : `${focusSize}-card `}combo fits under {maxFee === 0 ? '$0 in annual fees' : `${usd(maxFee ?? 0)} in fees`} in{' '}
          {scope === 'held' ? 'your current cards — try Whole catalog or raise the fee cap.' : 'this filter.'}
        </p>
      )}

      {advice.keep.length > 0 && (
        <>
          <h3>Is each annual fee worth it?</h3>
          <p className="note">
            What each card with a fee adds over your other cards on the same spending. Credits, lounge access, free nights and insurance aren’t counted, so
            a card can be worth keeping for those.
          </p>
          <ul className="suglist plain">
            {advice.keep.map((k) => (
              <li className="sug" key={k.card.id}>
                <Mini card={k.card} />
                <div>
                  <p className="sug-head">
                    <b>{fullName(k.card)}</b>
                    <span className={`sug-v ${k.adds >= k.fee ? 'pos' : 'neg'}`}>{k.adds >= k.fee ? 'Pays for itself' : `Short by ${usd(k.fee - k.adds)}`}</span>
                  </p>
                  <p className="sug-why">
                    Adds {usd(k.adds)} a year in rewards; the fee is {usd(k.fee)}.
                    {k.adds < k.fee && ' Unless you use its benefits, a no-fee version from the same bank may serve you better.'}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="note">
        Not financial advice. Welcome offers change often and depend on your history with the bank; check the issuer’s page before applying. Opening
        cards affects your credit.
      </p>
    </section>
  );
}
