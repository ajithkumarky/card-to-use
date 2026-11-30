/**
 * Anonymous usage counts for the owner: how many visits and which features get used. Nothing about anyone's
 * purchases ever reaches this code, and nothing identifies a person: no email, IP address, cookie or device ID
 * is stored. The browser sends counts of event names from EVENTS (plus, for a few, which tab or page), and
 * anything else is rejected.
 *
 * Counts go to Workers Analytics Engine (the USAGE dataset), which is built for this: writes are free up to
 * 100,000 a day, never race with each other, and Cloudflare keeps them for about three months. The owner's
 * /api/stats page reads them back through the Analytics SQL binding (ANALYTICS_SQL), so no API token is needed.
 * Each data point is one "event:detail" count for one UTC day: blobs [event, detail, day], doubles [count].
 *
 * The visitor's IP address is used only as the key of a per-minute rate limit (the EVENT_LIMIT binding), which
 * Cloudflare holds in memory for that minute and never writes anywhere this app can read.
 */
import type { AccessVerifier } from './access';

/** Every event the app may send, with the details each one may carry. Nothing outside this list is stored. */
export const EVENTS: Record<string, readonly string[]> = {
  visit: ['new', 'return'], // the first page load of the day in this browser (see src/ui/usage.ts)
  open: ['home', 'plan', 'use', 'cards'], // the app was opened or a top page shown
  tab: ['plan', 'suggest', 'wallet', 'merchants', 'columns'], // a tab on the spending analysis
  upload: [], // a transaction file was read (its name and contents are not sent)
  sample: [], // sample data was loaded
  lookup: [], // "Which card here?" showed an answer (what was typed is not sent)
  cards_saved: [], // the person saved their cards (which cards is not sent)
  forget: [], // "Forget me" was used
  feedback: [], // the feedback form was sent
};

/** Highest count one batch may carry for one event. A visit is always 1. */
const MAX_COUNT = 200;

/** Returns the batch of counts if every entry is on the list, otherwise null. */
export function parseBatch(body: unknown): Record<string, number> | null {
  if (!body || typeof body !== 'object') return null;
  const counts = (body as { counts?: unknown }).counts;
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return null;
  const entries = Object.entries(counts as Record<string, unknown>);
  if (!entries.length || entries.length > 20) return null;
  const out: Record<string, number> = {};
  for (const [key, n] of entries) {
    const i = key.indexOf(':');
    const event = i < 0 ? key : key.slice(0, i);
    const detail = i < 0 ? '' : key.slice(i + 1);
    if (!Object.hasOwn(EVENTS, event) || !Number.isInteger(n) || (n as number) < 1 || (n as number) > MAX_COUNT) return null;
    if (event === 'visit' && n !== 1) return null;
    const allowed = EVENTS[event];
    if (allowed.length ? !allowed.includes(detail) : detail !== '') return null;
    out[`${event}:${detail}`] = n as number;
  }
  if (out['visit:new'] && out['visit:return']) return null;
  return out;
}

/** The parts of the Cloudflare bindings this file uses, so tests can pass stand-ins. */
export interface UsageDataset {
  writeDataPoint(point: { indexes?: string[]; blobs?: string[]; doubles?: number[] }): void;
}
export interface AnalyticsSQL {
  query<T = Record<string, unknown>>(request: { query: string; params?: Record<string, unknown> }): Promise<{ data: T[] }>;
}
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
export interface KVStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number; metadata?: unknown }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options: { prefix: string; cursor?: string; limit?: number }): Promise<{ keys: { name: string; metadata?: unknown }[]; list_complete: boolean; cursor?: string }>;
}

export const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const clientIp = (request: Request) => request.headers.get('CF-Connecting-IP') ?? '';
/** Crawlers and preview bots that run the page's script shouldn't count as visits. */
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly|python|curl|wget/i;

