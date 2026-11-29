/**
 * Feature-usage counts for the app's owner (see worker/usage.ts). Only event names, and for a few events which
 * tab or page, are ever sent. Never merchants, amounts, file names or contents, or which cards someone holds.
 * Nothing is sent when the browser asks not to be tracked (Do Not Track or Global Privacy Control).
 *
 * Events are counted here and sent together, at most every few minutes and when the page is hidden or closed,
 * so a visit costs one or two storage writes on the free plan instead of one per click.
 */
export type UsageEvent =
  | { event: 'visit'; detail: 'new' | 'return' }
  | { event: 'open'; detail: 'plan' | 'use' | 'cards' }
  | { event: 'tab'; detail: 'plan' | 'suggest' | 'wallet' | 'merchants' | 'columns' }
  | { event: 'upload' | 'sample' | 'lookup' | 'cards_saved' | 'forget' | 'feedback' };

const FLUSH_MS = 5 * 60_000;
const MAX_PER_BATCH = 200;
let pending: Record<string, number> = {};
let total = 0;
let timer: number | undefined;
let listening = false;

function optedOut() {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.globalPrivacyControl === true || n.doNotTrack === '1';
}

function flush() {
  window.clearTimeout(timer);
  timer = undefined;
  if (!total) return;
  const body = JSON.stringify({ counts: pending });
  pending = {};
  total = 0;
  try {
    void fetch('/api/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'same-origin' }).catch(() => {});
  } catch {
    // Analytics never gets in the way of the app.
  }
}

export function track(e: UsageEvent) {
  try {
    if (import.meta.env.DEV || optedOut() || total >= MAX_PER_BATCH) return;
    const key = `${e.event}:${'detail' in e ? e.detail : ''}`;
    pending[key] = (pending[key] ?? 0) + 1;
    total++;
    if (!listening) {
      listening = true;
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
      window.addEventListener('pagehide', flush);
    }
    timer ??= window.setTimeout(flush, FLUSH_MS);
  } catch {
    // Analytics never gets in the way of the app.
  }
}

/** Holds only the local date this browser was last counted as a visit, e.g. "2026-11-29". No ID, never sent. */
export const VISIT_KEY = 'card-to-use:counted';

/**
 * Counts one visit per browser per day: "new" if this browser has never been counted and has no saved cards,
 * otherwise "return". The date marker is the only thing stored for this, and Forget me removes it.
 */
export function countVisit() {
  try {
    if (import.meta.env.DEV || optedOut()) return;
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const last = window.localStorage.getItem(VISIT_KEY);
    if (last === today) return;
    const returning = !!last || !!window.localStorage.getItem('card-to-use:v1');
    window.localStorage.setItem(VISIT_KEY, today);
    track({ event: 'visit', detail: returning ? 'return' : 'new' });
  } catch {
    // Storage blocked: no visit count, and the app works as usual.
  }
}
