import { useState } from 'react';
import { type Card } from '../../core/types';
import { fullName } from '../format';
import { Mini, byIssuer } from './shared';
import { CustomCardForm } from '../customCard';
import { REGION } from '../../core/region';

interface PickerProps {
  cards: Card[];
  held: string[];
  onDone: (ids: string[]) => void;
  doneLabel?: string;
  intro?: string;
  /** Saves a card made on the spot; the picker then counts it as picked. Without it, the add-your-own prompts are left out. */
  onCustom?: (c: Card) => void;
}

/** Widely held cards, offered as one-tap picks before any searching. */
const POPULAR = [
  'chase-sapphire-preferred', 'chase-freedom-unlimited', 'chase-prime-visa', 'amex-gold', 'amex-platinum', 'amex-blue-cash-preferred',
  'capital-one-venture-x', 'capital-one-savor', 'capital-one-quicksilver', 'citi-double-cash', 'citi-custom-cash', 'costco-anywhere-visa',
  'discover-it', 'wells-fargo-active-cash', 'usbank-cash-plus',
];
const POPULAR_BY_REGION: Record<string, string[]> = {
  in: [
    'hdfc-swiggy', 'hdfc-millennia', 'axis-ace', 'axis-flipkart', 'sbi-cashback', 'icici-amazon-pay', 'hdfc-regalia-gold', 'hdfc-infinia', 'axis-atlas', 'hsbc-live-plus',
    'hdfc-tata-neu-infinity', 'scapia-federal', 'kotak-cashback-plus', 'sbi-simplysave',
  ],
  uk: [
    'barclaycard-rewards', 'amex-preferred-gold', 'amex-platinum-uk', 'tesco-clubcard', 'virgin-reward-plus', 'ba-amex', 'lloyds-ultra', 'santander-all-in-one',
    'amex-cashback-everyday', 'barclaycard-avios', 'amazon-barclaycard', 'jlp-card', 'amex-nectar', 'hsbc-rewards', 'ms-rewards', 'mbna-platinum',
  ],
};

export function CardPicker({ cards, held, onDone, doneLabel = 'Show my recommendations', intro, onCustom }: PickerProps) {
  const [picked, setPicked] = useState<string[]>(held);
  const [query, setQuery] = useState('');
  // The name typed when the person chose to add a card of their own, or '' for a blank form; null while the form is closed.
  const [adding, setAdding] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  // Match at the start of a word, so "chase" finds Chase and not "Purchase Plus".
  const wordStart = new RegExp(`(^|[^a-z0-9])${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const shown = q ? cards.filter((c) => [fullName(c).toLowerCase(), ...c.aliases].some((a) => wordStart.test(a))) : cards;
  const toggle = (id: string, on: boolean) => setPicked((p) => (on ? (p.includes(id) ? p : [...p, id]) : p.filter((x) => x !== id)));
  const mine = picked.map((id) => cards.find((c) => c.id === id)).filter((c): c is Card => !!c);
  const popular = (POPULAR_BY_REGION[REGION.id] ?? POPULAR).map((id) => cards.find((c) => c.id === id)).filter((c): c is Card => !!c && !picked.includes(c.id));
  const box = (c: Card, withIssuer = false) => (
    <label className="ck" key={c.id}>
      <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => toggle(c.id, e.target.checked)} />
      <Mini card={c} />
      <span>{withIssuer ? fullName(c) : c.name}</span>
    </label>
  );
  return (
    <section className="form picker">
      <h2 className="h3">Which cards do you hold?</h2>
      <p className="note">{intro ?? `Search for each card you have, or tap a popular one.${onCustom ? ' Not listed? Add your own card below.' : ''}`}</p>
      <label className="find big">
        Find a card
        <input type="search" autoComplete="off" value={query} placeholder={`Search cards, e.g. ${REGION.cardExample}`} onChange={(e) => setQuery(e.target.value)} />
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
          {!shown.length && (
            <p className="note">
              No listed card matches “{query}”.{' '}
              {onCustom && adding === null && (
                <button type="button" className="btn ghost" id="add-typed" onClick={() => setAdding(query.trim())}>+ Add “{query.trim()}” as a custom card</button>
              )}
            </p>
          )}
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
      {onCustom && adding === null && !!shown.length && (
        <p className="note">
          Can’t find yours? <button type="button" className="linkish" onClick={() => setAdding('')}>Add a card that isn’t listed</button>
        </p>
      )}
      {onCustom && adding !== null && (
        <CustomCardForm
          count={cards.filter((c) => c.custom).length}
          initialName={adding}
          onCancel={() => setAdding(null)}
          onSave={(c) => { onCustom(c); setPicked((p) => [...p, c.id]); setQuery(''); setAdding(null); }}
        />
      )}
      <div className="picker-done">
        <button className="btn" disabled={!picked.length} aria-describedby={picked.length ? undefined : 'pick-hint'} onClick={() => onDone(picked)}>
          {picked.length ? `${doneLabel} (${picked.length})` : 'Pick a card to continue'}
        </button>
        {!picked.length && <span className="sr-only" id="pick-hint">Pick at least one card first.</span>}
      </div>
    </section>
  );
}
