import type { AccessVerifier } from './access';
import { esc } from '../src/core/html';
import { dayOf, type AnalyticsSQL, type KVStore } from './common';
import { EVENTS } from './events';
import { FEEDBACK_KINDS, FEEDBACK_RETAIN_DAYS, readFeedback, type FeedbackRecord } from './feedback';

// ---------------------------------------------------------------------------------------------------------------
// Owner's stats page

const LABELS: Record<string, string> = {
  'visit:new': 'Visit from a new browser',
  'visit:return': 'Visit from a returning browser',
  'device:phone': 'Device: Phone (≤640px)',
  'device:desktop': 'Device: Desktop (>640px)',
  'entry:direct': 'Entry: Direct / bookmark',
  'entry:guide': 'Entry: From /best/ or card guide',
  'entry:search': 'Entry: Search engine',
  'entry:other': 'Entry: Other site',
  'open:use': 'Opened “Which card here?” (legacy)',
  'open:cards': 'Opened My cards',
  'open:home': 'Opened Home',
  'open:plan': 'Opened Statement',
  'open:privacy': 'Opened Live privacy check',
  'tab:plan': 'Tab: Which card where',
  'tab:suggest': 'Tab: Cards to consider',
  'tab:wallet': 'Tab: Card values',
  'tab:verdict': 'Tab: Keep or cancel',
  'tab:merchants': 'Tab: Merchants',
  'tab:columns': 'Tab: File columns',
  'mode:best': 'Switched header to Points',
  'mode:cash': 'Switched header to Cash',
  'upload:': 'Uploaded a file',
  'sample:': 'Loaded sample data',
  'lookup:': 'Ran a “Which card here?” lookup',
  'lookup_kind:store': 'Lookup: Matched known store',
  'lookup_kind:category': 'Lookup: Picked category pill',
  'lookup_kind:unknown': 'Lookup: Unknown store (fell back to base)',
  'cheat:tap': 'Cheat sheet: Tapped a tile',
  'cheat:image': 'Cheat sheet: Saved phone image',
  'cheat:print': 'Cheat sheet: Printed',
  'reminders:': 'Downloaded activation reminders (.ics)',
  'credit_tick:': 'Ticked a credit on Keep or cancel',
  'custom_card:': 'Added a custom unlisted card',
  'cards_saved:': 'Saved their cards',
  'forget:': 'Used “Forget me”',
  'feedback:': 'Sent feedback',
};

const VALID_DAYS = [7, 30, 90] as const;

