import type { KVStore } from './common';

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
