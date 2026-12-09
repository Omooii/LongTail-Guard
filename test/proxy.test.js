import test from 'node:test'; import assert from 'node:assert';
import { handleCoinGeckoProxy, corsHeaders, _resetStateForTests } from '../api/coingecko.js';
import { fetchCoinGecko, PRESETS } from '../guard.js';

const MINT = PRESETS.healthy.mint;
const coin = { id: 'usd-coin', symbol: 'usdc', name: 'USDC', last_updated: new Date().toISOString(),
  categories: ['Stablecoins'], watchlist_portfolio_users: 263426, sentiment_votes_up_percentage: 25,
  market_cap_rank: 4, links: { homepage: ['https://example.com'] },
  market_data: { current_price: { usd: 1 }, market_cap: { usd: 6e10 }, total_volume: { usd: 2e8 }, price_change_percentage_24h: 0.01 } };

function upstreamStub(calls) {
  return async (url, opts = {}) => {
    calls.push({ url, headers: opts.headers || {} });
    assert.ok(url.startsWith('https://pro-api.coingecko.com/api/v3/'), url);
    assert.equal(opts.headers['x-cg-pro-api-key'], 'test-key-not-real');
    if (url.includes('/search/trending')) return { ok: true, json: async () => ({ coins: [], categories: [{ name: 'Meme' }] }) };
    if (url.includes('/coins/categories')) return { ok: true, json: async () => [{ id: 'solana-meme-coins', market_cap: 1e9, market_cap_change_24h: 1, volume_24h: 1e8, updated_at: new Date().toISOString() }] };
    return { ok: true, json: async () => coin };
  };
}

test('proxy: no key -> 503 fail-closed, upstream never called', async () => {
  _resetStateForTests(); let called = false;
  const r = await handleCoinGeckoProxy({ mint: MINT, apiKey: '', fetchFn: async () => { called = true; } });
  assert.equal(r.status, 503); assert.equal(r.body.error, 'backend_not_configured'); assert.equal(called, false);
});

test('proxy: invalid mint -> 400, upstream never called', async () => {
  _resetStateForTests(); let called = false;
  for (const bad of ['', 'not a mint!!', '../../etc', null, 42]) {
    const r = await handleCoinGeckoProxy({ mint: bad, apiKey: 'k', fetchFn: async () => { called = true; } });
    assert.equal(r.status, 400, String(bad));
  }
  assert.equal(called, false);
});

test('proxy: key sent server-side as header, never in response body', async () => {
  _resetStateForTests(); const calls = [];
  const r = await handleCoinGeckoProxy({ mint: MINT, apiKey: 'test-key-not-real', fetchFn: upstreamStub(calls), clientId: 'a' });
  assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.equal(r.body.coin.id, 'usd-coin');
  assert.ok(calls.length >= 3);
  assert.ok(!JSON.stringify(r.body).includes('test-key-not-real'));
});

test('proxy: per-mint cache avoids repeat upstream coin call', async () => {
  _resetStateForTests(); const calls = []; const stub = upstreamStub(calls);
  await handleCoinGeckoProxy({ mint: MINT, apiKey: 'test-key-not-real', fetchFn: stub, clientId: 'b', now: 1000 });
  const n = calls.length;
  const r2 = await handleCoinGeckoProxy({ mint: MINT, apiKey: 'test-key-not-real', fetchFn: stub, clientId: 'b', now: 2000 });
  assert.equal(r2.body.cached, true); assert.equal(calls.length, n);
});

test('proxy: rate limit 30/min per client', async () => {
  _resetStateForTests(); const stub = upstreamStub([]);
  let last;
  for (let i = 0; i < 31; i++)
    last = await handleCoinGeckoProxy({ mint: MINT, apiKey: 'test-key-not-real', fetchFn: stub, clientId: 'flood', now: 5000 + i });
  assert.equal(last.status, 429); assert.equal(last.body.error, 'rate_limited');
});

