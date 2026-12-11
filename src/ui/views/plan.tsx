import { BRANDS, BRAND_ACCEPTS } from '../../core/categories';
import { programs } from '../../core/catalog';
import { rotatingBonus, type Plan } from '../../core/recommend';
import { type Card, type CategoryId, type PointMode } from '../../core/types';
import { rateText, money } from '../format';
import { StaleNotice } from '../rotatingNotice';
import { label, shortDate, Mini } from './shared';

/**
 * Puts each brand row (Whole Foods) right under its category's row (Groceries), and sorts the groups by their
 * combined spend, so a brand split reads as part of its category instead of a second, look-alike row.
 */
function grouped(rows: Plan['categories']): { p: Plan['categories'][number]; child: boolean; split: boolean }[] {
  const groups = new Map<CategoryId, Plan['categories']>();
  for (const r of rows) groups.set(r.category, [...(groups.get(r.category) ?? []), r]);
  const total = (g: Plan['categories']) => g.reduce((a, r) => a + r.yearlySpend, 0);
  return [...groups.values()]
    .sort((x, y) => total(y) - total(x))
    .flatMap((g) => {
      const parent = g.find((r) => !r.brand);
      const brands = g.filter((r) => r.brand).sort((x, y) => y.yearlySpend - x.yearlySpend);
      if (!parent) return brands.map((p) => ({ p, child: false, split: false }));
      return [{ p: parent, child: false, split: brands.length > 0 }, ...brands.map((p) => ({ p, child: true, split: false }))];
    });
}

export function PlanView({ plan, held, mode, versus, onRotating }: { plan: Plan; held: Card[]; mode: PointMode; versus: string; onRotating: () => void }) {
  if (!held.length) return <p>Add the cards you hold on the My cards tab.</p>;
  const max = Math.max(1, ...plan.categories.map((c) => c.yearlySpend));
  const rotators = held.filter((c) => c.rotating);
  return (
    <section>
      <h2 className="hide-phone">Which card to use for each category</h2>
      <p className="sub hide-phone">Biggest spending first. Each row shows the card that earns most, where caps run out, what it earns a year, and the gain compared with {versus}.</p>
      {rotators.map((c) => {
        const r = c.rotating!;
        if (r.stale && !r.categories.length) return <StaleNotice key={c.id} card={c} onSet={onRotating} />;
        const bonus = rotatingBonus(c, plan, programs, mode);
        return (
          <div className="flag" key={c.id}>
            <StaleNotice card={c} onSet={onRotating} />
            <b>⚠ Rotating {r.rate}% on {c.name}</b>,{' '}
            {r.categories.length ? (
              <>
                {r.quarter}: {r.categories.map(label).join(', ')}
                {r.offer?.extras.length ? ` (also ${r.offer.extras.join(', ')}, which the app doesn’t track)` : ''}. Activate it first
                {r.offer?.activateBy ? ` by ${shortDate(r.offer.activateBy)}` : ''}; {r.rate}% only covers the first {money(r.quarterlyCap)} of the quarter. It could add about{' '}
                {money(bonus)} this quarter over the plan below. Not counted in the yearly figures because the categories change.
              </>
            ) : (
              <>
                categories change every quarter. Check {c.issuer}’s site for this quarter’s list, then{' '}
                <button className="btn ghost" style={{ minHeight: 32, padding: '2px 10px' }} onClick={onRotating}>
                  set them on My cards
                </button>
              </>
            )}
          </div>
        );
      })}
      <div className="board">
        {grouped(plan.categories).map(({ p, child, split }) => {
          const delta = p.earned - p.baseline;
          return (
            <div className={`row${child ? ' child' : ''}`} key={`${p.category}-${p.brand ?? ''}`}>
              <div className="cat">
                {p.brand ? BRANDS[p.brand].name : split ? `${label(p.category)}, other stores` : label(p.category)}
                <small>
                  {p.brand && !child ? `${label(p.category)} · ` : ''}
                  {money(p.yearlySpend)} a year
                </small>
                <div className="bar" role="img" aria-label={`${Math.round((p.yearlySpend / max) * 100)}% of your biggest category`}>
                  <i style={{ width: `${((p.yearlySpend / max) * 100).toFixed(1)}%` }} />
                </div>
              </div>
              <div className="pick">
                {p.segments.map((g, i) => (
                  <div className="seg" key={`${g.card.id}-${i}`}>
                    <Mini card={g.card} />
                    <span>
                      <b>{g.card.name}</b>
                      <br />
                      {rateText(g.card, g.rate, programs, mode)}
                      {p.segments.length > 1 && ` on ${i === 0 ? 'the first' : 'the next'} ${money(g.spend)}`}
                    </span>
                  </div>
                ))}
                {!p.segments.length && (
                  <span className="note">
                    None of your cards works here{p.brand && BRAND_ACCEPTS[p.brand] ? `: ${BRANDS[p.brand].name} takes only ${BRAND_ACCEPTS[p.brand]!.map((n) => (n === 'visa' ? 'Visa' : n)).join(', ')} cards` : ''}.
                    These purchases earn nothing in the plan. Bring a card that is taken there.
                  </span>
                )}
                {p.runnerUp && (
                  <span className="note">
                    Next best: {p.runnerUp.card.name}, {rateText(p.runnerUp.card, p.runnerUp.rate, programs, mode)}
                  </span>
                )}
              </div>
              <div className="val">
                <b>{money(p.earned)}</b>
                <span className="note">earned a year</span>
                {delta >= 1 ? <small>+{money(delta)} vs now</small> : <span className="note">same as now</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
