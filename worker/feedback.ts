import { allowed, dayOf, sameOrigin, type KVStore, type RateLimiter } from './common';
import { EVENTS } from './events';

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

