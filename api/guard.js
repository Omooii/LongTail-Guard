// AI-agent endpoint: GET /api/guard?mint=<solana mint>
// Returns JSON decision/risk/warnings/receipt-payload. No wallet, no funds.
// Uses Analyst data via the secure proxy core when COINGECKO_API_KEY is set
// (key server-side only, never returned); otherwise public CoinGecko data.
import { validMint, fetchCoinGecko, scoreToken, receiptPayload } from '../guard.js';
import { handleCoinGeckoProxy, corsHeaders, rateLimited } from './coingecko.js';

export async function handleGuard({ mint, apiKey, fetchFn = fetch, clientId = 'unknown', now = Date.now() } = {}) {
  if (!validMint(mint || '')) return { status: 400, body: { ok: false, error: 'invalid_mint', decision: 'BLOCK', capSol: 0 } };
  // Rate-limit in ALL modes, including no-API-key public mode (previously the
  // public path bypassed the proxy limiter entirely). Per-instance best-effort.
  if (!apiKey && rateLimited(clientId, now))
    return { status: 429, body: { ok: false, error: 'rate_limited', decision: 'BLOCK', capSol: 0 } };
  const m = mint.trim();
  let backendUrl = '';
  let fn = fetchFn;
  if (apiKey) {
    backendUrl = 'https://guard.internal';
    fn = async (url, opts) => {
      if (String(url).startsWith(backendUrl + '/api/coingecko')) {
        const r = await handleCoinGeckoProxy({ mint: m, apiKey, fetchFn, clientId });
        return { ok: r.status === 200, status: r.status, json: async () => r.body };
      }
      return fetchFn(url, opts);
    };
  }
  let token;
  try { token = await fetchCoinGecko(m, fn, { backendUrl }); }
  catch { token = { known: false }; }
  const s = scoreToken(token);
  return { status: 200, body: {
    ok: true, mint: m, symbol: token.symbol || null, known: !!token.known,
    decision: s.decision, risk: s.risk, marketRisk: s.marketRisk, weights: s.weights || null,
    capSol: s.capSol, criticalSignals: s.criticalSignals || [],
    media: { score: s.media.score, label: s.media.label },
    ecosystemHeat: s.ecosystemHeat?.verified ? { score: s.ecosystemHeat.score, label: s.ecosystemHeat.label } : { verified: false },
    integrity: { confidence: s.integrity.confidence, conflicts: s.integrity.conflicts, manipulationIndicators: s.integrity.manipulationIndicators },
    warnings: s.warnings, reasons: s.reasons, signals: token.signals || [],
    source: token.source || 'unknown — fail-closed',
    receiptPayload: s.decision === 'BLOCK' ? null : receiptPayload({ mint: m, symbol: token.symbol, decision: s.decision, risk: s.risk, mediaScore: s.media.score, capSol: s.capSol, source: token.source }),
    note: 'Demo guard only: no funds, no mainnet signing, not financial advice. Receipt payload is unsigned here; browser demo signs an ephemeral self-signed receipt (integrity/expiry only, not issuer identity).',
  } };
}

export default async function handler(req, res) {
  const cors = corsHeaders(req.headers?.origin, process.env.ALLOWED_ORIGINS);
  for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
  res.setHeader('cache-control', 'private, max-age=30');
  res.setHeader('x-content-type-options', 'nosniff');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  const mint = req.query?.mint;
  const clientId = clientIp(req);
  const { status, body } = await handleGuard({
    mint: Array.isArray(mint) ? mint[0] : mint,
    apiKey: process.env.COINGECKO_API_KEY, clientId,
  });
  return res.status(status).json(body);
}
export function clientIp(req) {
  const h = req.headers || {};
  const first = v => String(v || '').split(',')[0].trim();
  // Vercel-set headers first (harder for clients to spoof than x-forwarded-for).
  return first(h['x-vercel-forwarded-for']) || first(h['x-real-ip']) || first(h['x-forwarded-for']) || req.socket?.remoteAddress || 'unknown';
}
