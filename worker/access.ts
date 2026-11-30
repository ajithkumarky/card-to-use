/**
 * Verifies the Cloudflare Access login token (the Cf-Access-Jwt-Assertion header) so /api/stats trusts a signed
 * proof of who is signed in, not a plain header anyone can type. If the Access application on api/stats is ever
 * removed or mis-pathed, a request with made-up headers is refused here instead of being believed.
 *
 * Needs two settings (Worker secrets, see the README): ACCESS_TEAM_DOMAIN and ACCESS_AUD. If either is missing the
 * check fails closed, so /api/stats answers 404 until they are set.
 */

export interface AccessConfig {
  /** Zero Trust team domain, like "myteam.cloudflareaccess.com" (the bare team name or a full URL also work). */
  teamDomain?: string;
  /** The Access application's Audience (AUD) tag. */
  aud?: string;
}
/** Returns the verified email of the signed-in person, or null. */
export type AccessVerifier = (request: Request) => Promise<string | null>;
export type KeyFetcher = (teamDomain: string) => Promise<JsonWebKey[]>;

const KEY_TTL_MS = 3600_000;
const REFETCH_MS = 60_000;
const cache = new Map<string, { keys: (JsonWebKey & { kid?: string })[]; at: number }>();

/** "myteam", "myteam.cloudflareaccess.com" or "https://myteam.cloudflareaccess.com/" → "myteam.cloudflareaccess.com". */
export function normalizeTeamDomain(raw: string | undefined): string | null {
  let s = (raw ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!s) return null;
  if (!s.includes('.')) s += '.cloudflareaccess.com';
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.cloudflareaccess\.com$/.test(s) ? s : null;
}

const fetchKeys: KeyFetcher = async (team) => {
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`, { cf: { cacheTtl: 3600 } } as RequestInit);
  if (!r.ok) throw new Error(`Access keys answered ${r.status}`);
  const body = (await r.json()) as { keys?: JsonWebKey[] };
  return Array.isArray(body.keys) ? body.keys : [];
};

const b64 = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const json = (s: string): unknown => JSON.parse(new TextDecoder().decode(b64(s)));

async function keyFor(team: string, kid: string, getKeys: KeyFetcher, now: number) {
  let entry = cache.get(team);
  const find = () => entry?.keys.find((k) => k.kid === kid);
  // Refresh when the cache is old, or when the key id is unknown (Cloudflare rotates keys), at most once a minute.
  if (!entry || now - entry.at > KEY_TTL_MS || (!find() && now - entry.at > REFETCH_MS)) {
    entry = { keys: await getKeys(team), at: now };
    cache.set(team, entry);
  }
  return find();
}

/** Checks signature (RS256), issuer, audience and expiry. Returns the email claim, lower-cased, or null. */
export async function verifyAccessJwt(token: string, cfg: AccessConfig, getKeys: KeyFetcher = fetchKeys, nowMs = Date.now()): Promise<string | null> {
  try {
    const team = normalizeTeamDomain(cfg.teamDomain);
    const aud = (cfg.aud ?? '').trim();
    if (!team || !aud) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = json(parts[0]) as { alg?: unknown; kid?: unknown };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
    const jwk = await keyFor(team, header.kid, getKeys, nowMs);
    if (!jwk || jwk.kty !== 'RSA') return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const c = json(parts[1]) as { iss?: unknown; aud?: unknown; exp?: unknown; nbf?: unknown; email?: unknown };
    const now = nowMs / 1000;
    if (c.iss !== `https://${team}`) return null;
    if (!(Array.isArray(c.aud) ? c.aud.includes(aud) : c.aud === aud)) return null;
    if (typeof c.exp !== 'number' || c.exp <= now) return null;
    if (typeof c.nbf === 'number' && c.nbf > now + 60) return null;
    return typeof c.email === 'string' && c.email ? c.email.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

/** The verifier the Worker uses: reads the token from the request and checks it against this configuration. */
export const accessVerifier = (cfg: AccessConfig): AccessVerifier => async (request) => {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  return token ? verifyAccessJwt(token, cfg) : null;
};
