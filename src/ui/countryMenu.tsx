import { REGION, REGIONS, REGION_IDS, isRegionId, switchRegion } from '../core/region';

/**
 * The country menu at the top of every page. Choosing one saves it in this browser and reloads, because the card catalog,
 * merchant directory, currency and date order all come from the country. Countries still being built show as "coming soon".
 */
export function CountryMenu() {
  return (
    <label className="hdr-country">
      <span className="sr-only">Country</span>
      <select value={REGION.id} aria-label="Country" onChange={(e) => isRegionId(e.target.value) && switchRegion(e.target.value)}>
        {REGION_IDS.map((id) => {
          const r = REGIONS[id];
          return (
            <option key={id} value={id} disabled={!r.ready && id !== REGION.id}>
              {r.flag} {r.name}{r.ready ? '' : ' (coming soon)'}
            </option>
          );
        })}
      </select>
    </label>
  );
}
