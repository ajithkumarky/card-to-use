import { useState } from 'react';
import { type Card } from '../../core/types';
import { fullName } from '../format';
import { Mini, byIssuer } from './shared';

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
        <input type="search" autoComplete="off" value={query} placeholder="Search cards, e.g. Sapphire" onChange={(e) => setQuery(e.target.value)} />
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
          {picked.length ? `${doneLabel} (${picked.length})` : 'Pick a card to continue'}
        </button>
        {!picked.length && <span className="sr-only" id="pick-hint">Pick at least one card first.</span>}
      </div>
    </section>
  );
}
