import type { Card } from '../core/types';
import { Mini } from './views';
import { money } from './format';

interface RailProps {
  held: Card[];
  /** Ids switched off for now: they drop out of the lookup and the cheat sheet until the page is reloaded. Nothing is saved or removed. */
  paused: string[];
  onToggle: (id: string) => void;
}

/** Wide screens: the cards you hold and the value setting stay docked beside the lookup, so you can switch a card off and watch the answer change. */
export function WalletRail({ held, paused, onToggle }: RailProps) {
  return (
    <aside className="rail-wallet" aria-label="Your wallet">
      <h2>
        <span>Your wallet ({held.length - paused.length}/{held.length})</span>
        <a href="#cards">Manage</a>
      </h2>
      <ul>
        {held.map((c) => {
          const off = paused.includes(c.id);
          return (
            <li key={c.id}>
              <button type="button" className={off ? 'off' : ''} aria-pressed={!off} onClick={() => onToggle(c.id)}>
                <Mini card={c} />
                <span className="nm">
                  {c.name}
                  <small>{c.network ? c.network[0].toUpperCase() + c.network.slice(1) : c.issuer} · {c.annualFee ? `${money(c.annualFee)} a year` : 'no annual fee'}</small>
                </span>
                <span className={off ? '' : 'on'} aria-hidden="true">{off ? '+' : '✓'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
