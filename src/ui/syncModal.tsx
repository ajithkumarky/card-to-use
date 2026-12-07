import { useMemo, useState } from 'react';
import type { Choices } from '../core/choices';
import type { HouseholdConfig } from '../core/household';
import { makeQrMatrix, qrSvgPath } from '../core/qr';
import { buildSyncUrl, encodeSync, type SyncPayload } from '../core/sync';
import type { Card, CategoryId, PointMode, SubTarget } from '../core/types';
import { fullName } from './format';
import { track } from './usage';
import { Mini } from './views';

interface TransferProps {
  held: string[];
  mode: PointMode;
  rotating: Record<string, CategoryId[]>;
  choices: Choices;
  custom: Card[];
  subTargets?: SubTarget[];
  household?: HouseholdConfig;
}

/**
 * Zero-account desktop-to-phone wallet transfer (local SVG QR code + `#sync=` fragment link)
 * plus quick setup instructions for offline PWA installation & 1-tap iOS Shortcut launch.
 */
export function TransferPanel({ held, mode, rotating, choices, custom, subTargets, household }: TransferProps) {
  const [open, setOpen] = useState(false);
  const [swapForPartner, setSwapForPartner] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedShortcut, setCopiedShortcut] = useState(false);

  const origin = typeof window !== 'undefined' && window.location.origin !== 'null' ? window.location.origin : 'https://cards.kidiyoor.com';
  const token = useMemo(
    () => (open ? encodeSync({ held, mode, rotating, choices, custom, subTargets, household, swapForPartner: !!household?.enabled && swapForPartner }) : ''),
    [open, held, mode, rotating, choices, custom, subTargets, household, swapForPartner],
  );
  const url = token ? buildSyncUrl(origin, token) : '';
  const shortcutUrl = `${origin}/#home?focus=1`;

  const qr = useMemo(() => {
    if (!url) return null;
    const matrix = makeQrMatrix(url);
    if (!matrix) return null;
    const quiet = 4;
    return { size: matrix.length + quiet * 2, d: qrSvgPath(matrix, quiet) };
  }, [url]);

  if (!held.length) return null;

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) track({ event: 'sync', detail: 'open' });
  }

  async function copy(text: string, kind: 'link' | 'shortcut') {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback: prompt selection if clipboard API is unavailable
    }
    if (kind === 'link') {
      setCopiedLink(true);
      track({ event: 'sync', detail: 'copy' });
      window.setTimeout(() => setCopiedLink(false), 2400);
    } else {
      setCopiedShortcut(true);
      window.setTimeout(() => setCopiedShortcut(false), 2400);
    }
  }

  return (
    <section className="form transfer-box">
      <div className="transfer-head">
        <div>
          <h3>Phone &amp; offline setup</h3>
          <p className="note">Move your {held.length} card{held.length === 1 ? '' : 's'} to your phone with no account, and use TapRight offline inside stores.</p>
        </div>
        <button type="button" className="btn ghost" aria-expanded={open} onClick={toggle}>
          {open ? 'Hide' : 'Transfer to phone'}
        </button>
      </div>

      {open && (
        <div className="transfer-body">
          <div className="transfer-qr-col">
            {qr ? (
              <div className="qr-frame" role="img" aria-label={`QR code transferring ${held.length} saved cards`}>
                <svg viewBox={`0 0 ${qr.size} ${qr.size}`} width="196" height="196" shapeRendering="crispEdges">
                  <rect width={qr.size} height={qr.size} fill="#ffffff" />
                  <path d={qr.d} fill="#0f172a" />
                </svg>
              </div>
            ) : (
              <p className="note">Your wallet (with custom cards) is larger than one QR code — use the private link button instead, and open that link on your phone (for example by sending it to yourself).</p>
            )}
            <ol className="note qr-steps">
              <li>Open your phone’s <b>Camera</b> app (there is no scan button inside TapRight).</li>
              <li>Point it at this code and tap the link that pops up.</li>
              <li>TapRight opens on your phone and asks before it imports anything.</li>
            </ol>
            <div className="transfer-actions">
              {household?.enabled && (
                <label className="ck" style={{ marginBottom: 10 }}>
                  <input
                    type="checkbox"
                    checked={swapForPartner}
                    onChange={(e) => {
                      setSwapForPartner(e.target.checked);
                      if (e.target.checked) track({ event: 'household', detail: 'swap_qr' });
                    }}
                  />
                  For {household.partnerLabel.trim() || 'Partner'}’s phone (swap Me ↔ {household.partnerLabel.trim() || 'Partner'})
                </label>
              )}
              <button type="button" className="btn" onClick={() => copy(url, 'link')}>
                {copiedLink ? 'Private link copied ✓' : 'Copy private link'}
              </button>
              <p className="note">
                Your cards live only in the <code>#sync=</code> part of the link. Browsers never send the <code>#</code> part to any server.
              </p>
            </div>
          </div>

          <div className="transfer-tips">
            <h4>Use offline &amp; 1-tap at checkout</h4>
            <ol>
              <li>
                <b>Works without signal:</b> After opening TapRight on your phone, tap <b>Share → Add to Home Screen</b> (iOS) or <b>Install app</b> (Android).
                Your cards and rates stay cached inside concrete stores like Costco.
              </li>
              <li>
                <b>1-tap iOS Shortcut / Action Button:</b> In Apple Shortcuts, add <b>Open URLs</b> with the quick-focus link below, then bind it to your
                Action Button or Back-Tap.
              </li>
            </ol>
            <div className="shortcut-row">
              <code className="shortcut-url">{shortcutUrl}</code>
              <button type="button" className="linkish" onClick={() => copy(shortcutUrl, 'shortcut')}>
                {copiedShortcut ? 'Copied ✓' : 'Copy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

interface ImportBannerProps {
  incoming: SyncPayload;
  allCards: Card[];
  hasExisting: boolean;
  onImport: (strategy: 'replace' | 'merge') => void;
  onCancel: () => void;
}

/** Confirmation banner shown when someone opens a `#sync=...` link on a new device. */
export function SyncImportBanner({ incoming, allCards, hasExisting, onImport, onCancel }: ImportBannerProps) {
  const byId = useMemo(() => {
    const map = new Map<string, Card>(allCards.map((c) => [c.id, c]));
    for (const c of incoming.u ?? []) map.set(c.id, c);
    return map;
  }, [allCards, incoming.u]);

  const cards = incoming.h.map((id) => byId.get(id)).filter((c): c is Card => !!c);
  if (!cards.length) return null;

  return (
    <section className="band sync-banner" role="region" aria-label="Import transferred cards">
      <div className="wrap sync-banner-in">
        <div>
          <p className="sync-banner-title">
            <b>Transfer ready:</b> {cards.length} card{cards.length === 1 ? '' : 's'} from your link
          </p>
          <ul className="sync-preview">
            {cards.slice(0, 8).map((c) => (
              <li key={c.id}>
                <Mini card={c} /> {fullName(c)}
              </li>
            ))}
            {cards.length > 8 && <li className="note">+{cards.length - 8} more</li>}
          </ul>
        </div>
        <div className="sync-banner-btns">
          <button type="button" className="btn" onClick={() => onImport('replace')}>
            {hasExisting ? `Replace my cards (${cards.length})` : `Import ${cards.length} card${cards.length === 1 ? '' : 's'}`}
          </button>
          {hasExisting && (
            <button type="button" className="btn ghost" onClick={() => onImport('merge')}>
              Merge with mine
            </button>
          )}
          <button type="button" className="linkish" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </section>
  );
}
