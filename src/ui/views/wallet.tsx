import { useState, type FormEvent } from 'react';
import { BRANDS } from '../../core/categories';
import { programs } from '../../core/catalog';
import { type Plan } from '../../core/recommend';
import { CATEGORY_IDS, type BrandId, type Card, type CategoryId, type PointMode, type ProgramId } from '../../core/types';
import { officialSite } from '../../core/issuers';
import { rateText, usd } from '../format';
import { StaleNotice } from '../rotatingNotice';
import { Choices } from '../../core/choices';
import { label, shortDate, Mini, CardArt } from './shared';
import { CardPicker } from './picker';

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
