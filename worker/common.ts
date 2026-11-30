/** What the Worker's usage code shares: the shapes of the Cloudflare bindings it uses, the UTC day, and the same-origin and rate-limit checks. */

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
export const clientIp = (request: Request) => request.headers.get('CF-Connecting-IP') ?? '';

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
export async function allowed(limiter: RateLimiter | undefined, scope: string, request: Request) {
  if (!limiter) return true;
  try {
    return (await limiter.limit({ key: `${scope}:${clientIp(request)}` })).success;
  } catch {
    return true;
  }
}
