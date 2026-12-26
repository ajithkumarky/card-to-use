import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BRANDS, CATEGORY_LABELS, brandOf, categorize } from '../core/categories';
import { programs } from '../core/catalog';
import { protectionKindFor } from '../core/perks';
import { rankForPurchase, type PurchasePick } from '../core/recommend';
import { findMerchant, MERCHANTS } from '../core/merchants';
import { CATEGORY_IDS, type BrandId, type Card, type CategoryId, type Network, type PointMode, type SubTarget } from '../core/types';
import { fullName, rateText, money } from './format';
import { cardMeta } from './views/cardLook';
import { Mini, OnlineOnly } from './views';
import { StaleNotice } from './rotatingNotice';
import { track } from './usage';
import { NearbyStores } from './nearby';
import { CATEGORY_SLUGS } from '../seo/pages';
import { GUIDE_BASE, REGION } from '../core/region';
import { ukTips } from '../core/regions/uk-tips';
import { inTips } from '../core/regions/in-tips';
import { LOYALTY_SOURCE } from '../core/regions/uk-loyalty';

/** Places to pay, offered as suggestions: the merchant directory plus the brands whose cards pay a bonus. */
const SUGGESTIONS = [...new Set([...MERCHANTS.map((m) => m.name), ...Object.values(BRANDS).map((b) => b.name.split(',')[0])])].sort((a, b) =>
  a.localeCompare(b),
);

const NETWORK_NAMES: Record<Network, string> = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', rupay: 'RuPay', diners: 'Diners Club' };

/** The category, with the brand when it adds something: "Delta (flights)", but just "warehouse clubs" for a store already named Costco. */
const where = (cat: CategoryId, brand?: BrandId, store?: string) =>
  brand && BRANDS[brand].name.toLowerCase() !== store?.toLowerCase() ? `${BRANDS[brand].name} (${CATEGORY_LABELS[cat].toLowerCase()})` : CATEGORY_LABELS[cat].toLowerCase();

const onlineOnly = (p: PurchasePick) => p.source === 'category' && !!p.via && !!p.card.onlineOnly?.includes(p.via);

