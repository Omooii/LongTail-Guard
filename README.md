# LongTail Guard — Sign or Block

🚨 **Token risk warning first:** thin liquidity, unknown mints, and weak media
footprint can mean a token is unsafe. Paste a Solana token mint — CoinGecko
market **plus weighted media analysis** scores the risk **before** any
signature: a healthy token earns a signed guard receipt with a safe position
cap; a risky or unknown token is **blocked before signing** — no receipt is
created. The block is the action.

![LongTail Guard sign-or-block demo](demo.svg)

Built during the CoinGecko × Superteam **Long Tail Hackathon** (Dec 2026),
AI Agents / Trading track fit. Solo builder: Tatang (AbiTatang).

## Demo flow (under 3 minutes)
**The Tail Gate** is the visual hook: the checked token walks a long-tail
road past six real checkpoints (authority, holders, liquidity, exit route,
pool/domain age, media/data), each coloured by the actual warnings for that
mint. SIGN opens the gate with the demo receipt, CAUTION half-opens it with
the small cap, BLOCK keeps it shut at cap 0 SOL. The scene is a pure
reflection of the guard result (`gate.js`), respects `prefers-reduced-motion`,
and adds no new claims.
Input is the **token mint address (bukan wallet address)** — paste the Solana
token mint, not a wallet address. **No wallet connect needed.**
1. Tap **Healthy: Wrapped SOL** (primary healthy preset; no mint/freeze
   authority) → live CoinGecko data → risk score → expected ✅ SAFE TO SIGN
   when live signals are clean → signed receipt → **Verify receipt** ✅.
   Live data can still downgrade any preset — the guard never guarantees SIGN.
2. Tap **Caution: USDC (active auth)** (regulated / active authority) → expected ⚠️ CAUTION: Circle's
   USDC legitimately keeps active mint + freeze authority, so the guard caps
   it instead of calling it SAFE TO SIGN. Holder concentration and RDAP
   domain age may show unverified on very large tokens (public RPC/RDAP
   limits); both are non-critical, so they lower confidence, not BLOCK.
3. Tap **Risky thin pool** → 🚨 risk reasons listed → ⛔ BLOCKED BEFORE SIGNING,
   cap 0 SOL, no receipt.
4. Tap **Unknown mint** → fail-closed block. Paste any real mint to check it live.

## How CoinGecko is used (core, not decoration)
- Live backend: https://tail-guard.vercel.app (Vercel, Analyst key active
  server-side). GitHub Pages demo defaults `LONGTAIL_BACKEND_URL` to that
  origin; public API `GET https://api.coingecko.com/api/v3/coins/solana/contract/{mint}`
  is the labelled fallback. Secure backend: `api/coingecko.js` (Vercel serverless)
  calls `https://pro-api.coingecko.com/api/v3` with the Analyst key sent
  server-side only as the `x-cg-pro-api-key` header. The key lives ONLY in
  the Vercel environment variable `COINGECKO_API_KEY` (Project Settings ->
  Environment Variables) — never in this repo, never in chat, never returned
  to the browser. Proxy guards: mint validation, 30 req/min/client rate
  limit, 60s per-mint cache (+5min trending/categories), CORS allowlist
  (`ALLOWED_ORIGINS`, default `https://omooii.github.io`), generic errors
  (upstream body/key never echoed), fail-closed 503 when unconfigured.
  Frontend uses the backend same-origin on Vercel and defaults to
  https://tail-guard.vercel.app on GitHub Pages/other hosts
  (`window.LONGTAIL_BACKEND_URL` overrides); any backend failure falls back
  to the public API, labelled as public in the UI. `/api/guard` is
  rate-limited (30/min/client) in ALL modes, including no-key public mode.
  Cache/rate-limit state is an in-memory Map PER serverless instance: it
  resets on cold start and is not shared across Vercel workers — best-effort
  abuse damping only, NOT a durable/global limit (needs Redis/KV for that).
  Solana RPC reads try public endpoints in order
  (api.mainnet-beta.solana.com -> solana-rpc.publicnode.com ->
  api.mainnet.solana.com), 5s timeout each; 429/5xx/network/JSON-RPC errors
  fall through to the next endpoint, fail-closed only if all fail.
- Price, market cap, 24h volume and 24h change drive market risk (70% of total).
- **Weighted media analysis (20% of total risk)**, public fields only, no key:
  watchlist/public interest 30, community sentiment votes 20, official
  links/social/developer presence 20, categories/ecosystem 15, market-cap
  rank / CoinGecko trending (`/search/trending`) 15. Weights sum to 100 and
  every component is shown with its evidence in the UI. Missing fields score
  0 and are flagged unknown — never invented; unknown media alone forces at
  least CAUTION, unknown token = fail-closed BLOCK.
- Honest limit: the coin endpoint has no Solana pool liquidity, so liquidity is
  a labelled market-cap depth proxy in the UI. The risky preset is a labelled
  demo scenario. Data attribution: **CoinGecko**.

