import { useState, type DragEvent, type ReactNode } from 'react';
import { CATEGORY_LABELS, brandOf, categorize } from '../core/categories';
import { findMerchant, type Merchant } from '../core/merchants';
import { buildCheatSheet, foldCheatRows } from '../core/labs';
import type { Card, CategoryId, PointMode } from '../core/types';
import { rank, type Ranked } from '../seo/pages';
import { CardArt, Mini } from './views';
import { GuideTiles } from './guides';
import { cardMeta } from './views/cardLook';
import { multiplierText } from './format';
import { WalletRail } from './rail';

/** Store suggestions for the hero box: the merchant directory plus the brands that carry a card bonus. */
const EXAMPLES = ['Costco', 'Starbucks', 'Uber', 'Amazon', 'Whole Foods'];

const pct = (cents: number) => `${(Math.round(cents * 10) / 10).toString()}%`;

export interface Lookup {
  name: string;
  cat: CategoryId;
  top: Ranked[];
  /** Neither a known store nor a brand, so it's ranked as everyday spending. */
  unsure: boolean;
}

/**
 * The best card anywhere for a typed store, out of the whole catalog (about 100 cards), with points at their best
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
  return top.length ? { name: known?.name ?? t, cat, top, unsure: !known && !merchant && cat === 'other' } : null;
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

const SHIELD = (
  <>
    <path d="M12 3l7.5 3v5.5c0 4.6-3.1 8.2-7.5 9.5-4.4-1.3-7.5-4.9-7.5-9.5V6z" />
    <path d="M9 12l2.2 2.2L15.2 10" />
  </>
);
const DATA_ICONS = {
  device: (
    <>
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16.5V20" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
      <path d="M4 4l16 16" />
    </>
  ),
  chat: (
    <>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </>
  ),
};

/** The one-line promise: used under the hero headline and beside the statement upload. */
export const PrivacyBadge = ({ text, pop }: { text: string; pop?: boolean }) => (
  <span className={`trust${pop ? ' pop' : ''}`}>{svg(SHIELD, pop ? 22 : 18)}<span>{text}</span></span>
);

/** Plain-words summary of what happens to data; the privacy policy has the full detail. */
function DataSection() {
  const items: [ReactNode, string, string][] = [
    [DATA_ICONS.device, 'Stays on your device', 'Your statement is read in this tab and never uploaded or saved. The cards you pick are kept only in this browser, and Forget me clears them.'],
    [DATA_ICONS.eye, 'Nothing about you is tracked', 'No account, no cookies, no ads. We count anonymous daily visits and feature use, with no merchants, amounts or cards, and honor Do Not Track.'],
    [DATA_ICONS.chat, 'Only what you choose to send', 'The one thing we receive is feedback you type and send, and an email address only if you add one.'],
  ];
  return (
    <section className="ldata" aria-labelledby="data-h">
      <h2 id="data-h">How we handle your data</h2>
      <ul>
        {items.map(([ic, h, t]) => (
          <li key={h}>
            <span className="lstep-ic">{svg(ic, 26)}</span>
            <b>{h}</b>
            <span>{t}</span>
          </li>
        ))}
      </ul>
      <p className="ldata-more"><a href="/legal/privacy">Read the full privacy policy</a></p>
    </section>
  );
}

/* ---------- Shared pieces ---------- */

interface LandingProps {
  /** The store lookup itself, answered in place. */
  search: ReactNode;
  typed: boolean;
  onExample: (store: string) => void;
  onPick: () => void;
  onFile: () => void;
  onSample: () => void;
  onDropFile: (f: FileList | null | undefined) => void;
  /** The cards saved in this browser. With any, Home becomes a compact lookup instead of the marketing page. */
  held?: Card[];
  mode?: PointMode;
  overrides?: Record<string, CategoryId>;
  /** Cards switched off in the wide-screen wallet rail, and the switch. */
  paused?: string[];
  onToggleCard?: (id: string) => void;
  /** A cheat-sheet tile was tapped: open that category's ranking in the search above. */
  onCategory?: (c: CategoryId) => void;
}

function Steps({ onPick, onFile, onSample, onDropFile }: Pick<LandingProps, 'onPick' | 'onFile' | 'onSample' | 'onDropFile'>) {
  const [over, setOver] = useState(false);
  const drop = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); onDropFile(e.dataTransfer.files); },
  };
  return (
    <section className="lsteps" aria-labelledby="how-h">
      <h2 id="how-h">How it works</h2>
      <ol>
        <li>
          <span className="lstep-ic">{svg(STEP_ICONS.cards, 30)}</span>
          <b>Pick the cards you hold</b>
          <span>About 100 cards from every big issuer, plus airline and hotel cards. Add one that isn’t listed.</span>
          <button className="btn" onClick={onPick}>Pick my cards</button>
        </li>
        <li>
          <span className="lstep-ic">{svg(STEP_ICONS.tap, 30)}</span>
          <b>Look up the store when you pay</b>
          <span>Type Costco, Delta or Uber Eats and see which of your cards earns the most there, and why. No file needed.</span>
        </li>
        <li className={`lstep-drop${over ? ' on' : ''}`} {...drop}>
          <span className="lstep-ic">{svg(STEP_ICONS.plan, 30)}</span>
          <b>Get a yearly plan from any statement</b>
          <span>Choose CSV or Excel exports from any bank or card, one or several, for the right card by category and how much more you’d earn a year. Your file stays on your device.</span>
          <span className="row-btns">
            <button className="btn ghost" onClick={onFile}>Check my statement</button>
            <button className="linkish" onClick={onSample}>Try sample data</button>
          </span>
        </li>
      </ol>
    </section>
  );
}

