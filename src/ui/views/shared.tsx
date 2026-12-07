import { CATEGORY_LABELS } from '../../core/categories';
import { type Card, type CategoryId } from '../../core/types';
import { lookOf, networkMark } from './cardLook';

export const label = (c: CategoryId) => CATEGORY_LABELS[c];
/** "2026-12-14" → "Dec 14". */
export const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** A card as a small swatch: gradient, monogram bottom-left, network mark top-right. `lg` is the 72×48 size on winner cards. */
export function Mini({ card, lg }: { card: Card; lg?: boolean }) {
  const look = lookOf(card);
  return (
    <span className={`mini${lg ? ' lg' : ''}${look.motif ? ` m-${look.motif}` : ''}`} style={{ background: look.bg, color: look.ink }} aria-hidden="true">
      <i className="nw">{networkMark(card, !!lg)}</i>
      <b className="mg">{look.mono}</b>
    </span>
  );
}

export function CardArt({ card }: { card: Card }) {
  const look = lookOf(card);
  return (
    <div className={`cc${card.light ? ' lt' : ''}${look.motif ? ` m-${look.motif}` : ''}`} style={{ background: look.bg, color: look.ink }}>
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
