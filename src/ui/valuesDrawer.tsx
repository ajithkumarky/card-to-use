import { useState } from 'react';
import { programs } from '../core/catalog';
import type { Card } from '../core/types';
import { defaultCents } from './valueOverrides';

/** My cards, collapsed by default: cents per point for each points currency you hold, for Points mode. */
export function ValuesDrawer({ held, values, onChange }: { held: Card[]; values: Record<string, number>; onChange: (id: string, cents: number | null) => void }) {
  const ids = [...new Set(held.map((c) => c.program))].filter((id) => id !== 'cash');
  const [draft, setDraft] = useState<Record<string, string>>({});
  if (!ids.length) return null;
  return (
    <details className="values-drawer">
      <summary>Advanced: point values</summary>
      <p className="note">
        Points mode counts each currency at these cents per point. The defaults are typical transfer-partner values, rounded down from published estimates
        (NerdWallet, November 2026). Change one to match how you actually redeem. Saved only in this browser. The guide pages use the defaults.
      </p>
      <ul className="values-list">
        {ids.map((id) => {
          const p = programs[id];
          const overridden = id in values;
          return (
            <li key={id}>
              <label htmlFor={`cpp-${id}`}>{p.name}</label>
              <span className="cpp-field">
                <input
                  id={`cpp-${id}`}
                  type="number"
                  inputMode="decimal"
                  step="0.05"
                  min="0.1"
                  max="10"
                  value={draft[id] ?? String(p.bestCents)}
                  onChange={(e) => {
                    const t = e.target.value;
                    setDraft({ ...draft, [id]: t });
                    const n = Number(t);
                    if (t !== '' && Number.isFinite(n) && n >= 0.1 && n <= 10) onChange(id, n === defaultCents(id) ? null : n);
                  }}
                  onBlur={() => setDraft((d) => { const { [id]: _drop, ...rest } = d; return rest; })}
                />
                <span>¢</span>
              </span>
              <small>{overridden ? `Default ${defaultCents(id)}¢` : 'Default'}</small>
              {overridden && (
                <button type="button" className="linkish" onClick={() => { setDraft((d) => { const { [id]: _drop, ...rest } = d; return rest; }); onChange(id, null); }}>
                  Reset
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
