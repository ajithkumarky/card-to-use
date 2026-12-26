import { cardMeta } from './cardLook';
import { useState } from 'react';
import { BRANDS } from '../../core/categories';
import { programs } from '../../core/catalog';
import { rankForPurchase, type Plan } from '../../core/recommend';
import { CATEGORY_IDS, type BrandId, type Card, type CategoryId, type PointMode, type SubTarget } from '../../core/types';
import { ownerOf, type CardOwner, type HouseholdConfig } from '../../core/household';
import { officialSite } from '../../core/issuers';
import { rateText, money, pointValue } from '../format';
import { StaleNotice } from '../rotatingNotice';
import { Choices } from '../../core/choices';
import { reminderEvents } from '../../core/labs';
import type { RotatingFeed } from '../../core/rotating';
import { RemindersBar } from '../lazy';
import { label, shortDate, Mini, CardArt, OnlineOnly } from './shared';
import { CardPicker } from './picker';
import { CustomCardForm } from '../customCard';
import { REGION } from '../../core/region';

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
  /** The page heading, shown on one row with the add buttons. */
  title?: string;
  /** Sign-up bonus spend trackers saved for held cards. */
  subTargets?: SubTarget[];
  onSubTargets?: (next: SubTarget[]) => void;
  /** Optional Household (P1 + P2) configuration. */
  household?: HouseholdConfig;
  onHousehold?: (next: HouseholdConfig) => void;
}

/** Inline welcome-bonus tracker for a held card, pre-filled from its public offer when available. */
function SubTracker({ card, target, onSave, onClear }: { card: Card; target?: SubTarget; onSave: (t: SubTarget) => void; onClear: () => void }) {
  const defaultBonus = card.bonus
    ? card.bonus.unit === 'dollars'
      ? card.bonus.amount
      : card.bonus.unit === 'points'
        ? Math.round((card.bonus.amount * programs[card.program].bestCents) / REGION.valueDivisor)
        : REGION.subDefaults.bonus * 0.6
    : REGION.subDefaults.bonus;
  const [spend, setSpend] = useState(String(target?.targetSpend ?? card.bonus?.spend ?? REGION.subDefaults.spend));
  const [spent, setSpent] = useState(String(target?.spentSoFar ?? 0));
  const [val, setVal] = useState(String(target?.bonusValueUsd ?? defaultBonus));
  const [deadline, setDeadline] = useState(target?.deadline ?? '');

  const remaining = target ? Math.max(0, target.targetSpend - target.spentSoFar) : 0;
  const weeksLeft =
    target?.deadline
      ? Math.max(1, Math.ceil((new Date(`${target.deadline}T23:59:59`).getTime() - Date.now()) / (7 * 864e5)))
      : null;

  return (
    <details className="sub-track">
      <summary>
        {target
          ? target.active
            ? `Chasing welcome bonus · ${money(remaining)} left`
            : `Welcome bonus paused · ${money(remaining)} left`
          : 'Track welcome bonus (SUB)'}
      </summary>
      <div className="sub-fields">
        <label>
          Target spend ({REGION.symbol})
          <input type="number" min="100" step="100" value={spend} onChange={(e) => setSpend(e.target.value)} />
        </label>
        <label>
          Spent so far ({REGION.symbol})
          <input type="number" min="0" step="50" value={spent} onChange={(e) => setSpent(e.target.value)} />
        </label>
        <label>
          Bonus value ({REGION.symbol})
          <input type="number" min="50" step="25" value={val} onChange={(e) => setVal(e.target.value)} />
        </label>
        <label>
          Deadline (optional)
          <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
      </div>
      {target && remaining > 0 && weeksLeft && (
        <p className="note">Pace needed: about <b>{money(Math.ceil(remaining / weeksLeft))}/week</b> over the next {weeksLeft} wk{weeksLeft === 1 ? '' : 's'}.</p>
      )}
      <div className="sub-actions">
        <button
          type="button"
          className="btn ghost"
          onClick={() =>
            onSave({
              cardId: card.id,
              targetSpend: Math.max(1, +spend || 0),
              spentSoFar: Math.max(0, +spent || 0),
              bonusValueUsd: Math.max(1, +val || 0),
              ...(deadline ? { deadline } : {}),
              active: true,
            })
          }
        >
          {target ? 'Update target' : 'Prioritize on Home'}
        </button>
        {target && (
          <>
            <button type="button" className="linkish" onClick={() => onSave({ ...target, active: !target.active })}>
              {target.active ? 'Pause' : 'Resume'}
            </button>
            <button type="button" className="linkish" onClick={onClear}>
              Clear
            </button>
          </>
        )}
      </div>
    </details>
  );
}