/* ---------- Hero: centered search over a strip of example answers ---------- */

function ProofTile({ l, onExample }: { l: Lookup; onExample: (s: string) => void }) {
  const best = l.top[0];
  return (
    <button type="button" className="proof" onClick={() => onExample(l.name)}>
      <div className="proof-store">
        <span className="store-ic"><StoreIcon cat={l.cat} size={20} /></span>
        <span><b>{l.name}</b><small>{CATEGORY_LABELS[l.cat]}</small></span>
      </div>
      <div className="proof-card"><CardArt card={best.card} /></div>
      <p className="proof-rate">
        <b>{pct(best.cents)} back</b>
        {multiplierText(best.card, best.rate) && <small>{multiplierText(best.card, best.rate)}</small>}
        <span>{best.card.name}</span>
      </p>
    </button>
  );
}

const STRIP = ['Costco', 'Starbucks', 'Uber'].map((s) => lookupAnywhere(s)!).filter(Boolean);

/** The cheat sheet from TapRight Labs, trimmed to one line per category for a quick look at the register. */
function CheatGlance({ held, mode, overrides, onCategory }: { held: Card[]; mode: PointMode; overrides: Record<string, CategoryId>; onCategory?: (c: CategoryId) => void }) {
  const rows = foldCheatRows(buildCheatSheet({ held, mode, overrides }).categories);
  const [all, setAll] = useState(false);
  return (
    <section className="glance" aria-labelledby="glance-h">
      <details open>
        <summary><h2 id="glance-h">Your cheat sheet</h2></summary>
        <p className="note glance-sub">From your {held.length} {held.length === 1 ? 'card' : 'cards'} · {mode === 'cash' ? 'Cash back' : 'Points value'}</p>
        <ul className={`cheat${all ? ' open' : ''}`}>
          {rows.map((r) => (
            <li key={r.label}>
              <button type="button" className="cheat-btn" onClick={() => r.cat && onCategory?.(r.cat)} aria-label={`${r.label}: ${r.pick.card.name}. Show the ranking`}>
                <Mini card={r.pick.card} />
                <span className="cheat-name" title={r.folds?.length ? `Also: ${r.folds.join(', ')}` : undefined}>{r.label}{r.folds && <small>All other purchases</small>}</span>
                <span className="cheat-card"><b>{r.pick.card.name}</b> <em className="meta">{cardMeta(r.pick.card)}</em> <small>{pct(r.pick.cents)} {r.pick.card.program === 'cash' || mode === 'cash' ? 'cash' : 'pts'}</small></span>
              </button>
            </li>
          ))}
        </ul>
        {rows.length > 8 && (
          <button type="button" className="linkish cheat-more" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Fewer categories ▴' : `All ${rows.length} categories ▾`}
          </button>
        )}
        <p className="note">Counts your rotating categories. Add a statement to see your own top stores, or save this as a phone image in <a href="#labs">TapRight Labs</a>.</p>
      </details>
    </section>
  );
}

/** Home: the store lookup answering in place, example tiles, how it works and the guides. */
export function Landing(props: LandingProps) {
  // Once cards are saved, the page is a tool: no hero, no examples, just the search and the cheat sheet.
  if (props.held?.length)
    return (
      <>
        <main className="band lb lb-compact home-saved">
          <div className="wrap split">
            {props.onToggleCard && (
              <WalletRail held={props.held} paused={props.paused ?? []} onToggle={props.onToggleCard} />
            )}
            <div className="rail-main">
              <h1 className="sr-only">Use the right card, every time</h1>
              <div className="lb-search">{props.search}</div>
              <CheatGlance held={props.held.filter((c) => !props.paused?.includes(c.id))} mode={props.mode ?? 'best'} overrides={props.overrides ?? {}} onCategory={props.onCategory} />
              <section className="glance-statement">
                <h2 className="h3">Check a statement</h2>
                <p className="note">A yearly plan from any bank export: which card to use for each category, and what you would earn.</p>
                <span className="row-btns">
                  <button className="btn ghost" onClick={props.onFile}>Check my statement</button>
                  <button className="linkish" onClick={props.onSample}>Try sample data</button>
                </span>
                <PrivacyBadge text="Private by design: your statements never leave your device" />
              </section>
              <DataSection />
              <p className="new-card-link">Thinking of a new card? <a href="/best/">Compare the best cards across every issuer →</a></p>
            </div>
          </div>
        </main>
      </>
    );
  return (
    <>
      <header className="band top lhero lb">
        <div className="wrap">
          <div className="lb-head">
            <img className="lb-logo" src="/logo.svg" alt="" width="56" height="56" />
            <h1>Use the right card, every time</h1>
            <p className="lede">Type where you’re paying and see which credit card earns the most there. Free, no sign-up.</p>
            <PrivacyBadge pop text="Private by design: your statements never leave your device" />
          </div>
          <div className="lb-search">{props.search}</div>
          {!props.typed && (
            <>
              <div className="hero-try" role="group" aria-label="Examples">
                <span>Try</span>
                {EXAMPLES.map((s) => <button key={s} type="button" className="pill" onClick={() => props.onExample(s)}>{s}</button>)}
              </div>
              <div className="lb-strip">
                {STRIP.map((l) => <ProofTile key={l.name} l={l} onExample={props.onExample} />)}
                <p className="proof-foot note">Everyday rates. Rotating 5% quarterly categories aren’t counted here.</p>
              </div>
            </>
          )}
        </div>
      </header>
      <main className="band">
        <div className="wrap">
          <Steps {...props} />
          <DataSection />
          <GuideTiles />
        </div>
      </main>
    </>
  );
}