/** The owner list, from the STATS_OWNER secret (comma-separated emails). */
export const owners = (raw: string | undefined) => (raw ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

/** The dataset name in wrangler.jsonc, as the Analytics SQL API names it. */
export const USAGE_TABLE = 'events.analyticsEngine."card_to_use_usage"';

/**
 * The counts queries. Analytics Engine datasets only have the fixed columns timestamp, index1, blob1..blobN and
 * double1..doubleN (our fields are mapped in recordEvents: blob1 event, blob2 detail, blob3 UTC day, double1 count).
 * The live SQL API rejected both of the aliases we tried on a plain column ("column `day` not found", then
 * "column `d` not found", each in dataset `events.analyticsEngine`), so these queries alias nothing but the SUM, name
 * the real columns in GROUP BY and ORDER BY, and read the rows back as blob1, blob2 and blob3.
 *
 * The first query has no ORDER BY at all (the page sorts the days itself), the least that can go wrong. If the API
 * still refuses it, the second adds ORDER BY on the real column, and the stats page shows every error if both fail.
 */
export const COUNTS_QUERIES = [
  `SELECT blob1, blob2, blob3, SUM(double1) AS n FROM ${USAGE_TABLE} WHERE timestamp >= $since GROUP BY blob1, blob2, blob3 LIMIT 5000`,
  `SELECT blob1, blob2, blob3, SUM(double1) AS n FROM ${USAGE_TABLE} WHERE timestamp >= $since GROUP BY blob1, blob2, blob3 ORDER BY blob3 DESC LIMIT 5000`,
] as const;

interface CountRow {
  blob1: string;
  blob2: string;
  blob3: string;
  n: number | string;
}

/** Daily counts per event since `since`, summed with Analytics Engine's sample weights. */
export async function readCounts(sql: AnalyticsSQL, since: Date): Promise<{ day: string; key: string; n: number }[]> {
  const errors: string[] = [];
  for (const query of COUNTS_QUERIES) {
    try {
      const { data } = await sql.query<CountRow>({ query, params: { since: since.toISOString() } });
      return data
        .filter((r) => typeof r.blob3 === 'string' && Object.hasOwn(EVENTS, r.blob1))
        .map((r) => ({ day: r.blob3, key: `${r.blob1}:${r.blob2 ?? ''}`, n: Math.round(Number(r.n) || 0) }));
    } catch (e) {
      errors.push(String((e as Error)?.message ?? e));
    }
  }
  throw new Error(errors.join(' | '));
}

function parseDays(raw: string | null): (typeof VALID_DAYS)[number] {
  const n = Number(raw);
  return (VALID_DAYS as readonly number[]).includes(n) ? (n as (typeof VALID_DAYS)[number]) : 30;
}

const pctOf = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');

function wowBadge(recent: number, prior: number): string {
  if (!prior) return recent > 0 ? '<span class="delta">new vs prior 7d</span>' : '';
  const diff = Math.round(((recent - prior) / prior) * 100);
  const cls = diff > 0 ? 'delta up' : diff < 0 ? 'delta down' : 'delta';
  return `<span class="${cls}">${diff > 0 ? `+${diff}%` : `${diff}%`} vs prior 7d</span>`;
}

function csvCell(s: string | number): string {
  const raw = String(s);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** GET /api/stats: a plain HTML report (or CSV with ?format=csv) for the owner. Anyone else gets a 404. */
export async function statsPage(
  request: Request,
  sources: { sql?: AnalyticsSQL; kv?: KVStore },
  ownerList: string | undefined,
  /** Returns the email from a verified Cloudflare Access token (worker/access.ts); the plain email header is never trusted. */
  verify: AccessVerifier,
  now = new Date(),
): Promise<Response> {
  const who = await verify(request);
  if (!who || !owners(ownerList).includes(who)) return new Response('Not found', { status: 404 });

  const url = new URL(request.url);
  const rangeDays = parseDays(url.searchParams.get('days'));
  const wantCsv = url.searchParams.get('format') === 'csv';

  // Fetch at least 14 days so week-over-week deltas can always be computed even on the 7d view.
  const queryDays = Math.max(rangeDays, 14);
  const querySince = new Date(now.getTime() - (queryDays - 1) * 86400_000);
  querySince.setUTCHours(0, 0, 0, 0);

  const rangeSince = new Date(now.getTime() - (rangeDays - 1) * 86400_000);
  rangeSince.setUTCHours(0, 0, 0, 0);
  const since = dayOf(rangeSince);

  const d7Start = dayOf(new Date(now.getTime() - 6 * 86400_000));
  const d14Start = dayOf(new Date(now.getTime() - 13 * 86400_000));

  let allRows: { day: string; key: string; n: number }[] = [];
  let countsError = '';
  if (!sources.sql) countsError = 'The ANALYTICS_SQL binding is missing, so counts can’t be read.';
  else {
    try {
      allRows = await readCounts(sources.sql, querySince);
    } catch (e) {
      countsError = `Couldn’t read the counts: ${String((e as Error)?.message ?? e).slice(0, 600)}`;
    }
  }

  const rows = allRows.filter((r) => r.day >= since);

  if (wantCsv) {
    const sorted = [...rows].sort((a, b) => (a.day === b.day ? a.key.localeCompare(b.key) : a.day < b.day ? 1 : -1));
    const lines = [
      'day,event,detail,label,count',
      ...sorted.map((r) => {
        const i = r.key.indexOf(':');
        const ev = i < 0 ? r.key : r.key.slice(0, i);
        const det = i < 0 ? '' : r.key.slice(i + 1);
        return [r.day, ev, det, LABELS[r.key] ?? r.key, r.n].map(csvCell).join(',');
      }),
    ];
    return new Response(`${lines.join('\r\n')}\r\n`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="tapright-usage-${rangeDays}d.csv"`,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  let feedback: FeedbackRecord[] = [];
  let feedbackError = '';
  if (sources.kv) {
    try {
      feedback = await readFeedback(sources.kv);
    } catch (e) {
      feedbackError = `Couldn’t read feedback: ${String((e as Error)?.message ?? e).slice(0, 300)}`;
    }
  }

  const days = new Map<string, { visits: number; fresh: number; lookups: number; uploads: number; events: number }>();
  const feats = new Map<string, number>();
  for (const { day, key, n } of rows) {
    const d = days.get(day) ?? { visits: 0, fresh: 0, lookups: 0, uploads: 0, events: 0 };
    if (key.startsWith('visit:')) {
      d.visits += n;
      if (key === 'visit:new') d.fresh += n;
    } else if (!key.startsWith('device:') && !key.startsWith('entry:')) {
      d.events += n;
      if (key === 'lookup:') d.lookups += n;
      if (key === 'upload:') d.uploads += n;
    }
    days.set(day, d);
    feats.set(key, (feats.get(key) ?? 0) + n);
  }

  // Week-over-week comparison (last 7 days vs prior 7 days)
  const wow = { visitsNow: 0, visitsPrev: 0, lookupsNow: 0, lookupsPrev: 0, uploadsNow: 0, uploadsPrev: 0 };
  for (const { day, key, n } of allRows) {
    const inNow = day >= d7Start;
    const inPrev = day >= d14Start && day < d7Start;
    if (!inNow && !inPrev) continue;
    if (key.startsWith('visit:')) {
      if (inNow) wow.visitsNow += n;
      else wow.visitsPrev += n;
    } else if (key === 'lookup:') {
      if (inNow) wow.lookupsNow += n;
      else wow.lookupsPrev += n;
    } else if (key === 'upload:') {
      if (inNow) wow.uploadsNow += n;
      else wow.uploadsPrev += n;
    }
  }

  const count = (k: string) => feats.get(k) ?? 0;
  const byDay = [...days].map(([day, d]) => ({ day, ...d })).sort((a, b) => (a.day < b.day ? 1 : -1));
  const byFeature = [...feats]
    .map(([key, n]) => ({ key, n }))
    .filter((f) => !f.key.startsWith('visit:') && !f.key.startsWith('device:') && !f.key.startsWith('entry:'))
    .sort((a, b) => b.n - a.n);

  const visits = byDay.reduce((s, d) => s + d.visits, 0);
  const fresh = byDay.reduce((s, d) => s + d.fresh, 0);
  const returning = Math.max(0, visits - fresh);
  const today = byDay.find((d) => d.day === dayOf(now))?.visits ?? 0;
  const lookups = count('lookup:');
  const uploads = count('upload:');
  const samples = count('sample:');
  const cardsSaved = count('cards_saved:');

  // Audience splits
  const phone = count('device:phone');
  const desktop = count('device:desktop');
  const deviceTotal = phone + desktop;

  const entryDirect = count('entry:direct');
  const entryGuide = count('entry:guide');
  const entrySearch = count('entry:search');
  const entryOther = count('entry:other');
  const entryTotal = entryDirect + entryGuide + entrySearch + entryOther;

  // Lookup quality & valuation mode
  const lkStore = count('lookup_kind:store');
  const lkCat = count('lookup_kind:category');
  const lkUnknown = count('lookup_kind:unknown');
  const lkTotal = lkStore + lkCat + lkUnknown;
  const modeBest = count('mode:best');
  const modeCash = count('mode:cash');
  const modeTotal = modeBest + modeCash;

  // Graduated feature scorecard
  const graduated: [string, number][] = [
    ['Keep or cancel tab views', count('tab:verdict')],
    ['Annual-fee credits ticked', count('credit_tick:')],
    ['Cheat sheet tile taps', count('cheat:tap')],
    ['Lock-screen PNG saves', count('cheat:image')],
    ['Cheat sheet prints', count('cheat:print')],
    ['Live privacy check opens', count('open:privacy')],
    ['Activation reminders (.ics)', count('reminders:')],
    ['Custom cards added', count('custom_card:')],
  ];
  const maxGrad = Math.max(1, ...graduated.map(([, n]) => n));

  const funnel: [string, number, string][] = [
    ['Visits', visits, '100%'],
    ['Ran a lookup', lookups, visits ? `${(lookups / visits).toFixed(1)} / visit` : '—'],
    ['Saved cards', cardsSaved, pctOf(cardsSaved, visits)],
    ['Opened Statement', count('open:plan'), pctOf(count('open:plan'), visits)],
    ['Loaded sample data', samples, pctOf(samples, visits)],
    ['Uploaded real statement', uploads, pctOf(uploads, visits)],
  ];
  const maxFunnel = Math.max(1, ...funnel.map(([, n]) => n));

  const maxDay = Math.max(1, ...byDay.map((d) => d.visits));
  const maxFeat = Math.max(1, ...byFeature.map((f) => f.n));
  const bar = (n: number, max: number) => `<span class="bar" style="width:${Math.round((n / max) * 100)}%"></span>`;
  const when = (ts: number) => new Date(ts).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const none = (cols: number, text = 'Nothing yet.') => `<tr><td colspan="${cols}">${text}</td></tr>`;

  const rangeLinks = VALID_DAYS.map(
    (d) => `<a class="pill${d === rangeDays ? ' on' : ''}" href="?days=${d}">${d}d</a>`,
  ).join('');

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Usage (${rangeDays}d) · TapRight</title><style>
:root{color-scheme:light dark;--fg:#1a1d24;--mute:#5d6472;--bg:#f7f7f9;--card:#fff;--line:#e3e5ea;--accent:#3a5bd9;--good:#0d7a4e;--bad:#b3261e}
@media (prefers-color-scheme:dark){:root{--fg:#e8eaf0;--mute:#9aa1ae;--bg:#14161b;--card:#1c1f26;--line:#2c303a;--accent:#7d97f5;--good:#4ad395;--bad:#f2867d}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}main{max-width:960px;margin:0 auto;padding:24px 16px}
.head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:6px}
h1{font-size:24px;margin:0}h2{font-size:17px;margin:28px 0 8px}h3{font-size:14px;color:var(--mute);margin:0 0 8px;text-transform:uppercase;letter-spacing:.04em}
p{color:var(--mute);margin:0 0 12px}p.err{color:var(--bad);font-weight:600}
.controls{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pill{display:inline-block;padding:4px 10px;border:1px solid var(--line);border-radius:999px;background:var(--card);color:var(--fg);text-decoration:none;font-size:13px;font-weight:600}
.pill.on{background:var(--accent);border-color:var(--accent);color:#fff}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px}
.tile{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.tile b{display:block;font-size:26px;line-height:1.15;margin-bottom:2px}
.tile .sub{display:block;font-size:12px;color:var(--mute);margin-top:2px}
.delta{display:inline-block;font-size:12px;color:var(--mute);margin-top:4px}.delta.up{color:var(--good);font-weight:600}.delta.down{color:var(--bad);font-weight:600}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;margin-top:14px}
.panel{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px}
.kv{display:grid;gap:8px}.kv-row{display:grid;grid-template-columns:minmax(0,1fr) auto 84px;gap:8px;align-items:center;font-size:14px}
.kv-val{font-variant-numeric:tabular-nums;font-weight:600;white-space:nowrap}
.kv-val small{font-weight:400;color:var(--mute)}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;vertical-align:top}
th{color:var(--mute);font-weight:600;font-size:13px}
td.n{text-align:right;width:70px}td.b{width:28%}.bar{display:block;height:8px;border-radius:4px;background:var(--accent)}
tr:last-child td{border-bottom:0}.wrap{overflow-x:auto}
td.msg{white-space:pre-wrap;overflow-wrap:anywhere;min-width:16em}td.when{white-space:nowrap;color:var(--mute);font-size:13px}
</style></head><body><main>
<div class="head">
  <h1>Usage, last ${rangeDays} days</h1>
  <div class="controls">${rangeLinks}<a class="pill" href="?days=${rangeDays}&amp;format=csv">Export CSV</a></div>
</div>
<p>Anonymous counts only: no emails, IP addresses, cookies or device IDs, and never merchants, amounts, files or cards. A visit is the first page load of the visitor’s day in one browser. Browsers with Do Not Track or Global Privacy Control send nothing.</p>
${countsError ? `<p class="err">${esc(countsError)}</p>` : ''}
<div class="tiles">
  <div class="tile"><b>${visits}</b>visits${wowBadge(wow.visitsNow, wow.visitsPrev)}</div>
  <div class="tile"><b>${fresh}</b>from new browsers<span class="sub">${returning} returning (${pctOf(returning, visits)})</span></div>
  <div class="tile"><b>${today}</b>visits today</div>
  <div class="tile"><b>${lookups}</b>lookups${wowBadge(wow.lookupsNow, wow.lookupsPrev)}</div>
  <div class="tile"><b>${uploads}</b>file uploads<span class="sub">${samples} sample loads</span>${wowBadge(wow.uploadsNow, wow.uploadsPrev)}</div>
  <div class="tile"><b>${feedback.length}</b>feedback messages</div>
</div>

<h2>Audience &amp; acquisition</h2>
<div class="grid2">
  <div class="panel">
    <h3>Device split</h3>
    <div class="kv">
      ${deviceTotal ? [
        ['Phone (≤640px)', phone],
        ['Desktop (>640px)', desktop],
      ].map(([l, n]) => `<div class="kv-row"><span>${l}</span><span class="kv-val">${n} <small>(${pctOf(n as number, deviceTotal)})</small></span><span>${bar(n as number, deviceTotal)}</span></div>`).join('') : '<p>No device counts yet.</p>'}
    </div>
  </div>
  <div class="panel">
    <h3>Entry source</h3>
    <div class="kv">
      ${entryTotal ? [
        ['Direct / bookmark', entryDirect],
        ['From /best/ or card guide', entryGuide],
        ['Search engine', entrySearch],
        ['Other site', entryOther],
      ].map(([l, n]) => `<div class="kv-row"><span>${l}</span><span class="kv-val">${n} <small>(${pctOf(n as number, entryTotal)})</small></span><span>${bar(n as number, entryTotal)}</span></div>`).join('') : '<p>No entry counts yet.</p>'}
    </div>
  </div>
</div>

<h2>Funnel &amp; product signals</h2>
<div class="grid2">
  <div class="panel">
    <h3>Activation funnel</h3>
    <div class="kv">
      ${funnel.map(([l, n, ratio]) => `<div class="kv-row"><span>${l}</span><span class="kv-val">${n} <small>(${ratio})</small></span><span>${bar(n, maxFunnel)}</span></div>`).join('')}
    </div>
  </div>
  <div class="panel">
    <h3>Lookup quality &amp; mode</h3>
    <div class="kv">
      ${lkTotal ? [
        ['Matched known store', lkStore],
        ['Picked category pill', lkCat],
        ['Unknown store (gap)', lkUnknown],
      ].map(([l, n]) => `<div class="kv-row"><span>${l}</span><span class="kv-val">${n} <small>(${pctOf(n as number, lkTotal)})</small></span><span>${bar(n as number, lkTotal)}</span></div>`).join('') : '<p>No lookup breakdown yet.</p>'}
      ${modeTotal ? [
        ['Switched to Points', modeBest],
        ['Switched to Cash', modeCash],
      ].map(([l, n]) => `<div class="kv-row"><span>${l}</span><span class="kv-val">${n} <small>(${pctOf(n as number, modeTotal)})</small></span><span>${bar(n as number, modeTotal)}</span></div>`).join('') : ''}
    </div>
  </div>
</div>

<h2>Power tools adoption</h2>
<div class="panel">
  <div class="kv">
    ${graduated.map(([l, n]) => `<div class="kv-row"><span>${l}</span><span class="kv-val">${n}</span><span>${bar(n, maxGrad)}</span></div>`).join('')}
  </div>
</div>

<h2>Feedback</h2>${feedbackError ? `<p class="err">${esc(feedbackError)}</p>` : `<p>Newest first, up to 100. Messages are deleted after ${FEEDBACK_RETAIN_DAYS} days.</p>`}
<div class="wrap"><table><tr><th>When</th><th>Kind</th><th>Message</th><th>Reply to</th></tr>
${feedback.map((f) => `<tr><td class="when">${when(f.t)}${f.page ? `<br>on ${esc(f.page)}` : ''}</td><td>${esc(FEEDBACK_KINDS[f.kind] ?? f.kind)}</td><td class="msg">${esc(f.msg)}</td><td>${f.contact ? `<a href="mailto:${esc(f.contact)}">${esc(f.contact)}</a>` : ''}</td></tr>`).join('') || none(4, 'No feedback yet.')}</table></div>

<h2>All features</h2><div class="wrap"><table><tr><th>What</th><th class="n">Times</th><th></th></tr>
${byFeature.map((f) => `<tr><td>${esc(LABELS[f.key] ?? f.key)}</td><td class="n">${f.n}</td><td class="b">${bar(f.n, maxFeat)}</td></tr>`).join('') || none(3)}</table></div>

<h2>By day</h2><div class="wrap"><table><tr><th>Day (UTC)</th><th class="n">Visits</th><th class="n">New</th><th class="n">Lookups</th><th class="n">Uploads</th><th class="n">Events</th><th></th></tr>
${byDay.map((d) => `<tr><td>${d.day}</td><td class="n">${d.visits}</td><td class="n">${d.fresh}</td><td class="n">${d.lookups}</td><td class="n">${d.uploads}</td><td class="n">${d.events}</td><td class="b">${bar(d.visits, maxDay)}</td></tr>`).join('') || none(7)}</table></div>
</main></body></html>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
