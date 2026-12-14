import { useMemo, useRef, useState, type ReactNode } from 'react';
import { buildIcs, creditKey, creditsAsOf, reminderEvents, verdicts, type CheatRow, type Verdict } from '../core/labs';
import { REGION } from '../core/region';
import type { RotatingFeed } from '../core/rotating';
import type { Card, CategoryId, Transaction } from '../core/types';
import headers from '../../public/_headers?raw';
import { fullName, money } from './format';
import { loadedResources, requestsContaining, startNetLog, useNetLog, watching } from './netlog';
import { track } from './usage';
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

// ---------- Cheat sheet export (lock-screen PNG & print) ----------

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

/** Compact Save image + Print buttons for Home's cheat sheet. Everything is drawn locally on a hidden canvas. */
export function CheatExport({ rows, personal, title, filename }: { rows: CheatRow[]; personal: boolean; title?: string; filename?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [saved, setSaved] = useState(false);

  function save() {
    const c = canvas.current;
    if (!c) return;
    drawSheet(c, rows, title ?? (personal ? 'Where I spend' : 'My card cheat sheet'));
    c.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename ?? 'tapright-cheat-sheet.png';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      track({ event: 'cheat', detail: 'image' });
      setSaved(true);
    }, 'image/png');
  }

  return (
    <span className="cheat-export">
      <button type="button" className="linkish" onClick={save}>Save image</button>
      {' · '}
      <button type="button" className="linkish" onClick={() => { track({ event: 'cheat', detail: 'print' }); window.print(); }}>Print</button>
      {saved && <span className="cheat-saved" role="status">Saved</span>}
      <canvas ref={canvas} hidden aria-hidden="true" />
    </span>
  );
}

// ---------- Reminders (contextual on My cards) ----------

