import { useMemo, useState, type FormEvent } from 'react';
import { BRANDS, CATEGORY_LABELS, brandOf, categorize, merchantKey } from '../core/categories';
import { checkedOn, programs } from '../core/catalog';
import type { ColumnMap, ParsedFile } from '../core/parse';
import { centsPerPoint, matchCardLabel, rateFor, rotatingBonus, type Plan } from '../core/recommend';
import { CATEGORY_IDS, type BrandId, type Card, type CategoryId, type PointMode, type ProgramId, type Transaction } from '../core/types';
import { officialSite } from '../core/issuers';
import { cleanMerchant, fullName, rateText, usd } from './format';
import { StaleNotice } from './rotatingNotice';
import type { Choices } from '../core/choices';
import { COLUMN_HELP, sampleValues } from './columnGuide';

const label = (c: CategoryId) => CATEGORY_LABELS[c];
/** "2026-12-14" → "Dec 14". */
const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function Mini({ card }: { card: Card }) {
  return <span className="mini" style={{ background: card.color }} aria-hidden="true" />;
}

export function CardArt({ card }: { card: Card }) {
  return (
    <div className={`cc${card.light ? ' lt' : ''}`} style={{ background: `linear-gradient(135deg, ${card.color}, color-mix(in srgb, ${card.color} 70%, #000))` }}>
      <div className="chip" />
      <div>
        <div className="nm">{card.name}</div>
        <div className="is">{card.issuer}</div>
      </div>
    </div>
  );
}

/** Cards grouped by issuer, in catalog order. */
function byIssuer(cards: Card[]): [string, Card[]][] {
  const groups = new Map<string, Card[]>();
  for (const c of cards) groups.set(c.issuer, [...(groups.get(c.issuer) ?? []), c]);
  return [...groups.entries()];
}

interface PickerProps {
  cards: Card[];
  held: string[];
  onDone: (ids: string[]) => void;
  doneLabel?: string;
  intro?: string;
}

/** Widely held cards, offered as one-tap picks before any searching. */
const POPULAR = [
  'chase-sapphire-preferred', 'chase-freedom-unlimited', 'chase-prime-visa', 'amex-gold', 'amex-platinum', 'amex-blue-cash-preferred',
  'capital-one-venture-x', 'capital-one-savor', 'capital-one-quicksilver', 'citi-double-cash', 'citi-custom-cash', 'costco-anywhere-visa',
  'discover-it', 'wells-fargo-active-cash', 'usbank-cash-plus',
];

