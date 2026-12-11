import type { Choices } from './choices';
import { swapHouseholdForPartner, type CardOwner, type HouseholdConfig } from './household';
import { CATEGORY_IDS, PROGRAM_IDS, type Card, type CategoryId, type Network, type PointMode, type ProgramId, type SubTarget } from './types';

/**
 * Zero-account cross-device wallet transfer via URL fragment (`#sync=...`).
 * URL hash fragments are never sent in HTTP requests or server logs, so the wallet moves directly from
 * desktop to phone via QR scan or copied link with zero backend storage.
 */
export interface SyncPayload {
  v: 1;
  /** Held card IDs (catalog IDs or custom card IDs included in `u`). */
  h: string[];
  /** Point valuation preference. */
  m?: PointMode;
  /** Manually selected rotating categories (keyed by tickKey, e.g. cardId@quarter). */
  r?: Record<string, CategoryId[]>;
  /** Pick-your-category card selections. */
  c?: Choices;
  /** User-added custom cards. */
  u?: Card[];
  /** Active sign-up bonus targets. */
  s?: SubTarget[];
  /** Household (P1 + P2) card ownership & duplicate fee flags. */
  o?: { p?: string; m?: Record<string, CardOwner>; d?: string[] };
}

const MAX_TOKEN_LEN = 4096;
const NETWORKS: Network[] = ['visa', 'mastercard', 'amex', 'discover', 'rupay', 'diners'];
const isCategory = (c: unknown): c is CategoryId => CATEGORY_IDS.includes(c as CategoryId);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, max = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const str = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

function sanitizeCustomCard(c: unknown): Card | null {
  if (!isObject(c) || c.custom !== true || !str(c.id, 60) || !str(c.name) || !num(c.annualFee) || !num(c.base, 100)) return null;
  if (!PROGRAM_IDS.includes(c.program as ProgramId) || !isObject(c.rates)) return null;
  const rates: Card['rates'] = {};
  for (const [k, v] of Object.entries(c.rates)) if (isCategory(k) && isObject(v) && num(v.rate, 100)) rates[k] = { rate: v.rate };
  return {
    id: c.id,
    name: c.name,
    issuer: str(c.issuer) ? c.issuer : 'Custom card',
    annualFee: c.annualFee,
    apr: str(c.apr) ? c.apr : 'Not entered',
    program: c.program as ProgramId,
    base: c.base,
    rates,
    color: typeof c.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(c.color) ? c.color : '#5b6b7f',
    aliases: Array.isArray(c.aliases) ? c.aliases.filter((a): a is string => str(a)) : [],
    ...(NETWORKS.includes(c.network as Network) ? { network: c.network as Network } : {}),
    ...(num(c.ftf, 10) ? { ftf: c.ftf } : {}),
    custom: true,
  };
}