/** Inline calendar reminder download shown only when the user holds a rotating or pick-your-category card. */
export function RemindersBar({ held, feed }: { held: Card[]; feed: RotatingFeed | null }) {
  const events = useMemo(() => reminderEvents(held, feed), [held, feed]);
  if (!events.length) return null;
  function download() {
    const blob = new Blob([buildIcs(events)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tapright-reminders.ics';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    track({ event: 'reminders' });
  }
  const next = events[0];
  return (
    <div className="reminders-bar">
      <span className="note">
        Next reminder: <b>{shortDate(next.date)}</b> — {next.title} ({events.length} total)
      </span>
      <button type="button" className="btn ghost" onClick={download}>Add to calendar (.ics)</button>
    </div>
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
      <h1>Live privacy check</h1>
      <p className="lede">
        “Nothing leaves your device” is easy to say. Here’s the proof, live, from this tab. Monitoring runs from the moment this page opens, so load your statement and
        watch it.
      </p>
      <div className="priv-proof">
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
          <h2 className="h3">What was sent</h2>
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
      <h2 className="h3">The rules the browser enforces</h2>
      <p className="note">This site’s Content-Security-Policy tells the browser which addresses the page may contact. If the code ever tried another one, the browser would block it.</p>
      <pre className="csp">{directive('connect-src') || 'connect-src \'self\''}{'\n'}{directive('form-action')}{'\n'}{directive('frame-ancestors')}</pre>
      <h2 className="h3">Check it yourself</h2>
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
  if (REGION.id === 'uk') {
    return (
      <div className="flag" role="note">
        <b>⚠ Closing a card can affect your credit score.</b> It cuts your total available credit, which can raise your credit utilisation.
        {!compact && ' Closed accounts in good standing stay on your UK credit report for 6 years.'}{' '}
        <b>Switching</b> to a fee-free card with the same provider keeps your history intact — ask your issuer what options are available.
      </div>
    );
  }
  if (REGION.id === 'in') {
    return (
      <div className="flag" role="note">
        <b>⚠ Closing a card can affect your credit score.</b> It reduces your total credit limit, which can raise your credit utilisation ratio on CIBIL and other bureaus.
        {!compact && ' Keeping an older fee-free card open also helps maintain your credit age.'}{' '}
        <b>Downgrading</b> to a lifetime-free card from the same bank keeps the account open — ask your bank before cancelling.
      </div>
    );
  }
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
  const unticked = v.credits.filter((r) => !r.def.auto && r.counted < r.def.amount).reduce((s, r) => s + (r.def.amount - r.counted), 0);
  const dependsOnCredits = v.kind !== 'keep' && unticked > 0 && v.net + unticked >= 0;
  const badgeLabel = dependsOnCredits ? 'Depends on credits' : KIND_TEXT[v.kind];
  const badgeTone = v.kind === 'keep' ? 'pos' : dependsOnCredits || v.kind === 'close' ? 'mid' : 'neg';
  return (
    <li className={`sug verdict-${v.kind}`}>
      <Mini card={v.card} />
      <div>
        <p className="sug-head">
          <b>{fullName(v.card)}</b>
          <span className={`sug-v ${badgeTone}`}>{badgeLabel}</span>
        </p>
        <p className="sug-why">
          Adds <b>{money(v.adds)}</b> in rewards{v.creditsValue ? <> and <b>{money(v.creditsValue)}</b> in credits</> : null}; the fee is <b>{money(v.fee)}</b>. That’s{' '}
          <b>{v.net >= 0 ? `+${money(v.net)}` : `−${money(-v.net)}`}</b> a year.
          {dependsOnCredits && ' Tick the credits below that you actually use.'}
        </p>
        {v.credits.length > 0 && (
          <ul className="credits">
            {v.credits.map((r) => {
              const key = creditKey(v.card.id, r.def.id);
              const ticked = confirmed.includes(key);
              return (
                <li key={r.def.id}>
                  {r.def.auto ? (
                    <span>{r.def.name}: <b>{money(r.counted)}</b> counted</span>
                  ) : (
                    <label className="ck">
                      <input type="checkbox" checked={ticked} onChange={(e) => onConfirm(key, e.target.checked)} />
                      <span>
                        {r.def.name} ({money(r.def.amount)} a year){' '}
                        <small>
                          {ticked
                            ? 'I use this in full'
                            : r.seen === undefined
                              ? 'tick if you use it'
                              : r.seen > 0
                                ? `statement shows ${money(r.seen)} a year there, so ${money(r.counted)} counted`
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
            {dependsOnCredits
              ? 'If you don’t use those credits, '
              : v.kind === 'close'
                ? 'It about breaks even. '
                : 'It costs more than it returns on your spending. '}
            {dependsOnCredits ? 'ask' : 'Before you cancel, ask'} the issuer about{' '}
            <b>{REGION.id === 'uk' ? 'switching to a fee-free card' : REGION.id === 'in' ? 'downgrading to a lifetime-free card' : 'a product change to a no-fee card'}</b>,
            which keeps the account open. Closing it outright can lower your credit score (see the note above).
          </p>
        )}
      </div>
    </li>
  );
}

// ---------- Live privacy check page (#privacy and legacy #labs) ----------

export function PrivacyPage({ transactions, hasStatement }: { transactions: Transaction[]; hasStatement: boolean }): ReactNode {
  const secrets = useMemo(() => transactions.map((t) => t.description), [transactions]);
  if (!watching()) startNetLog();
  return (
    <main className="band labs">
      <div className="wrap">
        <p className="note">
          <a href={hasStatement ? '#plan' : '#home'}>← Back to {hasStatement ? 'Statement' : 'Home'}</a>
        </p>
        <PrivacySection secrets={secrets} />
        <p className="note">
          Looking for the other former Labs tools? They’re now built into the main site: <b>Save image</b> is on Home’s cheat sheet, <b>Keep or cancel</b> is a tab on{' '}
          <a href="#plan">Statement</a>, and <b>activation reminders (.ics)</b> appear on <a href="#cards">My cards</a> when you hold a rotating or pick-your-category card.
        </p>
      </div>
    </main>
  );
}