test('proxy: upstream 404/500 -> generic error, no key/body echo', async () => {
  _resetStateForTests();
  const r404 = await handleCoinGeckoProxy({ mint: MINT, apiKey: 'test-key-not-real', clientId: 'c',
    fetchFn: async () => ({ ok: false, status: 404, json: async () => ({ secret: 'test-key-not-real' }) }) });
  assert.equal(r404.status, 404); assert.ok(!JSON.stringify(r404.body).includes('test-key-not-real'));
  _resetStateForTests();
  const r500 = await handleCoinGeckoProxy({ mint: MINT, apiKey: 'test-key-not-real', clientId: 'c',
    fetchFn: async () => { throw new Error('boom test-key-not-real'); } });
  assert.equal(r500.status, 502); assert.ok(!JSON.stringify(r500.body).includes('test-key-not-real'));
});

test('proxy CORS: only allowlisted origins reflected', () => {
  assert.equal(corsHeaders('https://omooii.github.io')['access-control-allow-origin'], 'https://omooii.github.io');
  assert.deepEqual(corsHeaders('https://evil.example'), {});
  assert.deepEqual(corsHeaders(undefined), {});
});

// Frontend: backend bundle used when configured; public fallback on failure.
function frontendStub({ backendOk }) {
  const now = new Date().toISOString();
  return async (url, opts = {}) => {
    if (url.includes('/api/coingecko')) {
      if (!backendOk) return { ok: false, status: 503, json: async () => ({ ok: false }) };
      return { ok: true, json: async () => ({ ok: true, coin, trending: { coins: [], categories: [{ name: 'Meme' }] },
        categories: [{ id: 'solana-meme-coins', market_cap: 1e9, market_cap_change_24h: 1, volume_24h: 1e8, updated_at: now }] }) };
    }
    if (url.includes('api.coingecko.com')) {
      if (url.includes('trending')) return { ok: true, json: async () => ({ coins: [], categories: [] }) };
      if (url.includes('categories')) return { ok: true, json: async () => [{ id: 'solana-meme-coins', market_cap: 1e9, market_cap_change_24h: 1, volume_24h: 1e8, updated_at: now }] };
      return { ok: true, json: async () => coin };
    }
    if (url.includes('geckoterminal')) return { ok: true, json: async () => ({ data: [{ attributes: { name: 'SOL / USDC', pool_created_at: '2024-01-01T00:00:00Z', reserve_in_usd: '15000000', volume_usd: { h24: '70000000' }, transactions: { h24: { buys: 1000, sells: 900 } } } }] }) };
    if (url.includes('jup.ag')) return { ok: true, json: async () => ({ outAmount: '1', priceImpactPct: '0' }) };
    if (url.includes('rdap.org')) return { ok: true, json: async () => ({ events: [{ eventAction: 'registration', eventDate: '1999-04-09T04:00:00Z' }] }) };
    if (url.includes('mainnet-beta')) { const b = JSON.parse(opts.body || '{}');
      if (b.method === 'getTokenLargestAccounts') return { ok: true, json: async () => ({ result: { value: [{ uiAmount: 100 }] } }) };
      if (b.method === 'getTokenSupply') return { ok: true, json: async () => ({ result: { value: { uiAmount: 10000 } } }) };
      return { ok: true, json: async () => ({ result: { value: { data: { parsed: { info: { mintAuthority: null, freezeAuthority: null, decimals: 6, extensions: [] } } } } } }) }; }
    throw new Error('unexpected ' + url);
  };
}

test('frontend uses backend bundle and labels Analyst source', async () => {
  const t = await fetchCoinGecko(MINT, frontendStub({ backendOk: true }), { backendUrl: 'https://longtail.example.vercel.app' });
  assert.equal(t.symbol, 'USDC');
  assert.match(t.source, /Analyst API via secure backend proxy/);
  assert.equal(t.ecosystemHeat.verified, true);
});

test('frontend falls back to public API when backend fails', async () => {
  const t = await fetchCoinGecko(MINT, frontendStub({ backendOk: false }), { backendUrl: 'https://longtail.example.vercel.app' });
  assert.equal(t.symbol, 'USDC');
  assert.match(t.source, /public API \(no key\)/);
});
