import { useEffect, useState, type DragEvent, type ReactNode } from 'react';
import { BRANDS, CATEGORY_LABELS, brandOf, categorize } from '../core/categories';
import { findMerchant, MERCHANTS, type Merchant } from '../core/merchants';
import type { CategoryId } from '../core/types';
import { CATEGORY_SLUGS, rank, type Ranked } from '../seo/pages';
import { CardArt, Mini } from './views';
import { GuideTiles } from './guides';
import { track } from './usage';

/** Store suggestions for the hero box: the merchant directory plus the brands that carry a card bonus. */
const IDEAS = [...new Set([...MERCHANTS.map((m) => m.name), ...Object.values(BRANDS).map((b) => b.name.split(',')[0])])].sort((a, b) => a.localeCompare(b));
const EXAMPLES = ['Costco', 'Starbucks', 'Uber', 'Amazon', 'Whole Foods'];

const pct = (cents: number) => `${(Math.round(cents * 10) / 10).toString()}%`;

export interface Lookup {
  name: string;
  cat: CategoryId;
  top: Ranked[];
}

/**
 * The best card anywhere for a typed store, out of the whole catalog (about 80 cards), with points at their best
 * value: the same ranking as the /best/ guide pages. A store the directory doesn't know is ranked by the category
 * it reads as, plus any brand bonus its name matches.
 */
export function lookupAnywhere(typed: string): Lookup | null {
  const t = typed.trim();
  if (!t) return null;
  const known = findMerchant(t);
  const cat = known?.category ?? categorize(t, '');
  const merchant: Merchant | undefined = known ?? (brandOf(t.toLowerCase(), cat) ? { name: t, pattern: /$^/, category: cat } : undefined);
  const top = rank(cat, merchant).slice(0, 3);
  return top.length ? { name: known?.name ?? t, cat, top } : null;
}

/* ---------- Original line icons (24px grid, drawn for TapRight) ---------- */

const svg = (body: ReactNode, size = 28) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {body}
  </svg>
);

const ICONS: Partial<Record<CategoryId, ReactNode>> & { other: ReactNode } = {
  groceries: <><path d="M3 4h2l2.2 10.5h10.6L20 7H6.3" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></>,
  wholesale: <><path d="M3 9l9-5 9 5v11H3z" /><path d="M7 20v-6h10v6M7 17h10" /></>,
  dining: <><path d="M5 9h12v4a6 6 0 0 1-12 0z" /><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H16.5M8 3.5c0 1.5 1 1.5 1 3M12 3.5c0 1.5 1 1.5 1 3" /></>,
  gas: <><path d="M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M3 20h12M4 10h10" /><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3" /></>,
  airfare: <path d="M10.5 20l1.5-6-6 2.5-1.5-1 5-4.5V4.5a1.5 1.5 0 0 1 3 0V11l5 4.5-1.5 1-6-2.5 1.5 6z" />,
  hotels: <><path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6" /><circle cx="7" cy="11" r="2" /></>,
  transit: <><path d="M5 16V11l2-5h10l2 5v5H5z" /><path d="M5 11h14" /><circle cx="8" cy="16.5" r="1.5" /><circle cx="16" cy="16.5" r="1.5" /></>,
  amazon: <><path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z" /><path d="M3.5 7.5 12 11.5l8.5-4M12 11.5v9" /></>,
  online: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
  other: <><path d="M5 8h14l-1 12H6z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>,
};
export const StoreIcon = ({ cat, size }: { cat: CategoryId; size?: number }) => svg(ICONS[cat] ?? ICONS.other, size);

const STEP_ICONS = {
  cards: (
    <>
      <rect x="2.5" y="8" width="15" height="10" rx="2" />
      <path d="M6.5 5h13a2 2 0 0 1 2 2v8" />
      <path d="M5.5 12h3" />
    </>
  ),
  tap: (
    <>
      <path d="M4 10l1-5h14l1 5" />
      <path d="M4 10a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5 12v8h14v-8" />
      <path d="M10 20v-4h4v4" />
    </>
  ),
  plan: (
    <>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4M9 17v-3M12 17v-6M15 17v-4" />
    </>
  ),
};