function why(p: PurchasePick, cat: CategoryId, brand?: BrandId): string {
  const cap = (p.cap && (p.source === 'rotating' ? ` on the first ${money(p.cap)} this quarter` : ` up to ${money(p.cap)} a year`)) || '';
  switch (p.source) {
    case 'sub': {
      const boost = p.subBoostCents ? `+${Math.round(p.subBoostCents * 10) / 10}%` : '';
      const rem = p.subRemaining ? ` · ${money(p.subRemaining)} left to spend` : '';
      return `Prioritized for your welcome bonus (${boost} effective${rem}).`;
    }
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

/** Kinds of purchase as pills that wrap. On a phone only the first eight show, with the rest one tap away, instead of a strip that clips at the edge. */
function CatChips({ cat, onPick, idle }: { cat: CategoryId | null; onPick: (k: CategoryId) => void; idle?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`chips cat-wrap${open ? ' open' : ''}${idle ? ' idle' : ''}`} role="group" aria-label="Kind of purchase">
      {CATEGORY_IDS.map((k) => (
        <button key={k} className="pill" aria-pressed={cat === k} onClick={() => onPick(k)}>
          {CATEGORY_LABELS[k]}
        </button>
      ))}
      <button type="button" className="pill more-cats" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Fewer' : 'More categories'}
      </button>
    </div>
  );
}

/** Venture X's portal rates are left out of rankings, so say so where it matters: travel lookups. */
const PORTAL_HINT = 'Tip: 2x direct; 5x–10x via Capital One Travel.';
const portalHint = (c: Card, cat: CategoryId | null) => c.id === 'capital-one-venture-x' && (cat === 'airfare' || cat === 'hotels' || cat === 'travel');

interface QuickProps {
  held: Card[];
  /** Every card in the catalog: ranked when no cards are saved yet. */
  all: Card[];
  /** Show the card picker in place of the lookup. */
  picking: boolean;
  mode: PointMode;
  overrides: Record<string, CategoryId>;
  picker: ReactNode;
  /** The typed store, kept by the page so Home's example buttons can fill it in. */
  merchant: string;
  onMerchant: (v: string) => void;
  /** A category chosen elsewhere on the page (a cheat-sheet tile). `n` changes on every tap so the same category can be chosen again. */
  forced?: { id: CategoryId; n: number } | null;
  /** Focus the merchant search input immediately (used by `/#home?focus=1` & iOS Shortcut). */
  autoFocus?: boolean;
  /** Traveling outside the U.S.: subtracts FTF and flags lower-acceptance networks. */
  abroad?: boolean;
  onAbroad?: (on: boolean) => void;
  /** Active or paused welcome-bonus spend targets. */
  subTargets?: SubTarget[];
  onToggleSub?: (cardId: string) => void;
}

/** The store lookup on Home: type where you're about to pay and see which of your cards earns most there. No file needed. */
export function QuickPick({ held, all, picking, mode, overrides, picker, merchant, onMerchant, forced, autoFocus, abroad = false, onAbroad, subTargets = [], onToggleSub }: QuickProps) {
  const saved = held.length > 0;
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus && !picking) searchRef.current?.focus();
  }, [autoFocus, picking]);
  const [peekAll, setPeekAll] = useState(false);
  const [prioritizeProtection, setPrioritizeProtection] = useState(false);
  const [showCats, setShowCats] = useState(false);
  const pool = saved && !peekAll ? held : all;
  const [chosen, setChosen] = useState<CategoryId | null>(null);
  const [changing, setChanging] = useState(false);
  useEffect(() => {
    if (!forced) return;
    onMerchant('');
    setChosen(forced.id);
    setChanging(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forced?.n]);
  const typed = merchant.trim();
  const guessed = typed ? categorize(typed, '', overrides) : null;
  const cat = chosen ?? guessed;
  const brand = typed && cat ? brandOf(typed, cat) : undefined;
  const known = typed ? findMerchant(typed) : undefined;
  const protectionKind = cat ? protectionKindFor(typed, cat, known?.name) : undefined;
  const effectiveSubs = saved && !peekAll ? subTargets : [];
  const ranked = cat
    ? rankForPurchase(pool, cat, brand, programs, mode, known?.accepts, {
        abroad,
        protectionKind,
        prioritizeProtection,
        subTargets: effectiveSubs,
      })
    : [];
  const [best, ...restAll] = ranked;
  const protectedRunner = !prioritizeProtection && best && !best.protection?.strong ? restAll.find((p) => p.protection?.strong && p.accepted !== false) : undefined;
  const activeSub = saved && !peekAll ? subTargets.find((s) => s.targetSpend > s.spentSoFar && held.some((c) => c.id === s.cardId)) : undefined;
  const activeSubCard = activeSub ? held.find((c) => c.id === activeSub.cardId) : undefined;
  // When this quarter's rotating bonus wins, the everyday winner is shown too, so the lookup and the guide tiles agree.
  const everyday = best?.source === 'rotating' && cat ? rankForPurchase(pool.map((c) => ({ ...c, rotating: undefined })), cat, brand, programs, mode, known?.accepts, { abroad })[0] : undefined;
  const rest = saved ? restAll : restAll.slice(0, 3);
  const unsure = !!typed && !chosen && guessed === 'other' && !known;
  // Counts a lookup once an answer has stayed on screen for a moment, so typing doesn't count every letter.
  // Only the fact that a lookup ran is sent, never what was typed or which card won.
  const lookupKind: 'store' | 'category' | 'unknown' = unsure ? 'unknown' : chosen && !typed ? 'category' : 'store';
  const answerKey = best ? `${typed}|${cat}|${lookupKind}` : '';
  useEffect(() => {
    if (!answerKey) return;
    const t = window.setTimeout(() => {
      track({ event: 'lookup' });
      track({ event: 'lookup_kind', detail: lookupKind });
    }, 1500);
    return () => window.clearTimeout(t);
  }, [answerKey, lookupKind]);

  if (picking)
    return (
      <section>
        <p className="sub">Pick your cards once. They’re remembered in this browser, so next time this page opens straight to the answer.</p>
        {picker}
      </section>
    );

  return (
    <section className={`quick${saved ? ' saved' : ''}`}>
      <div className="find-row">
        <label className="find big">
          <span className="find-lbl-row">
            <span>Where are you paying?</span>
            {onAbroad && (
              <button
                type="button"
                className={`abroad-pill${abroad ? ' on' : ''}`}
                aria-pressed={abroad}
                onClick={() => {
                  const next = !abroad;
                  onAbroad(next);
                  track({ event: 'abroad', detail: next ? 'on' : 'off' });
                }}
              >
                ✈ {abroad ? 'Abroad · FTF on' : 'Abroad'}
              </button>
            )}
          </span>
          <input
            ref={searchRef}
            type="search"
            list="merchant-ideas"
            autoComplete="off"
            enterKeyHint="search"
            placeholder={`Like ${REGION.examples.slice(0, 3).join(', ')}`}
            value={merchant}
            onChange={(e) => {
              onMerchant(e.target.value);
              setChosen(null);
              setChanging(false);
              setPrioritizeProtection(false);
            }}
          />
        </label>
      </div>
      {!typed && !chosen && <NearbyStores onPick={(name, category) => { onMerchant(name); setChosen(category ?? null); setChanging(false); }} />}
      {activeSub && activeSubCard && onToggleSub && (
        <div className={`sub-banner${activeSub.active ? '' : ' paused'}`} role="status">
          <span>
            <b>{activeSub.active ? 'Chasing welcome bonus:' : 'Welcome bonus paused:'}</b> {activeSubCard.name} ({money(Math.max(0, activeSub.targetSpend - activeSub.spentSoFar))} left)
          </span>
          <button type="button" className="linkish" onClick={() => onToggleSub(activeSub.cardId)}>
            {activeSub.active ? 'Pause' : 'Resume'}
          </button>
        </div>
      )}
      <datalist id="merchant-ideas">
        {SUGGESTIONS.map((s) => <option key={s} value={s} />)}
      </datalist>

      {cat && !unsure ? (
        <div className="matched" role="status">
          <div className="matched-main">
            <span className="matched-tick" aria-hidden="true">✓</span>
            <div>
              {chosen && !typed ? (
                <b>Best card for {CATEGORY_LABELS[cat].toLowerCase()}</b>
              ) : (
                <>
                  <b>{known && !chosen ? known.name : typed || CATEGORY_LABELS[cat]}</b>
                  <span className="matched-cat"><span className="matched-pre">{known && !chosen ? 'counts as ' : chosen && typed ? 'treated as ' : ''}</span>{where(cat, brand, known?.name)}</span>
                  {known?.accepts && known.accepts.length < 4 && !chosen && (
                    <span className="matched-accepts">{known.accepts.map((n) => NETWORK_NAMES[n]).join(', ')} only</span>
                  )}
                </>
              )}
            </div>
            <div className="matched-actions">
              <button className="linkish" aria-expanded={changing} onClick={() => setChanging((v) => !v)}><span className="long">Change category</span><span className="short">Change</span></button>
              {(typed || chosen) && (
                <button className="linkish clear" onClick={() => { onMerchant(''); setChosen(null); setChanging(false); }}>Clear</button>
              )}
            </div>
          </div>
          {known && !chosen && known.note && <p className="matched-note">{known.note}</p>}
          {known && !chosen && known.loyalty && <p className="matched-note loyalty-note">🛍️ Also scan your {known.loyalty.scheme}: {known.loyalty.earn} (about {known.loyalty.percent}% back). It adds to what your card earns.{known.loyalty.note ? ` ${known.loyalty.note}` : ''} <a href={LOYALTY_SOURCE} target="_blank" rel="noopener noreferrer">Source</a></p>}
          {known && !chosen && known.surcharge && <p className="matched-note surcharge-note">💳 Card fee: {known.surcharge.text} <a href={known.surcharge.source} target="_blank" rel="noopener noreferrer">Source</a></p>}
          {changing && (
            <CatChips cat={cat} onPick={(k) => { setChosen(k); setChanging(false); }} />
          )}
        </div>
      ) : (
        <>
          {unsure ? (
            <>
              <p className="note">I don’t know “{typed}”. Pick what you’re buying for a better answer:</p>
              <CatChips cat={cat} onPick={setChosen} idle />
            </>
          ) : (
            <div className="idle-browse">
              {saved && !typed && (
                <div className="quick-chips" role="group" aria-label="Try a store">
                  {REGION.examples.slice(0, 5).map((n) => (
                    <button key={n} type="button" className="pill" onClick={() => onMerchant(n)}>{n}</button>
                  ))}
                </div>
              )}
              <button type="button" className="linkish browse-cats-btn" aria-expanded={showCats} onClick={() => setShowCats((v) => !v)}>
                {showCats ? 'Hide categories ▴' : 'Or browse by category ▾'}
              </button>
              {showCats && <CatChips cat={cat} onPick={(k) => { setChosen(k); setShowCats(false); }} idle />}
            </div>
          )}
        </>
      )}
      {best && saved && held.filter((c) => c.rotating?.stale).map((c) => <StaleNotice key={c.id} card={c} />)}
      {best && (
        <div className={`answer${unsure ? ' unsure' : ''}`} aria-live="polite">
          <div className="answer-card">
            <Mini card={best.card} lg />
            <div>
              <p className="scope">
                <span className="scope-pill">{saved && !peekAll ? `From your ${held.length} ${held.length === 1 ? 'card' : 'cards'}` : `Best overall · ${all.length} cards`}</span>
                {saved && (
                  <button type="button" className="linkish scope-switch" onClick={() => setPeekAll(!peekAll)}>
                    {peekAll ? <><span className="long">Back to your cards</span><span className="short">My cards</span></> : <><span className="long">See all cards</span><span className="short">All cards</span></>}
                  </button>
                )}
              </p>
              <p className="eyebrow">{unsure ? (saved ? 'Use for everyday spending' : 'Best everyday card') : saved ? 'Use' : 'Best card'}</p>
              <h2>{fullName(best.card)}</h2>
              <p className="answer-rate">
                {rateText(best.card, best.rate, programs, mode)}
                {onlineOnly(best) && <OnlineOnly />}
                {abroad && best.ftfPenalty ? (
                  <span className="warn-chip">−{best.ftfPenalty}% foreign fee</span>
                ) : abroad && best.ftfUnknown ? (
                  <span className="warn-chip muted">Foreign fee not checked</span>
                ) : abroad ? (
                  <span className="perk-chip">No foreign fee</span>
                ) : null}
                {best.protection && <span className={`perk-chip${best.protection.strong ? ' strong' : ''}`}>🛡 {best.protection.label}</span>}
              </p>
              {best.warnings?.filter((w) => !/foreign fee/i.test(w)).map((w) => (
                <p className="note warn-note" key={w}>⚠ {w}</p>
              ))}
              {protectedRunner && (
                <p className="prot-tip" role="status">
                  <span>
                    🛡 <b>Protection smart-pick:</b> <b>{protectedRunner.card.name}</b> includes <b>{protectedRunner.protection!.label}</b> — often worth more than extra points here.
                  </span>
                  <button
                    type="button"
                    className="linkish"
                    onClick={() => {
                      setPrioritizeProtection(true);
                      track({ event: 'protection', detail: 'prioritize' });
                    }}
                  >
                    Prioritize protection
                  </button>
                </p>
              )}
              {prioritizeProtection && (
                <p className="note">
                  Prioritizing purchase/travel protection.{' '}
                  <button type="button" className="linkish" onClick={() => setPrioritizeProtection(false)}>Rank by rewards only</button>
                </p>
              )}
              {portalHint(best.card, cat) && <p className="note portal-hint">{PORTAL_HINT}</p>}
              {unsure && <p className="note"><b>No bonus known for “{typed}”.</b> This is the card with the best rate on anything else. Pick a kind of purchase above to see a bonus.</p>}
              <p className="note">{best.accepted === false ? `${known!.name} doesn’t take any of your cards’ networks.` : why(best, cat!, brand)}</p>
              {everyday && everyday.card.id !== best.card.id && (
                <p className="note">
                  Counts this quarter’s rotating bonus. Without it, the best everyday card here is <b>{everyday.card.name}</b> at {rateText(everyday.card, everyday.rate, programs, mode)}.
                </p>
              )}
              {REGION.id === 'uk' && cat && !unsure && ukTips({ category: cat, network: best.card.network, abroad }).map((t) => (
                <p className="note uk-tip" key={t.id}>💷 {t.text} <a href={t.source} target="_blank" rel="noopener noreferrer">Source</a></p>
              ))}
              {REGION.id === 'in' && cat && !unsure && inTips({ category: cat, issuer: best.card.issuer, network: best.card.network, abroad, annualFee: best.card.annualFee, issuerUrl: best.card.issuerUrl, cardName: best.card.name }).map((t) => (
                <p className="note in-tip" key={t.id}>💡 {t.text} <a href={t.source} target="_blank" rel="noopener noreferrer">Source</a></p>
              ))}
              {onlineOnly(best) && <p className="note">This rate applies to online orders only. In a store it earns the everyday rate.</p>}
              {rest[0] && rest[0].cents === best.cents && rest[0].accepted !== false && <p className="note">{rest[0].card.name} earns the same here.</p>}
            </div>
          </div>
          {rest.length > 0 && (
            <ol className="also" start={2}>
              {rest.map((p) => (
                <li key={p.card.id}>
                  <Mini card={p.card} />
                  <span>
                    <b>{p.card.name}</b> <span className="meta">{cardMeta(p.card)}</span> {rateText(p.card, p.rate, programs, mode)}{onlineOnly(p) && <OnlineOnly />}
                    {p.protection?.strong && <span className="perk-chip strong">🛡 {p.protection.label}</span>}
                    {p.warnings?.map((w) => <span className="warn-chip" key={w}>{w}</span>)}
                    <small>{portalHint(p.card, cat) && <>{PORTAL_HINT} </>}{p.accepted === false ? `${known!.name} doesn’t take ${NETWORK_NAMES[p.card.network!]}.` : why(p, cat!, brand)}</small>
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
          {REGION.guides && <p className="note guide-link">
            Thinking of a new card? See the <a href={`${GUIDE_BASE}/best/${CATEGORY_SLUGS[cat!]}`}>best cards for {CATEGORY_LABELS[cat!].toLowerCase()}</a> across every
            issuer.
          </p>}
          <p className="note answer-disclaimer">
            {REGION.id === 'us'
              ? 'Rates are per dollar, before caps you may already have used this year. Some places take only certain networks (Costco stores take only Visa), so have a second card ready.'
              : 'Rates are before caps or exclusions you may already have hit this period. Some places take only certain networks, so have a second card ready.'}
          </p>
        </div>
      )}
    </section>
  );
}
