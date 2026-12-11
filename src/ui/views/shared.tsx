import { CATEGORY_LABELS } from '../../core/categories';
import { type Card, type CategoryId } from '../../core/types';
import { lookOf, networkMark } from './cardLook';
import { REGION } from '../../core/region';

export const label = (c: CategoryId) => CATEGORY_LABELS[c];
/** "2026-12-14" → "Dec 14". */
export const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(REGION.locale, { month: 'short', day: 'numeric' });

function NetworkBadge({ card, lg }: { card: Card; lg?: boolean }) {
  if (card.network === 'mastercard') {
    return (
      <svg className="nw-mc" width={lg ? 18 : 13} height={lg ? 11 : 8} viewBox="0 0 18 11" aria-hidden="true">
        <circle cx="6.5" cy="5.5" r="5" fill="#EB001B" fillOpacity="0.92" />
        <circle cx="11.5" cy="5.5" r="5" fill="#F79E1B" fillOpacity="0.92" />
      </svg>
    );
  }
  const text = networkMark(card, !!lg);
  if (!text) return null;
  return <i className={`nw${card.network === 'visa' ? ' nw-v' : ''}`}>{text}</i>;
}

/** A tactile miniature credit card: metallic EMV chip, contactless waves, signature finish, card label, and network mark. */
export function Mini({ card, lg }: { card: Card; lg?: boolean }) {
  const look = lookOf(card);
  return (
    <span
      className={`mini${lg ? ' lg' : ''}${look.motif ? ` m-${look.motif}` : ''}`}
      style={{ background: look.bg, color: look.ink, ...(look.rim ? { borderColor: look.rim } : {}) }}
      aria-hidden="true"
    >
      <span className="m-top">
        <span className="m-chip-row">
          <i className={`emv${look.chip === 'silver' ? ' emv-s' : ''}`} />
          <svg className="m-tap" width={lg ? 10 : 7} height={lg ? 10 : 7} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M4.5 4.2a2.8 2.8 0 0 1 0 3.6" />
            <path d="M6.8 2.6a5 5 0 0 1 0 6.8" />
            <path d="M9.1 1.2a7.2 7.2 0 0 1 0 9.6" />
          </svg>
        </span>
        {look.motif === 'vx' && <i className="m-vx">X</i>}
      </span>
      <span className="m-bot">
        <b className="mg">{look.mono}</b>
        <NetworkBadge card={card} lg={lg} />
      </span>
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