/* ---------- Shared pieces ---------- */

function useLookup(initial: string) {
  const [q, setQ] = useState('');
  const shown = lookupAnywhere(q) ?? lookupAnywhere(initial)!;
  // Counts that a hero lookup ran, after the answer has stayed up a moment. Never what was typed.
  const key = q.trim() ? `${shown.name}|${shown.cat}` : '';
  useEffect(() => {
    if (!key) return;
    const t = window.setTimeout(() => track({ event: 'lookup' }), 1500);
    return () => window.clearTimeout(t);
  }, [key]);
  return { q, setQ, shown, typed: !!q.trim() };
}

function SearchBox({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  return (
    <div className="hero-search">
      <label htmlFor="hero-q">Where are you paying?</label>
      <div className="hero-input">
        {svg(<><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>, 22)}
        <input
          id="hero-q"
          type="search"
          list="hero-ideas"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Type a store, like Costco"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <datalist id="hero-ideas">{IDEAS.map((s) => <option key={s} value={s} />)}</datalist>
      <div className="hero-try" role="group" aria-label="Examples">
        <span>Try</span>
        {EXAMPLES.map((s) => (
          <button key={s} type="button" className="pill" aria-pressed={q === s} onClick={() => setQ(s)}>{s}</button>
        ))}
      </div>
    </div>
  );
}

interface LandingProps {
  onPick: () => void;
  onFile: () => void;
  onSample: () => void;
  onDropFile: (f: File | undefined) => void;
  look: 'a' | 'b';
}

function Steps({ onPick, onFile, onSample, onDropFile }: Omit<LandingProps, 'look'>) {
  const [over, setOver] = useState(false);
  const drop = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); onDropFile(e.dataTransfer.files[0]); },
  };
  return (
    <section className="lsteps" aria-labelledby="how-h">
      <h2 id="how-h">How it works</h2>
      <ol>
        <li>
          <span className="lstep-ic">{svg(STEP_ICONS.cards, 30)}</span>
          <b>Pick the cards you hold</b>
          <span>About 80 cards from every big issuer, plus airline and hotel cards. Add one that isn’t listed. Remembered in this browser only.</span>
          <button className="btn" onClick={onPick}>Pick my cards</button>
        </li>
        <li>
          <span className="lstep-ic">{svg(STEP_ICONS.tap, 30)}</span>
          <b>Look up the store when you pay</b>
          <span>Type Costco, Shell or Uber Eats and see which of your cards earns the most there, and why. No file needed.</span>
        </li>
        <li className={`lstep-drop${over ? ' on' : ''}`} {...drop}>
          <span className="lstep-ic">{svg(STEP_ICONS.plan, 30)}</span>
          <b>Get a yearly plan from a statement</b>
          <span>Drop a CSV or Excel export here for the right card by category and how much more you’d earn a year. Read in this tab only, never uploaded.</span>
          <span className="row-btns">
            <button className="btn ghost" onClick={onFile}>Analyze my statement</button>
            <button className="linkish" onClick={onSample}>Try sample data</button>
          </span>
        </li>
      </ol>
    </section>
  );
}

/* ---------- Look A: search beside a phone showing the answer ---------- */

