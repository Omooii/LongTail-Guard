# Long Tail submission package — LongTail Guard
- Title: LongTail Guard — Sign or Block
- Track fit: AI Agents (also Trading and Financial Markets)
- Live demo: https://omooii.github.io/LongTail-Guard/ (backend https://tail-guard.vercel.app, Analyst active; agent endpoint GET https://tail-guard.vercel.app/api/guard?mint=<mint>)
- Repo: https://github.com/Omooii/LongTail-Guard
- Video: https://youtube.com/shorts/xP66Y5hmwgM
- Built during hackathon: entire app built 9 Dec 2026 after Tatang approved
  the sign-or-block action; no prior code reused.
- UI input labelled **Token mint address (bukan wallet address)** with helper
  to paste the Solana token mint — no wallet connect needed.
- CoinGecko: public API /coins/solana/contract/{mint} + /search/trending;
  optional secure Vercel backend proxy (api/coingecko.js) for Analyst data:
  key only in COINGECKO_API_KEY env, sent server-side as x-cg-pro-api-key to
  pro-api.coingecko.com, mint validation + rate limit + cache + CORS
  allowlist + fail-closed, never exposed to browser/repo; frontend falls
  back to public API labelled as such.
  Prominent token risk warning first; total risk = 70% market + 20% weighted
  media analysis (watchlist 30, sentiment 20, official links/social/dev 20,
  categories 15, rank/trending 15; missing = 0/unknown, unknown token blocked);
  attribution in UI/README. API claim/profile/submit: Tatang manual steps,
  claim deadline 13 Dec 06:59 WIB, submit deadline ~16 Dec 06:59 WIB.
- Latest data per signal: source, timestamp/freshness, confidence, coverage;
  stale/missing critical data fails closed. Sell simulation (Jupiter quote),
  holder concentration, pool age, website age (RDAP), fake-media indicators,
  sudden liquidity/sell-pressure warnings — indicators labelled, unavailable
  labelled unverified.
- Solana ecosystem heat/memecoin trend: CoinGecko public categories +
  trending, weights 35/20/20/25, 10% of total risk as hype/FOMO context (not
  safety proof, cannot unblock unknown), source/time labelled; Solana
  Ecosystem category null data on CoinGecko labelled honestly.
- Data integrity: cross-source checks (CoinGecko vs GeckoTerminal vs Jupiter
  vs Solana RPC vs RDAP), conflicts/manipulation/stale downgrade confidence,
  media capped at 40 on manipulation indicators — hype is not safety.
- Explicit warnings: website/domain, honeypot indicators (not confirmed,
  sellability untested), mint/freeze authority via Solana RPC when verifiable,
  thin liquidity, unknown token; each labelled verified/indicator/unverified.
- Honest limits: demo receipt (ephemeral key, no funds/mainnet), liquidity
  depth proxy labelled, risky preset labelled demo scenario.

- Audit fixes: critical on-chain/sell signals force BLOCK/CAUTION, weights
  70/20/10, receipt expiry + honest self-signed trust limit, 8s fetch
  timeouts, AI-agent GET /api/guard JSON endpoint, ?mint= deep link,
  copy/export receipt, CI workflow local only (403 on push), tests 74/74.
  Remaining fixes: Pages defaults to live Vercel backend, Solana RPC
  fallbacks with 429/timeout fall-through, /api/guard rate-limited even
  without API key; cache/rate state honestly per-instance in-memory.
- Visual hook (11 Dec 2026): The Tail Gate — the token walks past six
  real checkpoints (authority, holders, liquidity, exit route, pool/domain
  age, media/data) coloured by its actual warnings; SIGN opens the gate,
  CAUTION half-opens, BLOCK stays shut at cap 0. Pure reflection of the
  guard result, reduced-motion respected, no new claims.
- Demo presets: Wrapped SOL primary Healthy; USDC labelled regulated /
  active authority, expected CAUTION (active mint/freeze authority).
