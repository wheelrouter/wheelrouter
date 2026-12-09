# Controlled tool-calling round trips — 2026-09-15

M1 C03 now has a real authenticated Chat handler → provider adapter → loopback
HTTP provider → application tool execution → second Chat request check. This is
controlled protocol certification, **not commercial provider certification or
gateway execution of server tools**.

## Harness and scope

`scripts/check-tool-calling-postgres.ts` uses the real
`handleChatCompletionsApiPost`, `runWithRequestDatabase`, request validation,
routing, OpenAI/Anthropic adapters, SSE reader, and usage/settlement persistence.
It accepts only explicit `TOOLS_TEST_DATABASE_URL` values naming a loopback
`agw_tools_*_test` database. A MockAgent blocks HTTP networking except the
fixture server's random `127.0.0.1` port. Credentials and users are generated
fixtures, not preview or provider-account credentials.

The dedicated `agw_tools_20260915_test` database on loopback port 55479 was
created and migrated through existing migration 0084. No schema change was
required. Each scenario uses a separate UUID owner so intentional unknown-cost
holds do not block later cases through the real account quota policy. Teardown
uses the existing fixture-user helper; final user, inference-request, and ledger
counts were all zero. Shared preview data/configuration and production were not
modified.

| Exact gateway model / adapter | JSON single | JSON parallel | SSE single | SSE parallel |
| --- | --- | --- | --- | --- |
| `openai/gpt-4.1-mini` / OpenAI compatible | pass | pass | pass | pass |
| `anthropic/claude-sonnet-5` / Anthropic Messages | pass | pass | pass | pass |

Each case completes two rounds, with distinct generation IDs. The first response
requests one or two `sum` functions; the application validates integer arguments
and evaluates the pure local function. Tool results are deliberately returned in
reverse order, retaining their `tool_call_id`; the controlled provider verifies
the assistant calls and matches each result by ID before returning `sum=5` or
`sum=5,18`. SSE arguments are split and interleaved across tool indexes. HTTP
writes also split the SSE data into small pieces; network coalescing is allowed.

The harness checks schema/tool choice/parallel controls at the actual upstream
HTTP boundary. Both rounds' usage matches the persisted records (16 and 17
tokens, 33 total); each generation settles with exactly one debit. Four
additional SSE cases cover missing usage and missing terminal evidence for both
adapters. All retain pending accounting, `null` cost, and zero final debits.
There are **20 loopback provider dispatches per successful harness run**.

## Defects found and fixed

1. The first Anthropic tool request failed before dispatch with HTTP 400
   `provider_route_unavailable`. Ranked checks considered stale central
   capabilities, model parameter filtering, and data/availability policy. A
   minimal capability test passed without tools but failed with tools for both
   JSON and SSE: `gatewayProviders.anthropic.features.tools` was still false.
   This predates the implemented streamed-tool adapter (commit `39a0dba`). The
   current M1 matrix calls C03 implemented/pending verification; no separate
   commercial-certification activation gate was found. The declaration now
   matches the implemented adapter. Unrelated provider and structured-output
   capability restrictions remain unchanged.
2. Once routing reached the provider, `parallel_tool_calls:false` was missing
   Anthropic's required inverse `disable_parallel_tool_use:true` mapping.
   Ranked checks distinguished adapter omission, generic passthrough stripping,
   and named-choice overwriting. Direct adapter regressions failed for both
   booleans, confirming the adapter omission. The adapter now applies the inverse
   flag to auto/required/named choices, and defaults omitted choice to auto only
   when tools and an explicit parallel preference exist. `none` gets no invalid
   extra field; tool-less requests do not acquire a tool choice.

The capability regression went red before the metadata fix; the parallel
regression went red before the adapter fix. The original authenticated
two-round loop then passed all 12 scenarios. These fixes do not add automatic
tool execution or retries. No claims are made for other model/provider,
structured-output, strict `require_parameters`, Worker-hosted, BYOK, or real
paid upstream combinations.

## Verification

```sh
TOOLS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_tools_20260915_test node --import tsx scripts/check-tool-calling-postgres.ts
```

Focused regression: 6 files / 79 tests passed:

- `src/lib/ai/provider-capability-policy.test.ts`: 6
- `src/lib/ai/providers/anthropic-tool-calling.test.ts`: 18
- `src/lib/ai/providers/anthropic-streaming-tool-calls.test.ts`: 3
- `src/lib/provider-adapters/tool-calling-passthrough.test.ts`: 3
- `src/lib/routing-policy/provider-routing.test.ts`: 40
- `src/lib/provider-adapters/chat-completions.server.test.ts`: 9

Script typecheck and diff checks passed. A test-only tuple inference error found
by application typecheck was corrected before integration. No production
migration, publication, or external model call was performed.
