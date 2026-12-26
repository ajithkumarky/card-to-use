import { useEffect, useMemo, useRef, useState } from 'react';
import { catalog, checkedOn } from '../core/catalog';
import { cardsForPerson, DEFAULT_HOUSEHOLD, type HouseholdConfig, type HouseholdView } from '../core/household';
import { applySyncPayload, decodeSync, type SyncPayload } from '../core/sync';
import { missingColumns, readTable, type ColumnMap } from '../core/parse';
import type { Card, CategoryId, PointMode, SubTarget } from '../core/types';
import { BRANDS, CATEGORY_LABELS } from '../core/categories';
import { unmatchedLabels } from '../core/recommend';
import { type Choices } from '../core/choices';
import { MODE_TEXT, money, moneyShort } from './format';
import { SettingsMenu } from './settingsMenu';
import { applyTheme, recallTheme } from './themeToggle';
import { forget, recall, recallPoints, remember, rememberPoints, type ThemeChoice } from './memory';
import { QuickPick } from './quick';
import { GuideTiles } from './guides';
import { Landing, PrivacyBadge } from './landing';
import { readFile } from './readFile';
import { FileList } from './fileList';
import { countVisit, track } from './usage';
import { ScrollCue } from './scrollCue';
import { SAMPLE_HELD, sampleTable } from './sample';
import { CardPicker, Mini, RatesChecked, StackNote } from './views';
import { fullName } from './format';
import { useAnalysis, tickKey } from './useAnalysis';
import { useRotatingFeed } from './useRotatingFeed';
import { statementFrom, type Statement } from './statements';
import { forgetLabs, recallLabs, rememberLabs, type LabsState } from './labsState';
import { applyValues, forgetValues, recallValues, rememberValues } from './valueOverrides';
import { TodoCard } from './todoCard';
import { forgetTodo, recallTodo, rememberTodo } from './todoState';
import { periodTodos } from '../core/todos';
import { ColumnGuide, ColumnsView, Feedback, MerchantsView, PlanView, PrivacyPage, SuggestionsView, SyncImportBanner, ThisQuarter, TransferPanel, ValuesDrawer, VerdictView, WalletView } from './lazy';
import { ShareSetupButton } from './setupCard';
import { startNetLog } from './netlog';
import { GUIDE_BASE, REGION } from '../core/region';

type Page = 'home' | 'plan' | 'cards' | 'privacy';
type Tab = 'plan' | 'suggest' | 'wallet' | 'verdict' | 'merchants' | 'columns';
const TABS: [Tab, string][] = [
  ['plan', 'Which card where'],
  ['suggest', 'Wallet solver'],
  ['wallet', 'Card values'],
  ['verdict', 'Keep or cancel'],
  ['merchants', 'Merchants'],
];
const ALL_TABS: Tab[] = ['plan', 'suggest', 'wallet', 'verdict', 'merchants', 'columns'];

const SAMPLE = readTable(sampleTable());
const EMPTY = readTable([['Date', 'Description', 'Amount']]);
const SAVED = recall();
const SAVED_LABS = recallLabs();
const SAVED_VALUES = recallValues();
applyValues(SAVED_VALUES);
// Start the in-tab network observer at load so Privacy check can verify every request from the start.
startNetLog();

