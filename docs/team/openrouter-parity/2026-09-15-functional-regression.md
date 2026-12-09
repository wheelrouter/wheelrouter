# Functional regression — 2026-09-15

User requested continuing functional testing after the architecture/naming discussion. This run tested the existing working tree; no product changes, release, deployment, external paid inference, or Stripe payment were performed.

## Results

| Layer | Result | Evidence and scope |
| --- | --- | --- |
| Focused Vitest regression | 15 files / 131 tests passed | Chat handler helpers, provider adapters, tool passthrough, stream framing/evidence, cost simulator, authentication, guardrails, token reservations, unknown-cost readiness, workspaces, wallet session refresh. |
| Streaming lifecycle with PostgreSQL | 5 scenarios passed | Cancellation, partial usage, complete usage without DONE, upstream error, normal completion. Cancellation closes the upstream socket; interrupted outcomes retain unknown cost and pending reconciliation; repeated finalization does not rewrite the original outcome. |
| Tool roundtrip with PostgreSQL | 12 scenarios passed | OpenAI and Anthropic adapters: JSON/SSE, single/parallel tools, two-turn results. Missing usage/DONE remains pending with no fabricated zero-cost debit. External network explicitly disabled by the harness. |
| Platform billing with PostgreSQL | 10 scenarios passed | Four successful priced requests, each with four concurrent settlement replays and a conflicting replay check. One debit per generation; test-only credit cannot fund live-mode inference; ambiguous upstream outcomes retain reservations; never-dispatched work releases its reservation. |
| Generation/ledger ownership | 12 assertions passed | Owner can read the exact generation/debit; another account cannot read or submit feedback for it; feedback authorization, unknown-generation handling, fixture cleanup pass. |
| Local HTTP runtime | 3 checks passed | Health returns 200. Unauthenticated `/v1/chat/completions` and `/api/labs/cost-history` return 401. Cost history returns `Cache-Control: private, no-store`. |
| Browser runtime | Passed for the interactions below | Real local application in Codex in-app browser, signed out; no mocked browser API responses. |

## Browser interactions

- `/labs/simulate-price?locale=en`: source history requires sign-in; selecting DeepSeek V3.2 adds a comparison chip; Clear removes it; Run Simulation remains disabled without authenticated history.
- Models navigation loads the interactive directory without a dynamic-import error. Exact search for `~deepseek/deepseek-pro-latest` yields one article and opens the matching detail.
- Alias detail displays LATEST and links its current target, preserves the alias in TypeScript/Python examples, and correctly marks session callability unverified.
- Python SDK tab switches the displayed example. Playground drawer opens with the correct model in its outgoing links and closes successfully.

## Isolation and commands

Created local database `agw_functional_20260915_test` on PostgreSQL loopback port 55479 and applied the existing migrations 0000–0085. Stream, billing and ownership scripts ran sequentially against that dedicated database. Tools used the existing dedicated `agw_tools_20260915_test` database and completed its fixture cleanup. No preview user/wallet data was modified. PostgreSQL and handler/adapter calls are real; provider responses are controlled loopback fixtures, not actual vendor certification.

```sh
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_functional_20260915_test node --import tsx scripts/check-stream-cancellation-postgres.ts
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_functional_20260915_test node --import tsx scripts/check-chat-billing-postgres.ts
TOOLS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_tools_20260915_test node --import tsx scripts/check-tool-calling-postgres.ts
DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_functional_20260915_test node --import tsx scripts/smoke/generation-billing-ownership.ts
```

Local logs: `/tmp/agw-functional-20260915-{migrations,stream,billing,tools,access,ownership}.log`. The billing log includes intentionally induced loopback socket errors; the script exits 0 and its final 10 results pass. The first 94 Vitest results were captured in the tool output, while the access log contains the remaining 37 tests.

## Still open

- No assertion that hundreds of public catalog models are directly callable. Real vendor credentials, endpoint eligibility and per-capability live acceptance remain separate.
- This run does not reproduce or explain the earlier intermittent real Chat stream failure.
- Authenticated Cost Simulator Run against real account history remains unverified in browser. Its calculation and scope regressions pass; this browser run was signed out.
- Real commercial paid-provider billing, actual Stripe test Checkout/webhook completion, production OAuth and production deployment remain unverified by this run.
- The architecture review's possible slow observability sink delay was not reproduced or fixed here. No detached asynchronous delivery workaround was introduced.
- No full release gate or build repeated, because no product code changed. Existing public-discovery contract discrepancies are not declared resolved.
