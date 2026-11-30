import { useEffect, useMemo, useRef, useState } from 'react';
import { catalog, libraryCards, programs } from '../core/catalog';
import { combineFiles, missingColumns, monthsCovered, readTable, toTransactions, type ColumnMap, type ParsedFile } from '../core/parse';
import { buildPlan, earnedWith, yearlySpendByGroup } from '../core/recommend';
import { isFeed, localQuarter, offerFor, quarterLabel, staleness, type RotatingFeed } from '../core/rotating';
import bundledRotating from '../data/rotating.json';
import type { Card, CategoryId, PointMode } from '../core/types';
import { BRANDS, CATEGORY_LABELS, categorize, withoutMerchants } from '../core/categories';
import { applyChoices, type Choices } from '../core/choices';
import { MODE_OPTION, MODE_TEXT, POINT_MODES, usd } from './format';
import { forget, recall, recallPoints, remember, rememberPoints } from './memory';
import { QuickPick } from './quick';
import { SuggestionsView } from './suggest';
import { ColumnGuide } from './columnGuide';
import { GuideTiles } from './guides';
import { Landing } from './landing';
import { readFile } from './readFile';
import { FileList } from './fileList';
import { countVisit, track } from './usage';
import { Feedback } from './feedback';
import { SAMPLE_HELD, sampleTable } from './sample';
import { CardPicker, ColumnsView, Mini, MerchantsView, PlanView, StackNote, ThisQuarter, WalletView } from './views';
import { fullName } from './format';

type Page = 'home' | 'plan' | 'use' | 'cards';
type Tab = 'plan' | 'suggest' | 'wallet' | 'merchants' | 'columns';
const TABS: [Tab, string][] = [
  ['plan', 'Which card where'],
  ['suggest', 'Cards to consider'],
  ['wallet', 'Card values'],
  ['merchants', 'Merchants'],
  ['columns', 'File columns'],
];

const SAMPLE = readTable(sampleTable());
const EMPTY = readTable([['Date', 'Description', 'Amount']]);
const SAVED = recall();
const QUARTER = localQuarter();
/** Saved ticks are kept per quarter ("discover-it@2026-Q4") so last quarter's choices don't carry over. */
const tickKey = (id: string) => `${id}@${QUARTER}`;

type Source = 'none' | 'sample' | 'file';

/** One statement the person added: its rows, and the column choices made for it. */
interface Statement {
  id: string;
  name: string;
  file: ParsedFile;
  cols: ColumnMap;
  negative: boolean;
}
let nextId = 0;
const statementFrom = (name: string, file: ParsedFile): Statement => ({ id: `f${nextId++}`, name, file, cols: file.columns, negative: file.purchasesNegative });


