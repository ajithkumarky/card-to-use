import { useRef, useState } from 'react';
import { nearbyStores, type LoadedPack, type NearbyStore } from '../core/stores';
import { REGION } from '../core/region';
import type { CategoryId } from '../core/types';
import { areasFor, cachedPack, downloadPack, loadManifest, removePack, savedArea, type AreaInfo, type Manifest } from './storePacks';

type State =
  | { s: 'idle' }
  | { s: 'setup'; manifest: Manifest | null; loading: boolean }
  | { s: 'downloading'; name: string }
  | { s: 'locating' }
  | { s: 'results'; stores: NearbyStore[] }
  | { s: 'none' }
  | { s: 'nodata' }
  | { s: 'denied' }
  | { s: 'failed' };

const feet = (m: number) => (m < 30 ? 'right here' : `~${Math.round((m * 3.281) / 10) * 10} ft`);
const mb = (bytes: number) => (bytes < 1e6 ? 'under 1 MB' : `about ${Math.max(1, Math.round(bytes / 1e6))} MB`);
/** A saved area only counts in the country it belongs to. */
const inCountry = (id: string) => (REGION.id === 'us' ? id.startsWith('us-') : id === REGION.id);

/**
 * "Where am I?": reads the device's position once, when tapped, and nothing runs in the background. The person picks an
 * area once (a state, or the whole country); the app downloads that area's store pack and keeps it on the device, and the
 * nearest stores are found here in the browser. The site only learns which area was picked, never where the person is,
 * and neither the position nor the stores that matched are ever sent, stored or counted anywhere.
 */
export function NearbyStores(props: { onPick: (store: string, category?: CategoryId) => void }) {
  return REGION.nearby ? <NearbyStoresInner {...props} /> : null;
}

