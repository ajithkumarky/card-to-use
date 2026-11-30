import { describe, expect, it } from 'vitest';
import { normalizeTeamDomain, verifyAccessJwt } from '../worker/access';
import { statsPage } from '../worker/usage';
import { accessVerifier } from '../worker/access';
import { accessKeypair } from './helpers';

const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const sec = NOW / 1000;
const aud = 'abc123';

describe('Access token check', () => {
  it('accepts a valid token and returns the lower-cased email', async () => {
    const { jwk, sign } = await accessKeypair();
    const token = await sign({ iss: 'https://t1.cloudflareaccess.com', aud: [aud], exp: sec + 600, email: 'Owner@Example.com' });
    expect(await verifyAccessJwt(token, { teamDomain: 't1', aud }, async () => [jwk], NOW)).toBe('owner@example.com');
  });

  it('refuses forged, expired, wrong-audience, wrong-issuer and unsigned tokens', async () => {
    const { jwk, sign } = await accessKeypair();
    const other = await accessKeypair();
    const keys = async () => [jwk];
    const ok = { iss: 'https://t2.cloudflareaccess.com', aud: [aud], exp: sec + 600, email: 'o@example.com' };
    const cfg = { teamDomain: 't2.cloudflareaccess.com', aud };
    expect(await verifyAccessJwt(await sign(ok), cfg, keys, NOW)).toBe('o@example.com');
    expect(await verifyAccessJwt(await other.sign(ok), cfg, keys, NOW)).toBeNull(); // signed with someone else's key
    expect(await verifyAccessJwt(await sign({ ...ok, exp: sec - 1 }), cfg, keys, NOW)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...ok, aud: ['nope'] }), cfg, keys, NOW)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...ok, iss: 'https://evil.cloudflareaccess.com' }), cfg, keys, NOW)).toBeNull();
    expect(await verifyAccessJwt(await sign(ok, { alg: 'none', kid: 'k1' }), cfg, keys, NOW)).toBeNull();
    expect(await verifyAccessJwt('x', cfg, keys, NOW)).toBeNull();
    expect(await verifyAccessJwt('a.b.c', cfg, keys, NOW)).toBeNull();
  });

  it('fails closed when the team domain or AUD is not set', async () => {
    const { jwk, sign } = await accessKeypair();
    const token = await sign({ iss: 'https://t3.cloudflareaccess.com', aud: [aud], exp: sec + 600, email: 'o@example.com' });
    expect(await verifyAccessJwt(token, { aud }, async () => [jwk], NOW)).toBeNull();
    expect(await verifyAccessJwt(token, { teamDomain: 't3' }, async () => [jwk], NOW)).toBeNull();
  });

  it('accepts the team domain in the forms people copy it', () => {
    for (const s of ['t', 'T.cloudflareaccess.com', 'https://t.cloudflareaccess.com/']) expect(normalizeTeamDomain(s)).toBe('t.cloudflareaccess.com');
    expect(normalizeTeamDomain('evil.example.com')).toBeNull();
    expect(normalizeTeamDomain('')).toBeNull();
  });

  it('/api/stats ignores a spoofed email header without a valid token', async () => {
    const verify = accessVerifier({ teamDomain: 'spoof', aud });
    const spoof = new Request('https://cards.example/api/stats', { headers: { 'Cf-Access-Authenticated-User-Email': 'owner@example.com', 'Cf-Access-Jwt-Assertion': 'x.y.z' } });
    expect((await statsPage(spoof, {}, 'owner@example.com', verify)).status).toBe(404);
  });
});
