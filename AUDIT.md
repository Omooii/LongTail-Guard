# Audit (AI-assisted self-audit, 9 Dec 2026 — not an independent auditor)
- No wallet connection, no private keys, no funds, no mainnet signing. Receipt
  key is ephemeral, generated per receipt, never persisted.
- Fail-closed: invalid mint, unknown token, or CoinGecko error → BLOCK, cap 0.
- XSS: API/demo strings are HTML-escaped before insertion (esc()).
- No secrets in repo; .env.example is placeholder only. No analytics/tracking.
- Risk heuristic is transparent in guard.js; liquidity proxy and demo preset
  are labelled in UI and README — no fabricated live data.
- Media analysis uses only legitimate public CoinGecko fields (watchlist,
  sentiment votes, links, categories, rank, trending); no API key, no scraping
  of social platforms, no fabricated followers/engagement. Missing = 0/unknown.
- Honeypot is never claimed confirmed: indicators only, sellability untested.
  Authority claims only when Solana RPC jsonParsed verifies them; RPC failure
  is labelled unverified, not safe. Domain listing is not proof of ownership.
- Provenance: every signal carries source/observedAt/freshness/confidence/
  coverage; stale/missing critical signals BLOCK. Jupiter quote is not an
  executed sell; holder largest accounts may be pools/CEX; pool coverage is
  returned top pools only; RDAP may be unavailable for some TLDs.
- Ecosystem heat: public CoinGecko categories/trending only, 10% hype context,
  never safety proof, unverified when unavailable; Solana Ecosystem category
  null values are not invented.
- Data integrity: conflicts/manipulation/stale/proxy downgrade confidence;
  manipulation caps media score (hype != safety); provenance per signal.
- Tests 66/66 (incl. proxy: no-key 503, invalid mint 400, key header-only
  never in response/errors, cache, rate limit, CORS allowlist, frontend
  backend use + public fallback): mint validation, sign/block paths, unknown fail-closed, volatility,
  receipt sign/verify + tamper rejection, CoinGecko mapping + error path, media
  weights/strong/weak/missing/trending, warning-before-input UI order.
- Backend proxy (api/coingecko.js): COINGECKO_API_KEY read from env only,
  sent as x-cg-pro-api-key header server-side to pro-api.coingecko.com;
  never logged/returned/echoed; generic upstream errors; .env gitignored,
  .env.example placeholder only. Deployed live at https://tail-guard.vercel.app
  with Analyst key active server-side (verified via /api/guard source label);
  GitHub Pages defaults LONGTAIL_BACKEND_URL to that origin.

- External audit 9 Dec verified/fixed: critical-signal BLOCK/CAUTION forcing,
  70/20/10 weights, receipt expiry/canonical/trust limit, fetch timeouts,
  proxy IP/eviction, /api/guard agent endpoint, ?mint= + copy/export; CI workflow local only, push blocked 403.
  Tests 66/66 after remaining fixes: Pages backend URL set to live Vercel
  origin, Solana RPC fallbacks (mainnet-beta -> PublicNode -> mainnet,
  5s timeout, 429/error fall-through), /api/guard rate-limited in no-key
  mode too. Remaining honest limits: no Ed25519/devnet memo; cache/rate
  Map is per-serverless-instance in-memory (resets on cold start, not
  shared across workers, not durable); CI workflow push still 403.

- Demo label fix: Wrapped SOL primary Healthy preset; USDC regulated/active authority expected CAUTION; WSOL sell quote routed to USDC.
