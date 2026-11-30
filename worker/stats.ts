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
  'open:use': 'Opened “Which card here?”',
  'open:cards': 'Opened “My cards”',
  'open:home': 'Opened Home',
  'open:plan': 'Opened “Analyze my spending”',
  'tab:plan': 'Tab: Which card where',
  'tab:suggest': 'Tab: Cards to consider',
  'tab:wallet': 'Tab: My cards',
  'tab:merchants': 'Tab: Merchants',
  'tab:columns': 'Tab: File columns',
  'upload:': 'Uploaded a file',
  'sample:': 'Loaded sample data',
  'lookup:': 'Ran a “Which card here?” lookup',
  'cards_saved:': 'Saved their cards',
  'forget:': 'Used “Forget me”',
  'feedback:': 'Sent feedback',
};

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

/** GET /api/stats: a plain HTML report for the owner. Anyone else gets a 404, as if the page didn't exist. */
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
  const sinceDate = new Date(now.getTime() - 29 * 86400_000);
  sinceDate.setUTCHours(0, 0, 0, 0);
  const since = dayOf(sinceDate);
  let rows: { day: string; key: string; n: number }[] = [];
  let countsError = '';
  if (!sources.sql) countsError = 'The ANALYTICS_SQL binding is missing, so counts can’t be read.';
  else {
    try {
      rows = (await readCounts(sources.sql, sinceDate)).filter((r) => r.day >= since);
    } catch (e) {
      countsError = `Couldn’t read the counts: ${String((e as Error)?.message ?? e).slice(0, 600)}`;
    }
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

  const days = new Map<string, { visits: number; fresh: number; events: number }>();
  const feats = new Map<string, number>();
  for (const { day, key, n } of rows) {
    const d = days.get(day) ?? { visits: 0, fresh: 0, events: 0 };
    if (key.startsWith('visit:')) {
      d.visits += n;
      if (key === 'visit:new') d.fresh += n;
    } else d.events += n;
    days.set(day, d);
    feats.set(key, (feats.get(key) ?? 0) + n);
  }
  const byDay = [...days].map(([day, d]) => ({ day, ...d })).sort((a, b) => (a.day < b.day ? 1 : -1));
  const byFeature = [...feats].map(([key, n]) => ({ key, n })).filter((f) => !f.key.startsWith('visit:')).sort((a, b) => b.n - a.n);
  const visits = byDay.reduce((s, d) => s + d.visits, 0);
  const fresh = byDay.reduce((s, d) => s + d.fresh, 0);
  const today = byDay.find((d) => d.day === dayOf(now))?.visits ?? 0;
  const maxDay = Math.max(1, ...byDay.map((d) => d.visits));
  const maxFeat = Math.max(1, ...byFeature.map((f) => f.n));
  const bar = (n: number, max: number) => `<span class="bar" style="width:${Math.round((n / max) * 100)}%"></span>`;
  const when = (ts: number) => new Date(ts).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const none = (cols: number, text = 'Nothing yet.') => `<tr><td colspan="${cols}">${text}</td></tr>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Usage · TapRight</title><style>
:root{color-scheme:light dark;--fg:#1a1d24;--mute:#5d6472;--bg:#f7f7f9;--card:#fff;--line:#e3e5ea;--accent:#3a5bd9;--bad:#b3261e}
@media (prefers-color-scheme:dark){:root{--fg:#e8eaf0;--mute:#9aa1ae;--bg:#14161b;--card:#1c1f26;--line:#2c303a;--accent:#7d97f5;--bad:#f2867d}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}main{max-width:860px;margin:0 auto;padding:24px 16px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px}p{color:var(--mute);margin:0 0 12px}p.err{color:var(--bad);font-weight:600}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.tile{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px}.tile b{display:block;font-size:26px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;vertical-align:top}th{color:var(--mute);font-weight:600;font-size:13px}
td.n{text-align:right;width:70px}td.b{width:35%}.bar{display:block;height:8px;border-radius:4px;background:var(--accent)}tr:last-child td{border-bottom:0}.wrap{overflow-x:auto}
td.msg{white-space:pre-wrap;overflow-wrap:anywhere;min-width:16em}td.when{white-space:nowrap;color:var(--mute);font-size:13px}
</style></head><body><main>
<h1>Usage, last 30 days</h1>
<p>Anonymous counts only: no emails, IP addresses, cookies or device IDs, and never merchants, amounts, files or cards. A visit is the first page load of the visitor’s day in one browser, so the same person on two devices counts twice. Browsers with Do Not Track or Global Privacy Control send nothing.</p>
${countsError ? `<p class="err">${esc(countsError)}</p>` : ''}
<div class="tiles"><div class="tile"><b>${visits}</b>visits</div><div class="tile"><b>${fresh}</b>from new browsers</div><div class="tile"><b>${today}</b>visits today</div><div class="tile"><b>${feedback.length}</b>feedback messages</div></div>
<h2>Feedback</h2>${feedbackError ? `<p class="err">${esc(feedbackError)}</p>` : `<p>Newest first, up to 100. Messages are deleted after ${FEEDBACK_RETAIN_DAYS} days.</p>`}
<div class="wrap"><table><tr><th>When</th><th>Kind</th><th>Message</th><th>Reply to</th></tr>
${feedback.map((f) => `<tr><td class="when">${when(f.t)}${f.page ? `<br>on ${esc(f.page)}` : ''}</td><td>${esc(FEEDBACK_KINDS[f.kind] ?? f.kind)}</td><td class="msg">${esc(f.msg)}</td><td>${f.contact ? `<a href="mailto:${esc(f.contact)}">${esc(f.contact)}</a>` : ''}</td></tr>`).join('') || none(4, 'No feedback yet.')}</table></div>
<h2>Features</h2><div class="wrap"><table><tr><th>What</th><th class="n">Times</th><th></th></tr>
${byFeature.map((f) => `<tr><td>${esc(LABELS[f.key] ?? f.key)}</td><td class="n">${f.n}</td><td class="b">${bar(f.n, maxFeat)}</td></tr>`).join('') || none(3)}</table></div>
<h2>By day</h2><div class="wrap"><table><tr><th>Day (UTC)</th><th class="n">Visits</th><th class="n">New</th><th class="n">Events</th><th></th></tr>
${byDay.map((d) => `<tr><td>${d.day}</td><td class="n">${d.visits}</td><td class="n">${d.fresh}</td><td class="n">${d.events}</td><td class="b">${bar(d.visits, maxDay)}</td></tr>`).join('') || none(5)}</table></div>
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

