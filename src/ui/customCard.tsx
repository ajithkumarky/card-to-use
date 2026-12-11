import { useState, type FormEvent } from 'react';
import { programs } from '../core/catalog';
import { CATEGORY_IDS, type Card, type CategoryId, type Network, type ProgramId } from '../core/types';
import { label } from './views/shared';
import { REGION } from '../core/region';

const NETWORKS: [Network | '', string][] = [['', 'Not sure'], ['visa', 'Visa'], ['mastercard', 'Mastercard'], ['amex', 'American Express'], ['discover', 'Discover'], ['rupay', 'RuPay'], ['diners', 'Diners Club']];
const BONUS_CATEGORIES = CATEGORY_IDS.filter((k) => k !== 'other');

/** The form for a card that isn't in the list: name, fee, rewards type, network, base rate and any number of bonus categories. */
export function CustomCardForm({ onSave, onCancel, count, initialName = '' }: { onSave: (c: Card) => void; onCancel: () => void; count: number; initialName?: string }) {
  const [name, setName] = useState(initialName);
  const [fee, setFee] = useState('0');
  const [program, setProgram] = useState<ProgramId>('cash');
  const [network, setNetwork] = useState<Network | ''>('');
  const [base, setBase] = useState('1');
  const [noFtf, setNoFtf] = useState(false);
  // Bonus categories are added one at a time; most cards have only one to three.
  const [bonus, setBonus] = useState<{ cat: CategoryId | ''; rate: string }[]>([]);
  const used = new Set(bonus.map((b) => b.cat));
  const free = BONUS_CATEGORIES.filter((k) => !used.has(k));
  const edit = (i: number, patch: Partial<{ cat: CategoryId | ''; rate: string }>) => setBonus((all) => all.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  function submit(e: FormEvent) {
    e.preventDefault();
    const r: Card['rates'] = {};
    for (const b of bonus) if (b.cat && b.rate !== '' && Number.isFinite(+b.rate)) r[b.cat] = { rate: +b.rate };
    onSave({
      id: `custom-${count + 1}`,
      name: name.trim() || 'My card',
      issuer: 'Custom card',
      annualFee: Math.max(0, +fee || 0),
      apr: 'Not entered',
      program,
      base: Math.max(0, +base || 0),
      rates: r,
      ...(network ? { network } : {}),
      ftf: noFtf ? 0 : 3,
      color: ['#0b7a75', '#5b6b7f', '#d64f6b', '#3d8b37'][count % 4],
      aliases: [name.trim().toLowerCase()].filter(Boolean),
      custom: true,
    });
  }
  return (
    <form className="form" onSubmit={submit}>
      <h3>Add a card that isn’t listed</h3>
      <div className="g">
        <label>Card name<input type="text" id="c-name" required value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Annual fee ({REGION.symbol})<input type="number" id="c-fee" min="0" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
        <label>
          Rewards type
          <select id="c-prog" value={program} onChange={(e) => setProgram(e.target.value as ProgramId)}>
            {Object.values(programs).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label>
          Network
          <select id="c-network" value={network} onChange={(e) => setNetwork(e.target.value as Network | '')}>
            {NETWORKS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </label>
        <label>Everything else (x or %)<input type="number" id="c-base" step="0.1" min="0" value={base} onChange={(e) => setBase(e.target.value)} /></label>
      </div>
      <label className="ck" style={{ marginBottom: 8 }}>
        <input type="checkbox" checked={noFtf} onChange={(e) => setNoFtf(e.target.checked)} />
        No foreign transaction fee (0% abroad)
      </label>
      <p className="note">
        The network decides where the card works{REGION.id === 'us' ? ': Costco warehouses, for example, take only Visa' : ''}. Then add each bonus category as points per {REGION.rateUnit === 100 ? '₹100' : REGION.id === 'uk' ? 'pound' : 'dollar'} or percent cash back. Everything else earns the rate above.
      </p>
      {bonus.map((b, i) => (
        <div className="bonus-row" key={i}>
          <label>
            Category
            <select value={b.cat} onChange={(e) => edit(i, { cat: e.target.value as CategoryId })}>
              {b.cat === '' && <option value="">Choose…</option>}
              {BONUS_CATEGORIES.filter((k) => k === b.cat || !used.has(k)).map((k) => <option key={k} value={k}>{label(k)}</option>)}
            </select>
          </label>
          <label>
            Rate (x or %)
            <input type="number" step="0.1" min="0" id={`c-bonus-${i}`} value={b.rate} onChange={(e) => edit(i, { rate: e.target.value })} />
          </label>
          <button type="button" className="linkish" aria-label={`Remove bonus category ${i + 1}`} onClick={() => setBonus((all) => all.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      {free.length > 0 && (
        <p>
          <button type="button" className="btn ghost" id="c-add-bonus" onClick={() => setBonus((all) => [...all, { cat: free[0], rate: '' }])}>+ Add bonus category</button>
        </p>
      )}
      <div className="row-btns">
        <button className="btn" type="submit">Save card</button>
        <button className="btn ghost" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