## Solana meaning
The guard receipt binds mint, symbol, decision, risk, cap, data source and
timestamp, SHA-256 hashed and signed with an ephemeral in-browser demo key
(ECDSA P-256). It is a **devnet-style demo receipt**: no real funds, no mainnet
signing, key never stored. Production path: same payload as a Solana devnet
memo transaction signed by the user's wallet.

## Run
Static site, no build: open `index.html` via any static server.
Explicit warnings (each labelled verified / indicator / unverified):
website/domain risk (no homepage, non-HTTPS, punycode/IP host, exact-domain
check), honeypot **indicators only — never claimed confirmed, sellability not
tested**, mint/freeze authority verified on-chain via Solana public RPC
`getAccountInfo` jsonParsed when available (incl. Token-2022 extensions),
thin liquidity, and unknown token (fail-closed block).

Latest-data signals, each shown with source, observed timestamp/freshness,
confidence and coverage: CoinGecko market/media, GeckoTerminal pool
age/reserve, Jupiter 1-token sell quote (quote only), Solana RPC holder
concentration + mint/freeze authority, RDAP website domain age. Fake-media
and sudden-liquidity warnings are indicators only. Stale/missing
risk-critical signals (market, authority, pool, sell quote) fail closed:
BLOCK, cap 0.

Solana ecosystem heat / memecoin trend context (CoinGecko public
`/coins/categories` + `/search/trending`, no key): Solana Meme category 24h
change 35, Meme category change 20, Solana Meme turnover 20, trending
category context 25; heat contributes 10% of total risk as hype/FOMO context
only — hotter market raises risk, cold market never proves a token safe, and
heat can never unblock an unknown token. Source + observed timestamp shown;
CoinGecko's Solana Ecosystem category currently returns null market data, so
Solana Meme/Meme categories are used and the null is labelled, never invented.

Tests: `npm test` (Node built-in runner, 74 tests incl. proxy key-safety and UI mint-vs-wallet wording).

Data integrity principle: accurate, clean, unmanipulated data only.
CoinGecko is cross-checked against GeckoTerminal pool volume/reserve/price,
Jupiter sell quote, Solana RPC holders/authority, and RDAP domain age.
Conflicts, manipulation indicators (fake sentiment/trending, wash-volume),
stale/missing signals, and proxy liquidity downgrade the shown data
confidence (high/medium/low) with provenance/freshness per signal.
Manipulation indicators cap the media score at 40 — social hype never counts
as safety — and repeated manipulation/conflicts force at least CAUTION.

## Honest status
- Repo: https://github.com/Omooii/LongTail-Guard
- Video: https://youtube.com/shorts/xP66Y5hmwgM
- Live demo: https://omooii.github.io/LongTail-Guard/
- Not financial advice. Risk model is a transparent heuristic, not an audit of
  any token contract.

## Audit fixes (9 Dec 2026, external audit independently verified)
- Critical signals now affect score AND decision, not just warnings: no Jupiter
  sell route, Token-2022 permanentDelegate, or transfer fee >=50% force BLOCK;
  freeze/mint authority, transferHook, holder top-10 >50%, domain <30 days,
  pool <7 days force at least CAUTION. Transfer-fee % is read from Token-2022
  extension state when RPC exposes it.
- Consistent weights: market 70% + media 20% + ecosystem heat 10% = 100%;
  heat unverified renormalises market/media (77.8/22.2) and says so.
- Receipt: canonical JSON, 15-minute expiry, Node 18 WebCrypto fallback
  (`node:crypto`), engines >=18. Honest trust limit: ephemeral self-signed —
  proves payload integrity/expiry only, NOT issuer identity (no pinned key).
- All external fetches time out at 8s; UI shows multi-source progress,
  supports `?mint=<address>`, copy/export receipt JSON.
- AI-agent endpoint (Vercel): `GET /api/guard?mint=<mint>` returns JSON
  decision/risk/weights/warnings/signals; uses Analyst proxy core when
  `COINGECKO_API_KEY` is set server-side, else public data. Key never returned.
- Proxy: Vercel IP headers preferred over spoofable x-forwarded-for; in-memory
  cache/rate state pruned + capped (still per-instance best-effort, not durable).
- CI workflow prepared locally (Node 18/20/22) but NOT pushed: GitHub App returned 403 for workflow files.
- Remaining fixes (9 Dec 2026): Pages backend URL now defaults to the live
  https://tail-guard.vercel.app (Analyst active); Solana RPC endpoint
  fallbacks with 429/timeout fall-through; /api/guard rate-limited even
  without an API key. Tests 74/74.
- Still honest limits: receipt is ECDSA P-256 demo, not Ed25519/devnet Memo;
  cache/rate state is per-instance in-memory (not durable/shared); if ALL
  public RPC endpoints fail, authority/holder signals are unverified and
  critical-signal fail-closed BLOCK applies (labelled stale/missing).
- Demo labels aligned: Wrapped SOL is the primary Healthy preset; USDC is
  labelled regulated / active authority (expected CAUTION). Sell simulation
  quotes WSOL->USDC (WSOL->WSOL has no Jupiter route and false-BLOCKed SOL).
