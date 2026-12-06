import { CATEGORY_LABELS } from '../../core/categories';
import { type Card, type CategoryId } from '../../core/types';

export const label = (c: CategoryId) => CATEGORY_LABELS[c];
/** "2026-12-14" → "Dec 14". */
export const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function Mini({ card }: { card: Card }) {
  return <span className="mini" style={{ background: card.color }} aria-hidden="true" />;
}

export function CardArt({ card }: { card: Card }) {
  return (
    <div className={`cc${card.light ? ' lt' : ''}`} style={{ background: `linear-gradient(135deg, ${card.color}, color-mix(in srgb, ${card.color} 70%, #000))` }}>
      <div className="chip" />
      <div>
        <div className="nm">{card.name}</div>
        <div className="is">{card.issuer}</div>
      </div>
    </div>
  );
}

/** Cards grouped by issuer, in catalog order. */
export function byIssuer(cards: Card[]): [string, Card[]][] {
  const groups = new Map<string, Card[]>();
  for (const c of cards) groups.set(c.issuer, [...(groups.get(c.issuer) ?? []), c]);
  return [...groups.entries()];
}

/** Marks a bonus rate that applies to online purchases only, so it isn't taken for an in-store rate. */
export const OnlineOnly = () => <span className="tag online-only">Online only</span>;
