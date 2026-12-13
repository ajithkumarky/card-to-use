import { useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { CATEGORY_LABELS, brandOf, categorize } from '../core/categories';
import { findMerchant, type Merchant } from '../core/merchants';
import { buildCheatSheet, foldCheatRows } from '../core/labs';
import type { Card, CategoryId, PointMode, Transaction } from '../core/types';
import { rank, type Ranked } from '../seo/pages';
import { CardArt, Mini } from './views';
import { GuideTiles } from './guides';
import { cardMeta } from './views/cardLook';
import { multiplierText, money } from './format';
import { CheatExport } from './lazy';
import { track } from './usage';
import { WalletRail } from './rail';
import { GUIDE_BASE, REGION } from '../core/region';

/** Store suggestions for the hero box: the merchant directory plus the brands that carry a card bonus. */
const EXAMPLES = REGION.examples.slice(0, 5);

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

/** The one-line promise: used under the hero headline and beside the statement upload. */
export const PrivacyBadge = ({ text, pop }: { text: string; pop?: boolean }) => (
  <span className={`trust${pop ? ' pop' : ''}`}>{svg(SHIELD, pop ? 22 : 18)}<span>{text}</span></span>
);

/** One line above the footer, in place of a boxed section: the claims here are each checked against what the app does (see the privacy policy). */
function TrustBar() {
  return (
    <p className="trustbar">
      <span aria-hidden="true">🔒</span> Your data stays on your device · No sign-up · No ads or affiliate links ·{' '}
      <a href="#privacy">Verify live</a> · <a href="/legal/privacy">Read the privacy policy →</a>
    </p>
  );
}

/* ---------- Shared pieces ---------- */

interface LandingProps {
  /** This period's to-do card, shown above the cheat sheet once cards are saved. */
  todo?: import('react').ReactNode;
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
  /** Statement transactions when loaded, so Home's cheat sheet can also list the person's top merchants. */
  transactions?: Transaction[];
  months?: number;
  /** Optional custom heading & filename for Home's cheat sheet (used in Household P1/P2 filter mode). */
  cheatTitle?: string;
  cheatFilename?: string;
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
          <span>Type {REGION.examples.slice(0, 2).join(', ')} or {REGION.examples[2]} and see which of your cards earns the most there, and why. No file needed.</span>
        </li>
        <li className={`lstep-drop${over ? ' on' : ''}`} {...drop}>
          <span className="lstep-ic">{svg(STEP_ICONS.plan, 30)}</span>
          <b>Get a yearly plan from any statement</b>
          <span>Choose PDF statements or CSV/Excel exports from any bank or card, one or several, for the right card by category and how much more you’d earn a year.</span>
          <span className="row-btns">
            <button className="btn ghost" onClick={onFile}>Check my statement</button>
            <button className="linkish" onClick={onSample}>Try sample data</button>
          </span>
        </li>
      </ol>
    </section>
  );
}

/**
 * "See it in action": a poster and play button only. The video file isn't requested until it's played (the poster is
 * lazy-loaded too), so it costs the page nothing. Narrated, with captions on by default.
 * The recording shows the US site, so it appears there only.
 */
