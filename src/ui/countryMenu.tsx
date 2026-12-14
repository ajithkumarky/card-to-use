import { REGION, REGIONS, REGION_IDS, isRegionId, switchRegion, type RegionId } from '../core/region';

const SHORT_CODE: Record<RegionId, string> = { us: 'US', uk: 'UK', in: 'IN' };
const DESKTOP_LABEL: Record<RegionId, string> = { us: 'US', uk: 'UK', in: 'India' };

/**
 * The country menu at the top of every page. Choosing one saves it in this browser and reloads, because the card catalog,
 * merchant directory, currency and date order all come from the country.
 * Renders a single-line pill overlaid with an accessible native `<select>` so it never wraps or shows double carets on any OS.
 */
export function CountryMenu() {
  return (
    <span className="hdr-country">
      <span className="hdr-country-label" aria-hidden="true">
        <span className="hdr-country-short">{SHORT_CODE[REGION.id]}</span>
        <span className="hdr-country-long">{DESKTOP_LABEL[REGION.id]}</span>
        <svg className="hdr-country-chev" viewBox="0 0 10 6" width="10" height="6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1 1l4 4 4-4" />
        </svg>
      </span>
      <select value={REGION.id} aria-label="Country" onChange={(e) => isRegionId(e.target.value) && switchRegion(e.target.value)}>
        {REGION_IDS.map((id) => {
          const r = REGIONS[id];
          return (
            <option key={id} value={id} disabled={!r.ready && id !== REGION.id}>
              {r.name} ({r.symbol}){r.ready ? '' : ' — coming soon'}
            </option>
          );
        })}
      </select>
    </span>
  );
}
