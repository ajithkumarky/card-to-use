import { describe, expect, it } from 'vitest';
import { classifyEntry } from '../src/ui/usage';
import {
  COUNTS_QUERIES,
  FEEDBACK_DAILY,
  FEEDBACK_RETAIN_DAYS,
  parseBatch,
  parseFeedback,
  purgeOldUsage,
  readCounts,
  recordEvents,
  statsPage,
  submitFeedback,
  type AnalyticsSQL,
  type KVStore,
  type RateLimiter,
  type UsageDataset,
} from '../worker/usage';

/** An in-memory stand-in for KV that keeps values and the expiry asked for, listing keys in order like KV does. */
function fakeKv() {
  const data = new Map<string, { value: string; ttl?: number }>();
  const kv: KVStore = {
    async get(key) {
      return data.get(key)?.value ?? null;
    },
    async put(key, value, o) {
      data.set(key, { value, ttl: o?.expirationTtl });
    },
    async delete(key) {
      data.delete(key);
    },
    async list({ prefix, limit = 1000 }) {
      const keys = [...data.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit).map((name) => ({ name }));
      return { keys, list_complete: true };
    },
  };
  return { kv, data };
}

/**
 * Rejects what the Analytics SQL API rejects for an Analytics Engine dataset: only timestamp, index1, blobN, doubleN
 * and _sample_interval are columns, so GROUP BY / ORDER BY can't name a SELECT alias of a plain column (the live
 * error was "column `day` not found in dataset `events.analyticsEngine`"). It also needs a schema-qualified dataset,
 * a lower time bound, no tenancy predicate, and a LIMIT with ORDER BY.
 */
