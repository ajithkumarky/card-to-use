import { useState } from 'react';
import { programs } from '../core/catalog';
import type { Card } from '../core/types';
import { baseCents, valueHint } from './valueOverrides';
import { REGION } from '../core/region';
import { pointValue } from './format';

/** My cards, collapsed by default: cents per point for each points currency you hold, for Points mode. */
export function ValuesDrawer({ held, values, onChange }: { held: Card[]; values: Record<string, number>; onChange: (id: string, cents: number | null) => void }) {
  const ids = [...new Set(held.map((c) => c.program))].filter((id) => id !== 'cash');
  const heldIds = held.map((c) => c.id);
  const nameOf = (cardId: string) => held.find((c) => c.id === cardId)?.name ?? cardId;
  const [draft, setDraft] = useState<Record<string, string>>({});
  if (!ids.length) return null;
  return (
    <details className="values-drawer">
      <summary>Advanced: point values</summary>
      {REGION.id === 'us' ? (
        <p className="note">
          Points mode counts each currency at these cents per point. The defaults are typical transfer-partner values, rounded down from published estimates
          (the lower of NerdWallet, November 2026, and The Points Guy, December 2026). A currency only gets that value if a card in your wallet can transfer or boost it; otherwise it counts at cash-out value. Change one to match how you actually redeem. Saved only in this browser. The guide pages use the defaults.
        </p>
      ) : (
        <p className="note">
          Points mode counts each currency at these {REGION.id === 'uk' ? 'pence' : 'rupees'} per point. {REGION.id === 'uk' ? 'Nectar and Clubcard come from Which? and MoneySavingExpert; Avios and Virgin Points are rough estimates for a typical flight redemption.' : 'The defaults are typical best-use values.'} Change one to match how you actually redeem. Saved only in this browser. The guide pages use the defaults.
        </p>
      )}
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
                    if (t !== '' && Number.isFinite(n) && n >= 0.1 && n <= 10) onChange(id, n === baseCents(id, heldIds) ? null : n);
                  }}
                  onBlur={() => setDraft((d) => { const { [id]: _drop, ...rest } = d; return rest; })}
                />
                <span>{REGION.id === 'in' ? '₹' : REGION.valueSymbol}</span>
              </span>
              {p.note && <small className="cpp-hint">{p.note}</small>}
              {!overridden && valueHint(id, heldIds, nameOf) && <small className="cpp-hint">{valueHint(id, heldIds, nameOf)}</small>}
              <small>{overridden ? `Default ${pointValue(baseCents(id, heldIds))}` : 'Default'}</small>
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