function sanitizeSub(s: unknown): SubTarget | null {
  if (!isObject(s) || !str(s.cardId, 80) || !num(s.targetSpend) || !num(s.spentSoFar) || !num(s.bonusValueUsd)) return null;
  const deadline = typeof s.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.deadline) ? s.deadline : undefined;
  return {
    cardId: s.cardId,
    targetSpend: s.targetSpend,
    spentSoFar: s.spentSoFar,
    bonusValueUsd: s.bonusValueUsd,
    ...(deadline ? { deadline } : {}),
    active: s.active !== false,
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (token.length % 4)) % 4);
  try {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Encodes a wallet payload into a URL-safe base64url token. Drops empty optional fields to keep QR codes compact. */
export function encodeSync(input: {
  held: string[];
  mode?: PointMode;
  rotating?: Record<string, CategoryId[]>;
  choices?: Choices;
  custom?: Card[];
  subTargets?: SubTarget[];
  household?: HouseholdConfig;
  /** When true, swaps Me <-> Partner so scanning on Partner's phone maps their wallet to "Me". */
  swapForPartner?: boolean;
}): string {
  const payload: SyncPayload = { v: 1, h: [...new Set(input.held)] };
  if (input.mode) payload.m = input.mode; // always written: links made before cash became the default left it out to mean points
  if (input.rotating && Object.keys(input.rotating).length) {
    const r: Record<string, CategoryId[]> = {};
    for (const [k, v] of Object.entries(input.rotating)) if (v.length) r[k] = v;
    if (Object.keys(r).length) payload.r = r;
  }
  if (input.choices && Object.keys(input.choices).length) {
    const c: Choices = {};
    for (const [k, v] of Object.entries(input.choices)) if (v.some((t) => t.length)) c[k] = v;
    if (Object.keys(c).length) payload.c = c;
  }
  if (input.custom?.length) payload.u = input.custom;
  if (input.subTargets?.length) payload.s = input.subTargets;
  if (input.household?.enabled) {
    const h = input.swapForPartner ? swapHouseholdForPartner(input.household) : input.household;
    const m: Record<string, CardOwner> = {};
    for (const id of payload.h) {
      const owner = h.owners[id] ?? (input.swapForPartner ? 'partner' : 'me');
      if (owner !== 'me') m[id] = owner;
    }
    const d = h.duplicates.filter((id) => payload.h.includes(id));
    payload.o = {
      ...(h.partnerLabel && h.partnerLabel !== 'Partner' ? { p: h.partnerLabel.slice(0, 20) } : {}),
      ...(Object.keys(m).length ? { m } : {}),
      ...(d.length ? { d } : {}),
    };
  }
  return toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

/** Builds a full fragment-only sync URL (`https://cards.kidiyoor.com/#sync=...`). */
export function buildSyncUrl(origin: string, token: string): string {
  const base = origin.replace(/\/$/, '');
  return `${base}/#sync=${token}`;
}

/** Parses and validates a `#sync=...` URL hash (or raw token). Returns null on any malformed or oversized input. */
export function decodeSync(hashOrToken: string, knownIds?: Set<string>): SyncPayload | null {
  const raw = hashOrToken.startsWith('#sync=') ? hashOrToken.slice(6).split('&')[0] : hashOrToken;
  if (!raw || raw.length > MAX_TOKEN_LEN) return null;
  const bytes = fromBase64Url(raw);
  if (!bytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (!isObject(parsed) || parsed.v !== 1 || !Array.isArray(parsed.h)) return null;

  const custom = Array.isArray(parsed.u) ? parsed.u.map(sanitizeCustomCard).filter((x): x is Card => !!x).slice(0, 20) : [];
  const customIds = new Set(custom.map((c) => c.id));
  const held = [
    ...new Set(
      parsed.h.filter((id): id is string => str(id, 80) && (!knownIds || knownIds.has(id) || customIds.has(id))),
    ),
  ];
  if (!held.length && !custom.length) return null;

  const out: SyncPayload = { v: 1, h: held };
  if (parsed.m === 'cash' || parsed.m === 'best' || parsed.m === 'both') out.m = parsed.m;
  if (isObject(parsed.r)) {
    const r: Record<string, CategoryId[]> = {};
    for (const [k, v] of Object.entries(parsed.r)) {
      if (str(k, 100) && Array.isArray(v)) {
        const cats = v.filter(isCategory);
        if (cats.length) r[k] = cats;
      }
    }
    if (Object.keys(r).length) out.r = r;
  }
  if (isObject(parsed.c)) {
    const c: Choices = {};
    for (const [k, v] of Object.entries(parsed.c)) {
      if (str(k, 80) && Array.isArray(v)) c[k] = v.map((tier) => (Array.isArray(tier) ? tier.filter(isCategory) : []));
    }
    if (Object.keys(c).length) out.c = c;
  }
  if (custom.length) out.u = custom;
  if (Array.isArray(parsed.s)) {
    const subs = parsed.s.map(sanitizeSub).filter((x): x is SubTarget => !!x && held.includes(x.cardId));
    if (subs.length) out.s = subs;
  }
  if (isObject(parsed.o)) {
    const m: Record<string, CardOwner> = {};
    if (isObject(parsed.o.m)) {
      for (const [k, v] of Object.entries(parsed.o.m)) {
        if (held.includes(k) && (v === 'me' || v === 'partner' || v === 'both')) m[k] = v;
      }
    }
    const d = Array.isArray(parsed.o.d) ? parsed.o.d.filter((id): id is string => typeof id === 'string' && held.includes(id)) : [];
    const p = str(parsed.o.p, 20) ? parsed.o.p : undefined;
    out.o = { ...(p ? { p } : {}), ...(Object.keys(m).length ? { m } : {}), ...(d.length ? { d } : {}) };
  }
  return out;
}

export interface WalletSyncState {
  held: string[];
  custom: Card[];
  rotating: Record<string, CategoryId[]>;
  choices: Choices;
  mode: PointMode;
  subTargets?: SubTarget[];
  household?: HouseholdConfig;
}

/** Applies a decoded sync payload by replacing or merging with existing local wallet state. */
export function applySyncPayload(current: WalletSyncState, incoming: SyncPayload, strategy: 'replace' | 'merge'): WalletSyncState {
  const incomingHousehold: HouseholdConfig | undefined = incoming.o
    ? {
        enabled: true,
        partnerLabel: incoming.o.p ?? 'Partner',
        owners: incoming.o.m ? { ...incoming.o.m } : {},
        duplicates: incoming.o.d ? [...incoming.o.d] : [],
      }
    : undefined;
  if (strategy === 'replace') {
    return {
      held: [...incoming.h],
      custom: incoming.u ? [...incoming.u] : [],
      rotating: incoming.r ? { ...incoming.r } : {},
      choices: incoming.c ? { ...incoming.c } : {},
      mode: incoming.m ?? 'cash',
      subTargets: incoming.s ? [...incoming.s] : [],
      household: incomingHousehold,
    };
  }
  const customById = new Map<string, Card>(current.custom.map((c) => [c.id, c]));
  for (const c of incoming.u ?? []) customById.set(c.id, c);
  const subsById = new Map<string, SubTarget>((current.subTargets ?? []).map((s) => [s.cardId, s]));
  for (const s of incoming.s ?? []) subsById.set(s.cardId, s);
  const household: HouseholdConfig | undefined =
    incomingHousehold || current.household
      ? {
          enabled: !!(incomingHousehold?.enabled || current.household?.enabled),
          partnerLabel: incomingHousehold?.partnerLabel ?? current.household?.partnerLabel ?? 'Partner',
          owners: { ...(current.household?.owners ?? {}), ...(incomingHousehold?.owners ?? {}) },
          duplicates: [...new Set([...(current.household?.duplicates ?? []), ...(incomingHousehold?.duplicates ?? [])])],
        }
      : undefined;
  return {
    held: [...new Set([...current.held, ...incoming.h])],
    custom: [...customById.values()],
    rotating: { ...current.rotating, ...(incoming.r ?? {}) },
    choices: { ...current.choices, ...(incoming.c ?? {}) },
    mode: incoming.m ?? current.mode,
    subTargets: [...subsById.values()],
    household,
  };
}