function checkQueryShape(query: string) {
  const column = /^(timestamp|index1|_sample_interval|blob([1-9]|1\d|20)|double([1-9]|1\d|20))$/;
  const m = /^SELECT (.+) FROM (\S+) WHERE (.+?)( GROUP BY (.+?))?( ORDER BY (.+?))? LIMIT \d+$/s.exec(query.trim());
  if (!m) throw new Error('Input was invalid: unsupported statement');
  const [, select, table, where, , groupBy, , orderBy] = m;
  if (!/^events\.analyticsEngine\.("[^"]+"|\w+)$/.test(table)) throw new Error(`Input was invalid: dataset ${table}`);
  if (/accountTag|zoneTag/.test(where)) throw new Error('Input was invalid: tenancy in a binding query');
  if (!/timestamp >= \$since/.test(where)) throw new Error('Input was invalid: no lower time bound');
  const aggregates = new Set<string>();
  for (const item of select.split(/,(?![^()]*\))/).map((x) => x.trim())) {
    const [, expr, alias] = /^(.+) AS (\w+)$/.exec(item) ?? [, item, item];
    const raw = /^\w+\(/.test(expr) ? null : expr;
    if (raw && !column.test(raw)) throw new Error(`Input was invalid: column \`${raw}\` not found in dataset \`events.analyticsEngine\``);
    // Live, the API refused the alias of a plain column ("column `d` not found"), so no plain column may be renamed.
    if (raw && alias !== raw) throw new Error(`Input was invalid: column \`${alias}\` not found in dataset \`events.analyticsEngine\``);
    if (!raw) aggregates.add(alias);
  }
  for (const list of [groupBy, orderBy]) {
    for (const part of (list ?? '').split(',').map((x) => x.trim().replace(/ (ASC|DESC)$/, '')).filter(Boolean))
      if (!column.test(part) && !aggregates.has(part)) throw new Error(`Input was invalid: column \`${part}\` not found in dataset \`events.analyticsEngine\``);
  }
}

/** Records data points, and answers SQL by summing them the way the stats query asks. */
function fakeAnalytics() {
  const points: { indexes?: string[]; blobs?: string[]; doubles?: number[] }[] = [];
  const usage: UsageDataset = { writeDataPoint: (p) => void points.push(p) };
  const queries: string[] = [];
  const sql: AnalyticsSQL = {
    async query<T>({ query }: { query: string }) {
      queries.push(query);
      checkQueryShape(query);
      const sums = new Map<string, { blob1: string; blob2: string; blob3: string; n: number }>();
      for (const p of points) {
        const [event, detail, day] = p.blobs!;
        const k = `${day}|${event}|${detail}`;
        const row = sums.get(k) ?? { blob1: event, blob2: detail, blob3: day, n: 0 };
        row.n += p.doubles![0];
        sums.set(k, row);
      }
      return { data: [...sums.values()] as T[] };
    },
  };
  return { usage, sql, points, queries };
}

const limiter = (max: number): RateLimiter => {
  const seen = new Map<string, number>();
  return {
    async limit({ key }) {
      seen.set(key, (seen.get(key) ?? 0) + 1);
      return { success: seen.get(key)! <= max };
    },
  };
};

const headers = (extra: Record<string, string> = {}) => ({ Origin: 'https://cards.example', 'Sec-Fetch-Site': 'same-origin', 'CF-Connecting-IP': '203.0.113.9', ...extra });
const post = (path: string, body: unknown, extra?: Record<string, string>) =>
  new Request(`https://cards.example${path}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: headers(extra) });

describe('usage events', () => {
  it('accepts only listed events and details', () => {
    expect(parseBatch({ counts: { 'tab:wallet': 2, 'upload:': 1, upload: 1 } })).toEqual({ 'tab:wallet': 2, 'upload:': 1 });
    expect(parseBatch({ counts: { 'visit:new': 1, 'open:use': 1 } })).toEqual({ 'visit:new': 1, 'open:use': 1 });
    expect(parseBatch({ counts: { 'visit:new': 1, 'device:phone': 1, 'entry:guide': 1, 'tab:verdict': 1, 'open:privacy': 1, 'mode:cash': 1, 'lookup_kind:unknown': 2, 'cheat:image': 1, 'reminders:': 1, 'credit_tick:': 3, 'custom_card:': 1 } })).toEqual({
      'visit:new': 1, 'device:phone': 1, 'entry:guide': 1, 'tab:verdict': 1, 'open:privacy': 1, 'mode:cash': 1, 'lookup_kind:unknown': 2, 'cheat:image': 1, 'reminders:': 1, 'credit_tick:': 3, 'custom_card:': 1,
    });
    expect(parseBatch({ counts: { 'device:phone': 1, 'device:desktop': 1 } })).toBeNull();
    expect(parseBatch({ counts: { 'entry:direct': 2 } })).toBeNull();
    expect(parseBatch({ counts: { 'lookup_kind:Costco': 1 } })).toBeNull();
    expect(parseBatch({ counts: { 'visit:new': 3 } })).toBeNull();
    expect(parseBatch({ counts: { 'visit:new': 1, 'visit:return': 1 } })).toBeNull();
    expect(parseBatch({ counts: { 'visit:someone@example.com': 1 } })).toBeNull();
    expect(parseBatch({ counts: { 'tab:Costco': 1 } })).toBeNull();
    expect(parseBatch({ counts: { 'lookup:Starbucks': 1 } })).toBeNull();
    expect(parseBatch({ counts: { 'merchant:': 1 } })).toBeNull();
    expect(parseBatch({ counts: { 'toString:': 1 } })).toBeNull();
    expect(parseBatch({ counts: { 'upload:': 1.5 } })).toBeNull();
    expect(parseBatch({ counts: { 'upload:': 0 } })).toBeNull();
    expect(parseBatch({ counts: { 'upload:': 201 } })).toBeNull();
    expect(parseBatch({ counts: {} })).toBeNull();
    expect(parseBatch('upload')).toBeNull();
  });

  it('writes one anonymous data point per count, with the day and nothing about the person', async () => {
    const { usage, points } = fakeAnalytics();
    const now = new Date('2026-11-27T12:00:00Z');
    const res = await recordEvents(post('/api/event', { counts: { 'tab:plan': 2, 'visit:new': 1 }, merchant: 'Costco' }, { 'Cf-Access-Authenticated-User-Email': 'a@example.com' }), usage, undefined, now);
    expect(res.status).toBe(204);
    expect(points).toEqual([
      { indexes: ['tab'], blobs: ['tab', 'plan', '2026-11-27'], doubles: [2] },
      { indexes: ['visit'], blobs: ['visit', 'new', '2026-11-27'], doubles: [1] },
    ]);
    const all = JSON.stringify(points);
    for (const s of ['Costco', 'a@example.com', '203.0.113.9']) expect(all).not.toContain(s);
  });

  it('drops cross-site, bot, Do Not Track / GPC, unknown, oversized and rate-limited batches', async () => {
    const { usage, points } = fakeAnalytics();
    const ok = { counts: { 'upload:': 1 } };
    await recordEvents(post('/api/event', ok, { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }), usage, undefined);
    await recordEvents(new Request('https://cards.example/api/event', { method: 'POST', body: JSON.stringify(ok) }), usage, undefined);
    await recordEvents(post('/api/event', ok, { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), usage, undefined);
    await recordEvents(post('/api/event', ok, { 'Sec-GPC': '1' }), usage, undefined);
    await recordEvents(post('/api/event', ok, { DNT: '1' }), usage, undefined);
    await recordEvents(post('/api/event', { counts: { 'nope:': 1 } }), usage, undefined);
    await recordEvents(post('/api/event', 'not json'), usage, undefined);
    await recordEvents(post('/api/event', { ...ok, pad: 'x'.repeat(1100) }), usage, undefined);
    expect(points).toHaveLength(0);
    const rl = limiter(3);
    for (let i = 0; i < 6; i++) await recordEvents(post('/api/event', ok), usage, rl);
    expect(points).toHaveLength(3);
  });
  it('classifies entry referrers into coarse buckets without keeping URLs', () => {
    expect(classifyEntry('', 'https://cards.kidiyoor.com')).toBe('direct');
    expect(classifyEntry('https://cards.kidiyoor.com/', 'https://cards.kidiyoor.com')).toBe('direct');
    expect(classifyEntry('https://cards.kidiyoor.com/best/costco', 'https://cards.kidiyoor.com')).toBe('guide');
    expect(classifyEntry('https://cards.kidiyoor.com/cards/amex-gold', 'https://cards.kidiyoor.com')).toBe('guide');
    expect(classifyEntry('https://cards.kidiyoor.com/rotating-categories', 'https://cards.kidiyoor.com')).toBe('guide');
    expect(classifyEntry('https://www.google.com/search?q=best+card+for+costco', 'https://cards.kidiyoor.com')).toBe('search');
    expect(classifyEntry('https://duckduckgo.com/', 'https://cards.kidiyoor.com')).toBe('search');
    expect(classifyEntry('https://www.reddit.com/r/CreditCards/', 'https://cards.kidiyoor.com')).toBe('other');
  });
});

describe('feedback', () => {
  const form = (o: Record<string, unknown> = {}) => ({ kind: 'idea', message: 'Please add the Amex Blue Cash Everyday.', contact: '', page: 'use', website: '', ms: 9000, ...o });

  it('checks the form and spots bots', () => {
    expect(parseFeedback(form(), 5)).toEqual({ t: 5, kind: 'idea', msg: 'Please add the Amex Blue Cash Everyday.', page: 'use' });
    expect(parseFeedback(form({ contact: 'me@example.com', kind: 'weird', page: 'evil' }), 5)).toMatchObject({ contact: 'me@example.com', kind: 'other', page: '' });
    expect(parseFeedback(form({ website: 'http://spam.example' }), 5)).toBe('drop');
    expect(parseFeedback(form({ ms: 400 }), 5)).toBe('drop');
    expect(parseFeedback(form({ ms: undefined }), 5)).toBe('drop');
    expect(parseFeedback(form({ message: ' a ' }), 5)).toHaveProperty('error');
    expect(parseFeedback(form({ message: 'x'.repeat(1001) }), 5)).toHaveProperty('error');
    expect(parseFeedback(form({ message: 'http://a.example http://b.example www.c.example' }), 5)).toHaveProperty('error');
    expect(parseFeedback(form({ contact: 'not an email' }), 5)).toHaveProperty('error');
    // Nothing that could add headers or text to a mailto: link.
    for (const c of ['me@example.com?bcc=x@y.com', 'me@example.com&body=hi', 'me@exa/mple.com', '"me"@example.com'])
      expect(parseFeedback(form({ contact: c }), 5)).toHaveProperty('error');
  });

  it('stores a message that expires, newest first, and caps the day', async () => {
    const { kv, data } = fakeKv();
    const t1 = new Date('2026-11-27T12:00:00Z');
    const t2 = new Date('2026-11-27T12:05:00Z');
    expect((await submitFeedback(post('/api/feedback', form({ message: 'first one' })), kv, undefined, t1)).status).toBe(200);
    expect((await submitFeedback(post('/api/feedback', form({ message: 'second one' })), kv, undefined, t2)).status).toBe(200);
    const keys = [...data.keys()].filter((k) => k.startsWith('feedback:')).sort();
    expect(keys).toHaveLength(2);
    expect(JSON.parse(data.get(keys[0])!.value).msg).toBe('second one');
    expect(data.get(keys[0])!.ttl).toBe(FEEDBACK_RETAIN_DAYS * 86400);
    expect(JSON.stringify([...data.values()])).not.toContain('203.0.113.9');

    data.set('feedback-day:2026-11-27', { value: String(FEEDBACK_DAILY) });
    const full = await submitFeedback(post('/api/feedback', form()), kv, undefined, t2);
    expect(full.status).toBe(429);
    expect(((await full.json()) as { error: string }).error).toMatch(/tomorrow/);
  });

  it('refuses other sites, bad forms and too many tries, and silently drops bots', async () => {
    const { kv, data } = fakeKv();
    expect((await submitFeedback(post('/api/feedback', form(), { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }), kv, undefined)).status).toBe(403);
    expect((await submitFeedback(post('/api/feedback', 'nope'), kv, undefined)).status).toBe(400);
    expect((await submitFeedback(post('/api/feedback', form({ message: '' })), kv, undefined)).status).toBe(400);
    expect((await submitFeedback(post('/api/feedback', form({ website: 'x' })), kv, undefined)).status).toBe(200);
    expect(data.size).toBe(0);
    const rl = limiter(3);
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await submitFeedback(post('/api/feedback', form()), kv, rl)).status);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
  });
});

describe('counts query', () => {
  it('only uses columns an Analytics Engine dataset has, and renames none of them', () => {
    for (const q of COUNTS_QUERIES) expect(() => checkQueryShape(q)).not.toThrow();
    const q = COUNTS_QUERIES[1];
    // The two queries that failed live, and a few other shapes the API refuses.
    expect(() => checkQueryShape(q.replace('SELECT blob1, blob2, blob3', 'SELECT blob3 AS day, blob1, blob2'))).toThrow(/column `day` not found/);
    expect(() => checkQueryShape(q.replace('SELECT blob1, blob2, blob3', 'SELECT blob3 AS d, blob1, blob2'))).toThrow(/column `d` not found/);
    expect(() => checkQueryShape(q.replace('ORDER BY blob3', 'ORDER BY d'))).toThrow(/column `d` not found/);
    expect(() => checkQueryShape(q.replace('GROUP BY blob1', 'GROUP BY day, blob1'))).toThrow(/column `day` not found/);
    expect(() => checkQueryShape(q.replace('timestamp >= $since', 'accountTag = 1'))).toThrow(/tenancy/);
    expect(() => checkQueryShape(q.replace(' WHERE timestamp >= $since', ' WHERE blob1 = 1'))).toThrow(/time bound/);
  });

  it('is built from the same blobs and double that recordEvents writes', async () => {
    const { usage, sql, points } = fakeAnalytics();
    await recordEvents(post('/api/event', { counts: { 'tab:plan': 2 } }), usage, undefined, new Date('2026-11-27T12:00:00Z'));
    expect(points[0].blobs).toEqual(['tab', 'plan', '2026-11-27']); // blob1 event, blob2 detail, blob3 day
    expect(points[0].doubles).toEqual([2]); // double1 count
    for (const q of COUNTS_QUERIES) {
      expect(q).toContain('SELECT blob1, blob2, blob3, SUM(double1) AS n');
      expect(q).toContain('FROM events.analyticsEngine."card_to_use_usage"');
    }
    expect(await readCounts(sql, new Date('2026-11-01T00:00:00Z'))).toEqual([{ day: '2026-11-27', key: 'tab:plan', n: 2 }]);
  });

  it('falls back to the next query when the API refuses one, and reports every error if all fail', async () => {
    const rows = [{ blob1: 'upload', blob2: '', blob3: '2026-11-27', n: '3' }];
    const asked: string[] = [];
    const picky: AnalyticsSQL = {
      async query<T>({ query }: { query: string }) {
        asked.push(query);
        if (!query.includes('ORDER BY')) throw new Error('first shape refused');
        return { data: rows as T[] };
      },
    };
    expect(await readCounts(picky, new Date('2026-11-01T00:00:00Z'))).toEqual([{ day: '2026-11-27', key: 'upload:', n: 3 }]);
    expect(asked).toEqual([...COUNTS_QUERIES]);
    const refusing: AnalyticsSQL = { query: async () => { throw new Error('nope'); } };
    await expect(readCounts(refusing, new Date())).rejects.toThrow('nope | nope');
  });
});

describe('stats page', () => {
  // Stands in for the Access token check (tested in access.test.ts): trusts the headers the way the old code did.
  const trust = async (r: Request) => (r.headers.get('Cf-Access-Jwt-Assertion') ? r.headers.get('Cf-Access-Authenticated-User-Email')?.trim().toLowerCase() ?? null : null);
  const get = (email: string, jwt = true, query = '') =>
    new Request(`https://cards.example/api/stats${query}`, { headers: { 'Cf-Access-Authenticated-User-Email': email, ...(jwt ? { 'Cf-Access-Jwt-Assertion': 'x' } : {}) } });

  it('shows the owner, and only the owner, the counts and the feedback', async () => {
    const { usage, sql } = fakeAnalytics();
    const { kv } = fakeKv();
    const now = new Date('2026-11-27T12:00:00Z');
    await recordEvents(post('/api/event', { counts: { 'visit:new': 1, 'lookup:': 4 } }), usage, undefined, now);
    await recordEvents(post('/api/event', { counts: { 'visit:return': 1 } }), usage, undefined, now);
    await recordEvents(post('/api/event', { counts: { 'upload:': 1 } }), usage, undefined, new Date('2026-09-01T12:00:00Z'));
    await submitFeedback(post('/api/feedback', { kind: 'problem', message: 'The <b>Costco</b> lookup is wrong', contact: 'me@example.com', page: 'use', website: '', ms: 9000 }), kv, undefined, now);

    const ok = await statsPage(get('Owner@example.com'), { sql, kv }, 'owner@example.com, other@example.com', trust, now);
    expect(ok.status).toBe(200);
    const html = await ok.text();
    expect(html).toContain('<b>2</b>visits');
    expect(html).toContain('<b>1</b>from new browsers');
    expect(html).toContain('Ran a “Which card here?” lookup');
    expect(html).not.toContain('Uploaded a file'); // older than 30 days
    expect(html).toContain('The &lt;b&gt;Costco&lt;/b&gt; lookup is wrong');
    expect(html).toContain('mailto:me@example.com');
    expect(html).toContain('Something’s wrong');

    for (const res of [
      await statsPage(get('someone@example.com'), { sql, kv }, 'owner@example.com', trust),
      await statsPage(get('owner@example.com', false), { sql, kv }, 'owner@example.com', trust),
      await statsPage(get('owner@example.com'), { sql, kv }, undefined, trust),
    ])
      expect(res.status).toBe(404);
  });

  it('supports 7d/30d/90d ranges, audience/funnel panels, WoW deltas, and CSV export', async () => {
    const { usage, sql } = fakeAnalytics();
    const { kv } = fakeKv();
    const now = new Date('2026-11-27T12:00:00Z');
    const priorWeek = new Date('2026-11-18T12:00:00Z');
    const old60d = new Date('2026-09-20T12:00:00Z');

    await recordEvents(
      post('/api/event', {
        counts: {
          'visit:new': 1, 'device:phone': 1, 'entry:guide': 1,
          'lookup:': 3, 'lookup_kind:store': 2, 'lookup_kind:unknown': 1,
          'tab:verdict': 1, 'credit_tick:': 2, 'cheat:image': 1, 'reminders:': 1, 'open:privacy': 1, 'mode:cash': 1,
        },
      }),
      usage, undefined, now,
    );
    await recordEvents(post('/api/event', { counts: { 'visit:return': 1, 'device:desktop': 1, 'entry:search': 1 } }), usage, undefined, priorWeek);
    await recordEvents(post('/api/event', { counts: { 'upload:': 2 } }), usage, undefined, old60d);

    const html30 = await (await statsPage(get('owner@example.com', true, '?days=30'), { sql, kv }, 'owner@example.com', trust, now)).text();
    expect(html30).toContain('Usage, last 30 days');
    expect(html30).toContain('Phone (≤640px)');
    expect(html30).toContain('From /best/ or card guide');
    expect(html30).toContain('Unknown store (gap)');
    expect(html30).toContain('Keep or cancel tab views');
    expect(html30).toContain('Lock-screen PNG saves');
    expect(html30).toContain('0% vs prior 7d'); // 1 visit last 7d vs 1 prior 7d
    expect(html30).not.toContain('Uploaded a file'); // 60d old excluded from 30d

    const html90 = await (await statsPage(get('owner@example.com', true, '?days=90'), { sql, kv }, 'owner@example.com', trust, now)).text();
    expect(html90).toContain('Usage, last 90 days');
    expect(html90).toContain('Uploaded a file'); // included in 90d!

    const csvRes = await statsPage(get('owner@example.com', true, '?days=90&format=csv'), { sql, kv }, 'owner@example.com', trust, now);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('Content-Type')).toContain('text/csv');
    expect(csvRes.headers.get('Content-Disposition')).toContain('tapright-usage-90d.csv');
    const csv = await csvRes.text();
    expect(csv).toContain('day,event,detail,label,count');
    expect(csv).toContain('2026-11-27,cheat,image,Cheat sheet: Saved phone image,1');
    expect(csv).toContain('2026-09-20,upload,,Uploaded a file,2');
  });

  it('still opens, with the reason, when the counts can’t be read', async () => {
    const { kv } = fakeKv();
    const broken: AnalyticsSQL = { query: async () => { throw new Error('dataset not found'); } };
    const html = await (await statsPage(get('owner@example.com'), { sql: broken, kv }, 'owner@example.com', trust)).text();
    expect(html).toContain('dataset not found');
    expect(html).toContain('No feedback yet.');
  });
});

describe('old per-person usage keys', () => {
  it('are deleted, leaving the feed and feedback alone', async () => {
    const { kv, data } = fakeKv();
    for (let i = 0; i < 5; i++) data.set(`usage:2026-11-2${i}:a@example.com`, { value: '{}' });
    data.set('feed', { value: '{}' });
    data.set('feedback:1', { value: '{}' });
    expect(await purgeOldUsage(kv, 3)).toBe(3);
    expect(await purgeOldUsage(kv, 3)).toBe(2);
    expect(await purgeOldUsage(kv, 3)).toBe(0);
    expect([...data.keys()].sort()).toEqual(['feed', 'feedback:1']);
  });
});