export function CardPicker({ cards, held, onDone, doneLabel = 'Show my recommendations', intro }: PickerProps) {
  const [picked, setPicked] = useState<string[]>(held);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? cards.filter((c) => [fullName(c).toLowerCase(), ...c.aliases].some((a) => a.includes(q))) : cards;
  const toggle = (id: string, on: boolean) => setPicked((p) => (on ? (p.includes(id) ? p : [...p, id]) : p.filter((x) => x !== id)));
  const mine = picked.map((id) => cards.find((c) => c.id === id)).filter((c): c is Card => !!c);
  const popular = POPULAR.map((id) => cards.find((c) => c.id === id)).filter((c): c is Card => !!c && !picked.includes(c.id));
  const box = (c: Card, withIssuer = false) => (
    <label className="ck" key={c.id}>
      <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => toggle(c.id, e.target.checked)} />
      <Mini card={c} />
      <span>{withIssuer ? fullName(c) : c.name}</span>
    </label>
  );
  return (
    <section className="form picker">
      <h3>Which cards do you hold?</h3>
      <p className="note">{intro ?? 'Search for each card you have, or tap a popular one. Cards that aren’t listed can be added on My cards.'}</p>
      <label className="find big">
        Find a card
        <input type="search" autoComplete="off" value={query} placeholder="Name or issuer, like Sapphire, Gold or Venture" onChange={(e) => setQuery(e.target.value)} />
      </label>
      {mine.length > 0 && (
        <div className="mine" aria-label="Cards you picked">
          {mine.map((c) => (
            <button key={c.id} className="pill on" onClick={() => toggle(c.id, false)} aria-label={`Remove ${fullName(c)}`}>
              <Mini card={c} /> {fullName(c)} <span aria-hidden="true">✕</span>
            </button>
          ))}
        </div>
      )}
      {q ? (
        <>
          <div className="checks">{shown.map((c) => box(c, true))}</div>
          {!shown.length && <p className="note">No listed card matches “{query}”.</p>}
        </>
      ) : (
        <>
          {popular.length > 0 && (
            <>
              <p className="pick-head">Popular cards</p>
              <div className="chips">
                {popular.map((c) => (
                  <button key={c.id} className="pill" onClick={() => toggle(c.id, true)}>
                    <Mini card={c} /> {fullName(c)} <span aria-hidden="true">＋</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <p className="pick-head">Or browse by bank</p>
          {byIssuer(cards).map(([issuer, group]) => {
            const n = group.filter((c) => picked.includes(c.id)).length;
            return (
              <details className="issuer" key={issuer}>
                <summary>
                  {issuer} <small>{group.length} card{group.length === 1 ? '' : 's'}{n ? ` · ${n} picked` : ''}</small>
                </summary>
                <div className="checks">{group.map((c) => box(c))}</div>
              </details>
            );
          })}
        </>
      )}
      <div className="picker-done">
        <button className="btn" disabled={!picked.length} aria-describedby={picked.length ? undefined : 'pick-hint'} onClick={() => onDone(picked)}>
          {picked.length ? `${doneLabel} (${picked.length})` : doneLabel}
        </button>
        {!picked.length && <span className="note" id="pick-hint">Pick at least one card first.</span>}
      </div>
    </section>
  );
}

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
      <h2>Which card to use for each category</h2>
      <p className="sub">Biggest spending first. Each row shows the card that earns most, where caps run out, what it earns a year, and the gain compared with {versus}.</p>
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
                {r.offer?.activateBy ? ` by ${shortDate(r.offer.activateBy)}` : ''}; {r.rate}% only covers the first {usd(r.quarterlyCap)} of the quarter. It could add about{' '}
                {usd(bonus)} this quarter over the plan below. Not counted in the yearly figures because the categories change.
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
                  {usd(p.yearlySpend)} a year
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
                      {p.segments.length > 1 && ` on ${i === 0 ? 'the first' : 'the next'} ${usd(g.spend)}`}
                    </span>
                  </div>
                ))}
                {p.runnerUp && (
                  <span className="note">
                    Next best: {p.runnerUp.card.name}, {rateText(p.runnerUp.card, p.runnerUp.rate, programs, mode)}
                  </span>
                )}
              </div>
              <div className="val">
                <b>{usd(p.earned)}</b>
                <span className="note">earned a year</span>
                {delta >= 1 ? <small>+{usd(delta)} vs now</small> : <span className="note">same as now</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

interface WalletProps {
  all: Card[];
  held: Card[];
  plan: Plan | null;
  /** What each held card adds over the rest of the wallet a year, the same figure the annual-fee check uses. */
  adds?: Map<string, number>;
  mode: PointMode;
  onHeld: (ids: string[]) => void;
  onCustom: (c: Card) => void;
  rotating: Record<string, CategoryId[]>;
  onRotating: (id: string, cats: CategoryId[]) => void;
  choices: Choices;
  onChoice: (id: string, picks: CategoryId[][]) => void;
}

/** Category pickers for a pick-your-category card (Cash+, Customized Cash, Custom Cash). */
function ChoicePicker({ card, picks, onChoice }: { card: Card; picks: CategoryId[][] | undefined; onChoice: (picks: CategoryId[][]) => void }) {
  const choice = card.choice!;
  const current = choice.tiers.map((t, i) => picks?.[i] ?? (choice.auto ? [] : t.defaults));
  const used = new Set(current.flat());
  const set = (i: number, j: number, v: string) =>
    onChoice(current.map((tier, k) => (k !== i ? tier : (Object.assign([...tier], { [j]: v }) as string[]).filter(Boolean) as CategoryId[])));
  return (
    <div className="choice">
      <b>{choice.auto ? 'Picks your top category ' : 'You pick the categories, '}{choice.period}.</b>
      {choice.tiers.map((t, i) =>
        Array.from({ length: t.count }, (_, j) => {
          const value = current[i][j] ?? '';
          return (
            <label key={`${i}-${j}`}>
              {t.rate}% {t.count > 1 ? `pick ${j + 1}` : 'category'}
              {t.cap ? <small> (first {usd(t.cap / (choice.period.includes('month') ? 12 : 4))} a {choice.period.includes('month') ? 'month' : 'quarter'})</small> : null}
              <select value={value} onChange={(e) => set(i, j, e.target.value)}>
                {choice.auto && <option value="">{card.picked?.length && !picks?.[i]?.length ? `Top in your file: ${label(card.pickedTiers?.[i]?.[0] ?? card.picked[0])}` : 'Your top category'}</option>}
                {t.options.map((o) => (
                  <option key={o} value={o} disabled={o !== value && used.has(o)}>
                    {label(o)}
                  </option>
                ))}
              </select>
            </label>
          );
        }),
      )}
    </div>
  );
}

/** At the top of My cards: this quarter's rotating categories and your chosen categories, one line per card. */
export function ThisQuarter({ held }: { held: Card[] }) {
  const rot = held.filter((c) => c.rotating);
  const picks = held.filter((c) => c.choice && c.picked?.length);
  if (!rot.length && !picks.length) return null;
  return (
    <section className="form quarter">
      <h3>Bonus categories right now</h3>
      <ul>
        {rot.map((c) => {
          const r = c.rotating!;
          return (
            <li key={c.id}>
              <Mini card={c} />
              <span>
                <b>{c.name}</b> {r.rate}% {r.quarter}:{' '}
                {r.offer ? r.offer.title : r.categories.length ? r.categories.map(label).join(', ') : 'not set yet'}
                <small>
                  {r.offer?.activateBy ? `Activate by ${shortDate(r.offer.activateBy)}. ` : 'Activate each quarter. '}
                  First {usd(r.quarterlyCap)} of the quarter.
                  {r.offer?.source && (
                    <>
                      {' '}
                      <a href={r.offer.source} target="_blank" rel="noopener noreferrer">{c.issuer}’s page</a>
                    </>
                  )}
                </small>
                <StaleNotice card={c} here />
              </span>
            </li>
          );
        })}
        {picks.map((c) => (
          <li key={c.id}>
            <Mini card={c} />
            <span>
              <b>{c.name}</b>{' '}
              {c.choice!.tiers.map((t, i) => `${t.rate}% ${(c.pickedTiers?.[i] ?? []).map(label).join(' and ') || 'not set'}`).join(' · ')}
              <small>{c.choice!.auto ? 'Picked automatically from your top category; you can pin one below.' : `You choose ${c.choice!.period}; change it below.`}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A card's verdict on My cards. "Earns" is everything routed to the card; "adds" is what the rest of the wallet would
 * not earn without it, which is what the fee is judged against (the same figure as "Is each annual fee worth it?").
 */
function WalletVerdict({ card, earned, adds }: { card: Card; earned: number; adds?: number }) {
  if (!earned) return <p className="verdict">Earns nothing in this plan{card.annualFee ? `, against a ${usd(card.annualFee)} fee.` : '.'}</p>;
  const lead = `Earns ${usd(earned)} a year in this plan.`;
  if (adds === undefined) return <p className="verdict">{lead}</p>;
  if (!card.annualFee) return <p className="verdict">{lead} That’s {usd(adds)} more than your other cards would earn on the same purchases.</p>;
  const short = adds < card.annualFee;
  return (
    <p className={`verdict${short ? ' bad' : ''}`}>
      {lead} Over your other cards it adds {usd(adds)}, {short ? `${usd(card.annualFee - adds)} short of` : `${usd(adds - card.annualFee)} more than`} its{' '}
      {usd(card.annualFee)} fee.{short && ' Credits and perks aren’t counted.'}
    </p>
  );
}

export function WalletView({ all, held, plan, adds, mode, onHeld, onCustom, onRotating, choices, onChoice }: WalletProps) {
  const ids = held.map((c) => c.id);
  const [picking, setPicking] = useState(false);
  const [showForm, setShowForm] = useState(false);
  return (
    <section>
      <h2>Cards in your wallet</h2>
      <p className="sub">Each tile shows the rates, caps, fee and APR, and whether the card pays for itself at your spending.</p>
      {picking ? (
        <CardPicker cards={all} held={ids} doneLabel="Save my cards" onDone={(x) => { onHeld(x); setPicking(false); }} />
      ) : (
        <div className="addbar">
          <button className="btn" onClick={() => setPicking(true)}>Add or remove cards</button>
          <button className="btn ghost" onClick={() => setShowForm(true)}>Add a card that isn’t listed</button>
        </div>
      )}
      {showForm && <CustomCardForm onSave={(c) => { onCustom(c); setShowForm(false); }} onCancel={() => setShowForm(false)} count={all.filter((c) => c.custom).length} />}
      <div className="tiles">
        {held.map((c) => {
          const sum = plan?.cards.find((s) => s.card.id === c.id);
          const program = programs[c.program];
          return (
            <article className="tile" key={c.id}>
              <CardArt card={c} />
              <dl className="kv">
                <dt>Annual fee</dt>
                <dd>{usd(c.annualFee)}</dd>
                <dt>APR</dt>
                <dd>{c.apr}</dd>
                <dt>Rewards</dt>
                <dd>{program.name}</dd>
                {c.program !== 'cash' && (
                  <>
                    <dt>Point value (our estimate)</dt>
                    <dd>{program.bestCents}¢ best, {program.cashCents}¢ cash</dd>
                  </>
                )}
              </dl>
              <div className="rates">
                {(Object.entries(c.rates) as [CategoryId, { rate: number; cap?: number }][]).map(([cat, r]) => (
                  <div key={cat}>
                    <span>{label(cat)}</span>
                    <span>{rateText(c, r.rate, programs, mode)}{r.cap ? ` up to ${usd(r.cap)}/yr` : ''}</span>
                  </div>
                ))}
                {(Object.entries(c.brands ?? {}) as [BrandId, { rate: number; cap?: number }][]).map(([b, r]) => (
                  <div key={b}>
                    <span>{BRANDS[b].name}</span>
                    <span>{rateText(c, r.rate, programs, mode)}{r.cap ? ` up to ${usd(r.cap)}/yr` : ''}</span>
                  </div>
                ))}
                <div>
                  <span>Everything else</span>
                  <span>{rateText(c, c.base, programs, mode)}</span>
                </div>
              </div>
              {c.rotating && (
                <div className="flag" style={{ margin: 0 }}>
                  <StaleNotice card={c} here />
                  <b>⚠ Rotating {c.rotating.rate}%</b> up to {usd(c.rotating.quarterlyCap)} a quarter. Activate each quarter
                  {c.rotating.offer?.activateBy ? ` (this quarter by ${shortDate(c.rotating.offer.activateBy)})` : ''}.{' '}
                  {c.rotating.offer && (
                    <>
                      <a href={c.rotating.offer.source} target="_blank" rel="noopener noreferrer">{c.issuer}’s site</a> lists {c.rotating.offer.title} for{' '}
                      {c.rotating.quarter}.{' '}
                    </>
                  )}
                  {c.rotating.categories.length ? `Now set to ${c.rotating.categories.map(label).join(', ')}.` : 'No categories set yet.'}
                  {c.rotating.offer?.extras.length ? ` ${c.rotating.offer.extras.join(', ')} ${c.rotating.offer.extras.length > 1 ? 'aren’t categories' : 'isn’t a category'} the app tracks.` : ''}
                  <details open={!c.rotating.categories.length}>
                  <summary>{c.rotating.offer ? `Change ${c.rotating.quarter}’s categories` : `Set ${c.rotating.quarter}’s categories from ${c.issuer}’s site`}</summary>
                  <div className="rotpick">
                    {CATEGORY_IDS.filter((k) => k !== 'other').map((k) => (
                      <label className="ck" key={k}>
                        <input
                          type="checkbox"
                          checked={c.rotating!.categories.includes(k)}
                          onChange={(e) =>
                            onRotating(c.id, e.target.checked ? [...c.rotating!.categories, k] : c.rotating!.categories.filter((x) => x !== k))
                          }
                        />
                        {label(k)}
                      </label>
                    ))}
                  </div>
                  {c.rotating.offer && c.rotating.offer.categories.join() !== c.rotating.categories.join() && (
                    <button className="btn ghost" style={{ minHeight: 32, padding: '2px 10px' }} onClick={() => onRotating(c.id, c.rotating!.offer!.categories)}>
                      Use {c.issuer}’s list
                    </button>
                  )}
                  </details>
                </div>
              )}
              {c.choice && <ChoicePicker card={c} picks={choices[c.id]} onChoice={(p) => onChoice(c.id, p)} />}
              {c.notes && <p className="note">{c.notes}</p>}
              {officialSite(c) && (
                <a className="official-link" href={officialSite(c)} target="_blank" rel="noopener nofollow">
                  Current terms on {c.issuer}’s site ↗
                </a>
              )}
              {sum && (
                <>
                  <p style={{ fontSize: 14 }}>
                    <b>Use for:</b> {sum.categories.length ? sum.categories.map(label).join(', ') : 'nothing at your current spending'}
                  </p>
                  <WalletVerdict card={c} earned={sum.earned} adds={adds?.get(c.id)} />
                </>
              )}
              <button className="btn ghost" onClick={() => onHeld(ids.filter((x) => x !== c.id))}>Remove</button>
            </article>
          );
        })}
      </div>
      {!held.length && <p>No cards yet. Add one above.</p>}
    </section>
  );
}

function CustomCardForm({ onSave, onCancel, count }: { onSave: (c: Card) => void; onCancel: () => void; count: number }) {
  const [name, setName] = useState('');
  const [fee, setFee] = useState('0');
  const [program, setProgram] = useState<ProgramId>('cash');
  const [base, setBase] = useState('1');
  const [rates, setRates] = useState<Partial<Record<CategoryId, string>>>({});
  function submit(e: FormEvent) {
    e.preventDefault();
    const r: Card['rates'] = {};
    for (const [k, v] of Object.entries(rates) as [CategoryId, string][]) if (v !== '' && Number.isFinite(+v)) r[k] = { rate: +v };
    onSave({
      id: `custom-${count + 1}`,
      name: name.trim() || 'My card',
      issuer: 'Custom card',
      annualFee: Math.max(0, +fee || 0),
      apr: 'Not entered',
      program,
      base: Math.max(0, +base || 0),
      rates: r,
      color: ['#0b7a75', '#5b6b7f', '#d64f6b', '#3d8b37'][count % 4],
      aliases: [name.trim().toLowerCase()].filter(Boolean),
      custom: true,
    });
  }
  return (
    <form className="form" onSubmit={submit}>
      <h3>Add a card that isn’t listed</h3>
      <div className="g">
        <label>Card name<input type="text" id="c-name" required value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Annual fee ($)<input type="number" id="c-fee" min="0" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
        <label>
          Rewards type
          <select id="c-prog" value={program} onChange={(e) => setProgram(e.target.value as ProgramId)}>
            {Object.values(programs).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label>Everything else (x or %)<input type="number" id="c-base" step="0.1" min="0" value={base} onChange={(e) => setBase(e.target.value)} /></label>
      </div>
      <p className="note">Rate per category, as points per dollar or percent cash back. Leave blank to use the everything-else rate.</p>
      <div className="g">
        {CATEGORY_IDS.filter((k) => k !== 'other').map((k) => (
          <label key={k}>
            {label(k)}
            <input type="number" step="0.1" min="0" id={`c-${k}`} value={rates[k] ?? ''} onChange={(e) => setRates((r) => ({ ...r, [k]: e.target.value }))} />
          </label>
        ))}
      </div>
      <div className="row-btns">
        <button className="btn" type="submit">Save card</button>
        <button className="btn ghost" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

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
        <input type="search" value={query} placeholder="Like Starbucks, Delta or Costco" onChange={(e) => setQuery(e.target.value)} />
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
                  <td className="n">{usd(m.spend)}</td>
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
            {hidden.length} removed merchant{hidden.length === 1 ? '' : 's'}, {usd(hidden.reduce((a, m) => a + m.spend, 0))} left out of the totals
          </summary>
          <ul>
            {hidden.map((m) => (
              <li key={m.key}>
                <span>{m.name} <small>{usd(m.spend)}</small></span>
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

interface ColumnsProps {
  /** Set when more than one file was added: lets the person pick which file's columns to edit. */
  files?: { id: string; name: string }[];
  activeId?: string;
  onActive?: (id: string) => void;
  file: ParsedFile;
  cols: ColumnMap;
  onCols: (c: ColumnMap) => void;
  negative: boolean;
  onNegative: (v: boolean) => void;
  months: number;
  onMonths: (m: number) => void;
  transactions: Transaction[];
  held: Card[];
  cardLabels: Record<string, string>;
  onCardLabel: (label: string, id: string) => void;
  /** Restarts the step-by-step mapping. */
  onGuide?: () => void;
}

const FIELDS: [keyof ColumnMap, string][] = [
  ['date', 'Date'],
  ['description', 'Description or merchant'],
  ['amount', 'Amount'],
  ['debit', 'Debit (if separate)'],
  ['credit', 'Credit (if separate)'],
  ['category', 'Bank category'],
  ['card', 'Card used'],
];

export function ColumnsView({ files, activeId, onActive, file, cols, onCols, negative, onNegative, months, onMonths, transactions, held, cardLabels, onCardLabel, onGuide }: ColumnsProps) {
  const labels = [...new Set(transactions.map((t) => t.cardLabel).filter(Boolean))];
  const separate = cols.debit >= 0 || cols.credit >= 0;
  return (
    <section>
      <h2>Columns found in your file</h2>
      {files && (
        <label className="map">
          Which file
          <select value={activeId} onChange={(e) => onActive?.(e.target.value)}>
            {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
      )}
      <p className="sub">
        The app read your file’s header row and matched these columns. Each line says what the column is used for and shows a few values from it. Change
        any that look wrong.
        {onGuide && (
          <>
            {' '}
            <button className="linkish" onClick={onGuide}>Walk me through it instead</button>
          </>
        )}
      </p>
      <ul className="colsum">
        {FIELDS.filter(([k]) => !(k === 'amount' && separate && cols.amount < 0)).map(([k]) => {
          const help = COLUMN_HELP[k];
          const found = cols[k] >= 0;
          const needed = help.required && !found && !(k === 'amount' && cols.debit >= 0);
          const eg = sampleValues(file, cols[k]);
          return (
            <li key={k}>
              <div className="what">
                <span className={`st ${found ? 'ok' : needed ? 'miss' : ''}`}>{found ? '✓ Found' : needed ? 'Needed' : 'Not found, optional'}</span>{' '}
                <b>{help.label}</b>
                <span className="eg">{help.why}</span>
                {eg.length > 0 && <span className="eg">From “{file.headers[cols[k]] || `Column ${cols[k] + 1}`}”: {eg.join(' · ')}</span>}
              </div>
              <select id={`col-${k}`} aria-label={help.label} value={cols[k]} onChange={(e) => onCols({ ...cols, [k]: +e.target.value })}>
                <option value={-1}>None</option>
                {file.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
              </select>
            </li>
          );
        })}
      </ul>
      <div className="map">
        {!separate && (
          <label>
            Purchases show as
            <select id="col-sign" value={negative ? '1' : '0'} onChange={(e) => onNegative(e.target.value === '1')}>
              <option value="0">Positive amounts</option>
              <option value="1">Negative amounts</option>
            </select>
            <small>{negative ? 'Positive numbers are treated as refunds or payments.' : 'Negative numbers are treated as refunds or payments.'}</small>
          </label>
        )}
        <label>
          Months covered
          <input id="col-months" type="number" min="0.5" step="0.5" value={months} onChange={(e) => onMonths(Math.max(0.5, +e.target.value || 1))} />
        </label>
      </div>
      {labels.length > 0 && held.length > 0 && (
        <>
          <h3>Which card is which?</h3>
          <p className="note">Used to work out what you earn today. Purchases on a card you don’t match are counted at 1¢ per dollar.</p>
          <div className="map">
            {labels.slice(0, 20).map((l) => (
              <label key={l}>
                “{l}”
                <select value={cardLabels[l] ?? matchCardLabel(l, held)?.id ?? ''} onChange={(e) => onCardLabel(l, e.target.value)}>
                  <option value="">Not one of my cards</option>
                  {held.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}
                </select>
              </label>
            ))}
          </div>
        </>
      )}
      <h3>First rows</h3>
      <div className="scroll">
        <table>
          <thead><tr>{file.headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
          <tbody>
            {file.rows.slice(0, 6).map((r, i) => (
              <tr key={i}>{file.headers.map((_, j) => <td key={j}>{r[j] instanceof Date ? (r[j] as Date).toISOString().slice(0, 10) : String(r[j] ?? '')}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** When the catalog was last compared with the issuers' pages. Every screen that shows rates carries this. */
export function RatesChecked() {
  return <p className="note rates-checked">Rates checked {checkedOn}</p>;
}

/** `dated` is false where the same date is already shown higher up the page. */
export function StackNote({ dated = true }: { dated?: boolean }) {
  return (
    <p className="note" style={{ marginTop: 24 }}>
      {dated && `Rates checked ${checkedOn}. `}Benefits like travel credits, lounge access and insurance aren’t counted in the dollar figures.
    </p>
  );
}
