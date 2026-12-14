import { useRef, useState } from 'react';
import { isStoreTile, nearbyStores, tileIdsFor, tileUrl, type NearbyStore, type StoreTile } from '../core/stores';
import { REGION } from '../core/region';

type State =
  | { s: 'idle' }
  | { s: 'locating' }
  | { s: 'results'; stores: NearbyStore[] }
  | { s: 'none' }
  | { s: 'nodata' }
  | { s: 'denied' }
  | { s: 'failed' };

/** One map square's file, or null when there isn't one for that square (the host answers a missing file with the app's own page). */
async function loadTile(id: string): Promise<StoreTile | null> {
  try {
    const res = await fetch(tileUrl(id));
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    const data: unknown = await res.json();
    return isStoreTile(data) ? data : null;
  } catch {
    return null;
  }
}

const feet = (m: number) => (m < 30 ? 'right here' : `~${Math.round((m * 3.281) / 10) * 10} ft`);

/**
 * "Where am I?": reads the device's position once, when tapped, and nothing runs in the background. The position
 * stays in this function: only the coarse one-degree map square is requested from the site (as a static file), the
 * nearest stores are found here in the browser, and neither the position nor the stores that matched are ever
 * sent, stored or counted anywhere.
 */
export function NearbyStores(props: { onPick: (store: string) => void }) {
  return REGION.nearby ? <NearbyStoresInner {...props} /> : null;
}

function NearbyStoresInner({ onPick }: { onPick: (store: string) => void }) {
  const [state, setState] = useState<State>({ s: 'idle' });
  const busy = useRef(false);

  function find() {
    if (busy.current) return;
    if (!('geolocation' in navigator)) return setState({ s: 'failed' });
    busy.current = true;
    setState({ s: 'locating' });
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const loaded = await Promise.all(tileIdsFor(coords.latitude, coords.longitude).map(loadTile));
          const tiles = loaded.filter((t): t is StoreTile => !!t);
          if (!tiles.length) return setState({ s: 'nodata' });
          const stores = nearbyStores(tiles, coords.latitude, coords.longitude, coords.accuracy);
          setState(stores.length ? { s: 'results', stores } : { s: 'none' });
        } finally {
          busy.current = false;
        }
      },
      (err) => {
        busy.current = false;
        setState({ s: err.code === err.PERMISSION_DENIED ? 'denied' : 'failed' });
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  return (
    <div className="nearby">
      <button type="button" className="pill nearby-btn" onClick={find} disabled={state.s === 'locating'}>
        {state.s === 'locating' ? 'Finding stores…' : '📍 Where am I?'}
      </button>
      {state.s === 'idle' && <small className="nearby-note">Checks your position once, on this device. It’s never sent anywhere.</small>}
      {state.s === 'results' && (
        <div role="group" aria-label="Stores near you" className="nearby-list">
          <small className="nearby-note">Tap where you are, nearest first:</small>
          {state.stores.map((st) => (
            <button key={`${st.name}${st.meters}`} type="button" className="pill" onClick={() => { onPick(st.name); setState({ s: 'idle' }); }}>
              {st.name} <span className="meta">{feet(st.meters)}</span>
            </button>
          ))}
        </div>
      )}
      {state.s === 'none' && <small className="nearby-note" role="status">No known store close by. Type the store above instead.</small>}
      {state.s === 'nodata' && <small className="nearby-note" role="status">No store data for this area yet. Type the store above instead.</small>}
      {state.s === 'denied' && <small className="nearby-note" role="status">Location is off for this site. Type the store above instead, or allow location in your browser settings.</small>}
      {state.s === 'failed' && <small className="nearby-note" role="status">Couldn’t get your position. Type the store above instead.</small>}
      <small className="nearby-note credit">Store data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a></small>
    </div>
  );
}
