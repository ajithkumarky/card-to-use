import { useEffect, useState, type ReactNode } from 'react';
import { BRANDS, CATEGORY_LABELS, brandOf, categorize } from '../core/categories';
import { programs } from '../core/catalog';
import { rankForPurchase, type PurchasePick } from '../core/recommend';
import { findMerchant, MERCHANTS } from '../core/merchants';
import { CATEGORY_IDS, type BrandId, type Card, type CategoryId, type Network, type PointMode } from '../core/types';
import { MODE_OPTION, POINT_MODES, rateText, usd } from './format';
import { CardArt, Mini } from './views';
import { StaleNotice } from './rotatingNotice';
import { track } from './usage';
import { CATEGORY_SLUGS } from '../seo/pages';

/** Places to pay, offered as suggestions: the merchant directory plus the brands whose cards pay a bonus. */
const SUGGESTIONS = [...new Set([...MERCHANTS.map((m) => m.name), ...Object.values(BRANDS).map((b) => b.name.split(',')[0])])].sort((a, b) =>
  a.localeCompare(b),
);

const NETWORK_NAMES: Record<Network, string> = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover' };

const where = (cat: CategoryId, brand?: BrandId) => (brand ? `${BRANDS[brand].name} (${CATEGORY_LABELS[cat].toLowerCase()})` : CATEGORY_LABELS[cat].toLowerCase());

function why(p: PurchasePick, cat: CategoryId, brand?: BrandId): string {
  const cap = (p.cap && (p.source === 'rotating' ? ` on the first ${usd(p.cap)} this quarter` : ` up to ${usd(p.cap)} a year`)) || '';
  switch (p.source) {
    case 'brand':
      return `Bonus at ${BRANDS[brand!].name}${cap}.`;
    case 'rotating':
      return `This quarter’s ${p.rate}% category${cap}. Activate it on ${p.card.issuer}’s site first.`;
    case 'category':
      if (p.card.choice && p.card.picked?.includes(p.via!))
        return p.card.choice.auto
          ? `Its ${p.rate}% top-category bonus${cap}, if ${CATEGORY_LABELS[p.via!].toLowerCase()} is your biggest category this cycle.`
          : `The ${p.rate}% category you picked${cap}.`;
      return p.via === cat ? `Its ${CATEGORY_LABELS[cat].toLowerCase()} rate${cap}.` : `Counts as ${CATEGORY_LABELS[p.via!].toLowerCase()}${cap}.`;
    default:
      return 'Its everyday rate; no bonus here.';
  }
}

interface QuickProps {
  held: Card[];
  /** Every card in the catalog: ranked when no cards are saved yet. */
  all: Card[];
  /** Show the card picker in place of the lookup. */
  picking: boolean;
  mode: PointMode;
  onMode: (m: PointMode) => void;
  overrides: Record<string, CategoryId>;
  picker: ReactNode;
}