function perkLine(c: Card): string {
  const bits: string[] = [];
  if (c.ftf === 0) bits.push('No foreign fee');
  else if (c.ftf) bits.push(`${c.ftf}% foreign fee`);
  if (c.protections?.rentalCdw === 'primary') bits.push('Primary rental CDW');
  if (c.protections?.cellPhone) bits.push(`${money(c.protections.cellPhone)} cell phone protection`);
  if (c.protections?.extendedWarranty) bits.push('+1 yr warranty');
  if (c.protections?.tripDelay) bits.push('Trip delay');
  return bits.join(' · ');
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
              {t.cap ? <small> (first {money(t.cap / (choice.period.includes('month') ? 12 : 4))} a {choice.period.includes('month') ? 'month' : 'quarter'})</small> : null}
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

/** At the top of My cards: this quarter's rotating categories, chosen categories, and contextual calendar reminders (.ics). */
export function ThisQuarter({ held, feed = null }: { held: Card[]; feed?: RotatingFeed | null }) {
  const rot = held.filter((c) => c.rotating);
  const picks = held.filter((c) => c.choice && c.picked?.length);
  const hasReminders = reminderEvents(held, feed).length > 0;
  if (!rot.length && !picks.length && !hasReminders) return null;
  return (
    <section className="form quarter">
      <h3>{rot.length || picks.length ? 'Bonus categories right now' : 'Category reminders'}</h3>
      {(rot.length > 0 || picks.length > 0) && (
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
                  First {money(r.quarterlyCap)} of the quarter.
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
      )}
      <RemindersBar held={held} feed={feed} />
    </section>
  );
}

/**
 * A card's verdict on My cards. "Earns" is everything routed to the card; "adds" is what the rest of the wallet would
 * not earn without it, which is what the fee is judged against (the same figure as "Is each annual fee worth it?").
 */
function WalletVerdict({ card, earned, adds }: { card: Card; earned: number; adds?: number }) {
  if (!earned) return <p className="verdict">Earns nothing in this plan{card.annualFee ? `, against a ${money(card.annualFee)} fee.` : '.'}</p>;
  const lead = `Earns ${money(earned)} a year in this plan.`;
  if (adds === undefined) return <p className="verdict">{lead}</p>;
  if (!card.annualFee) return <p className="verdict">{lead} That’s {money(adds)} more than your other cards would earn on the same purchases.</p>;
  const short = adds < card.annualFee;
  return (
    <p className={`verdict${short ? ' bad' : ''}`}>
      {lead} Over your other cards it adds {money(adds)}, {short ? `${money(card.annualFee - adds)} short of` : `${money(adds - card.annualFee)} more than`} its{' '}
      {money(card.annualFee)} fee.{short && ' Credits and perks aren’t counted.'}
    </p>
  );
}

export function WalletView({ all, held, plan, adds, mode, onHeld, onCustom, onRotating, choices, onChoice, title, subTargets = [], onSubTargets, household, onHousehold }: WalletProps) {
  const ids = held.map((c) => c.id);
  const [picking, setPicking] = useState(false);
  const [showForm, setShowForm] = useState(false);
  // Phones show each card as one row; tapping opens the rest. Wide screens show every tile in full.
  const [open, setOpen] = useState<string[]>([]);
  // The card that wins everyday spending. Where it wins only at its base rate, the list says "Everything else" instead of naming each category.
  const catchAll = held.length ? rankForPurchase(held, 'other', undefined, programs, mode)[0]?.card.id : undefined;
  const useFor = (c: Card, cats: CategoryId[]) => {
    if (!cats.length) return 'nothing at your current spending';
    if (c.id !== catchAll) return cats.map(label).join(', ');
    const atBase = (k: CategoryId) => k === 'other' || (c.rates[k]?.rate ?? c.base) <= c.base;
    return [...cats.filter((k) => !atBase(k)).map(label), ...(cats.some(atBase) ? ['Everything else'] : [])].join(', ');
  };
  const toggle = (id: string) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const subline = (c: Card) => {
    const top = (Object.entries(c.rates) as [CategoryId, { rate: number }][]).sort((a, b) => b[1].rate - a[1].rate).slice(0, 3);
    const rates = top.length ? top.map(([cat, r]) => `${r.rate}${c.program === 'cash' ? '%' : 'x'} ${label(cat)}`).join(', ') : `${c.base}${c.program === 'cash' ? '%' : 'x'} on everything`;
    return rates;
  };
  return (
    <section>
      <div className="wallet-head">
        {title && <h1>{title}</h1>}
      {picking ? (
        <CardPicker cards={all} held={ids} doneLabel="Save my cards" onCustom={onCustom} onDone={(x) => { onHeld(x); setPicking(false); }} />
      ) : (
        <div className="addbar">
          <button className="btn" onClick={() => setPicking(true)}><span className="long">+ Add or remove cards</span><span className="short">+ Add cards</span></button>
          <button className="btn ghost" onClick={() => setShowForm(true)}><span className="long">+ Custom card</span><span className="short">+ Custom card</span></button>
        </div>
      )}
      </div>
      {showForm && <CustomCardForm onSave={(c) => { onCustom(c); setShowForm(false); }} onCancel={() => setShowForm(false)} count={all.filter((c) => c.custom).length} />}
      {household && onHousehold && held.length > 0 && (
        household.enabled ? (
          <div className="hh-bar">
            <label className="ck">
              <input
                type="checkbox"
                checked={household.enabled}
                onChange={(e) => onHousehold({ ...household, enabled: e.target.checked })}
              />
              <b>Household mode (2 people)</b>
            </label>
            <label className="hh-name">
              Partner’s name
              <input
                type="text"
                maxLength={20}
                value={household.partnerLabel}
                placeholder="Partner"
                onChange={(e) => onHousehold({ ...household, partnerLabel: e.target.value })}
              />
            </label>
          </div>
        ) : (
          <details className="hh-drawer">
            <summary>Sharing cards with a partner? Enable Household mode</summary>
            <div className="hh-bar">
              <label className="ck">
                <input
                  type="checkbox"
                  checked={household.enabled}
                  onChange={(e) => onHousehold({ ...household, enabled: e.target.checked })}
                />
                <b>Household mode (2 people)</b>
              </label>
              <span className="note">Tag cards as Me, Partner or Both to split cheat sheets and spot duplicate annual fees.</span>
            </div>
          </details>
        )
      )}
      <div className="tiles">
        {held.map((c) => {
          const sum = plan?.cards.find((s) => s.card.id === c.id);
          const program = programs[c.program];
          return (
            <article className={`tile${open.includes(c.id) ? ' open' : ''}`} key={c.id}>
              <button type="button" className="tile-head" aria-expanded={open.includes(c.id)} onClick={() => toggle(c.id)}>
                <Mini card={c} />
                <span className="th-text">
                  <b>{c.name}</b>
                  <small>{subline(c)}</small>
                </span>
                <span className="th-fee">{money(c.annualFee)}</span>
                <span className="th-chev" aria-hidden="true">▾</span>
              </button>
              <div className="tile-bar">
                <Mini card={c} />
                <span className="tb-name"><b>{c.name}</b> <small>{cardMeta(c)}</small></span>
                <span className="fee-pill">{c.annualFee ? `${money(c.annualFee)}/yr` : 'No fee'}</span>
                <button type="button" className="linkish tb-remove" aria-label={`Remove ${c.name}`} onClick={() => onHeld(ids.filter((x) => x !== c.id))}>Remove</button>
              </div>
              <CardArt card={c} />
              <p className="kvline">{program.name}{c.program !== 'cash' ? ` · ${pointValue(program.bestCents)} best / ${pointValue(program.cashCents)} cash` : ''}</p>
              {household?.enabled && onHousehold && (() => {
                const owner = ownerOf(household, c.id);
                const p2 = household.partnerLabel.trim() || 'Partner';
                const setOwner = (o: CardOwner) => {
                  const owners = { ...household.owners, [c.id]: o };
                  const duplicates = o === 'both' ? household.duplicates : household.duplicates.filter((x) => x !== c.id);
                  onHousehold({ ...household, owners, duplicates });
                };
                const isDup = household.duplicates.includes(c.id);
                return (
                  <div className="hh-owner">
                    <div className="seg seg-sm" role="group" aria-label={`Who carries ${c.name}`}>
                      {([['me', 'Me'], ['partner', p2], ['both', 'Both']] as [CardOwner, string][]).map(([val, lbl]) => (
                        <button key={val} type="button" className={owner === val ? 'on' : ''} onClick={() => setOwner(val)}>
                          {lbl}
                        </button>
                      ))}
                    </div>
                    {owner === 'both' && c.annualFee > 0 && (
                      <label className="ck hh-dup">
                        <input
                          type="checkbox"
                          checked={isDup}
                          onChange={(e) =>
                            onHousehold({
                              ...household,
                              duplicates: e.target.checked
                                ? [...new Set([...household.duplicates, c.id])]
                                : household.duplicates.filter((x) => x !== c.id),
                            })
                          }
                        />
                        Both pay fee (2× ${c.annualFee})
                      </label>
                    )}
                  </div>
                );
              })()}
              <div className="rates">
                {(Object.entries(c.rates) as [CategoryId, { rate: number; cap?: number }][]).map(([cat, r]) => (
                  <div key={cat}>
                    <span>{label(cat)}</span>
                    <span>
                      {rateText(c, r.rate, programs, mode)}{r.cap ? ` up to ${money(r.cap)}/yr` : ''}
                      {c.onlineOnly?.includes(cat) && <OnlineOnly />}
                    </span>
                  </div>
                ))}
                {(Object.entries(c.brands ?? {}) as [BrandId, { rate: number; cap?: number }][]).map(([b, r]) => (
                  <div key={b}>
                    <span>{BRANDS[b].name}</span>
                    <span>{rateText(c, r.rate, programs, mode)}{r.cap ? ` up to ${money(r.cap)}/yr` : ''}</span>
                  </div>
                ))}
                <div>
                  <span>Everything else</span>
                  <span>{rateText(c, c.base, programs, mode)}</span>
                </div>
              </div>
              <details className="apr">
                <summary>Details, perks &amp; terms</summary>
                <p className="note">APR: {c.apr}. Check {c.issuer}’s current terms before you rely on it.</p>
                {perkLine(c) && <p className="note"><b>Perks:</b> {perkLine(c)}.</p>}
                {!!c.extras?.length && (
                  <div className="extras">
                    <p className="note"><b>Also earns</b> (not counted in rankings):</p>
                    <ul className="note">{c.extras.map((x) => <li key={x}>{x}</li>)}</ul>
                  </div>
                )}
                {c.notes && <p className="note">{c.notes}</p>}
                {c.source && <p className="note">Source: {c.source}</p>}
                {officialSite(c) && (
                  <a className="official-link" href={officialSite(c)} target="_blank" rel="noopener nofollow">
                    Current terms on {c.issuer}’s site ↗
                  </a>
                )}
              </details>
              {c.rotating && (
                <div className="flag" style={{ margin: 0 }}>
                  <StaleNotice card={c} here />
                  <b>⚠ Rotating {c.rotating.rate}%</b> up to {money(c.rotating.quarterlyCap)} a quarter. Activate each quarter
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
              {onSubTargets && (
                <SubTracker
                  card={c}
                  target={subTargets.find((s) => s.cardId === c.id)}
                  onSave={(t) => onSubTargets([...subTargets.filter((x) => x.cardId !== c.id), t])}
                  onClear={() => onSubTargets(subTargets.filter((x) => x.cardId !== c.id))}
                />
              )}
              {c.unverified && <p className="note"><strong>Not checked yet.</strong> These rates are not confirmed against the issuer, so verify them before relying on them.</p>}
              {sum && (
                <>
                  <p style={{ fontSize: 14 }}>
                    <b>Use for:</b> {useFor(c, sum.categories)}
                  </p>
                  <WalletVerdict card={c} earned={sum.earned} adds={adds?.get(c.id)} />
                </>
              )}
              <button className="btn ghost tile-remove" aria-label={`Remove ${c.name}`} onClick={() => onHeld(ids.filter((x) => x !== c.id))}>Remove</button>
            </article>
          );
        })}
      </div>
      {!held.length && <p>No cards yet. Add one above.</p>}
    </section>
  );
}
