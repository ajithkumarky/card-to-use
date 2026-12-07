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
import { allowed, sameOrigin, dayOf, type RateLimiter, type UsageDataset } from './common';

/** Every event the app may send, with the details each one may carry. Nothing outside this list is stored. */
export const EVENTS: Record<string, readonly string[]> = {
  visit: ['new', 'return'], // the first page load of the day in this browser (see src/ui/usage.ts)
  device: ['phone', 'desktop'], // viewport class on the daily visit (<= 640px vs wider)
  entry: ['direct', 'guide', 'search', 'other'], // coarse referrer bucket on the daily visit (never URLs)
  open: ['home', 'plan', 'use', 'cards', 'privacy'], // the app was opened or a top page shown
  tab: ['plan', 'suggest', 'wallet', 'verdict', 'merchants', 'columns'], // a tab on the spending analysis
  mode: ['best', 'cash'], // global Points | Cash header toggle switched
  upload: [], // a transaction file was read (its name and contents are not sent)
  sample: [], // sample data was loaded
  lookup: [], // "Which card here?" showed an answer (what was typed is not sent)
  lookup_kind: ['store', 'category', 'unknown'], // whether a lookup matched a known store, a category pill, or fell back to unknown
  cheat: ['tap', 'image', 'print'], // Home cheat sheet tile tapped, saved as phone image, or printed
  sync: ['open', 'copy', 'import'], // Zero-account QR/#sync transfer opened, link copied, or imported
  solver: ['held', 'catalog', 'fee0', 'fee150', 'share_png'], // Minimalist wallet solver filter or shareable setup PNG
  abroad: ['on', 'off'], // Traveling abroad FX fee toggle on Home
  protection: ['prioritize'], // Protection smart-pick override clicked on Home
  sub: ['set', 'pause', 'clear'], // Sign-up bonus spend tracker updated
  household: ['enable', 'disable', 'filter', 'swap_qr'], // Household P1+P2 mode enabled, filtered, or partner QR swapped
  pwa: ['standalone'], // Opened as installed Home Screen / standalone PWA
  reminders: [], // activation reminders (.ics) calendar downloaded
  credit_tick: [], // an annual-fee credit checkbox was ticked on Keep or cancel
  custom_card: [], // a custom unlisted card was added
  cards_saved: [], // the person saved their cards (which cards is not sent)
  forget: [], // "Forget me" was used
  feedback: [], // the feedback form was sent
};

/** Highest count one batch may carry for one event. A visit, device or entry is always 1. */
const MAX_COUNT = 200;
const SINGLETON_EVENTS = new Set(['visit', 'device', 'entry']);

/** Returns the batch of counts if every entry is on the list, otherwise null. */
export function parseBatch(body: unknown): Record<string, number> | null {
  if (!body || typeof body !== 'object') return null;
  const counts = (body as { counts?: unknown }).counts;
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return null;
  const entries = Object.entries(counts as Record<string, unknown>);
  if (!entries.length || entries.length > 40) return null;
  const out: Record<string, number> = {};
  const seenSingleton = new Set<string>();
  for (const [key, n] of entries) {
    const i = key.indexOf(':');
    const event = i < 0 ? key : key.slice(0, i);
    const detail = i < 0 ? '' : key.slice(i + 1);
    if (!Object.hasOwn(EVENTS, event) || !Number.isInteger(n) || (n as number) < 1 || (n as number) > MAX_COUNT) return null;
    if (SINGLETON_EVENTS.has(event)) {
      if (n !== 1 || seenSingleton.has(event)) return null;
      seenSingleton.add(event);
    }
    const allowed = EVENTS[event];
    if (allowed.length ? !allowed.includes(detail) : detail !== '') return null;
    out[`${event}:${detail}`] = n as number;
  }
  return out;
}

/** Crawlers and preview bots that run the page's script shouldn't count as visits. */
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly|python|curl|wget/i;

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