function DemoVideo() {
  const [playing, setPlaying] = useState(false);
  if (REGION.id === 'in') return null;
  const base = REGION.id === 'uk' ? '/demo/tapright-demo-uk' : '/demo/tapright-demo';
  return (
    <section className="demo" aria-labelledby="demo-h">
      <h2 id="demo-h">See it in action</h2>
      <p className="note">A one-minute walkthrough with voiceover: add your cards, look up a store, and read a statement.</p>
      <div className="demo-frame">
        {playing ? (
          <video controls autoPlay playsInline preload="metadata" poster={`${base}-poster.jpg`} aria-label="TapRight demo, narrated">
            <source src={`${base}.mp4`} type="video/mp4" />
            <track kind="captions" src={`${base}.vtt`} srcLang="en" label="English" default />
          </video>
        ) : (
          <button type="button" className="demo-play" onClick={() => setPlaying(true)} aria-label="Play the 1-minute narrated demo">
            <img src={`${base}-poster.jpg`} alt="" width="1280" height="720" loading="lazy" decoding="async" />
            <span className="demo-btn" aria-hidden="true">▶</span>
            <span className="demo-len">{REGION.id === 'uk' ? '1:08' : '1:12'} · voiceover and captions</span>
          </button>
        )}
      </div>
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

const STRIP = REGION.examples.slice(0, 3).map((s) => lookupAnywhere(s)!).filter(Boolean);

const SHORT_CHEAT_LABEL: Record<string, string> = {
  [CATEGORY_LABELS.gas]: REGION.id === 'uk' ? 'Petrol & EV' : REGION.id === 'in' ? 'Fuel & EV' : 'Gas & EV',
  'Costco in store (Visa only)': 'Costco (Visa)',
  'Rideshare and transit': 'Rideshare',
  [CATEGORY_LABELS.utilities]: REGION.id === 'in' ? 'Bills' : 'Utilities',
  'Online shopping': 'Online',
  [CATEGORY_LABELS.wholesale]: REGION.id === 'us' ? 'Warehouse' : 'Wholesale',
};

/** Personal cheat sheet on Home: folded by category, with top merchants once a statement is loaded, plus local Save image / Print. */
function CheatGlance({
  held,
  mode,
  overrides,
  onCategory,
  onExample,
  transactions = [],
  months = 1,
  cheatTitle,
  cheatFilename,
}: {
  held: Card[];
  mode: PointMode;
  overrides: Record<string, CategoryId>;
  onCategory?: (c: CategoryId) => void;
  onExample?: (store: string) => void;
  transactions?: Transaction[];
  months?: number;
  cheatTitle?: string;
  cheatFilename?: string;
}) {
  const sheet = useMemo(() => buildCheatSheet({ held, mode, transactions, months, overrides }), [held, mode, transactions, months, overrides]);
  const rows = useMemo(() => foldCheatRows(sheet.categories), [sheet.categories]);
  const personal = sheet.merchants.length > 0;
  const imageRows = useMemo(() => {
    const wanted = ['Restaurants', 'Dining', 'Groceries', CATEGORY_LABELS.gas, 'Flights', 'Hotels', 'Rideshare and transit', 'Online shopping', 'Costco in store (Visa only)', 'Everything else'];
    return [...sheet.merchants.slice(0, 5), ...sheet.categories.filter((c) => wanted.includes(c.label))];
  }, [sheet]);
  const [all, setAll] = useState(false);
  return (
    <section className="glance" id="cheatsheet" aria-labelledby="glance-h">
      <details open>
        <summary className="glance-head">
          <h2 id="glance-h">{cheatTitle ?? 'Your cheat sheet'}</h2>
        </summary>
        <div className="glance-bar">
          <p className="note glance-sub">From {held.length} {held.length === 1 ? 'card' : 'cards'} · {mode === 'cash' ? 'Cash back' : 'Points value'}</p>
          <CheatExport rows={imageRows} personal={personal} title={cheatTitle} filename={cheatFilename} />
        </div>
        {personal && (
          <>
            <h3 className="glance-kicker">Your top merchants</h3>
            <ul className="cheat open">
              {sheet.merchants.slice(0, 6).map((r) => (
                <li key={r.label}>
                  <button type="button" className="cheat-btn" onClick={() => { track({ event: 'cheat', detail: 'tap' }); onExample?.(r.label); }} aria-label={`${r.label}: ${r.pick.card.name}. Look up this store`}>
                    <span className="cheat-top">
                      <span className="cheat-name">{r.label}{r.spend ? <small> {money(r.spend)}/yr</small> : null}</span>
                      <small className="cheat-pct">{pct(r.pick.cents)} {r.pick.card.program === 'cash' || mode === 'cash' ? 'cash' : 'pts'}</small>
                    </span>
                    <span className="cheat-who">
                      <Mini card={r.pick.card} />
                      <span className="cheat-card"><b>{r.pick.card.name}</b><em className="meta">{cardMeta(r.pick.card)}</em></span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <h3 className="glance-kicker">By category</h3>
          </>
        )}
        <ul className={`cheat${all ? ' open' : ''}`}>
          {rows.map((r) => (
            <li key={r.label}>
              <button type="button" className="cheat-btn" onClick={() => { track({ event: 'cheat', detail: 'tap' }); if (r.cat) onCategory?.(r.cat); }} aria-label={`${r.label}: ${r.pick.card.name}. Show the ranking`}>
                <span className="cheat-top">
                  <span className="cheat-name" title={r.folds?.length ? `Also: ${r.folds.join(', ')}` : undefined}>
                    {SHORT_CHEAT_LABEL[r.label] ? (
                      <>
                        <span className="long">{r.label}</span>
                        <span className="short">{SHORT_CHEAT_LABEL[r.label]}</span>
                      </>
                    ) : r.label}
                  </span>
                  <small className="cheat-pct">{pct(r.pick.cents)} {r.pick.card.program === 'cash' || mode === 'cash' ? 'cash' : 'pts'}</small>
                </span>
                <span className="cheat-who">
                  <Mini card={r.pick.card} />
                  <span className="cheat-card"><b>{r.pick.card.name}</b><em className="meta">{cardMeta(r.pick.card)}</em></span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {(() => {
          const f = rows.find((r) => r.folds?.length)?.folds ?? [];
          return f.length ? <p className="note fold-note">Everything else also covers: {f.slice(0, 5).join(', ')}{f.length > 5 ? ` +${f.length - 5} more` : ''}</p> : null;
        })()}
        {rows.length > 8 && (
          <button type="button" className="linkish cheat-more" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Fewer categories ▴' : `All ${rows.length} categories ▾`}
          </button>
        )}
        {!personal && (
          <p className="note glance-hint">{REGION.id === 'us' ? 'Counts your rotating categories. ' : ''}<a href="#plan">Add a statement</a> to include your own top stores.</p>
        )}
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
              {props.todo}
              <CheatGlance
                held={props.held.filter((c) => !props.paused?.includes(c.id))}
                mode={props.mode ?? 'cash'}
                overrides={props.overrides ?? {}}
                onCategory={props.onCategory}
                onExample={props.onExample}
                transactions={props.transactions}
                months={props.months}
                cheatTitle={props.cheatTitle}
                cheatFilename={props.cheatFilename}
              />
              {REGION.guides && <p className="new-card-link">Thinking of a new card? <a href={`${GUIDE_BASE}/best/`}>Compare the best cards across every issuer →</a></p>}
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
            <p className="lede">Type where you’re paying and see which credit card earns the most there. </p>
            <PrivacyBadge pop text="Free, no sign-up · your statements stay on your device" />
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
                <p className="proof-foot note">
                  {REGION.id === 'us' ? 'Everyday rates. Rotating 5% quarterly categories aren’t counted here.' : 'Everyday rates. Promotional offers and welcome bonuses aren’t counted here.'}
                </p>
              </div>
            </>
          )}
        </div>
      </header>
      <main className="band">
        <div className="wrap">
          <Steps {...props} />
          <DemoVideo />
          <GuideTiles />
          <TrustBar />
        </div>
      </main>
    </>
  );
}
