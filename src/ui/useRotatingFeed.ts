import { useEffect, useState } from 'react';
import { isFeed, type RotatingFeed } from '../core/rotating';
import bundledRotating from '../data/rotating.json';

/**
 * This quarter's rotating categories, crawled from the issuers' sites by the Worker's daily job.
 * Nothing is sent; if the request fails (or in `npm run dev`) the copy bundled with the app is used.
 */
export function useRotatingFeed(): RotatingFeed {
  const [feed, setFeed] = useState<RotatingFeed>(bundledRotating as RotatingFeed);
  useEffect(() => {
    let live = true;
    fetch('/api/rotating', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((f: unknown) => { if (live && isFeed(f)) setFeed(f); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return feed;
}
