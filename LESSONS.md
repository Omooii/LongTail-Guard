# Lessons learned
- Strong action first: sign-or-block is visible in one tap; a read-only risk dashboard would be weaker.
- Fail closed on unknown mint/API failure; never invent market data.
- Label proxies and demo scenarios honestly; receipt is demo-only, no funds/mainnet signing.
- Packaging matters: tests, audit, screenshot, submission notes, and live link must match.
- Visual hook lesson (11 Dec 2026): competitor SHED showed data as a memorable scene; answer with our own metaphor (Tail Gate checkpoints) bound to real warnings, never decoration or copied imagery. QA also caught the risky preset mint failing base58 validation before reaching the demo scenario — preset mints now regression-tested.
