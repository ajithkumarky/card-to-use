import { regionKey } from '../core/region';
/**
 * Feature-usage counts for the app's owner (see worker/usage.ts). Only event names, and for a few events which
 * tab or page, are ever sent. Never merchants, amounts, file names or contents, or which cards someone holds.
 * Nothing is sent when the browser asks not to be tracked (Do Not Track or Global Privacy Control).
 *
 * Events are counted here and sent together, at most every few minutes and when the page is hidden or closed,
 * so a visit costs one or two storage writes on the free plan instead of one per click.
 */
export type EntrySource = 'direct' | 'guide' | 'search' | 'other';

export type UsageEvent =
  | { event: 'visit'; detail: 'new' | 'return' }
  | { event: 'device'; detail: 'phone' | 'desktop' }
  | { event: 'entry'; detail: EntrySource }
  | { event: 'open'; detail: 'home' | 'plan' | 'use' | 'cards' | 'privacy' }
  | { event: 'tab'; detail: 'plan' | 'suggest' | 'wallet' | 'verdict' | 'merchants' | 'columns' }
  | { event: 'mode'; detail: 'best' | 'cash' }
  | { event: 'lookup_kind'; detail: 'store' | 'category' | 'unknown' }
  | { event: 'cheat'; detail: 'tap' | 'image' | 'print' }
  | { event: 'sync'; detail: 'open' | 'copy' | 'import' }
  | { event: 'solver'; detail: 'held' | 'catalog' | 'fee0' | 'fee150' | 'share_png' }
  | { event: 'abroad'; detail: 'on' | 'off' }
  | { event: 'protection'; detail: 'prioritize' }
  | { event: 'sub'; detail: 'set' | 'pause' | 'clear' }
  | { event: 'household'; detail: 'enable' | 'disable' | 'filter' | 'swap_qr' }
  | { event: 'pwa'; detail: 'standalone' }
  | { event: 'upload' | 'sample' | 'lookup' | 'reminders' | 'credit_tick' | 'custom_card' | 'cards_saved' | 'forget' | 'feedback' };

const FLUSH_MS = 30_000;
const MAX_PER_BATCH = 200;

const SEARCH_HOSTS = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|kagi|perplexity|brave|baidu|yandex)\./i;
const GUIDE_PATH = /^(\/(in|uk))?\/(best|cards|compare|rotating-categories)(\/|$)/;

/** Coarse referrer bucket computed in the browser; URLs and search queries are never sent. */
export function classifyEntry(referrer: string, origin: string): EntrySource {
  if (!referrer) return 'direct';
  try {
    const u = new URL(referrer);
    if (origin && u.origin === origin) return GUIDE_PATH.test(u.pathname) ? 'guide' : 'direct';
    if (SEARCH_HOSTS.test(u.hostname)) return 'search';
    return 'other';
  } catch {
    return 'direct';
  }
}
let pending: Record<string, number> = {};
let total = 0;
let timer: number | undefined;
let listening = false;

/** Global Privacy Control, or Do Not Track in any of the forms browsers have used ("1", or "yes" in old IE and Edge). */
export function optedOut() {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  const w = window as Window & { doNotTrack?: string };
  const dnt = n.doNotTrack ?? w.doNotTrack ?? n.msDoNotTrack;
  return n.globalPrivacyControl === true || dnt === '1' || dnt === 'yes';
}

function flush() {
  window.clearTimeout(timer);
  timer = undefined;
  if (!total) return;
  // The signal can be switched on after events were queued: drop them rather than send.
  if (optedOut()) {
    pending = {};
    total = 0;
    return;
  }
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
    const returning = !!last || !!window.localStorage.getItem(regionKey('card-to-use:v1'));
    window.localStorage.setItem(VISIT_KEY, today);
    track({ event: 'visit', detail: returning ? 'return' : 'new' });
    const isPhone = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches;
    track({ event: 'device', detail: isPhone ? 'phone' : 'desktop' });
    track({ event: 'entry', detail: classifyEntry(document.referrer, window.location.origin) });
    if (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) {
      track({ event: 'pwa', detail: 'standalone' });
    }
  } catch {
    // Storage blocked: no visit count, and the app works as usual.
  }
}