function Phone({ shown }: { shown: Lookup }) {
  const [best, ...rest] = shown.top;
  return (
    <div className="phone" aria-live="polite">
      <div className="phone-screen">
        <div className="phone-bar"><img src="/logo.svg" alt="" width="18" height="18" /> TapRight</div>
        <div className="phone-store">
          <span className="phone-ic"><StoreIcon cat={shown.cat} size={20} /></span>
          <span><b>{shown.name}</b><small>{CATEGORY_LABELS[shown.cat]}</small></span>
        </div>
        <p className="eyebrow">Use</p>
        <div className="phone-card"><CardArt card={best.card} /></div>
        <p className="phone-rate"><b>{pct(best.cents)} back</b> with {best.card.name}</p>
        <ol className="phone-also">
          {rest.map((p) => (
            <li key={p.card.id}><Mini card={p.card} /><span>{p.card.name}</span><em>{pct(p.cents)}</em></li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function LookA(props: LandingProps) {
  const { q, setQ, shown, typed } = useLookup('Costco');
  return (
    <>
      <header className="band top lhero la">
        <div className="wrap la-grid">
          <div>
            <p className="kicker">Free · no sign-up · nothing uploaded</p>
            <h1>Use the right card, every time</h1>
            <p className="lede">Type where you’re paying and see which credit card earns the most there. Pick the cards you hold and it ranks just yours.</p>
            <SearchBox q={q} setQ={setQ} />
            <p className="note la-caption">
              {typed ? 'Top cards out of about 80.' : 'Example: the top card at Costco out of about 80.'}{' '}
              <button className="linkish" onClick={props.onPick}>Pick your cards</button> to see which of yours wins.{' '}
              <a href={`/best/${CATEGORY_SLUGS[shown.cat]}`}>Full ranking</a>
            </p>
          </div>
          <Phone shown={shown} />
        </div>
      </header>
      <main className="band">
        <div className="wrap">
          <Steps {...props} />
          <GuideTiles />
        </div>
      </main>
    </>
  );
}

/* ---------- Look B: centered search over a strip of example answers ---------- */

function ProofTile({ l, big }: { l: Lookup; big?: boolean }) {
  const best = l.top[0];
  return (
    <div className={`proof${big ? ' big' : ''}`}>
      <div className="proof-store">
        <span className="phone-ic"><StoreIcon cat={l.cat} size={big ? 24 : 20} /></span>
        <span><b>{l.name}</b><small>{CATEGORY_LABELS[l.cat]}</small></span>
      </div>
      <div className="proof-card"><CardArt card={best.card} /></div>
      <p className="proof-rate"><b>{pct(best.cents)} back</b><span>{best.card.name}</span></p>
      {big && l.top.length > 1 && (
        <ol className="phone-also">
          {l.top.slice(1).map((p) => (
            <li key={p.card.id}><Mini card={p.card} /><span>{p.card.name}</span><em>{pct(p.cents)}</em></li>
          ))}
        </ol>
      )}
    </div>
  );
}

const STRIP = ['Costco', 'Starbucks', 'Uber'].map((s) => lookupAnywhere(s)!).filter(Boolean);

function LookB(props: LandingProps) {
  const { q, setQ, shown, typed } = useLookup('Costco');
  return (
    <>
      <header className="band top lhero lb">
        <div className="wrap">
          <div className="lb-head">
            <img className="lb-logo" src="/logo.svg" alt="" width="56" height="56" />
            <h1>Use the right card, every time</h1>
            <p className="lede">Type where you’re paying and see which credit card earns the most there. Free, no sign-up, and nothing leaves your browser.</p>
            <SearchBox q={q} setQ={setQ} />
          </div>
          <div className="lb-strip" aria-live="polite">
            {typed ? <ProofTile l={shown} big /> : STRIP.map((l) => <ProofTile key={l.name} l={l} />)}
          </div>
          <p className="note lb-caption">
            Top card out of about 80 at each place. <button className="linkish" onClick={props.onPick}>Pick your cards</button> to rank just the ones you hold.
          </p>
        </div>
      </header>
      <main className="band">
        <div className="wrap">
          <Steps {...props} />
          <GuideTiles />
        </div>
      </main>
    </>
  );
}

/** The first-visit home page: a live store lookup across all cards, then how it works and the guides. */
export function Landing(props: LandingProps) {
  return props.look === 'b' ? <LookB {...props} /> : <LookA {...props} />;
}
