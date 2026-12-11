import { useRef, useState } from 'react';
import { CATEGORY_LABELS } from '../core/categories';
import { programs } from '../core/catalog';
import { rankForPurchase } from '../core/recommend';
import type { Card, CategoryId, PointMode } from '../core/types';
import { money } from './format';
import { track } from './usage';

const SHOWCASE_CATS: CategoryId[] = ['dining', 'groceries', 'travel', 'gas', 'amazon', 'other'];

export interface SetupCardInput {
  cards: Card[];
  mode: PointMode;
  title?: string;
  /** Optional anonymized blended return % (e.g. 3.4). Never displays dollar spending totals. */
  blendedPct?: number;
  /** Optional Pareto capture percentage (e.g. 95). */
  capturePct?: number;
}

/**
 * Draws a zero-PII 1200x675 shareable "My TapRight Setup" PNG locally on an offscreen canvas.
 * Shows card faces, annual fees, blended return %, and top category routing — never dollar spend or merchant history.
 */
function drawSetupCard(canvas: HTMLCanvasElement, { cards, mode, title, blendedPct, capturePct }: SetupCardInput) {
  const W = 1200;
  const H = 675;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;

  // Rich navy-slate backdrop
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0f1b33');
  bg.addColorStop(0.55, '#162746');
  bg.addColorStop(1, '#0b1426');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Subtle decorative glow
  const glow = g.createRadialGradient(W * 0.85, 90, 20, W * 0.85, 90, 420);
  glow.addColorStop(0, 'rgba(99, 179, 237, 0.16)');
  glow.addColorStop(1, 'rgba(99, 179, 237, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  const font = (w: number, size: number) => `${w} ${size}px Inter, system-ui, sans-serif`;
  g.textBaseline = 'middle';

  // Header
  const heading = title ?? `My ${cards.length}-Card Setup`;
  g.fillStyle = '#ffffff';
  g.font = font(600, 42);
  g.fillText(heading, 56, 68);

  g.fillStyle = '#9fb0cc';
  g.font = font(400, 20);
  g.fillText('Anonymized wallet summary · no dollar totals or statements', 56, 108);

  // Brand pill top-right
  g.textAlign = 'right';
  g.fillStyle = '#cfd9ec';
  g.font = font(600, 22);
  g.fillText('TapRight', W - 56, 66);
  g.fillStyle = '#7e93b8';
  g.font = font(400, 17);
  g.fillText('cards.kidiyoor.com', W - 56, 94);
  g.textAlign = 'left';

  // Stat pills row
  const totalFees = cards.reduce((a, c) => a + c.annualFee, 0);
  const stats: [string, string][] = [
    ['Cards carried', `${cards.length}`],
    ['Total annual fees', totalFees === 0 ? '$0 / yr' : `${money(totalFees)} / yr`],
  ];
  if (blendedPct && blendedPct > 0) stats.push(['Blended return', `${blendedPct.toFixed(1)}% back`]);
  if (capturePct && capturePct > 0) stats.push(['Wallet efficiency', `${capturePct}% of max`]);

  const statW = Math.floor((W - 112 - (stats.length - 1) * 18) / stats.length);
  stats.forEach(([k, v], i) => {
    const x = 56 + i * (statW + 18);
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.beginPath();
    g.roundRect(x, 142, statW, 82, 14);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = '#9fb0cc';
    g.font = font(400, 16);
    g.fillText(k, x + 20, 168);
    g.fillStyle = '#ffffff';
    g.font = font(600, 27);
    g.fillText(v, x + 20, 200);
  });

  // Visual metallic card tiles (up to 3 prominent, or compact grid for 4-6)
  const shown = cards.slice(0, 6);
  const cols = shown.length <= 3 ? shown.length : 3;
  const cardGap = 20;
  const cardW = Math.min(345, Math.floor((W - 112 - (cols - 1) * cardGap) / cols));
  const cardH = shown.length <= 3 ? 185 : 108;
  shown.forEach((c, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = 56 + col * (cardW + cardGap);
    const y = 250 + row * (cardH + 16);

    const cg = g.createLinearGradient(x, y, x + cardW, y + cardH);
    cg.addColorStop(0, c.color || '#25426b');
    cg.addColorStop(1, '#0f172a');
    g.fillStyle = cg;
    g.beginPath();
    g.roundRect(x, y, cardW, cardH, 16);
    g.fill();

    // Subtle metallic sheen & border
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 1.5;
    g.stroke();

    // Gold EMV chip
    g.fillStyle = '#e6c36a';
    g.beginPath();
    g.roundRect(x + 20, y + 20, 34, 24, 5);
    g.fill();

    // Network badge
    if (c.network) {
      g.textAlign = 'right';
      g.fillStyle = 'rgba(255,255,255,0.82)';
      g.font = font(600, 14);
      g.fillText(c.network.toUpperCase(), x + cardW - 18, y + 32);
      g.textAlign = 'left';
    }

    // Issuer + card name + fee
    g.fillStyle = 'rgba(255,255,255,0.72)';
    g.font = font(400, 15);
    g.fillText(c.issuer, x + 20, y + cardH - 52);

    g.fillStyle = '#ffffff';
    g.font = font(600, 21);
    const shortName = c.name.length > 22 ? `${c.name.slice(0, 21)}…` : c.name;
    g.fillText(shortName, x + 20, y + cardH - 26);

    g.textAlign = 'right';
    g.fillStyle = 'rgba(255,255,255,0.78)';
    g.font = font(400, 15);
    g.fillText(c.annualFee ? `${money(c.annualFee)}/yr` : '$0/yr', x + cardW - 18, y + cardH - 26);
    g.textAlign = 'left';
  });

  // Top category routing strip
  const routeY = shown.length <= 3 ? 470 : 504;
  g.fillStyle = '#9fb0cc';
  g.font = font(600, 15);
  g.fillText('WHICH CARD WHERE', 56, routeY);

  const chipW = Math.floor((W - 112 - 2 * 14) / 3);
  SHOWCASE_CATS.forEach((cat, i) => {
    const pick = rankForPurchase(cards, cat, undefined, programs, mode)[0];
    if (!pick) return;
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 56 + col * (chipW + 14);
    const y = routeY + 22 + row * 56;
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.beginPath();
    g.roundRect(x, y, chipW, 44, 10);
    g.fill();

    g.fillStyle = pick.card.color;
    g.beginPath();
    g.arc(x + 18, y + 22, 6, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#cfd9ec';
    g.font = font(600, 15);
    g.fillText(CATEGORY_LABELS[cat], x + 32, y + 22);

    g.textAlign = 'right';
    g.fillStyle = '#ffffff';
    g.font = font(400, 15);
    const cname = pick.card.name.length > 17 ? `${pick.card.name.slice(0, 16)}…` : pick.card.name;
    const pctStr = `${Math.round(pick.cents * 10) / 10}%`;
    g.fillText(`${cname} · ${pctStr}`, x + chipW - 14, y + 22);
    g.textAlign = 'left';
  });

  g.fillStyle = '#6f82a6';
  g.font = font(400, 15);
  g.fillText('Generated locally on your device · Zero accounts, zero tracking', 56, H - 24);
}

/** Compact "Share setup PNG" button that draws and downloads (or copies) an anonymized 16:9 wallet summary image. */
export function ShareSetupButton(props: SetupCardInput & { label?: string; compact?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState('');

  if (!props.cards.length) return null;

  function renderAndSave(copyOnly = false) {
    const c = canvas.current;
    if (!c) return;
    drawSetupCard(c, props);
    c.toBlob(async (blob) => {
      if (!blob) return;
      if (copyOnly && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          track({ event: 'solver', detail: 'share_png' });
          setStatus('Copied');
          window.setTimeout(() => setStatus(''), 2200);
          return;
        } catch {
          // Fall through to file download if clipboard write is blocked
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tapright-${props.cards.length}-card-setup.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      track({ event: 'solver', detail: 'share_png' });
      setStatus('Saved');
      window.setTimeout(() => setStatus(''), 2200);
    }, 'image/png');
  }

  return (
    <span className="share-setup">
      <button type="button" className={props.compact ? 'linkish' : 'btn ghost'} onClick={() => renderAndSave(false)}>
        {props.label ?? 'Share setup PNG'}
      </button>
      {status && <span className="cheat-saved" role="status">{status} ✓</span>}
      <canvas ref={canvas} hidden aria-hidden="true" />
    </span>
  );
}
