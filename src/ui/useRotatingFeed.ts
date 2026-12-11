import { useEffect, useState } from 'react';
import { isFeed, type RotatingFeed } from '../core/rotating';
import bundledRotating from '../data/rotating.json';
import { REGION } from '../core/region';

const NO_FEED: RotatingFeed = { checkedAt: '', changedAt: '', offers: {} };

/**
 * This quarter's rotating categories, crawled from the issuers' sites by the Worker's daily job.
 * Nothing is sent; if the request fails (or in `npm run dev`) the copy bundled with the app is used.
 */
export function useRotatingFeed(): RotatingFeed {
  const [feed, setFeed] = useState<RotatingFeed>(REGION.id === 'us' ? (bundledRotating as RotatingFeed) : NO_FEED);
  useEffect(() => {
    // Rotating 5% categories are a US card feature; the crawler has nothing for other countries.
    if (REGION.id !== 'us') return;
    let live = true;
    fetch('/api/rotating', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((f: unknown) => { if (live && isFeed(f)) setFeed(f); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return feed;
}