function NearbyStoresInner({ onPick }: { onPick: (store: string, category?: CategoryId) => void }) {
  const [state, setState] = useState<State>({ s: 'idle' });
  const [area, setArea] = useState(() => {
    const a = savedArea();
    return a && inCountry(a.id) ? a : null;
  });
  const [areaName, setAreaName] = useState<string | null>(null);
  const [choice, setChoice] = useState('');
  const busy = useRef(false);

  function locate(pack: LoadedPack) {
    if (!('geolocation' in navigator)) {
      busy.current = false;
      return setState({ s: 'failed' });
    }
    setState({ s: 'locating' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        busy.current = false;
        const stores = nearbyStores([pack], coords.latitude, coords.longitude, coords.accuracy);
        setState(stores.length ? { s: 'results', stores } : { s: 'none' });
      },
      (err) => {
        busy.current = false;
        setState({ s: err.code === err.PERMISSION_DENIED ? 'denied' : 'failed' });
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  async function openSetup() {
    setState({ s: 'setup', manifest: null, loading: true });
    const manifest = await loadManifest();
    const areas = manifest ? areasFor(manifest) : [];
    if (!areas.length) return setState({ s: 'nodata' });
    setChoice((c) => (areas.some((a) => a.id === c) ? c : areas.length === 1 ? areas[0].id : area && areas.some((a) => a.id === area.id) ? area.id : ''));
    setState({ s: 'setup', manifest, loading: false });
  }

  async function download(info: AreaInfo, manifest: Manifest, thenLocate: boolean) {
    if (busy.current) return;
    busy.current = true;
    setState({ s: 'downloading', name: info.name });
    const pack = await downloadPack(info.id, manifest.release);
    if (!pack) {
      busy.current = false;
      return setState({ s: 'nodata' });
    }
    setArea({ id: info.id, release: manifest.release });
    setAreaName(info.name);
    if (thenLocate) locate(pack);
    else {
      busy.current = false;
      setState({ s: 'idle' });
    }
  }

  async function find() {
    if (busy.current) return;
    if (!area) return void openSetup();
    busy.current = true;
    setState({ s: 'locating' });
    const pack = await cachedPack(area);
    if (!pack) {
      // The saved choice is there but its file is not (storage cleared): ask again, pre-selecting the same area.
      busy.current = false;
      return void openSetup();
    }
    locate(pack);
  }

  async function forgetArea() {
    await removePack();
    setArea(null);
    setAreaName(null);
    setState({ s: 'idle' });
  }

  const label = areaName ?? (area ? area.id.toUpperCase().replace('US-', '') : null);

  return (
    <div className="nearby">
      <button type="button" className="pill nearby-btn" onClick={find} disabled={state.s === 'locating' || state.s === 'downloading'}>
        {state.s === 'locating' ? 'Finding stores…' : state.s === 'downloading' ? `Downloading ${state.name}…` : '📍 Where am I?'}
      </button>
      {state.s === 'idle' && !area && <small className="nearby-note">Checks your position once, on this device. It’s never sent anywhere.</small>}
      {state.s === 'idle' && area && (
        <small className="nearby-note">
          Store data on this device{label ? ` for ${label}` : ''}. <button type="button" className="linkish" onClick={() => void openSetup()}>Change area</button>
        </small>
      )}
      {state.s === 'setup' && (
        <div className="nearby-setup" role="group" aria-label="Choose your area">
          {state.loading || !state.manifest ? (
            <small className="nearby-note" role="status">Loading areas…</small>
          ) : (
            <SetupForm manifest={state.manifest} choice={choice} setChoice={setChoice} canRemove={!!area} onForget={() => void forgetArea()} onDownload={(info) => void download(info, state.manifest!, true)} onCancel={() => setState({ s: 'idle' })} />
          )}
        </div>
      )}
      {state.s === 'results' && (
        <div role="group" aria-label="Stores near you" className="nearby-list">
          <small className="nearby-note">Tap where you are, nearest first:</small>
          {state.stores.map((st) => (
            <button key={`${st.name}${st.meters}`} type="button" className="pill" onClick={() => { onPick(st.name, st.category); setState({ s: 'idle' }); }}>
              {st.name} <span className="meta">{feet(st.meters)}</span>
            </button>
          ))}
        </div>
      )}
      {state.s === 'none' && <small className="nearby-note" role="status">No known store close by. Type the store above instead.</small>}
      {state.s === 'nodata' && <small className="nearby-note" role="status">Couldn’t get the store data for this area. Type the store above instead.</small>}
      {state.s === 'denied' && <small className="nearby-note" role="status">Location is off for this site. Type the store above instead, or allow location in your browser settings.</small>}
      {state.s === 'failed' && <small className="nearby-note" role="status">Couldn’t get your position. Type the store above instead.</small>}
      <small className="nearby-note credit">Places data © <a href="https://overturemaps.org/" target="_blank" rel="noopener noreferrer">Overture Maps Foundation</a></small>
    </div>
  );
}

function SetupForm(props: { manifest: Manifest; choice: string; setChoice: (id: string) => void; canRemove: boolean; onForget: () => void; onDownload: (a: AreaInfo) => void; onCancel: () => void }) {
  const areas = areasFor(props.manifest);
  const picked = areas.find((a) => a.id === props.choice);
  return (
    <>
      <small className="nearby-note">
        To find where you are without sending your position anywhere, this downloads every store in your area once (it stays on this device). The site only learns which area you picked.
      </small>
      {areas.length > 1 && (
        <select className="nearby-area" aria-label="Your area" value={props.choice} onChange={(e) => props.setChoice(e.target.value)}>
          <option value="">Choose your state…</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      )}
      <button type="button" className="pill nearby-btn" disabled={!picked} onClick={() => picked && props.onDownload(picked)}>
        {picked ? `Download ${picked.name} (${mb(picked.bytes)})` : 'Download'}
      </button>
      <button type="button" className="linkish" onClick={props.onCancel}>Cancel</button>
      {props.canRemove && <button type="button" className="linkish" onClick={props.onForget}>Remove downloaded data</button>}
    </>
  );
}
