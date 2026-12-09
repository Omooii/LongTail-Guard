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
- Tests 61/61 (incl. proxy: no-key 503, invalid mint 400, key header-only
  never in response/errors, cache, rate limit, CORS allowlist, frontend
  backend use + public fallback): mint validation, sign/block paths, unknown fail-closed, volatility,
  receipt sign/verify + tamper rejection, CoinGecko mapping + error path, media
  weights/strong/weak/missing/trending, warning-before-input UI order.
- Backend proxy (api/coingecko.js): COINGECKO_API_KEY read from env only,
  sent as x-cg-pro-api-key header server-side to pro-api.coingecko.com;
  never logged/returned/echoed; generic upstream errors; .env gitignored,
  .env.example placeholder only. Deploying it + entering the key in Vercel
  is Tatang's manual step; until then the public demo runs keyless.

- External audit 9 Dec verified/fixed: critical-signal BLOCK/CAUTION forcing,
  70/20/10 weights, receipt expiry/canonical/trust limit, fetch timeouts,
  proxy IP/eviction, /api/guard agent endpoint, ?mint= + copy/export; CI workflow local only, push blocked 403.
  Tests 61/61. Remaining: backend deploy + key entry (Tatang), Pages backend
  URL unset, no Ed25519/devnet memo, per-instance cache not durable.