export function App() {
  // Transactions live in memory only and are never sent anywhere. Card choices, merchant fixes and settings
  // are remembered in this browser (see memory.ts) once the person makes one, and "Forget me" clears them.
  const [source, setSource] = useState<Source>('none');
  // Several statements can be combined (two cards, or a card and a bank account). Each keeps its own column choices.
  const [statements, setStatements] = useState<Statement[]>([]);
  const [activeId, setActiveId] = useState('');
  const [monthsOverride, setMonthsOverride] = useState<number | null>(null);
  const [held, setHeld] = useState<string[]>(SAVED?.held ?? []);
  const [touched, setTouched] = useState(!!SAVED?.held.length);
  const [asking, setAsking] = useState(false);
  const [editingCards, setEditingCards] = useState(false);
  const [custom, setCustom] = useState<Card[]>(SAVED?.custom ?? []);
  const [rotating, setRotating] = useState<Record<string, CategoryId[]>>(SAVED?.rotating ?? {});
  const [choices, setChoices] = useState<Choices>(SAVED?.choices ?? {});
  const [overrides, setOverrides] = useState<Record<string, CategoryId>>(SAVED?.overrides ?? {});
  const [removed, setRemoved] = useState<string[]>(SAVED?.removed ?? []);
  const [cardLabels, setCardLabels] = useState<Record<string, string>>({});
  const [mode, setModeState] = useState<PointMode>(recallPoints() ?? SAVED?.mode ?? 'best');
  const setMode = (m: PointMode) => {
    setModeState(m);
    rememberPoints(m);
  };
  const [remembered, setRemembered] = useState(!!SAVED);
  // Four pages, one job each: Home (what this is, a search that hands off), "Look up a store" at #use (the only place a
  // store is answered; #use?q=Costco is pre-filled), My cards, and Analyze spending at #plan (statements only).
  // With no hash, someone who has saved cards lands on the lookup; a first visit gets Home.
  const pageFor = (hash: string): Page => {
    const h = hash.split('?')[0];
    return h === '#use' ? 'use' : h === '#cards' ? 'cards' : h === '#plan' ? 'plan' : h === '#home' ? 'home' : SAVED?.held.length ? 'use' : 'home';
  };
  const [page, setPage] = useState<Page>(() => pageFor(window.location.hash));
  const [changingCards, setChangingCards] = useState(false);
  // Step-by-step column questions, shown when the header row didn't say which column is which.
  const [guiding, setGuiding] = useState(false);
  useEffect(() => {
    const onHash = () => setPage(pageFor(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [tab, setTabState] = useState<Tab>('plan');
  const setTab = (t: Tab) => {
    setTabState(t);
    track({ event: 'tab', detail: t });
  };
  // Counts which page was opened, by name only (see usage.ts).
  useEffect(() => { track({ event: 'open', detail: page }); }, [page]);
  useEffect(() => { countVisit(); }, []);
  const [readError, setReadError] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [feed, setFeed] = useState<RotatingFeed>(bundledRotating as RotatingFeed);

  // This quarter's rotating categories, crawled from the issuers' sites by the Worker's daily job.
  // Nothing is sent; if the request fails (or in `npm run dev`) the copy bundled with the app is used.
  useEffect(() => {
    let live = true;
    fetch('/api/rotating', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((f: unknown) => { if (live && isFeed(f)) setFeed(f); })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  const allCards = useMemo(
    () =>
      [...libraryCards, ...custom].map((c) => {
        if (!c.rotating) return c;
        const offer = offerFor(feed, c.id, QUARTER);
        // Your own ticks for this quarter win, then the issuer's list, then older ticks saved before quarters were tracked.
        const categories = rotating[tickKey(c.id)] ?? offer?.categories ?? rotating[c.id] ?? c.rotating.categories;
        const stale = rotating[tickKey(c.id)] ? undefined : staleness(feed, c.id, QUARTER);
        return { ...c, rotating: { ...c.rotating, categories, offer, stale, quarter: quarterLabel(QUARTER) } };
      }),
    [custom, rotating, feed],
  );
  // The statement shown on File columns and in the column questions: the first one still missing a column, else the picked one.
  const current = statements.find((s) => missingColumns(s.cols).length) ?? statements.find((s) => s.id === activeId) ?? statements[0];
  const file = current?.file ?? EMPTY;
  const cols = current?.cols ?? EMPTY.columns;
  const negative = current?.negative ?? EMPTY.purchasesNegative;
  const editCurrent = (patch: Partial<Pick<Statement, 'cols' | 'negative'>>) =>
    setStatements((all) => all.map((s) => (s.id === current?.id ? { ...s, ...patch } : s)));
  const setCols = (c: ColumnMap) => editCurrent({ cols: c });
  const setNegative = (v: boolean) => editCurrent({ negative: v });
  const missing = missingColumns(cols);
  const perFile = useMemo(() => statements.map((s) => toTransactions(s.file, s.cols, s.negative)), [statements]);
  const combined = useMemo(() => combineFiles(perFile), [perFile]);
  const allTransactions = combined.transactions;
  const fileRows = statements.map((s, i) => ({ id: s.id, name: s.name, purchases: perFile[i] ?? [], needsColumns: missingColumns(s.cols).length > 0 }));
  // Merchants removed in the merchant table are left out of every total. The period still counts all of the file.
  const transactions = useMemo(() => withoutMerchants(allTransactions, removed), [allTransactions, removed]);
  // Spend by category, so a card that picks your top category itself (Citi Custom Cash) can be modeled.
  const spendByCat = useMemo(() => {
    const out: Partial<Record<CategoryId, number>> = {};
    for (const t of transactions) {
      const c = categorize(t.description, t.bankCategory, overrides);
      out[c] = (out[c] ?? 0) + t.amount;
    }
    return out;
  }, [transactions, overrides]);
  const heldCards = useMemo(
    () =>
      held
        .map((id) => allCards.find((c) => c.id === id))
        .filter((c): c is Card => !!c)
        .map((c) => applyChoices(c, choices[c.id], spendByCat)),
    [held, allCards, choices, spendByCat],
  );
  const months = monthsOverride ?? monthsCovered(allTransactions);
  const yearlySpend = useMemo(() => yearlySpendByGroup(transactions, months, overrides), [transactions, months, overrides]);
  const plan = useMemo(
    () => buildPlan({ transactions, months, held: heldCards, programs, mode, overrides, cardLabels }),
    [transactions, months, heldCards, mode, overrides, cardLabels],
  );
  // The same plan at the other point value, so the headline can say what it would be either way.
  const otherMode: PointMode = mode === 'cash' ? 'best' : 'cash';
  const otherPlan = useMemo(
    () => buildPlan({ transactions, months, held: heldCards, programs, mode: otherMode, overrides, cardLabels }),
    [transactions, months, heldCards, otherMode, overrides, cardLabels],
  );
  // What each held card adds over the rest of the wallet. My cards and the annual-fee check both judge fees by this.
  const adds = useMemo(() => {
    const all = earnedWith(yearlySpend, heldCards, programs, mode).total;
    return new Map(heldCards.map((c) => [c.id, all - earnedWith(yearlySpend, heldCards.filter((h) => h.id !== c.id), programs, mode).total]));
  }, [yearlySpend, heldCards, mode]);

  // Remember choices once the person has made one. The sample's cards are never saved.
  useEffect(() => {
    const used = touched || custom.length > 0 || Object.keys(overrides).length > 0 || removed.length > 0 || Object.keys(rotating).length > 0 || Object.keys(choices).length > 0;
    if (!used) return;
    remember({ held: touched ? held : [], custom, rotating, choices, overrides, removed, mode });
    setRemembered(true);
  }, [touched, held, custom, rotating, choices, overrides, removed, mode]);

  function forgetMe() {
    forget();
    track({ event: 'forget' });
    setRemembered(false);
    setTouched(false);
    setHeld(source === 'sample' ? SAMPLE_HELD : []);
    setCustom([]);
    setRotating({});
    setChoices({});
    setOverrides({});
    setRemoved([]);
    setCardLabels({});
    setModeState('best');
  }

  async function load(picked: FileList | File[] | null | undefined) {
    const list = Array.from(picked ?? []);
    if (!list.length) return;
    setReadError('');
    const added: Statement[] = [];
    const failed: string[] = [];
    for (const f of list) {
      try {
        added.push(statementFrom(f.name, readTable(await readFile(f))));
      } catch (e) {
        failed.push(list.length > 1 ? `${f.name}: ${e instanceof Error ? e.message : 'Couldn’t read this file.'}` : e instanceof Error ? e.message : 'Couldn’t read this file.');
      }
    }
    if (failed.length) setReadError(failed.join(' '));
    if (!added.length) return;
    // Adding to the sample replaces it; adding to your own files keeps them and their card matches.
    const fresh = source !== 'file';
    setSource('file');
    setStatements((all) => [...(fresh ? [] : all), ...added]);
    setActiveId(added[0].id);
    setMonthsOverride(null);
    if (fresh) {
      setCardLabels({});
      if (!touched) setHeld([]);
      // Saved cards skip the picker; they can be changed on My cards.
      setAsking(!touched);
      setEditingCards(false);
    }
    setGuiding(added.some((s) => missingColumns(s.cols).length > 0));
    setTabState('plan');
    track({ event: 'upload' });
  }

  function removeStatement(id: string) {
    const rest = statements.filter((s) => s.id !== id);
    setStatements(rest);
    setMonthsOverride(null);
    setGuiding((g) => g && rest.some((x) => missingColumns(x.cols).length > 0));
    if (!rest.length) {
      setSource('none');
      setGuiding(false);
      setAsking(false);
      setCardLabels({});
    }
  }

  function loadSample() {
    track({ event: 'sample' });
    setSource('sample');
    setStatements([statementFrom('Sample data', SAMPLE)]);
    setMonthsOverride(null);
    setCardLabels({});
    setEditingCards(false);
    setAsking(false);
    setReadError('');
    if (!touched) setHeld(SAMPLE_HELD);
  }

  const changeHeld = (ids: string[]) => {
    track({ event: 'cards_saved' });
    setHeld(ids);
    setTouched(true);
  };

  const gain = Math.max(0, plan.total - plan.baseline);
  const single = plan.singleBest?.card.name ?? '';
  const versus = plan.baselineKind === 'actual' ? 'what you earned with the cards you used' : `putting everything on ${single}`;
  const top = [...plan.categories].sort((a, b) => b.earned - a.earned)[0];
  const fileSpend = transactions.reduce((sum, t) => sum + t.amount, 0);
  const pct = (earned: number) => `${plan.yearlySpend > 0 ? ((earned / plan.yearlySpend) * 100).toFixed(1) : '0.0'}%`;
  // Over about 8% back or $500k a year usually means something other than purchases is in the file.
  const undated = transactions.length > 0 && monthsOverride === null && transactions.filter((t) => t.date).length < transactions.length / 2;
  // A few purchases, or under four weeks, scaled to a year gives a shaky estimate.
  const datedTimes = transactions.map((t) => t.date?.getTime()).filter((t): t is number => t !== undefined);
  const spanDays = datedTimes.length > 1 ? (Math.max(...datedTimes) - Math.min(...datedTimes)) / 864e5 + 1 : 0;
  const fewPurchases = transactions.length > 0 && (transactions.length < 30 || (!undated && spanDays < 28));
  const looksHigh = plan.yearlySpend > 500000 || (plan.yearlySpend > 0 && plan.total / plan.yearlySpend > 0.08);
  const loaded = source !== 'none';
  // Loading a statement from Home moves to the Analyze spending page, where the plan shows.
  useEffect(() => { if (loaded && page === 'home') window.location.hash = '#plan'; }, [loaded, page]);
  const showNumbers = loaded && !guiding && !missing.length && !asking && heldCards.length > 0;

  let headline = 'Add the cards you hold to see where each one fits';
  if (!loaded) headline = 'Get a yearly card plan from your statement';
  else if (guiding || missing.length) headline = 'A few questions about your file';
  else if (asking) headline = 'Which cards do you hold?';
  else if (heldCards.length)
    headline =
      gain >= 1
        ? `${fewPurchases ? 'Early estimate: about' : 'Earn about'} ${usd(gain)} more a year by switching cards per category`
        : plan.baselineKind === 'actual'
          ? 'You already use the right card for each category'
          : `${single} alone earns as much as any mix of your cards`;

  const topnav = (
    <nav className="topnav" aria-label="Pages">
      <div className="wrap">
        <a className="brand" href="#home">
          <img src="/logo-on-dark.svg" alt="" width="24" height="24" />
          TapRight
        </a>
        <div className="navtabs">
          <a href="#use" aria-current={page === 'use' ? 'page' : undefined}>Look up a store</a>
          <a href="#cards" aria-current={page === 'cards' ? 'page' : undefined}>My cards</a>
          <a href="#plan" aria-current={page === 'plan' ? 'page' : undefined}>Analyze spending</a>
          <a href="/best/">Guides</a>
        </div>
      </div>
    </nav>
  );

  const wallet = (
    <WalletView
      all={allCards}
      held={heldCards}
      plan={showNumbers ? plan : null}
      adds={showNumbers ? adds : undefined}
      mode={mode}
      onHeld={changeHeld}
      onCustom={(c) => { setCustom((x) => [...x, c]); changeHeld([...held, c.id]); }}
      rotating={rotating}
      onRotating={(id, cats) => setRotating((r) => ({ ...r, [tickKey(id)]: cats }))}
      choices={choices}
      onChoice={(id, picks) => setChoices((c) => ({ ...c, [id]: picks }))}
    />
  );

  const footer = (
    <footer className="band foot">
      <div className="wrap">
        <p>
          <b>Not financial advice.</b> TapRight gives estimates to help you compare, not recommendations to open, close or use any account. Rates,
          fees, caps, APRs and point values are approximate and can change at any time. Check the issuer’s current terms before you decide.
        </p>
        <p>Card names belong to their issuers. TapRight is not affiliated with or endorsed by any of them.</p>
        <nav className="foot-browse" aria-label="Best card guides">
          <p>
            <b>Best card for</b>
            <a href="/best/groceries">Groceries</a>
            <a href="/best/dining">Dining</a>
            <a href="/best/gas">Gas</a>
            <a href="/best/flights">Flights</a>
            <a href="/best/costco">Costco</a>
            <a href="/best/amazon">Amazon</a>
            <a href="/best/uber">Uber</a>
            <a href="/best/">All categories and stores</a>
          </p>
          <p>
            <a href="/rotating-categories">This quarter’s 5% categories</a>
            <a href="/cards/">All cards: rates and fees</a>
          </p>
        </nav>
        <Feedback page={page} />
        <p className="foot-links">
          <a href="/legal/privacy">Privacy policy</a>
          <a href="/legal/terms">Terms of use</a>
        </p>
      </div>
    </footer>
  );

  if (page === 'cards')
    return (
      <>
        {topnav}
        <main className="band">
          <div className="wrap">
            <h1>My cards</h1>
            {heldCards.length && !changingCards ? (
              <>
                <ThisQuarter held={heldCards} />
                {wallet}
                <p className="note">
                  <button className="linkish" onClick={() => setChangingCards(true)}>Pick my cards from the full list</button>
                  {remembered && ' · '}
                  {remembered && <button className="linkish" onClick={forgetMe}>Forget me</button>}
                </p>
              </>
            ) : (
              <CardPicker cards={allCards} held={held} doneLabel="Save my cards" onDone={(ids) => { changeHeld(ids); setChangingCards(false); }} />
            )}
            <StackNote asOf={catalog.asOf} />
          </div>
        </main>
        {footer}
      </>
    );

  if (page === 'use')
    return (
      <>
        {topnav}
        <main className="band">
          <div className="wrap">
            <h1>{heldCards.length ? 'Which of my cards should I use at this store?' : 'Which card should I use at this store?'}</h1>
            <QuickPick
              held={heldCards}
              all={allCards}
              picking={changingCards}
              mode={mode}
              onMode={setMode}
              overrides={overrides}
              picker={<CardPicker cards={allCards} held={held} doneLabel="Save my cards" onDone={(ids) => { changeHeld(ids); setChangingCards(false); }} />}
            />
            {heldCards.length > 0 && !changingCards && (
              <p className="note">
                Using your {heldCards.length} saved card{heldCards.length === 1 ? '' : 's'}.{' '}
                <button className="linkish" onClick={() => setChangingCards(true)}>Change my cards</button>
                {remembered && ' · '}
                {remembered && <button className="linkish" onClick={forgetMe}>Forget me</button>}
              </p>
            )}
            <GuideTiles />
            <StackNote asOf={catalog.asOf} />
          </div>
        </main>
        {footer}
      </>
    );

  // Home: what the app does, a search that hands off to the lookup, and how it works. Once a file is loaded, the plan shows.
  if (page === 'home' && !loaded)
    return (
      <>
        {topnav}
        <Landing
          onPick={() => { window.location.hash = '#cards'; }}
          onFile={() => input.current?.click()}
          onSample={loadSample}
          onDropFile={load}
        />
        <input ref={input} type="file" multiple accept=".csv,.tsv,.txt,.xlsx,.xls" hidden onChange={(e) => { load(e.target.files); e.target.value = ''; }} />
        {footer}
      </>
    );

  return (
    <>
      {topnav}
      <header className="band top">
        <div className="wrap grid">
          <div>
            {source === 'sample' && <span className="badge">Sample data, not yours</span>}
            <h1>{headline}</h1>
            {showNumbers && (
              <>
                <p className="lede">
                  Based on {transactions.length} purchases totaling {usd(fileSpend)} over {months} month{months === 1 ? '' : 's'}, scaled to a year.
                  {plan.baselineKind === 'actual'
                    ? ' “Now” is what the card used for each purchase earned'
                    : ` Your file has no card column, so “now” assumes everything goes on ${single}`}
                  {plan.baselineKind === 'actual' && plan.matchedShare < 1 &&
                    ` (${Math.round(plan.matchedShare * 100)}% of purchases matched one of your cards; the rest count at 1%; match them on File columns)`}
                  .
                  {top && ` Your biggest earner is ${top.brand ? BRANDS[top.brand].name : CATEGORY_LABELS[top.category].toLowerCase()} on ${top.segments[0].card.name}.`}
                </p>
                <div className="figs">
                  <div>
                    <span className="fig-n">{usd(plan.yearlySpend)}</span>
                    <small>spent a year</small>
                  </div>
                  <div>
                    <span className="fig-n">{usd(plan.baseline)}</span>
                    <small>
                      rewards now{plan.baselineKind === 'actual' ? '' : ` on ${single} alone`} · {pct(plan.baseline)} back
                    </small>
                  </div>
                  <div className="hero">
                    <span className="fig-n">{usd(plan.total)}</span>
                    <small>
                      rewards with the best card for each purchase · {pct(plan.total)} back
                      {gain >= 1 && <b className="gain"> +{usd(gain)} a year</b>}
                    </small>
                  </div>
                </div>
                <p className="basis">
                  {plan.fees > 0 && (
                    <>
                      After {usd(plan.fees)} in annual fees, your cards net <b>{usd(plan.total - plan.fees)}</b> a year with the best card each time.{' '}
                    </>
                  )}
                  These figures value points at {MODE_TEXT[mode]}. At {MODE_TEXT[otherMode]} they’d be {usd(otherPlan.total)} ({pct(otherPlan.total)} back)
                  {otherPlan.total - otherPlan.baseline >= 1 ? `, +${usd(otherPlan.total - otherPlan.baseline)} a year` : ''}.
                </p>
                <div className="modebar">
                  <label htmlFor="mode">Value points at</label>
                  <select id="mode" value={mode} onChange={(e) => setMode(e.target.value as PointMode)}>
                    {POINT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {MODE_OPTION[m]}
                      </option>
                    ))}
                  </select>
                </div>
                {undated && (
                  <p className="flag" role="alert">
                    <b>⚠ Couldn’t read dates</b> for most purchases, so the app assumed the file covers {months} month{months === 1 ? '' : 's'}. If it covers
                    more, set the months on File columns, or every yearly figure will be too high.
                  </p>
                )}
                {fewPurchases && (
                  <p className="flag" role="status">
                    <b>⚠ Rough estimate.</b> This is {transactions.length} purchase{transactions.length === 1 ? '' : 's'}
                    {spanDays ? ` over ${Math.round(spanDays)} day${Math.round(spanDays) === 1 ? '' : 's'}` : ''}, scaled up to a year. A file with two or three
                    months of activity gives steadier numbers.
                  </p>
                )}
                {looksHigh && (
                  <p className="flag" role="alert">
                    <b>⚠ These numbers look high</b> for one household. Check the months covered on File columns, and look on Merchants for transfers,
                    rent or bill payments that aren’t card purchases.
                  </p>
                )}
              </>
            )}
            {!loaded && heldCards.length > 0 && (
              <p className="lede">Welcome back. Add a new transaction export to see where to use each of your cards.</p>
            )}
            {!loaded && !heldCards.length && (
              <>
                <p className="lede">
                  Drop a bank or card export to see which card to use for each category and how much more you’d earn a year. You’ll tick the cards you hold once the file is in. To check a single store, use <a href="#use">Look up a store</a>.
                </p>
                {!editingCards && (
                  <div className="row-btns cta">
                    <button className="btn" onClick={() => { setEditingCards(true); requestAnimationFrame(() => document.getElementById('picker')?.scrollIntoView({ block: 'start' })); }}>
                      Pick my cards
                    </button>
                    <span className="note">No file or account needed.</span>
                  </div>
                )}
              </>
            )}
            {loaded && asking && !missing.length && <p className="lede">Your file is loaded. Tick your cards below and the app will work out which one to use for each category.</p>}
          </div>
          <div
            className={`drop${dragging ? ' on' : ''}${showNumbers ? ' compact' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              load(e.dataTransfer.files);
            }}
          >
            {showNumbers ? (
              <>
                {statements.length > 1 || source === 'file' ? (
                  <>
                    <p>
                      <b>{transactions.length} purchases</b> over {months === 1 ? 'about 1 month' : `${months} months`}.
                    </p>
                    <FileList files={fileRows} duplicates={combined.duplicates} onRemove={removeStatement} />
                  </>
                ) : (
                  <p>
                    <b>Sample data</b>: {transactions.length} purchases over {months === 1 ? 'about 1 month' : `${months} months`}.
                  </p>
                )}
                <p className="row-links">
                  <button className="linkish" onClick={() => input.current?.click()}>{source === 'file' ? 'Add more files' : 'Use your own file'}</button>
                  {source === 'sample' && (
                    <>
                      {' · '}
                      <button className="linkish" onClick={loadSample}>Reload sample</button>
                    </>
                  )}
                </p>
                <p className="privacy">
                  Read in this tab only, never uploaded or saved.
                  {remembered && (
                    <>
                      {' '}Your cards and fixes are remembered in this browser. <button className="linkish" onClick={forgetMe}>Forget me</button>.
                    </>
                  )}
                </p>
              </>
            ) : (
              <>
                <h2 className="h3">{!loaded && !heldCards.length ? 'Have a bank export?' : 'Your transactions'}</h2>
                {readError ? (
                  <p className="err" role="alert">{readError}</p>
                ) : guiding || missing.length ? (
                  <p className="info" role="status">
                    {current?.name}: the header row didn’t say which column is the {missing.length ? missing.join(' or ') : 'merchant or amount'}. Answer a few quick
                    questions below.
                  </p>
                ) : (
                  <p>
                    {source === 'file'
                      ? `${transactions.length} purchases over about ${months} month${months === 1 ? '' : 's'}.`
                      : source === 'sample'
                        ? `Showing ${transactions.length} sample purchases over 3 months. Drop one or more CSV or Excel exports here to use your own.`
                        : !heldCards.length
                          ? 'Drop CSV or Excel exports from your bank or cards here for a yearly plan by category. Add several to combine them.'
                          : 'Drop CSV or Excel exports from your bank or cards here, or choose files.'}
                  </p>
                )}
                {source === 'file' && !readError && <FileList files={fileRows} duplicates={combined.duplicates} onRemove={removeStatement} />}
                <div className="row-btns">
                  <button className={`btn${!loaded && !heldCards.length ? ' ghost' : ''}`} onClick={() => input.current?.click()}>{source === 'file' ? 'Add more files' : 'Choose files'}</button>
                  <button className="btn ghost" onClick={loadSample}>{source === 'sample' ? 'Reload sample data' : 'Try sample data'}</button>
                </div>
                <p className="privacy">
                  Your file is read inside this tab only. Nothing is uploaded, and your purchases are never saved.
                  {remembered ? (
                    <>
                      {' '}Your cards, merchant fixes and settings are remembered in this browser.{' '}
                      <button className="linkish" onClick={forgetMe}>Forget me</button>.
                    </>
                  ) : (
                    ' Once you pick cards, they’re remembered in this browser only, and you can clear them any time.'
                  )}
                </p>
              </>
            )}
            <input ref={input} type="file" multiple accept=".csv,.tsv,.txt,.xlsx,.xls" hidden onChange={(e) => { load(e.target.files); e.target.value = ''; }} />
          </div>
        </div>
      </header>

      {loaded && !guiding && !asking && <nav className="tabs" aria-label="Sections">
        <div className="wrap" role="tablist" aria-label="Results">
          {TABS.map(([id, label], i) => (
            <button
              key={id}
              id={`tab-${id}`}
              className="tab"
              role="tab"
              aria-selected={tab === id}
              aria-controls="results-panel"
              tabIndex={tab === id ? 0 : -1}
              onClick={(e) => { setTab(id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                const [next] = TABS[(i + step + TABS.length) % TABS.length];
                setTab(next);
                const el = document.getElementById(`tab-${next}`);
                el?.focus();
                el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </nav>}

      <main className="band">
        <div className="wrap" id="results-panel" role={loaded && !guiding && !asking ? 'tabpanel' : undefined} aria-labelledby={loaded && !guiding && !asking ? `tab-${tab}` : undefined}>
          {!loaded && (
            <Start
              cards={allCards}
              held={heldCards}
              editing={editingCards}
              onEdit={() => setEditingCards(true)}
              onFile={() => input.current?.click()}
              onDone={(ids) => {
                const first = !held.length;
                changeHeld(ids);
                setEditingCards(false);
                // A first visit with no file goes straight to the lookup, which needs nothing more.
                if (first && ids.length) window.location.hash = '#use';
              }}
            />
          )}
          {loaded && tab === 'plan' &&
            (guiding ? (
              <ColumnGuide key={current?.id} file={file} cols={cols} onCols={setCols} onNegative={setNegative} onDone={() => setGuiding(statements.some((s) => s.id !== current?.id && missingColumns(s.cols).length > 0))} fileName={statements.length > 1 ? current?.name : undefined} />
            ) : asking && !missing.length ? (
              <CardPicker cards={allCards} held={held} onDone={(ids) => { changeHeld(ids); setAsking(false); }} />
            ) : missing.length ? (
              <div>
                <p>Recommendations need the merchant and amount columns.</p>
                <button className="btn" onClick={() => setGuiding(true)}>Pick them step by step</button>
              </div>
            ) : (
              <PlanView plan={plan} held={heldCards} mode={mode} versus={versus} onRotating={() => setTab('wallet')} />
            ))}
          {loaded && tab === 'wallet' && wallet}
          {loaded && tab === 'suggest' &&
            (showNumbers ? (
              <SuggestionsView spend={yearlySpend} held={heldCards} library={allCards} mode={mode} />
            ) : (
              <p>Load a file and pick your cards to see which cards would add the most.</p>
            ))}
          {loaded && tab === 'merchants' && <MerchantsView
              transactions={allTransactions}
              held={heldCards}
              mode={mode}
              overrides={overrides}
              onOverride={(k, c) => setOverrides((o) => ({ ...o, [k]: c }))}
              removed={removed}
              onRemove={(k) => setRemoved((r) => (r.includes(k) ? r : [...r, k]))}
              onRestore={(k) => setRemoved((r) => (k ? r.filter((x) => x !== k) : []))}
            />}
          {loaded && tab === 'columns' && (
            <ColumnsView
              file={file}
              cols={cols}
              onCols={setCols}
              negative={negative}
              onNegative={setNegative}
              months={months}
              onMonths={setMonthsOverride}
              files={statements.length > 1 ? statements.map((s) => ({ id: s.id, name: s.name })) : undefined}
              activeId={current?.id}
              onActive={setActiveId}
              transactions={transactions}
              held={heldCards}
              cardLabels={cardLabels}
              onCardLabel={(label, id) => setCardLabels((m) => ({ ...m, [label]: id }))}
              onGuide={() => { setCols({ ...cols, description: -1, amount: -1, debit: -1, credit: -1, date: -1, card: -1 }); setGuiding(true); setTabState('plan'); }}
            />
          )}
          <StackNote asOf={catalog.asOf} />
        </div>
      </main>

      {footer}
    </>
  );
}

/**
 * The first screen. A first visit gets the how-it-works steps; a return visit shows the cards remembered in
 * this browser, so the person only needs to add a file.
 */
function Start(props: {
  cards: Card[];
  held: Card[];
  editing: boolean;
  onEdit: () => void;
  onDone: (ids: string[]) => void;
  onFile: () => void;
}) {
  const { cards, held, editing, onEdit, onDone, onFile } = props;
  if (editing)
    return (
      <div id="picker">
      <CardPicker
        cards={cards}
        held={held.map((c) => c.id)}
        doneLabel="Save my cards"
        intro="Tick every card you have. They’re remembered in this browser only, so you only do this once."
        onDone={onDone}
      />
      </div>
    );
  if (!held.length)
    return (
      <section className="howto">
        <h2>How it works</h2>
        <ol className="steps">
          <li>
            <b>Export a few months of activity.</b>
            <span>Download a CSV or Excel file from your bank or card issuer. You can add several files to combine them.</span>
          </li>
          <li>
            <b>Drop it here.</b>
            <span>It’s read inside this tab only. Nothing is uploaded.</span>
          </li>
          <li>
            <b>Get your plan.</b>
            <span>See which card to use for each category and merchant, where caps run out, and how much more you’d earn a year.</span>
          </li>
        </ol>
        <GuideTiles />
      </section>
    );
  return (
    <section className="form">
      <h2 className="h3">Your cards</h2>
      <ul className="heldlist">
        {held.map((c) => (
          <li key={c.id}>
            <Mini card={c} />
            {fullName(c)}
          </li>
        ))}
      </ul>
      <p className="note">Add a new transaction file to see which of these to use for each kind of spending.</p>
      <div className="row-btns">
        <button className="btn" onClick={onFile}>Choose a file</button>
        <button className="btn ghost" onClick={onEdit}>Change my cards</button>
        <a className="btn ghost" href="#use">Look up a store</a>
      </div>
    </section>
  );
}
