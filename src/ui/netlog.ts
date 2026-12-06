import { useEffect, useState } from 'react';
import { leakNeedles } from '../core/labs';

/**
 * A log of what this page sends over the network, for the Privacy check in TapRight Labs. It wraps fetch (the only way the app
 * talks to the network; tests/privacy.test.ts fails if anything else is added) from the moment it starts, keeping each request's
 * address and body, and reads the browser's own resource timings for everything loaded since the page opened. It only observes: nothing it records leaves the page.
 */
export interface NetEntry {
  at: number;
  method: string;
  /** Path and query for this site, or the full address for another site. */
  target: string;
  external: boolean;
  /** Bytes in the request body, when the page itself made the request and it carried one. */
  bytes: number;
  /** The start of a text body, so people can read what was sent. */
  preview: string;
  /** The page's own script made this request, so its body is known. */
  watched: boolean;
  /** Lowercased body text, kept for the check that no statement text was sent. Not shown. */
  body: string;
}

const entries: NetEntry[] = [];
const listeners = new Set<() => void>();
let started = false;
const MAX = 300;

const notify = () => listeners.forEach((l) => l());

function describe(url: string): { target: string; external: boolean } {
  try {
    const u = new URL(url, window.location.href);
    const external = u.origin !== window.location.origin;
    return { target: external ? `${u.origin}${u.pathname}` : `${u.pathname}${u.search}`, external };
  } catch {
    return { target: url.slice(0, 80), external: false };
  }
}

function bodyText(body: unknown): { text: string; bytes: number } {
  if (body == null) return { text: '', bytes: 0 };
  if (typeof body === 'string') return { text: body, bytes: new Blob([body]).size };
  if (body instanceof URLSearchParams) return { text: body.toString(), bytes: new Blob([body.toString()]).size };
  if (body instanceof Blob) return { text: '', bytes: body.size };
  if (body instanceof ArrayBuffer) return { text: '', bytes: body.byteLength };
  if (body instanceof FormData) return { text: '', bytes: 0 };
  return { text: '', bytes: 0 };
}

function record(method: string, url: string, body: unknown) {
  const { target, external } = describe(url);
  const { text, bytes } = bodyText(body);
  entries.push({ at: Date.now(), method: method.toUpperCase(), target, external, bytes, preview: text.slice(0, 300), watched: true, body: text.toLowerCase() });
  if (entries.length > MAX) entries.shift();
  notify();
}

/** Starts watching. Safe to call more than once. */
export function startNetLog(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  const f = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET');
      record(method, url, init?.body);
    } catch {
      // Watching never gets in the way of a request.
    }
    return f(input, init);
  };
}

export const watching = () => started;

export function useNetLog(): NetEntry[] {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return entries;
}

/** Everything the page has loaded since it opened, from the browser's resource timings: scripts, fonts and data files, with where each came from. */
export function loadedResources(): { target: string; external: boolean; type: string }[] {
  try {
    return performance.getEntriesByType('resource').map((r) => {
      const e = r as PerformanceResourceTiming;
      return { ...describe(e.name), type: e.initiatorType || 'other' };
    });
  } catch {
    return [];
  }
}

/** How many watched requests carried any of these strings (merchant names from the statement). Zero is the point. */
export function requestsContaining(descriptions: string[]): number {
  const needles = leakNeedles(descriptions);
  if (!needles.length) return 0;
  return entries.filter((e) => e.body && needles.some((n) => e.body.includes(n))).length;
}
