import { useEffect, useRef, useState } from 'react';
import { REGION, REGIONS, REGION_IDS, isRegionId, switchRegion, type RegionId } from '../core/region';
import type { PointMode } from '../core/types';
import { POINT_HELP } from './format';
import { applyTheme } from './themeToggle';
import { rememberTheme, type ThemeChoice } from './memory';

const SHORT_CODE: Record<RegionId, string> = { us: 'US', uk: 'UK', in: 'IN' };

function systemDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Single compact header popover holding Country, Points/Cash valuation, and Light/Dark appearance.
 * Replaces 4 separate header controls so the top bar stays calm on both desktop and phones.
 */
export function SettingsMenu({
  mode,
  onMode,
  theme,
  onTheme,
}: {
  mode: PointMode;
  onMode: (m: PointMode) => void;
  theme: ThemeChoice | null;
  onTheme: (next: ThemeChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [sysDark, setSysDark] = useState(systemDark);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSysDark(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const dark = theme ? theme === 'dark' : sysDark;
  const isPoints = mode === 'best' || mode === 'both';
  const pickTheme = (next: ThemeChoice) => {
    rememberTheme(next);
    applyTheme(next);
    onTheme(next);
  };

  return (
    <div className="hdr-settings" ref={wrapRef}>
      <button
        type="button"
        className={`hdr-settings-btn${open ? ' open' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Settings (${SHORT_CODE[REGION.id]}, ${isPoints ? 'Points' : 'Cash'})`}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{SHORT_CODE[REGION.id]} · {isPoints ? 'Points' : 'Cash'}</span>
        <svg className="hdr-settings-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
      {open && (
        <div className="hdr-settings-pop" role="dialog" aria-label="Settings">
          <div className="hdr-set-row">
            <span className="hdr-set-lbl">Value points as</span>
            <div className="seg seg-sm" role="group" aria-label="Value points as">
              <button type="button" aria-pressed={isPoints} onClick={() => onMode('best')}>Points</button>
              <button type="button" aria-pressed={!isPoints} onClick={() => onMode('cash')}>Cash</button>
            </div>
            <p className="hdr-set-help">{POINT_HELP}</p>
          </div>
          <div className="hdr-set-row hdr-set-inline">
            <label htmlFor="hdr-country-select" className="hdr-set-lbl">Country</label>
            <select
              id="hdr-country-select"
              className="hdr-set-select"
              value={REGION.id}
              aria-label="Country"
              onChange={(e) => isRegionId(e.target.value) && switchRegion(e.target.value)}
            >
              {REGION_IDS.map((id) => {
                const r = REGIONS[id];
                return (
                  <option key={id} value={id} disabled={!r.ready && id !== REGION.id}>
                    {r.name} ({r.symbol}){r.ready ? '' : ' — coming soon'}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="hdr-set-row hdr-set-inline">
            <span className="hdr-set-lbl">Appearance</span>
            <div className="seg seg-sm" role="group" aria-label="Appearance">
              <button type="button" aria-pressed={!dark} onClick={() => pickTheme('light')}>Light</button>
              <button type="button" aria-pressed={dark} onClick={() => pickTheme('dark')}>Dark</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