/** True when a POST came from this site's own page (blocks other sites posting into the counts or the feedback box). */
export function sameOrigin(request: Request): boolean {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin') return false;
  const origin = request.headers.get('Origin');
  if (!origin) return !!site; // modern browsers send at least one of the two on a fetch POST
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

/** Asks the rate limiter, keyed by IP for this minute only. Missing binding (tests, local dev) means no limit. */
async function allowed(limiter: RateLimiter | undefined, scope: string, request: Request) {
  if (!limiter) return true;
  try {
    return (await limiter.limit({ key: `${scope}:${clientIp(request)}` })).success;
  } catch {
    return true;
  }
}

/** POST /api/event. Always answers 204 so the page never waits on or reacts to analytics. */
export async function recordEvents(request: Request, usage: UsageDataset | undefined, limiter: RateLimiter | undefined, now = new Date()): Promise<Response> {
  const done = new Response(null, { status: 204 });
  if (!usage || !sameOrigin(request) || BOT.test(request.headers.get('User-Agent') ?? '')) return done;
  // The page sends nothing when the browser asks not to be tracked; this also drops anything sent anyway.
  if (request.headers.get('Sec-GPC') === '1' || request.headers.get('DNT') === '1') return done;
  let counts: Record<string, number> | null;
  try {
    const text = await request.text();
    if (text.length > 1000) return done;
    counts = parseBatch(JSON.parse(text));
  } catch {
    return done;
  }
  if (!counts || !(await allowed(limiter, 'event', request))) return done;
  const day = dayOf(now);
  try {
    for (const [key, n] of Object.entries(counts)) {
      const i = key.indexOf(':');
      usage.writeDataPoint({ indexes: [key.slice(0, i)], blobs: [key.slice(0, i), key.slice(i + 1), day], doubles: [n] });
    }
  } catch (e) {
    console.log(JSON.stringify({ usage: 'write failed', error: String((e as Error)?.message ?? e).slice(0, 200) }));
  }
  return done;
}

// ---------------------------------------------------------------------------------------------------------------
// Feedback

export const FEEDBACK_KINDS: Record<string, string> = {
  idea: 'Idea',
  problem: 'Something’s wrong',
  card: 'Missing or wrong card',
  other: 'Other',
};
export const FEEDBACK_MAX = 1000;
/** Messages accepted per UTC day across everyone, so a flood can't run up KV writes (two writes per message). */
export const FEEDBACK_DAILY = 50;
export const FEEDBACK_RETAIN_DAYS = 365;
const FB_PREFIX = 'feedback:';
const FB_DAY_PREFIX = 'feedback-day:';
// Plain addresses only (no quotes, ?, & or / that could change a mailto: link on the owner's stats page).
const EMAIL = /^[a-z0-9._%+'-]{1,64}@(?:[a-z0-9-]{1,63}\.)+[a-z]{2,24}$/i;

export interface FeedbackRecord {
  t: number;
  kind: string;
  msg: string;
  page: string;
  /** Only if the person typed an email to get a reply. */
  contact?: string;
}

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

/** Checks a feedback form body. Returns the record to store, 'drop' for a bot (answered as if it worked), or an error to show. */
export function parseFeedback(body: unknown, now: number): FeedbackRecord | 'drop' | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'That didn’t look like a feedback form.' };
  const b = body as Record<string, unknown>;
  // A hidden field people never see, and a form sent faster than anyone can type, are bots.
  if (typeof b.website === 'string' && b.website !== '') return 'drop';
  if (typeof b.ms !== 'number' || b.ms < 2500) return 'drop';
  const kind = typeof b.kind === 'string' && Object.hasOwn(FEEDBACK_KINDS, b.kind) ? b.kind : 'other';
  const msg = typeof b.message === 'string' ? b.message.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim() : '';
  if (msg.length < 3) return { error: 'Please write a few words.' };
  if (msg.length > FEEDBACK_MAX) return { error: `Please keep it under ${FEEDBACK_MAX} characters.` };
  if ((msg.match(/https?:\/\/|www\./gi) ?? []).length > 2) return { error: 'Please include at most two links.' };
  const contact = typeof b.contact === 'string' ? b.contact.trim() : '';
  if (contact && !EMAIL.test(contact)) return { error: 'That email address doesn’t look right. You can leave it blank.' };
  const page = typeof b.page === 'string' && EVENTS.open.includes(b.page) ? b.page : '';
  return { t: now, kind, msg, page, ...(contact ? { contact } : {}) };
}

