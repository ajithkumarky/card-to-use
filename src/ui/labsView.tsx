import { useMemo, useRef, useState, type ReactNode } from 'react';
import { buildCheatSheet, buildIcs, creditKey, creditsAsOf, reminderEvents, verdicts, type CheatRow, type Verdict } from '../core/labs';
import type { RotatingFeed } from '../core/rotating';
import type { Card, CategoryId, PointMode, Transaction } from '../core/types';
import headers from '../../public/_headers?raw';
import { fullName, usd } from './format';
import { loadedResources, requestsContaining, startNetLog, useNetLog, watching } from './netlog';
import { shortDate } from './views/shared';
import { Mini } from './views';

/** A small on/off switch, announced as a switch to screen readers. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
      <span className="knob" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

const pct = (cents: number) => `${Math.round(cents * 10) / 10}%`;

function rowDetail(r: CheatRow): string {
  const p = r.pick;
  return p.source === 'rotating' ? `${pct(p.cents)} back this quarter` : `${pct(p.cents)} back`;
}

// ---------- Cheat sheet ----------

/** Draws the cheat sheet as a phone-wallpaper-sized image, with the list starting below where a lock screen puts its clock. */
function drawSheet(canvas: HTMLCanvasElement, rows: CheatRow[], title: string) {
  const W = 1170;
  const H = 2532;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#13203a');
  bg.addColorStop(1, '#0b1426');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const font = (w: number, size: number) => `${w} ${size}px Inter, system-ui, sans-serif`;
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = font(600, 64);
  g.fillText(title, 90, 800);
  g.fillStyle = '#9fb0cc';
  g.font = font(400, 34);
  g.fillText('The card to tap, from TapRight', 90, 868);
  const gap = 104;
  rows.slice(0, 14).forEach((r, i) => {
    const y = 980 + i * gap;
    g.fillStyle = 'rgba(255,255,255,.07)';
    g.beginPath();
    g.roundRect(70, y - 42, W - 140, 88, 20);
    g.fill();
    g.fillStyle = r.pick.card.color;
    g.beginPath();
    g.arc(118, y + 2, 16, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = font(600, 36);
    g.textAlign = 'left';
    const name = r.label.length > 20 ? `${r.label.slice(0, 19)}…` : r.label;
    g.fillText(name, 158, y + 2);
    g.textAlign = 'right';
    g.font = font(400, 32);
    g.fillStyle = '#cfd9ec';
    const card = r.pick.card.name.length > 22 ? `${r.pick.card.name.slice(0, 21)}…` : r.pick.card.name;
    g.fillText(`${card}  ·  ${pct(r.pick.cents)}`, W - 110, y + 2);
    g.textAlign = 'left';
  });
  g.fillStyle = '#6f82a6';
  g.font = font(400, 28);
  g.fillText('Made on this device. cards.kidiyoor.com', 90, 980 + Math.min(rows.length, 14) * gap + 40);
}

function CheatSheetSection({ held, mode, transactions, months, overrides }: { held: Card[]; mode: PointMode; transactions: Transaction[]; months: number; overrides: Record<string, CategoryId> }) {
  const sheet = useMemo(() => buildCheatSheet({ held, mode, transactions, months, overrides }), [held, mode, transactions, months, overrides]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const personal = sheet.merchants.length > 0;
  const imageRows = useMemo(() => {
    const wanted = ['Restaurants', 'Groceries', 'Gas and EV charging', 'Flights', 'Hotels', 'Rideshare and transit', 'Online shopping', 'Everything else'];
    return [...sheet.merchants.slice(0, 5), ...sheet.categories.filter((c) => wanted.includes(c.label))];
  }, [sheet]);
  const [saved, setSaved] = useState(false);

  function save() {
    const c = canvas.current;
    if (!c) return;
    drawSheet(c, imageRows, personal ? 'Where I spend' : 'My card cheat sheet');
    c.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'tapright-cheat-sheet.png';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setSaved(true);
    }, 'image/png');
  }

  if (!held.length)
    return (
      <section className="labs-sec">
        <h2>Your cheat sheet</h2>
        <p className="sub">Pick the cards you hold on <a href="#cards">My cards</a> and this page lists the one to use for each place you pay.</p>
      </section>
    );

  const table = (title: string, rows: CheatRow[], showSpend: boolean) => (
    <div className="cheat-col">
      <h3>{title}</h3>
      <ul className="cheat">
        {rows.map((r) => (
          <li key={r.label}>
            <Mini card={r.pick.card} />
            <span className="cheat-name">{r.label}{showSpend && r.spend ? <small> {usd(r.spend)} a year</small> : null}</span>
            <span className="cheat-card"><b>{fullName(r.pick.card)}</b> <small>{rowDetail(r)}</small></span>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <section className="labs-sec" id="cheatsheet">
      <h2>Your cheat sheet</h2>
      <p className="sub">
        {personal
          ? 'Built from your statement: the card to tap at the places you spend most, then by category.'
          : 'The card to tap in each category. Add a statement on the Statement page and this adds your own top merchants.'}{' '}
        Rotating categories you’ve set count. Save it as an image for your phone’s lock screen or print it.
      </p>
      <div className="cheat-grid">
        {personal && table('Your top merchants', sheet.merchants, true)}
        {table('By category', sheet.categories, false)}
      </div>
      <div className="row-btns">
        <button className="btn" onClick={save}>Save as phone image</button>
        <button className="btn ghost" onClick={() => window.print()}>Print</button>
      </div>
      {saved && <p className="note" role="status">Saved to your downloads. The picture was drawn on this device; nothing was uploaded.</p>}
      <canvas ref={canvas} hidden aria-hidden="true" />
    </section>
  );
}

// ---------- Reminders ----------

function RemindersSection({ held, feed }: { held: Card[]; feed: RotatingFeed }) {
  const events = useMemo(() => reminderEvents(held, feed), [held, feed]);
  function download() {
    const blob = new Blob([buildIcs(events)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tapright-reminders.ics';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  return (
    <section className="labs-sec">
      <h2>Activation reminders</h2>
      <p className="sub">
        Some cards only pay their bonus rate when you act: rotating 5% cards need activating each quarter, and pick-your-category cards (U.S. Bank Cash+, Bank of America
        Customized Cash and others) need their categories chosen again each quarter, month or year. Download a calendar file and open it in Google, Apple or Outlook
        Calendar. It’s made on this device, with no account or email.
      </p>
      {!events.length ? (
        <p className="note">None of your saved cards needs a regular action. Cards like the Chase Freedom Flex, Discover it, U.S. Bank Cash+ and Bank of America Customized Cash do; add one on <a href="#cards">My cards</a>. Citi Custom Cash picks your category by itself, so it needs none.</p>
      ) : (
        <>
          <ul className="remind">
            {events.slice(0, 8).map((e) => (
              <li key={e.uid}><b>{shortDate(e.date)}</b> {e.title}</li>
            ))}
          </ul>
          <p className="note">{events.length} reminders in the file. Quarterly ones cover the next four quarters; monthly and yearly ones repeat. Where an issuer hasn’t published a deadline, the reminder is for the first day of the period; check the issuer’s page for the exact last day.</p>
          <button className="btn" onClick={download}>Download calendar file (.ics)</button>
        </>
      )}
    </section>
  );
}

// ---------- Privacy check ----------

const CSP = (headers.split('\n').find((l) => /content-security-policy/i.test(l)) ?? '').replace(/^\s*content-security-policy:\s*/i, '').trim();
const directive = (name: string) => CSP.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? '';

const WHAT: Record<string, string> = {
  '/api/event': 'Anonymous feature counts (event names only, never merchants, amounts or cards). Skipped if your browser sends Do Not Track.',
  '/api/rotating': 'Reads this quarter’s 5% categories. Sends nothing about you.',
  '/api/feedback': 'Only if you send the feedback form.',
};

function PrivacySection({ secrets }: { secrets: string[] }) {
  const log = useNetLog();
  const loaded = loadedResources();
  const other = loaded.filter((r) => r.external);
  const sent = log.filter((e) => e.method !== 'GET');
  const leaked = requestsContaining(secrets);
  const grouped = new Map<string, { n: number; bytes: number; method: string }>();
  for (const e of sent) {
    const key = `${e.method} ${e.target.split('?')[0]}`;
    const g = grouped.get(key) ?? { n: 0, bytes: 0, method: e.method };
    g.n++;
    g.bytes += e.bytes;
    grouped.set(key, g);
  }
  return (
    <section className="labs-sec" id="privacy-check">
      <h2>Privacy check</h2>
      <p className="sub">
        “Nothing leaves your device” is easy to say. Here’s the proof, live, from this tab. This list starts when Labs is turned on, so load your statement after that and
        watch it.
      </p>
      <div className="proof">
        <div className={`proof-n${leaked ? ' bad' : ''}`}>
          <b>{leaked}</b>
          <span>requests carried text from your statement{secrets.length ? ` (checked against ${new Set(secrets).size} merchant names)` : ' (load a statement to test)'}</span>
        </div>
        <div className="proof-n">
          <b>{sent.length}</b>
          <span>requests this page has sent out since monitoring began, other than plain page loads</span>
        </div>
        <div className="proof-n">
          <b>{other.length}</b>
          <span>files loaded from other sites since this page opened</span>
        </div>
      </div>
      {grouped.size > 0 && (
        <>
          <h3>What was sent</h3>
          <ul className="remind">
            {[...grouped.entries()].map(([k, g]) => {
              const path = k.split(' ')[1];
              return <li key={k}><b>{k}</b> ×{g.n}{g.bytes ? `, ${g.bytes} bytes` : ''}. {WHAT[path] ?? ''}</li>;
            })}
          </ul>
        </>
      )}
      {other.length > 0 && (
        <p className="note">From other sites: {[...new Set(other.map((o) => o.target))].join(', ')}. These are downloads to your browser (for example Cloudflare’s own traffic measurement), not uploads of your data.</p>
      )}
      <h3>The rules the browser enforces</h3>
      <p className="note">This site’s Content-Security-Policy tells the browser which addresses the page may contact. If the code ever tried another one, the browser would block it.</p>
      <pre className="csp">{directive('connect-src') || 'connect-src \'self\''}{'\n'}{directive('form-action')}{'\n'}{directive('frame-ancestors')}</pre>
      <h3>Check it yourself</h3>
      <ol className="steps2">
        <li>Open your browser’s developer tools (F12, or Option+Command+I on a Mac) and choose the <b>Network</b> tab.</li>
        <li>Drop in a statement. You’ll see no request carrying it. The only posts are the counts above.</li>
        <li>Or turn on airplane mode after the page loads, then drop a statement. It still works, because it never needed the network.</li>
      </ol>
      <p className="note">Not saved either: your transactions are held in this tab’s memory and are gone when you close it. Only your cards and settings are remembered in this browser, and Forget me clears them.</p>
    </section>
  );
}

// ---------- Keep, downgrade or cancel ----------

const KIND_TEXT = { keep: 'Keep', close: 'Close call', rethink: 'Rethink: downgrade or cancel' } as const;

export function CreditScoreWarning({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flag" role="note">
      <b>⚠ Closing a card can lower your credit score.</b> It removes that card’s limit from your total available credit, which can raise your utilization (balances compared with limits).
      {!compact && ' It also stops that account from adding to the average age of your open accounts, and a closed account in good standing drops off your report after about 10 years.'}{' '}
      <b>Downgrading</b> to a no-fee card from the same bank (a “product change”) keeps the account and its history open. Ask the issuer which cards you can switch to.
    </div>
  );
}

export function VerdictView(props: {
  held: Card[];
  adds: Map<string, number>;
  transactions: Transaction[];
  months: number;
  overrides: Record<string, CategoryId>;
  confirmed: string[];
  onConfirm: (key: string, on: boolean) => void;
}) {
  const { held, adds, transactions, months, overrides, confirmed, onConfirm } = props;
  const list = useMemo(() => verdicts({ held, adds, transactions, months, overrides, confirmed: new Set(confirmed) }), [held, adds, transactions, months, overrides, confirmed]);
  const risky = list.some((v) => v.kind !== 'keep');
  if (!list.length)
    return (
      <section>
        <h2>Keep or cancel</h2>
        <p className="sub">None of your saved cards has an annual fee, so there’s nothing to weigh here.</p>
      </section>
    );
  return (
    <section className="verdict">
      <h2>Keep, downgrade or cancel?</h2>
      <p className="sub">
        For each card with an annual fee: what it earns you over the rest of your wallet, plus the credits your statement shows you using, minus the fee. Credits you can’t
        see in a statement (hotel and portal credits) count only if you tick them. Everything is worked out on this device.
      </p>
      {risky && <CreditScoreWarning />}
      <ul className="suglist plain">
        {list.map((v) => <VerdictRow key={v.card.id} v={v} confirmed={confirmed} onConfirm={onConfirm} />)}
      </ul>
      <p className="note">
        Credit values as of {creditsAsOf}; issuers change them, so check the card’s own page. Lounge access, free nights, insurance and status aren’t counted. Not financial advice.
      </p>
    </section>
  );
}

function VerdictRow({ v, confirmed, onConfirm }: { v: Verdict; confirmed: string[]; onConfirm: (key: string, on: boolean) => void }) {
  return (
    <li className={`sug verdict-${v.kind}`}>
      <Mini card={v.card} />
      <div>
        <p className="sug-head">
          <b>{fullName(v.card)}</b>
          <span className={`sug-v ${v.kind === 'keep' ? 'pos' : v.kind === 'rethink' ? 'neg' : 'mid'}`}>{KIND_TEXT[v.kind]}</span>
        </p>
        <p className="sug-why">
          Adds <b>{usd(v.adds)}</b> in rewards{v.creditsValue ? <> and <b>{usd(v.creditsValue)}</b> in credits</> : null}; the fee is <b>{usd(v.fee)}</b>. That’s{' '}
          <b>{v.net >= 0 ? `+${usd(v.net)}` : `−${usd(-v.net)}`}</b> a year.
        </p>
        {v.credits.length > 0 && (
          <ul className="credits">
            {v.credits.map((r) => {
              const key = creditKey(v.card.id, r.def.id);
              const ticked = confirmed.includes(key);
              return (
                <li key={r.def.id}>
                  {r.def.auto ? (
                    <span>{r.def.name}: <b>{usd(r.counted)}</b> counted</span>
                  ) : (
                    <label className="ck">
                      <input type="checkbox" checked={ticked} onChange={(e) => onConfirm(key, e.target.checked)} />
                      <span>
                        {r.def.name} ({usd(r.def.amount)} a year){' '}
                        <small>
                          {ticked
                            ? 'I use this in full'
                            : r.seen === undefined
                              ? 'tick if you use it'
                              : r.seen > 0
                                ? `statement shows ${usd(r.seen)} a year there, so ${usd(r.counted)} counted`
                                : 'not seen in your statement'}
                        </small>
                      </span>
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {v.kind !== 'keep' && (
          <p className="sug-why">
            {v.kind === 'close' ? 'It about breaks even. ' : 'It costs more than it returns on your spending. '}
            Before you cancel, ask the issuer about a <b>product change to a no-fee card</b>, which keeps the account open. Closing it outright can lower your credit score (see the note above).
          </p>
        )}
      </div>
    </li>
  );
}

// ---------- The Labs page ----------

export function LabsPage(props: {
  on: boolean;
  onToggle: (on: boolean) => void;
  held: Card[];
  mode: PointMode;
  transactions: Transaction[];
  months: number;
  overrides: Record<string, CategoryId>;
  feed: RotatingFeed;
  hasStatement: boolean;
}): ReactNode {
  const { on, onToggle, held, mode, transactions, months, overrides, feed, hasStatement } = props;
  const secrets = useMemo(() => transactions.map((t) => t.description), [transactions]);
  if (on && !watching()) startNetLog();
  return (
    <main className="band labs">
      <div className="wrap">
        <p className="eyebrow">Preview</p>
        <h1>TapRight Labs</h1>
        <p className="lede">
          Early versions of new tools: a cheat sheet built from your own spending, a keep-or-cancel check for annual fees, activation reminders and a live privacy check. They
          stay off until you turn them on, and everything still runs on your device.
        </p>
        <Switch on={on} onChange={onToggle} label={on ? 'Labs is on' : 'Labs is off'} />
        {!on ? (
          <p className="note">Turning it on adds a Labs link to the menu and a Keep or cancel tab to your statement results. Turn it off any time to get the usual site back. The setting is saved in this browser only.</p>
        ) : (
          <>
            <nav className="labs-nav" aria-label="Labs sections">
              <a href="#cheatsheet">Cheat sheet</a>
              <a href="#reminders">Reminders</a>
              <a href="#privacy-check">Privacy check</a>
              <a href="#plan">Keep or cancel</a>
            </nav>
            {!hasStatement && <p className="note">Add a statement on the <a href="#plan">Statement page</a> to personalize the cheat sheet and unlock Keep or cancel.</p>}
            <CheatSheetSection held={held} mode={mode} transactions={transactions} months={months} overrides={overrides} />
            <div id="reminders"><RemindersSection held={held} feed={feed} /></div>
            <PrivacySection secrets={secrets} />
          </>
        )}
      </div>
    </main>
  );
}
