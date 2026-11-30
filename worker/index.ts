/**
 * The app's only server code. It never sees anyone's transactions, merchants or cards:
 *  - GET /api/rotating returns this quarter's rotating 5% categories from KV (or the bundled copy).
 *  - POST /api/event adds anonymous visit and feature-usage counts (names from a fixed list), batched by the page.
 *  - POST /api/feedback stores a short message from the in-app feedback form.
 *  - GET /api/stats shows the owner, and only the owner, those counts and the feedback (worker/usage.ts).
 *  - A daily cron reads the issuers' public pages and updates KV when they changed.
 * Every other request is a static file served straight from ./dist without running this script.
 */
import bundled from '../src/data/rotating.json';
import {
  DISCOVER_PAGE,
  DISCOVER_URL,
  SOURCES,
  chaseUrl,
  isFeed,
  mergeFeed,
  nextQuarter,
  parseChase,
  parseDiscover,
  quarterOf,
  type RotatingFeed,
  type RotatingOffer,
  type SourceId,
  type SourceStatus,
} from '../src/core/rotating';
import { purgeOldUsage, recordEvents, statsPage, submitFeedback, type AnalyticsSQL, type KVStore, type RateLimiter, type UsageDataset } from './usage';
import { accessVerifier } from './access';
import { rotatingPage } from '../src/seo/pages';

interface Env {
  /** Holds the rotating feed (key "feed") and feedback messages (keys "feedback:..."). */
  ROTATING: KVStore;
  /** Anonymous usage counts (Workers Analytics Engine). */
  USAGE?: UsageDataset;
  /** Reads USAGE back for /api/stats. */
  ANALYTICS_SQL?: AnalyticsSQL;
  /** Per-IP, per-minute limits on /api/event and /api/feedback. Nothing is stored. */
  EVENT_LIMIT?: RateLimiter;
  FEEDBACK_LIMIT?: RateLimiter;
  /** Comma-separated emails allowed to open /api/stats. Set with `npx wrangler secret put STATS_OWNER`. */
  STATS_OWNER?: string;
  /** Cloudflare Access team domain and the application's AUD tag, used to verify the login token on /api/stats (worker/access.ts). */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
}
interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

const FEED_KEY = 'feed';
const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

async function readFeed(env: Env): Promise<RotatingFeed> {
  try {
    const raw = await env.ROTATING.get(FEED_KEY);
    if (raw) {
      const f: unknown = JSON.parse(raw);
      if (isFeed(f)) return f;
    }
  } catch {
    // Fall through to the bundled copy.
  }
  return bundled as RotatingFeed;
}

async function crawlDiscover(): Promise<RotatingOffer[]> {
  const r = await fetch(DISCOVER_URL, {
    headers: { ...BROWSER_HEADERS, Accept: 'application/json', Referer: DISCOVER_PAGE, Origin: 'https://www.discover.com' },
  });
  if (!r.ok) throw new Error(`Discover answered ${r.status}`);
  return parseDiscover(await r.json());
}

async function crawlChase(now: Date): Promise<RotatingOffer[]> {
  // Chase announces each quarter about two weeks before it starts, so check this quarter and the next.
  const out: RotatingOffer[] = [];
  for (const q of [quarterOf(now), nextQuarter(quarterOf(now))]) {
    const r = await fetch(chaseUrl(q), { headers: { ...BROWSER_HEADERS, Accept: 'text/html' }, redirect: 'follow' });
    if (r.status === 404) continue;
    if (!r.ok) throw new Error(`Chase ${q} answered ${r.status}`);
    const offer = parseChase(await r.text(), q);
    if (offer) out.push(offer);
  }
  return out;
}

export async function crawl(env: Env, now = new Date()) {
  const fresh: Record<string, RotatingOffer[]> = {};
  const status: SourceStatus[] = [];
  const jobs: [SourceId, () => Promise<RotatingOffer[]>][] = [
    ['discover', crawlDiscover],
    ['chase-freedom', () => crawlChase(now)],
  ];
  for (const [source, run] of jobs) {
    try {
      const offers = await run();
      for (const card of SOURCES[source].cards) fresh[card] = offers;
      status.push({ source, ok: true, found: offers.map((o) => o.quarter) });
    } catch (e) {
      status.push({ source, ok: false, found: [], error: String((e as Error)?.message ?? e).slice(0, 300) });
    }
  }
  const prev = await readFeed(env);
  const { feed, changed, rejected } = mergeFeed(prev, fresh, status, now);
  for (const r of rejected) {
    const source = (Object.keys(SOURCES) as SourceId[]).find((s) => SOURCES[s].cards.some((c) => r.startsWith(`${c}:`)));
    const s = status.find((x) => x.source === source);
    if (s) {
      s.ok = false;
      s.error = [s.error, `Kept the previous data because ${r}`].filter(Boolean).join('; ');
    }
  }
  // KV's free plan allows 1,000 writes a day; this writes once a day at most.
  await env.ROTATING.put(FEED_KEY, JSON.stringify(feed));
  console.log(JSON.stringify({ changed, status }));
  return { feed, changed };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Keep /api/* (including the owner-only /api/stats) out of search results; robots.txt also disallows it.
    if (url.pathname.startsWith('/api/')) {
      const res = await api(request, env, url);
      const out = new Response(res.body, res);
      out.headers.set('X-Robots-Tag', 'noindex, nofollow');
      // public/_headers doesn't cover Worker responses, so the API sends these itself.
      out.headers.set('X-Content-Type-Options', 'nosniff');
      out.headers.set('Strict-Transport-Security', 'max-age=31536000');
      return out;
    }
    if (url.pathname === '/rotating-categories' && request.method === 'GET') {
      // Rendered from the crawled feed, so the public page changes the day an issuer announces.
      return new Response(rotatingPage(await readFeed(env)), {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          // public/_headers doesn't cover Worker responses, so this page sends the same policy itself.
          'Content-Security-Policy': "default-src 'self'; script-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'",
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
          'Strict-Transport-Security': 'max-age=31536000',
        },
      });
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(_controller: unknown, env: Env, ctx: Ctx): Promise<void> {
    ctx.waitUntil(crawl(env));
    // Removes the per-person usage keys from before the stats became anonymous.
    ctx.waitUntil(purgeOldUsage(env.ROTATING).catch((e) => console.log(JSON.stringify({ purge: String(e).slice(0, 200) }))));
  },
};

/** Every /api/* route. Anything else under /api/ falls through to the static files. */
async function api(request: Request, env: Env, url: URL): Promise<Response> {
  // "/api/stats/" must behave like "/api/stats": a trailing slash is the first thing people type or paste.
  const path = url.pathname.replace(/\/+$/, '');
  if (path === '/api/rotating' && request.method === 'GET') {
    return new Response(JSON.stringify(await readFeed(env)), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=3600' },
    });
  }
  if (path === '/api/event' && request.method === 'POST') return recordEvents(request, env.USAGE, env.EVENT_LIMIT);
  if (path === '/api/feedback' && request.method === 'POST') return submitFeedback(request, env.ROTATING, env.FEEDBACK_LIMIT);
  if (path === '/api/stats' && request.method === 'GET') return statsPage(request, { sql: env.ANALYTICS_SQL, kv: env.ROTATING }, env.STATS_OWNER, accessVerifier({ teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD }));
  return env.ASSETS.fetch(request);
}