type Source = 'none' | 'sample' | 'file';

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
  const [subTargets, setSubTargets] = useState<SubTarget[]>(SAVED?.subTargets ?? []);
  const [household, setHouseholdState] = useState<HouseholdConfig>(SAVED?.household ?? DEFAULT_HOUSEHOLD);
  const [who, setWho] = useState<HouseholdView>('all');
  const [abroad, setAbroad] = useState<boolean>(() => {
    const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
    return q.get('abroad') === '1' || !!SAVED?.abroad;
  });
  const [cardLabels, setCardLabels] = useState<Record<string, string>>({});
  const [mode, setModeState] = useState<PointMode>(recallPoints() ?? SAVED?.mode ?? 'cash');
  const setMode = (m: PointMode) => {
    setModeState(m);
    rememberPoints(m);
    track({ event: 'mode', detail: m === 'cash' ? 'cash' : 'best' });
  };
  const [remembered, setRemembered] = useState(!!SAVED);
  const [theme, setTheme] = useState<ThemeChoice | null>(() => recallTheme());
  const [labs, setLabsState] = useState<LabsState>(SAVED_LABS);
  const [values, setValues] = useState<Record<string, number>>(SAVED_VALUES);
  const setValue = (id: string, cents: number | null) => {
    const next = { ...values };
    if (cents === null) delete next[id];
    else next[id] = cents;
    setValues(next);
    rememberValues(next);
    applyValues(next, held);
  };
  const [todoDone, setTodoDone] = useState<string[]>(() => recallTodo());
  const setLabs = (next: LabsState) => {
    setLabsState(next);
    rememberLabs(next);
  };
  const tabs: [Tab, string][] = TABS;
  // Three main pages (Home, My cards, Statement) plus live Privacy check (#privacy; old #labs links also open it).
  const pageFor = (hash: string): Page => {
    const h = hash.split('?')[0];
    return h === '#cards' ? 'cards' : h === '#plan' ? 'plan' : h === '#privacy' || h === '#privacy-check' || h === '#labs' ? 'privacy' : 'home';
  };
  // The store typed into Home's search; #home?q=Costco or #use?q=Costco opens it filled in.
  const [store, setStore] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('q') ?? '');
  const [focusSearch, setFocusSearch] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('focus') === '1');
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  // A #sync= link in the address bar when the page opens: read once, then cleared from the address bar.
  const [syncInit] = useState(() => {
    if (!window.location.hash.startsWith('#sync=')) return { payload: null as SyncPayload | null, failed: false };
    const known = new Set(catalog.cards.map((c) => c.id));
    const payload = decodeSync(window.location.hash, known);
    window.history.replaceState(null, '', '#home');
    return { payload, failed: !payload };
  });
  const [pendingSync, setPendingSync] = useState<SyncPayload | null>(syncInit.payload);
  // A link that couldn't be read (cut off when copied, or made by a different version), so the person isn't left guessing.
  const [syncFailed, setSyncFailed] = useState(syncInit.failed);
  const [page, setPage] = useState<Page>(() => pageFor(window.location.hash));
  const [changingCards, setChangingCards] = useState(false);
  const [footOpen, setFootOpen] = useState(false);
  // Cards switched off in the wide-screen wallet rail on Home. Not saved: a reload brings them all back.
  const [paused, setPaused] = useState<string[]>([]);
  // A cheat-sheet tile on Home opens that category in the search.
  const [pickCat, setPickCat] = useState<{ id: CategoryId; n: number } | null>(null);
  const togglePaused = (id: string) => setPaused((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  // Step-by-step column questions, shown when the header row didn't say which column is which.
  const [guiding, setGuiding] = useState(false);
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.startsWith('#sync=')) {
        const known = new Set(catalog.cards.map((c) => c.id));
        const parsed = decodeSync(window.location.hash, known);
        window.history.replaceState(null, '', '#home');
        if (parsed) setPendingSync(parsed);
        setSyncFailed(!parsed);
        setPage('home');
        return;
      }
      const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
      if (q.get('focus') === '1') setFocusSearch(true);
      const t = q.get('tab');
      if (t && TABS.some(([id]) => id === t)) setTabState(t as Tab);
      setPage(pageFor(window.location.hash));
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);
  const [tab, setTabState] = useState<Tab>(() => {
    const t = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('tab');
    return t && ALL_TABS.includes(t as Tab) ? (t as Tab) : 'plan';
  });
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
  const feed = useRotatingFeed();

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
  applyValues(values, held);
  const { allCards, combined, allTransactions, fileRows, transactions, heldCards, months, yearlySpend, plan, otherMode, otherPlan, adds } = useAnalysis({
    statements, held, custom, rotating, choices, overrides, removed, cardLabels, mode, monthsOverride, feed, values,
  });
  const todos = useMemo(() => periodTodos(heldCards, feed), [heldCards, feed]);
  const toggleTodo = (key: string) => {
    const on = todoDone.includes(key);
    // Keep only ticks for items in this period's list, so last quarter's disappear on their own.
    const live = new Set(todos.map((t) => t.key));
    const next = (on ? todoDone.filter((k) => k !== key) : [...todoDone, key]).filter((k) => live.has(k));
    setTodoDone(next);
    rememberTodo(next);
  };

  // Remember choices once the person has made one. The sample's cards are never saved.
  useEffect(() => {
    const used =
      touched ||
      custom.length > 0 ||
      Object.keys(overrides).length > 0 ||
      removed.length > 0 ||
      Object.keys(rotating).length > 0 ||
      Object.keys(choices).length > 0 ||
      subTargets.length > 0 ||
      household.enabled ||
      abroad;
    if (!used) return;
    remember({ held: touched ? held : [], custom, rotating, choices, overrides, removed, mode, subTargets, abroad, ...(household.enabled ? { household } : {}) });
    setRemembered(true);
  }, [touched, held, custom, rotating, choices, overrides, removed, mode, subTargets, household, abroad]);

  function forgetMe() {
    forget();
    forgetValues();
    setValues({});
    track({ event: 'forget' });
    setRemembered(false);
    setTouched(false);
    setHeld(source === 'sample' ? SAMPLE_HELD : []);
    setCustom([]);
    setRotating({});
    setChoices({});
    setOverrides({});
    setRemoved([]);
    setSubTargets([]);
    setHouseholdState(DEFAULT_HOUSEHOLD);
    setWho('all');
    setAbroad(false);
    setCardLabels({});
    setModeState('cash');
    setTheme(null);
    applyTheme(null);
    forgetLabs();
    forgetTodo();
    setTodoDone([]);
    setLabsState({ on: false, credits: [] });
  }

  async function load(picked: FileList | File[] | null | undefined) {
    const list = Array.from(picked ?? []);
    if (!list.length) return;
    setReadError('');
    const added: Statement[] = [];
    const failed: string[] = [];
    for (const f of list) {
      try {
        const parsed = readTable(await readFile(f));
        if (!parsed.rows.length) throw new Error('This file has no transactions in it. Export your card activity as CSV or Excel and add that.');
        added.push(statementFrom(f.name, parsed));
      } catch (e) {
        failed.push(list.length > 1 ? `${f.name}: ${e instanceof Error ? e.message : 'Couldn’t read this file.'}` : e instanceof Error ? e.message : 'Couldn’t read this file.');
      }
    }
    if (failed.length) setReadError(failed.join(' '));
    if (!added.length) {
      // The message is shown on the Statement page, so take the person there.
      if (page === 'home') window.location.hash = '#plan';
      return;
    }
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
    if (page === 'home') window.location.hash = '#plan';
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
    if (page === 'home') window.location.hash = '#plan';
  }

  function openWalletSolver() {
    if (!loaded) loadSample();
    setTab('suggest');
    window.location.hash = '#plan?tab=suggest';
  }
  const addCustom = (c: Card) => {
    track({ event: 'custom_card' });
    setCustom((x) => [...x, c]);
  };

  const changeHeld = (ids: string[]) => {
    track({ event: 'cards_saved' });
    setHeld(ids);
    setTouched(true);
  };

  function importSync(strategy: 'replace' | 'merge') {
    if (!pendingSync) return;
    const next = applySyncPayload({ held, custom, rotating, choices, mode, subTargets, household: household.enabled ? household : undefined }, pendingSync, strategy);
    setHeld(next.held);
    setTouched(true);
    setCustom(next.custom);
    setRotating(next.rotating);
    setChoices(next.choices);
    setMode(next.mode);
    setSubTargets(next.subTargets ?? []);
    if (next.household) setHouseholdState(next.household);
    else if (strategy === 'replace') setHouseholdState(DEFAULT_HOUSEHOLD);
    setWho('all');
    setPendingSync(null);
    track({ event: 'sync', detail: 'import' });
  }

  function updateHousehold(next: HouseholdConfig) {
    if (next.enabled !== household.enabled) track({ event: 'household', detail: next.enabled ? 'enable' : 'disable' });
    if (!next.enabled) setWho('all');
    setHouseholdState(next);
  }

  function updateSubs(next: SubTarget[]) {
    if (next.length > subTargets.length) track({ event: 'sub', detail: 'set' });
    else if (next.length < subTargets.length) track({ event: 'sub', detail: 'clear' });
    setSubTargets(next);
  }

  function toggleSub(cardId: string) {
    track({ event: 'sub', detail: 'pause' });
    setSubTargets((all) => all.map((s) => (s.cardId === cardId ? { ...s, active: !s.active } : s)));
  }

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
  // Purchases whose card couldn't be matched count at 1% in "rewards now", which makes the gain look bigger than it is.
  const unmatched = plan.baselineKind === 'actual' ? Math.round((1 - plan.matchedShare) * 100) : 0;
  const unmatchedList = unmatched > 0 ? unmatchedLabels(transactions, heldCards, cardLabels).slice(0, 3) : [];
  const unmatchedNames = unmatchedList.map((u) => `“${u.label}” (${u.count})`).join(', ');
  const looksHigh = plan.yearlySpend > REGION.highSpend || (plan.yearlySpend > 0 && plan.total / plan.yearlySpend > 0.08);
  const hasPdf = statements.some((s) => /\.pdf$/i.test(s.name));
  const loaded = source !== 'none';
  const showNumbers = loaded && !guiding && !missing.length && !asking && heldCards.length > 0;

  let headline = 'Add the cards you hold to see where each one fits';
  if (!loaded) headline = 'Find the best card for everything you buy';
  else if (guiding || missing.length) headline = 'A few questions about your file';
  else if (asking) headline = 'Which cards do you hold?';
  else if (heldCards.length)
    headline =
      gain >= 1
        ? `${fewPurchases ? 'Early estimate: about' : unmatched > 0 ? 'Earn up to about' : 'Earn about'} ${money(gain)} more a year by switching cards per category`
        : plan.baselineKind === 'actual'
          ? 'You already use the right card for each category'
          : heldCards.length === 1
            ? `Your ${single} is already the best card for this spending`
            : `${single} alone earns as much as any mix of your cards`;

  const topnav = (
    <>
      <nav className="topnav" aria-label="Pages">
        <div className="wrap">
          <a className="brand" href="#home">
            <img src="/logo-on-dark.svg" alt="" width="24" height="24" />
            TapRight
          </a>
          <div className="navtabs">
            <a href="#home" aria-current={page === 'home' ? 'page' : undefined}>Home</a>
            <a href="#cards" aria-current={page === 'cards' ? 'page' : undefined}>My cards</a>
            <a href="#plan" aria-current={page === 'plan' ? 'page' : undefined}>Statement</a>
            {REGION.guides && <a href={`${GUIDE_BASE}/best/`}>Guides</a>}
          </div>
          <div className="hdr-tools">
            {!online && <span className="offline-pill" role="status">Offline</span>}
            <SettingsMenu mode={mode} onMode={setMode} theme={theme} onTheme={setTheme} />
          </div>
        </div>
      </nav>
      {syncFailed && !pendingSync && (
        <section className="band sync-banner" role="alert">
          <div className="wrap sync-banner-in">
            <p className="sync-banner-title">
              <b>That transfer link couldn’t be read.</b> It may have been cut off when copied. Open My cards on the other device and use Transfer to phone again.
            </p>
            <button type="button" className="linkish" onClick={() => setSyncFailed(false)}>Dismiss</button>
          </div>
        </section>
      )}
      {pendingSync && (
        <SyncImportBanner
          incoming={pendingSync}
          allCards={allCards}
          hasExisting={touched && held.length > 0}
          onImport={importSync}
          onCancel={() => setPendingSync(null)}
        />
      )}
    </>
  );

  const wallet = (
    <WalletView
      all={allCards}
      held={heldCards}
      plan={showNumbers ? plan : null}
      adds={showNumbers ? adds : undefined}
      mode={mode}
      onHeld={changeHeld}
      onCustom={(c) => { track({ event: 'custom_card' }); setCustom((x) => [...x, c]); changeHeld([...held, c.id]); }}
      rotating={rotating}
      onRotating={(id, cats) => setRotating((r) => ({ ...r, [tickKey(id)]: cats }))}
      choices={choices}
      onChoice={(id, picks) => setChoices((c) => ({ ...c, [id]: picks }))}
      subTargets={subTargets}
      onSubTargets={updateSubs}
      household={household}
      onHousehold={updateHousehold}
      title={`My cards (${heldCards.length})`}
    />
  );

  const footer = (
    <footer className="band foot">
      <div className="wrap">
        <button type="button" className="linkish foot-toggle phone-only" aria-expanded={footOpen} onClick={() => setFootOpen((o) => !o)}>
          Not financial advice · {catalog.draft ? 'Draft rates' : `Rates ${checkedOn}`} · {footOpen ? 'Hide details ▴' : 'Disclaimers & guides ▾'}
        </button>
        <div className={`foot-body${footOpen ? ' open' : ''}`}>
          <p>
            <b>Not financial advice.</b> TapRight gives estimates to help you compare, not recommendations to open, close or use any account. Rates,
            fees, caps, APRs and point values are approximate, {catalog.draft ? 'are a draft that has not yet been checked against the issuers’ pages' : `were last checked in ${checkedOn}`}, and can change at any time. Check the issuer’s current terms before you decide.
          </p>
          <p>Card names belong to their issuers. TapRight is not affiliated with or endorsed by any of them.</p>
          <p>© 2026 TapRight. All rights reserved.</p>
          {REGION.guides && <nav className="foot-browse" aria-label="Best card guides">
            <p>
              <b>Best card for</b>
              <a href={`${GUIDE_BASE}/best/groceries`}>Groceries</a>
              <a href={`${GUIDE_BASE}/best/dining`}>Dining</a>
              <a href={`${GUIDE_BASE}/best/gas`}>{REGION.id === 'us' ? 'Gas' : REGION.id === 'in' ? 'Fuel' : 'Petrol'}</a>
              <a href={`${GUIDE_BASE}/best/flights`}>Flights</a>
              {REGION.id === 'us' && <a href="/best/costco">Costco</a>}
              <a href={`${GUIDE_BASE}/best/amazon`}>Amazon</a>
              <a href={`${GUIDE_BASE}/best/uber`}>Uber</a>
              <a href={`${GUIDE_BASE}/best/`}>All categories and stores</a>
            </p>
            <p>
              {REGION.id === 'us' && <a href="/rotating-categories">This quarter’s 5% categories</a>}
              <a href={`${GUIDE_BASE}/cards/`}>All cards: rates and fees</a>
            </p>
          </nav>}
        </div>
        <Feedback page={page} />
        <p className="foot-links">
          <a href="#privacy">Privacy check</a>
          {remembered && <button className="linkish foot-forget" onClick={forgetMe}>Forget me</button>}
          <a href="/legal/privacy">Privacy policy</a>
          <a href="/legal/terms">Terms of use</a>
        </p>
      </div>
    </footer>
  );

  if (page === 'privacy')
    return (
      <>
        {topnav}
        <PrivacyPage transactions={transactions} hasStatement={showNumbers} />
        {footer}
      </>
    );

  if (page === 'cards')
    return (
      <>
        {topnav}
        <main className="band">
          <div className="wrap">
            {!(heldCards.length && !changingCards) && <h1>My cards</h1>}
            {heldCards.length && !changingCards ? (
              <>
                <ThisQuarter held={heldCards} feed={feed} />
                {wallet}
                <div className="wallet-tools">
                  <button type="button" className="btn ghost" onClick={openWalletSolver}>
                    {loaded ? 'Open minimalist wallet solver →' : 'Simplify to 1–3 cards (Wallet solver) →'}
                  </button>
                </div>
                <details className="tools-drawer">
                  <summary>More wallet tools · share image, point values, phone sync</summary>
                  <div className="tools-drawer-body">
                    <div className="wallet-tools">
                      <ShareSetupButton cards={heldCards} mode={mode} label="Share setup PNG" />
                    </div>
                    <ValuesDrawer held={heldCards} values={values} onChange={setValue} />
                    <TransferPanel held={held} mode={mode} rotating={rotating} choices={choices} custom={custom} subTargets={subTargets} household={household} />
                  </div>
                </details>
                <p className="note cards-foot-note">
                  <button className="linkish" onClick={() => setChangingCards(true)}>Pick my cards from the full list</button>
                  {remembered && ' · '}
                  {remembered && <button className="linkish" onClick={forgetMe}>Forget me</button>}
                </p>
              </>
            ) : (
              <CardPicker cards={allCards} held={held} doneLabel="Save my cards" onCustom={addCustom} onDone={(ids) => { changeHeld(ids); setChangingCards(false); }} />
            )}
            <StackNote />
          </div>
        </main>
        {footer}
      </>
    );

  // Home: the store lookup (saved cards if any, else all cards) and personal cheat sheet (enriched with top merchants once a statement is loaded).
  if (page === 'home') {
    const p2 = household.partnerLabel.trim() || 'Partner';
    const homeCards = household.enabled ? cardsForPerson(heldCards, household, who) : heldCards;
    const cheatTitle = household.enabled ? (who === 'me' ? 'My cheat sheet' : who === 'partner' ? `${p2}’s cheat sheet` : 'Household cheat sheet') : undefined;
    const cheatFilename = household.enabled && who !== 'all' ? `tapright-${who === 'me' ? 'my' : p2.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-cheat-sheet.png` : undefined;
    return (
      <>
        {topnav}
        <Landing
          held={changingCards ? undefined : heldCards.length ? homeCards : heldCards}
          mode={mode}
          paused={paused}
          onToggleCard={togglePaused}
          onCategory={(id) => setPickCat((p) => ({ id, n: (p?.n ?? 0) + 1 }))}
          overrides={overrides}
          transactions={showNumbers ? transactions : undefined}
          months={months}
          cheatTitle={cheatTitle}
          cheatFilename={cheatFilename}
          typed={!!store.trim()}
          todo={!changingCards && heldCards.length ? <TodoCard items={todos} done={todoDone} onToggle={toggleTodo} /> : undefined}
          onExample={setStore}
          search={
            <>
              {household.enabled && heldCards.length > 0 && !changingCards && (
                <div className="hh-filter" role="group" aria-label="Whose wallet">
                  <div className="seg seg-sm">
                    {([['all', 'Household'], ['me', 'Me'], ['partner', p2]] as [HouseholdView, string][]).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        className={who === val ? 'on' : ''}
                        onClick={() => {
                          setWho(val);
                          track({ event: 'household', detail: 'filter' });
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <span className="note">{homeCards.length} card{homeCards.length === 1 ? '' : 's'}</span>
                </div>
              )}
              <QuickPick
                held={homeCards.filter((c) => !paused.includes(c.id))}
                all={allCards}
                picking={changingCards}
                mode={mode}
                overrides={overrides}
                merchant={store}
                onMerchant={setStore}
                forced={pickCat}
                autoFocus={focusSearch}
                abroad={abroad}
                onAbroad={setAbroad}
                subTargets={subTargets}
                onToggleSub={toggleSub}
                picker={<CardPicker cards={allCards} held={held} doneLabel="Save my cards" onCustom={addCustom} onDone={(ids) => { changeHeld(ids); setChangingCards(false); }} />}
              />
              <RatesChecked />
              {heldCards.length > 0 && !changingCards && (
                <p className="note saved-note">
                  Using {household.enabled && who !== 'all' ? `${who === 'me' ? 'your' : `${p2}’s`} ${homeCards.length}` : `your ${heldCards.length}`} saved card{(household.enabled && who !== 'all' ? homeCards.length : heldCards.length) === 1 ? '' : 's'}.{' '}
                  <button className="linkish" onClick={() => setChangingCards(true)}>Change my cards</button>
                  {remembered && ' · '}
                  {remembered && <button className="linkish" onClick={forgetMe}>Forget me</button>}
                </p>
              )}
            </>
          }
          onPick={() => { window.location.hash = '#cards'; }}
          onFile={() => input.current?.click()}
          onSample={loadSample}
          onDropFile={load}
        />
        <input ref={input} type="file" multiple accept=".csv,.tsv,.txt,.xlsx,.xls,.pdf" hidden onChange={(e) => { load(e.target.files); e.target.value = ''; }} />
        {footer}
      </>
    );
  }

  return (
    <>
      {topnav}
      <header className="band top">
        <div className="wrap grid">
          <div>
            {source === 'sample' && <span className={`badge${showNumbers ? ' hide-phone hide-wide' : ''}`}>Sample data, not yours</span>}
            {showNumbers && (
              <div className="wide-only dash">
                <div className="dash-top">
                  <div className="dash-title">
                    <h1>{gain >= 1 ? `+${money(gain)}/yr potential` : 'Your plan'}</h1>
                    <span className="dash-meta">
                      {source === 'sample' ? 'Sample' : 'Your file'} · {transactions.length} purchases over {months === 1 ? '1 mo' : `${months} mo`}{fewPurchases ? ' · rough estimate' : ''}
                    </span>
                  </div>
                  <div className="dash-actions">
                    <button className="linkish" onClick={() => input.current?.click()}>{source === 'file' ? 'Add more files' : 'Use your own file'}</button>
                    {source === 'sample' && <button className="linkish" onClick={loadSample}>Reload sample</button>}
                    <button className="linkish" onClick={() => setTab('columns')}>File columns</button>
                  </div>
                </div>
                <dl className="kpis">
                  <div><dt>Annual spend</dt><dd>{money(plan.yearlySpend)}</dd></div>
                  <div><dt>Rewards now</dt><dd>{money(plan.baseline)}<small> ({pct(plan.baseline)})</small></dd></div>
                  <div className="best"><dt>Best card each time</dt><dd>{money(plan.total)}<small> ({pct(plan.total)}{gain >= 1 ? ` · +${money(gain)}` : ''})</small></dd></div>
                  <div><dt>Net after fees</dt><dd>{money(plan.total - plan.fees)}<small> (after {money(plan.fees)} fees · {money(otherPlan.total)} {otherMode === 'cash' ? 'as cash' : 'at best value'})</small></dd></div>
                </dl>
                {unmatched > 0 && (
                  <p className="stmt-warn" role="status">
                    ⚠ {unmatched}% of purchases couldn’t be matched to a card{unmatchedNames ? `: ${unmatchedNames}` : ''} (counted at 1%) · <button className="linkish" onClick={() => setTab('columns')}>Map them on File columns →</button>
                  </p>
                )}
              </div>
            )}
            {showNumbers && (
              <div className="phone-only stmt">
                <p className="stmt-top">
                  <span>{source === 'sample' ? 'Sample plan' : 'Your plan'} · {transactions.length} purchases{fewPurchases ? ' · rough estimate' : ''}</span>
                  <span>
                    <button className="linkish" onClick={() => input.current?.click()}>{source === 'file' ? 'Add files' : 'Use your own'}</button>
                    {' · '}
                    <button className="linkish" onClick={() => setTab('columns')}>Columns</button>
                  </span>
                </p>
                <dl className="kpis">
                  <div><dt>Spend</dt><dd>{moneyShort(plan.yearlySpend)}</dd></div>
                  <div><dt>Now</dt><dd>{money(plan.baseline)}<small> ({pct(plan.baseline)})</small></dd></div>
                  <div className="best"><dt>Best</dt><dd>{money(plan.total)}<small> (+{money(gain)})</small></dd></div>
                </dl>
                <p className="stmt-net">
                  {plan.fees > 0 ? `Net ${money(plan.total - plan.fees)}/yr after ${money(plan.fees)} fees · ` : ''}{money(otherPlan.total)} {otherMode === 'cash' ? 'as cash' : 'at best point value'}
                </p>
                {unmatched > 0 && (
                  <p className="stmt-warn" role="status">
                    ⚠ {unmatched}% unmatched (counted at 1%) · <button className="linkish" onClick={() => setTab('columns')}>Map cards →</button>
                  </p>
                )}
              </div>
            )}
            <h1 className={showNumbers ? 'hide-phone hide-wide' : undefined}>{headline}</h1>
            {showNumbers && (
              <>
                <RatesChecked />
                <p className="lede hide-phone hide-wide">
                  Based on {transactions.length} purchases totaling {money(fileSpend)} over {months} month{months === 1 ? '' : 's'}, scaled to a year.
                  {plan.baselineKind === 'actual'
                    ? ' “Now” is what the card used for each purchase earned'
                    : ` Your file has no card column, so “now” assumes everything goes on ${single}`}
                  .
                  {top?.segments[0] && ` Your biggest earner is ${top.brand ? BRANDS[top.brand].name : CATEGORY_LABELS[top.category].toLowerCase()} on ${top.segments[0].card.name}.`}
                </p>
                {unmatched > 0 && (
                  <p className="flag hide-phone hide-wide" role="status" id="unmatched-flag">
                    <b>⚠ {unmatched}% of purchases couldn’t be matched to a card{unmatchedNames ? `: ${unmatchedNames}` : ''}.</b> Add the card to your wallet or pick it on File columns. They count at 1% in “rewards now”, so the gain above is likely overstated.{' '}
                    <button className="linkish" onClick={() => setTab('columns')}>Match them on File columns</button> for an accurate baseline.
                  </p>
                )}
                {fewPurchases && (
                  <p className="flag hide-phone hide-wide" role="status">
                    <b>⚠ Rough estimate.</b> This is only {transactions.length} purchase{transactions.length === 1 ? '' : 's'}
                    {spanDays ? ` over ${Math.round(spanDays)} day${Math.round(spanDays) === 1 ? '' : 's'}` : ''}, scaled up to a year. A file with two or three
                    months of activity gives steadier numbers.
                  </p>
                )}
                <div className="figs hide-phone hide-wide">
                  <div>
                    <span className="fig-n">{money(plan.yearlySpend)}</span>
                    <small>spent a year</small>
                  </div>
                  <div>
                    <span className="fig-n">{money(plan.baseline)}</span>
                    <small>
                      rewards now{plan.baselineKind === 'actual' ? '' : ` on ${single} alone`} · {pct(plan.baseline)} back
                    </small>
                  </div>
                  <div className="hero">
                    <span className="fig-n">{money(plan.total)}</span>
                    <small>
                      rewards with the best card for each purchase · {pct(plan.total)} back
                      {gain >= 1 && <b className="gain"> +{money(gain)} a year</b>}
                    </small>
                  </div>
                </div>
                <p className="basis hide-phone hide-wide">
                  {plan.fees > 0 && (
                    <>
                      After {money(plan.fees)} in annual fees, your cards net <b>{money(plan.total - plan.fees)}</b> a year with the best card each time.{' '}
                    </>
                  )}
                  These figures value points at {MODE_TEXT[mode]}. At {MODE_TEXT[otherMode]} they’d be {money(otherPlan.total)} ({pct(otherPlan.total)} back)
                  {otherPlan.total - otherPlan.baseline >= 1 ? `, +${money(otherPlan.total - otherPlan.baseline)} a year` : ''}.
                </p>
                {undated && (
                  <p className="flag" role="alert">
                    <b>⚠ Couldn’t read dates</b> for most purchases, so the app assumed the file covers {months} month{months === 1 ? '' : 's'}. If it covers
                    more, set the months on File columns, or every yearly figure will be too high.
                  </p>
                )}
                {looksHigh && (
                  <p className="flag" role="alert">
                    <b>⚠ These numbers look high</b> for one household. Check the months covered on File columns, and look on Merchants for transfers,
                    rent or bill payments that aren’t card purchases.
                  </p>
                )}
                {hasPdf && (
                  <p className="note" role="status">
                    Read from a PDF statement on your device — skim <button className="linkish" onClick={() => setTab('merchants')}>Merchants</button> to make sure every purchase came through cleanly.
                  </p>
                )}
              </>
            )}
            {!loaded && heldCards.length > 0 && (
              <p className="lede">Welcome back. Add a recent statement from any bank or card to see which of your cards to use where, and what you’d earn in a year.</p>
            )}
            {!loaded && !heldCards.length && (
              <>
                <p className="lede">
                  Drop a CSV, Excel or PDF statement from any bank or card, or several at once, to see which card to use for each category and how much more you’d earn a year. You’ll tick the cards you hold once the file is in. To check a single store, <a href="#home">search it on the home page</a>.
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
            className={`drop${dragging ? ' on' : ''}${showNumbers ? ' compact' : ''}${showNumbers && source === 'sample' ? ' hide-phone hide-wide' : ''}${showNumbers && source === 'file' ? ' file-strip' : ''}`}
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
                <p className="privacy privacy-line">
                  Statement stays on your device · <a href="#privacy">Verify live</a>
                  {remembered && (
                    <>
                      {' · '}<button className="linkish" onClick={forgetMe}>Forget me</button>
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
                        ? `Showing ${transactions.length} sample purchases over 3 months. Drop one or more CSV, Excel or PDF statements here to use your own.`
                        : !heldCards.length
                          ? 'Choose CSV, Excel or PDF statements from your bank or cards for a yearly plan by category. Add several to combine them.'
                          : 'Choose CSV, Excel or PDF statements from your bank or cards, or drop them here.'}
                  </p>
                )}
                {source === 'file' && !readError && <FileList files={fileRows} duplicates={combined.duplicates} onRemove={removeStatement} />}
                <div className="row-btns">
                  <button className={`btn${!loaded && !heldCards.length ? ' ghost' : ''}`} onClick={() => input.current?.click()}>{source === 'file' ? 'Add more files' : 'Choose files'}</button>
                  <button className="btn ghost" onClick={loadSample}>{source === 'sample' ? 'Reload sample data' : 'Try sample data'}</button>
                </div>
                <p className="privacy">
                  <PrivacyBadge pop text="Parsed 100% locally in this tab: your statement is never uploaded or saved." />{' '}
                  <a href="#privacy">Verify live →</a>
                  {remembered ? (
                    <>
                      {' '}Your cards, merchant fixes and settings are remembered in this browser.{' '}
                      <button className="linkish" onClick={forgetMe}>Forget me</button>
                    </>
                  ) : (
                    ' Once you pick cards, they’re remembered in this browser only, and you can clear them any time.'
                  )}
                </p>
              </>
            )}
            <input ref={input} type="file" multiple accept=".csv,.tsv,.txt,.xlsx,.xls,.pdf" hidden onChange={(e) => { load(e.target.files); e.target.value = ''; }} />
          </div>
        </div>
      </header>

      {loaded && !guiding && !asking && <nav className="tabs" aria-label="Sections">
        <ScrollCue className="wrap" role="tablist" aria-label="Results">
          {tabs.map(([id, label], i) => (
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
                const [next] = tabs[(i + step + tabs.length) % tabs.length];
                setTab(next);
                const el = document.getElementById(`tab-${next}`);
                el?.focus();
                el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}
            >
              {label}
            </button>
          ))}
        </ScrollCue>
      </nav>}

      <main className="band">
        <div className="wrap" id="results-panel" role={loaded && !guiding && !asking ? 'tabpanel' : undefined} aria-labelledby={loaded && !guiding && !asking ? `tab-${tab}` : undefined}>
          {!loaded && (
            <Start
              cards={allCards}
              held={heldCards}
              editing={editingCards}
              onEdit={() => setEditingCards(true)}
              onCustom={addCustom}
              onDone={(ids) => {
                const first = !held.length;
                changeHeld(ids);
                setEditingCards(false);
                // A first visit with no file goes straight to the lookup, which needs nothing more.
                if (first && ids.length) window.location.hash = '#home';
              }}
            />
          )}
          {loaded && tab === 'plan' &&
            (guiding ? (
              <ColumnGuide key={current?.id} file={file} cols={cols} onCols={setCols} onNegative={setNegative} onDone={() => setGuiding(statements.some((s) => s.id !== current?.id && missingColumns(s.cols).length > 0))} fileName={statements.length > 1 ? current?.name : undefined} />
            ) : asking && !missing.length ? (
              <CardPicker cards={allCards} held={held} onCustom={addCustom} onDone={(ids) => { changeHeld(ids); setAsking(false); }} />
            ) : missing.length ? (
              <div>
                <p>Recommendations need the merchant and amount columns.</p>
                <button className="btn" onClick={() => setGuiding(true)}>Pick them step by step</button>
              </div>
            ) : (
              <PlanView plan={plan} held={heldCards} mode={mode} versus={versus} onRotating={() => setTab('wallet')} />
            ))}
          {loaded && tab === 'wallet' && wallet}
          {loaded && tab === 'verdict' &&
            (showNumbers ? (
              <VerdictView
                held={heldCards}
                adds={adds}
                transactions={transactions}
                months={months}
                overrides={overrides}
                confirmed={labs.credits}
                onConfirm={(key, on) => {
                  if (on) track({ event: 'credit_tick' });
                  setLabs({ ...labs, credits: on ? [...new Set([...labs.credits, key])] : labs.credits.filter((k) => k !== key) });
                }}
              />
            ) : (
              <p>Pick your cards to see which annual fees are worth paying.</p>
            ))}
          {loaded && tab === 'suggest' &&
            (showNumbers ? (
              <SuggestionsView spend={yearlySpend} held={heldCards} library={allCards} mode={mode} household={household} />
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
          {tab !== 'verdict' && <StackNote dated={!showNumbers} />}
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
  onCustom: (c: Card) => void;
}) {
  const { cards, held, editing, onEdit, onDone, onCustom } = props;
  if (editing)
    return (
      <div id="picker">
      <CardPicker
        cards={cards}
        held={held.map((c) => c.id)}
        doneLabel="Save my cards"
        intro="Tick every card you have. They’re remembered in this browser only, so you only do this once. Not listed? Add your own card below."
        onCustom={onCustom}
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
            <b>Export a statement or CSV.</b>
            <span>Download a monthly PDF statement or CSV/Excel export from your bank or card issuer. You can add several files to combine them.{REGION.id === 'uk' && ' CSV exports from Monzo, Barclays, HSBC, Lloyds and American Express UK are read directly; transfers, salary, direct debits and pot moves are skipped.'}{REGION.id === 'in' && ' CSV exports from HDFC Bank, ICICI Bank, SBI Card and Axis Bank are read directly, with ₹ and lakh amounts, Dr/Cr marks and dd/mm dates; card bill payments, GST and fee lines are skipped.'}</span>
          </li>
          <li>
            <b>Drop it here.</b>
            <span>It’s read on your device, in this tab. Nothing is uploaded.</span>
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
      <p className="note">Drop or choose a file above to see which of these cards to use for each kind of spending.</p>
      <div className="row-btns">
        <button className="btn ghost quiet" onClick={onEdit}>Change my cards</button>
        <a className="btn ghost quiet" href="#home">Look up a store</a>
      </div>
    </section>
  );
}