/** "Look up a store": type where you're about to pay and see which of your cards earns most there. No file needed. */
export function QuickPick({ held, all, picking, mode, onMode, overrides, picker }: QuickProps) {
  // The home page search hands off here as #use?q=Costco.
  const [merchant, setMerchant] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('q') ?? '');
  const saved = held.length > 0;
  const pool = saved ? held : all;
  const [chosen, setChosen] = useState<CategoryId | null>(null);
  const [changing, setChanging] = useState(false);
  const typed = merchant.trim();
  const guessed = typed ? categorize(typed, '', overrides) : null;
  const cat = chosen ?? guessed;
  const brand = typed && cat ? brandOf(typed, cat) : undefined;
  const known = typed ? findMerchant(typed) : undefined;
  const ranked = cat ? rankForPurchase(pool, cat, brand, programs, mode, known?.accepts) : [];
  const [best, ...restAll] = ranked;
  const rest = saved ? restAll : restAll.slice(0, 3);
  const unsure = !!typed && !chosen && guessed === 'other' && !known;
  // Counts a lookup once an answer has stayed on screen for a moment, so typing doesn't count every letter.
  // Only the fact that a lookup ran is sent, never what was typed or which card won.
  const answerKey = best ? `${typed}|${cat}` : '';
  useEffect(() => {
    if (!answerKey) return;
    const t = window.setTimeout(() => track({ event: 'lookup' }), 1500);
    return () => window.clearTimeout(t);
  }, [answerKey]);

  if (picking)
    return (
      <section>
        <p className="sub">Pick your cards once. They’re remembered in this browser, so next time this page opens straight to the answer.</p>
        {picker}
      </section>
    );

  return (
    <section className="quick">
      <label className="find big">
        Where are you paying?
        <input
          type="search"
          list="merchant-ideas"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Like Costco, Delta or Starbucks"
          value={merchant}
          onChange={(e) => {
            setMerchant(e.target.value);
            setChosen(null);
            setChanging(false);
          }}
        />
      </label>
      <datalist id="merchant-ideas">
        {SUGGESTIONS.map((s) => <option key={s} value={s} />)}
      </datalist>

      {cat && !unsure ? (
        <div className="matched" role="status">
          <div className="matched-main">
            <span className="matched-tick" aria-hidden="true">✓</span>
            <div>
              <b>{known && !chosen ? known.name : typed || CATEGORY_LABELS[cat]}</b>
              <span className="matched-cat">{known && !chosen ? 'counts as ' : chosen && typed ? 'treated as ' : ''}{where(cat, brand)}</span>
            </div>
            <div className="matched-actions">
              <button className="linkish" aria-expanded={changing} onClick={() => setChanging((v) => !v)}>Change category</button>
              {(typed || chosen) && (
                <button className="linkish" onClick={() => { setMerchant(''); setChosen(null); setChanging(false); }}>Clear</button>
              )}
            </div>
          </div>
          {known && !chosen && known.note && <p className="matched-note">{known.note}</p>}
          {changing && (
            <div className="chips" role="group" aria-label="Kind of purchase">
              {CATEGORY_IDS.map((k) => (
                <button key={k} className="pill" aria-pressed={cat === k} onClick={() => { setChosen(k); setChanging(false); }}>
                  {CATEGORY_LABELS[k]}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <p className="note">{unsure ? `Not sure what kind of place “${typed}” is. Pick one:` : 'Type a store, or pick what you’re buying:'}</p>
          <div className="chips" role="group" aria-label="Kind of purchase">
            {CATEGORY_IDS.map((k) => (
              <button key={k} className="pill" aria-pressed={cat === k} onClick={() => setChosen(k)}>
                {CATEGORY_LABELS[k]}
              </button>
            ))}
          </div>
        </>
      )}
      {best && saved && held.filter((c) => c.rotating?.stale).map((c) => <StaleNotice key={c.id} card={c} />)}
      {best && (
        <div className="answer" aria-live="polite">
          <div className="answer-card">
            <CardArt card={best.card} />
            <div>
              <p className="eyebrow">{saved ? 'Use' : 'Best card'}</p>
              <h2>{best.card.name}</h2>
              <p className="answer-rate">{rateText(best.card, best.rate, programs, mode)}</p>
              <p className="note">{best.accepted === false ? `${known!.name} doesn’t take any of your cards’ networks.` : why(best, cat!, brand)}</p>
              {rest[0] && rest[0].cents === best.cents && rest[0].accepted !== false && <p className="note">{rest[0].card.name} earns the same here.</p>}
            </div>
          </div>
          {rest.length > 0 && (
            <ol className="also" start={2}>
              {rest.map((p) => (
                <li key={p.card.id}>
                  <Mini card={p.card} />
                  <span>
                    <b>{p.card.name}</b> {rateText(p.card, p.rate, programs, mode)}
                    <small>{p.accepted === false ? `${known!.name} doesn’t take ${NETWORK_NAMES[p.card.network!]}.` : why(p, cat!, brand)}</small>
                  </span>
                </li>
              ))}
            </ol>
          )}
          {!saved && (
            <p className="note">
              This is the best of about {all.length} cards, whether you hold them or not. <a href="#cards">Pick your cards</a> to see which of yours is best.
            </p>
          )}
          <p className="note guide-link">
            Thinking of a new card? See the <a href={`/best/${CATEGORY_SLUGS[cat!]}`}>best cards for {CATEGORY_LABELS[cat!].toLowerCase()}</a> across every
            issuer.
          </p>
          <div className="modebar">
            <label htmlFor="qmode">Value points at</label>
            <select id="qmode" value={mode} onChange={(e) => onMode(e.target.value as PointMode)}>
              {POINT_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_OPTION[m]}
                </option>
              ))}
            </select>
          </div>
          <p className="note">
            Rates are per dollar, before caps you may already have used this year. Some places take only certain networks (Costco stores take only Visa),
            so have a second card ready.
          </p>
        </div>
      )}
    </section>
  );
}
