// Secure CoinGecko Analyst proxy (Vercel serverless function).
// The API key is read ONLY from the COINGECKO_API_KEY environment variable
// (set it in Vercel Project Settings -> Environment Variables, never in chat
// or in this repo) and sent server-side as the x-cg-pro-api-key header to
// https://pro-api.coingecko.com/api/v3 . The key is never returned, logged,
// or echoed in errors. Fail-closed: no key / bad input / upstream error ->
// error response, no fabricated data (frontend then uses public fallback).
export const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
const CACHE_TTL_MS = 60_000;        // per-mint bundle cache
const SHARED_TTL_MS = 300_000;      // trending/categories cache (quota saver)
const RATE_LIMIT = 30;              // requests per client per minute
const RATE_WINDOW_MS = 60_000;

const cache = new Map();            // mint -> {at, body}
const sharedCache = new Map();      // name -> {at, data}
const rateState = new Map();        // clientId -> {windowStart, count}

export function _resetStateForTests() { cache.clear(); sharedCache.clear(); rateState.clear(); }
export function _stateSizesForTests(){return{cache:cache.size,shared:sharedCache.size,rate:rateState.size}}
// In-memory state is per serverless instance (best-effort only); prune expired
// entries and cap size so a warm instance cannot grow without bound.
function prune(now){
  for(const[k,v]of cache)if(now-v.at>=CACHE_TTL_MS)cache.delete(k);
  for(const[k,v]of sharedCache)if(now-v.at>=SHARED_TTL_MS)sharedCache.delete(k);
  for(const[k,v]of rateState)if(now-v.windowStart>=RATE_WINDOW_MS)rateState.delete(k);
  while(cache.size>500)cache.delete(cache.keys().next().value);
  while(rateState.size>5000)rateState.delete(rateState.keys().next().value);
}

// Exported so /api/guard is rate-limited even in no-API-key (public) mode.
// NOTE: this Map is per serverless instance only — it resets on cold start
// and is NOT shared across Vercel workers. Best-effort abuse damping, not a
// durable/global limit; a shared store (Redis/KV) would be needed for that.
export function rateLimited(clientId, now = Date.now()) { prune(now);
  const id = String(clientId || 'unknown');
  let s = rateState.get(id);
  if (!s || now - s.windowStart >= RATE_WINDOW_MS) { s = { windowStart: now, count: 0 }; rateState.set(id, s); }
  s.count += 1;
  return s.count > RATE_LIMIT;
}

async function upstream(path, apiKey, fetchFn) {
  const res = await fetchFn(`${PRO_BASE}${path}`, {
    headers: { accept: 'application/json', 'x-cg-pro-api-key': apiKey },
    signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
  });
  if (!res.ok) { const e = new Error('upstream'); e.status = res.status; throw e; }
  return res.json();
}

async function shared(name, path, apiKey, fetchFn, now) {
  const hit = sharedCache.get(name);
  if (hit && now - hit.at < SHARED_TTL_MS) return hit.data;
  try {
    const data = await upstream(path, apiKey, fetchFn);
    sharedCache.set(name, { at: now, data });
    return data;
  } catch { return hit ? hit.data : null; } // trending/categories are optional context
}

// Pure, testable core. Returns {status, body}. Never includes the key.
export async function handleCoinGeckoProxy({ mint, apiKey, fetchFn = fetch, clientId = 'unknown', now = Date.now() } = {}) {
  if (!apiKey) return { status: 503, body: { ok: false, error: 'backend_not_configured' } };
  if (typeof mint !== 'string' || !MINT_RE.test(mint.trim()))
    return { status: 400, body: { ok: false, error: 'invalid_mint' } };
  const m = mint.trim(); prune(now);
  if (rateLimited(clientId, now)) return { status: 429, body: { ok: false, error: 'rate_limited' } };
  const hit = cache.get(m);
  if (hit && now - hit.at < CACHE_TTL_MS) return { status: 200, body: { ...hit.body, cached: true } };
  let coin;
  try {
    coin = await upstream(`/coins/solana/contract/${encodeURIComponent(m)}`, apiKey, fetchFn);
  } catch (e) {
    // Generic errors only: upstream body/headers (and the key) are never echoed.
    if (e.status === 404) return { status: 404, body: { ok: false, error: 'token_not_found' } };
    if (e.status === 429) return { status: 429, body: { ok: false, error: 'upstream_rate_limited' } };
    return { status: 502, body: { ok: false, error: 'upstream_error' } };
  }
  if (!coin || typeof coin !== 'object' || !coin.id)
    return { status: 502, body: { ok: false, error: 'upstream_error' } };
  const [trending, categories] = await Promise.all([
    shared('trending', '/search/trending', apiKey, fetchFn, now),
    shared('categories', '/coins/categories?order=market_cap_change_24h_desc', apiKey, fetchFn, now),
  ]);
  const body = {
    ok: true, cached: false, fetchedAt: new Date(now).toISOString(),
    source: 'CoinGecko Analyst API via secure backend proxy (key server-side only)',
    coin, trending: trending || null, categories: categories || null,
  };
  cache.set(m, { at: now, body });
  return { status: 200, body };
}

const DEFAULT_ORIGINS = ['https://omooii.github.io'];
export function corsHeaders(origin, allowedEnv) {
  const allowed = (allowedEnv ? allowedEnv.split(',').map(s => s.trim()).filter(Boolean) : DEFAULT_ORIGINS);
  if (origin && allowed.includes(origin))
    return { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,OPTIONS', 'vary': 'Origin' };
  return {};
}

// Vercel Node serverless handler: GET /api/coingecko?mint=<solana mint>
export default async function handler(req, res) {
  const cors = corsHeaders(req.headers?.origin, process.env.ALLOWED_ORIGINS);
  for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
  res.setHeader('cache-control', 'private, max-age=60');
  res.setHeader('x-content-type-options', 'nosniff');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  const mint = req.query?.mint;
  const h=req.headers||{}; const first=v=>String(v||'').split(',')[0].trim();
  const clientId = first(h['x-vercel-forwarded-for']) || first(h['x-real-ip']) || first(h['x-forwarded-for']) || req.socket?.remoteAddress || 'unknown';
  const { status, body } = await handleCoinGeckoProxy({
    mint: Array.isArray(mint) ? mint[0] : mint,
    apiKey: process.env.COINGECKO_API_KEY, // env only — never hardcode, never log
    clientId,
  });
  return res.status(status).json(body);
}