/** Newest first in KV's alphabetical listing: the key starts with the time counted down from a far-off date. */
const feedbackKey = (t: number) => `${FB_PREFIX}${String(9_999_999_999_999 - t).padStart(13, '0')}:${Math.random().toString(36).slice(2, 8)}`;

/** POST /api/feedback. Stores one short message in KV for the owner to read on /api/stats. */
export async function submitFeedback(request: Request, kv: KVStore | undefined, limiter: RateLimiter | undefined, now = new Date()): Promise<Response> {
  if (!kv) return reply(503, { ok: false, error: 'Feedback isn’t available right now.' });
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'Feedback can only be sent from the app.' });
  let parsed: ReturnType<typeof parseFeedback>;
  try {
    const text = await request.text();
    if (text.length > 4000) return reply(413, { ok: false, error: `Please keep it under ${FEEDBACK_MAX} characters.` });
    parsed = parseFeedback(JSON.parse(text), now.getTime());
  } catch {
    return reply(400, { ok: false, error: 'That didn’t look like a feedback form.' });
  }
  if (parsed === 'drop') return reply(200, { ok: true });
  if ('error' in parsed) return reply(400, { ok: false, error: parsed.error });
  if (!(await allowed(limiter, 'feedback', request))) return reply(429, { ok: false, error: 'That’s a lot of feedback at once. Please wait a minute and try again.' });
  const dayKey = `${FB_DAY_PREFIX}${dayOf(now)}`;
  try {
    const sent = Number((await kv.get(dayKey)) ?? 0) || 0;
    if (sent >= FEEDBACK_DAILY) return reply(429, { ok: false, error: 'The feedback box is full for today. Please try again tomorrow.' });
    await kv.put(feedbackKey(now.getTime()), JSON.stringify(parsed), { expirationTtl: FEEDBACK_RETAIN_DAYS * 86400 });
    await kv.put(dayKey, String(sent + 1), { expirationTtl: 2 * 86400 });
  } catch (e) {
    console.log(JSON.stringify({ feedback: 'write failed', error: String((e as Error)?.message ?? e).slice(0, 200) }));
    return reply(503, { ok: false, error: 'Couldn’t save that just now. Please try again later.' });
  }
  return reply(200, { ok: true });
}

const isFeedback = (v: unknown): v is FeedbackRecord =>
  !!v && typeof v === 'object' && typeof (v as FeedbackRecord).t === 'number' && typeof (v as FeedbackRecord).msg === 'string';

/** The newest feedback, up to `max` messages. */
export async function readFeedback(kv: KVStore, max = 100): Promise<FeedbackRecord[]> {
  const page = await kv.list({ prefix: FB_PREFIX, limit: max });
  const values = await Promise.all(page.keys.map((k) => kv.get(k.name).catch(() => null)));
  const out: FeedbackRecord[] = [];
  for (const raw of values) {
    try {
      const v: unknown = JSON.parse(raw ?? 'null');
      if (isFeedback(v)) out.push(v);
    } catch {
      // Skip a damaged key.
    }
  }
  return out;
}

/**
 * Deletes the old per-person usage keys ("usage:<day>:<email>") from before stats became anonymous. Runs with the
 * daily cron, a few hundred keys at a time so it stays inside KV's free 1,000 writes a day. Once they're gone it
 * costs one list call a day.
 */
export async function purgeOldUsage(kv: KVStore, max = 400): Promise<number> {
  const page = await kv.list({ prefix: 'usage:', limit: max });
  for (const k of page.keys) await kv.delete(k.name);
  return page.keys.length;
}

// ---------------------------------------------------------------------------------------------------------------
// Owner's stats page

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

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
