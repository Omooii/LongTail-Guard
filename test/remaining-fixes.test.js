import test from 'node:test'; import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { SOLANA_RPC_ENDPOINTS, rpcCall, fetchMintAuthorities, fetchHolderConcentration, PRESETS } from '../guard.js';
import { handleGuard } from '../api/guard.js';
import { _resetStateForTests } from '../api/coingecko.js';

test('RPC fallbacks: 429 on first endpoint falls through to next', async () => {
  assert.ok(SOLANA_RPC_ENDPOINTS.length >= 2);
  const seen = [];
  const stub = async (url) => { seen.push(url);
    if (url === SOLANA_RPC_ENDPOINTS[0]) return { ok: false, status: 429, json: async () => ({}) };
    return { ok: true, json: async () => ({ result: { value: { owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      data: { parsed: { info: { mintAuthority: null, freezeAuthority: null, decimals: 6, extensions: [] } } } } } }) }; };
  const a = await fetchMintAuthorities('mint', stub);
  assert.equal(a.verified, true); assert.equal(seen[0], SOLANA_RPC_ENDPOINTS[0]);
  assert.equal(a.rpcEndpoint, SOLANA_RPC_ENDPOINTS[1]); assert.match(a.source, /publicnode/);
});

test('RPC fallbacks: network error + JSON-RPC error fall through; all fail = unverified', async () => {
  let n = 0;
  const stub = async () => { n++;
    if (n === 1) throw new Error('down');
    if (n === 2) return { ok: true, json: async () => ({ error: { code: -32029, message: 'Too Many Requests' } }) };
    return { ok: true, json: async () => ({ result: 'ok' }) }; };
  const r = await rpcCall(stub, 'getHealth', []);
  assert.equal(r.result, 'ok'); assert.equal(r.endpoint, SOLANA_RPC_ENDPOINTS[2]);
  const dead = await fetchHolderConcentration('m', async () => { throw new Error('down'); });
  assert.equal(dead.verified, false);
});

test('/api/guard rate-limited even without API key (public mode)', async () => {
  _resetStateForTests();
  const stub = async () => ({ ok: false, status: 404, json: async () => ({}) });
  let last;
  for (let i = 0; i < 31; i++)
    last = await handleGuard({ mint: PRESETS.unknown.mint, fetchFn: stub, clientId: 'rl-test', now: 1000 });
  assert.equal(last.status, 429); assert.equal(last.body.error, 'rate_limited');
  assert.equal(last.body.decision, 'BLOCK'); assert.equal(last.body.capSol, 0);
  // different client unaffected
  const other = await handleGuard({ mint: PRESETS.unknown.mint, fetchFn: stub, clientId: 'other', now: 1000 });
  assert.equal(other.status, 200);
});

test('GitHub Pages defaults to live Vercel backend origin', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes("https://tail-guard.vercel.app"));
  assert.ok(html.includes('LONGTAIL_BACKEND_URL'));
});
