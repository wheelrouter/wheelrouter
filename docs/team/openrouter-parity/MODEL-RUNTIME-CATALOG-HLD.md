# HLD: Extensible Runtime Model Catalog

- Date: 2026-07-16
- Status: Implemented tracer; architecture review required
- Owner: System architecture
- Requirement source: `MODEL-RUNTIME-CATALOG-PRD.md`

## 1. Context and boundaries

```text
Gateway API key
  -> auth (account / workspace / allowedModels)
  -> callable catalog registry
       -> static source (18 verified local models)
       -> OpenRouter runtime source
            -> scoped encrypted BYOK credential
            -> GET /api/v1/models/user
            -> validation + local policy + TTL cache
  -> exact GatewayModel
  -> provider route attempts (BYOK only for OpenRouter)
  -> OpenRouter /chat/completions
  -> usage/generation evidence (no local credit debit for external BYOK)
```

The registry is provider-neutral. A source implements one interface and returns
normalized `GatewayModel` objects. Model list, model count, request validation,
readiness, and dispatch consume the same callable catalog so the UI/API cannot
advertise a runtime model that the resolver cannot find.

## 2. Module allocation

| Module                                              | Responsibility                                             | Must not do                              |
| --------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------- |
| `ai/runtime-model-catalog.ts`                       | Provider-neutral context/source interfaces                 | Import DB or provider SDKs               |
| `ai/runtime-model-catalog.server.ts`                | Compose static and runtime sources; local-wins dedupe      | Expose secrets or embed OpenRouter rules |
| `ai/runtime-model-sources/openrouter.server.ts`     | Scoped credential lookup, `/models/user`, mapping, cache   | Fall back to a shared platform key       |
| `byok.server.ts`                                    | Account/workspace/API-key credential policy and decryption | Return credentials to browser code       |
| `ai/model-list.server.ts` / `model-count.server.ts` | Authenticated API projection and filters                   | Maintain a second catalog                |
| `ai/chat-completions*.server.ts`                    | Async runtime resolution and request orchestration         | Treat discovery-only rows as callable    |
| `ai/providers/index.server.ts`                      | Build credential-only OpenRouter attempts                  | Add a null/shared attempt                |
| `provider-adapters/chat-completions.server.ts`      | OpenAI-compatible upstream transport                       | Read `OPENROUTER_API_KEY` without BYOK   |

## 3. Data and identity model

No model rows are persisted in this tracer. Runtime rows are derived facts tied
to an encrypted credential and cached in process memory. Cache keys contain the
upstream base URL and credential record ID, never the plaintext secret.

The current implementation represents `discovered` in the separate public
snapshot and derives `eligible` runtime rows per request. It does not yet bind
request/usage facts into catalog live evidence or persist a unified model
lifecycle table.
If durable synchronization is added later, it must tombstone disappeared rows
and preserve source/version/observed-at evidence rather than destructively
deleting history.

The HTTP contract makes these stages explicit. `/api/discovery/models` attaches
public-scoped `catalog_evidence` to every row and reports its exact snapshot
count basis. `/api/models/callable` attaches Workspace-scoped eligibility
evidence after Workspace and BYOK policy evaluation and reports the post-source
eligibility, pre-deduplication input count plus returned count. Both use source
observation timestamps rather than request time.
The runtime cache stores the original upstream fetch time with its rows; a cache
hit never rewrites that observation time. Count evidence records the applied
policy stages plus input, exact-ID deduplication, and returned rows. Historical
public snapshots that did not retain raw pre-union row totals publish `null`
for those values rather than inventing zero.
`live_verified` is nullable: `null` means unknown, not false or zero. A future
non-null value must reference a recorded successful gateway request and include
model, provider, generation, usage-event and provider-request receipt
identities, `verified_at`, a maximum age, and `fresh`/`stale` status computed
from the current time and `verified_at`. Public
discovery responses must never contain Workspace live evidence.

The public `/models` presentation layer composes the snapshot with the
authenticated, evidence-backed callable response through a pure exact-ID union.
Signed-out, failed, legacy, or evidence-less callable responses remain
unavailable; the static registry alone cannot produce an eligible or verified
badge. This client display composition does not feed `/v1/models`, provider
routing, billing, or policy checks.

The effective policy is the intersection of:

1. authenticated gateway key ownership;
2. account/workspace membership and active credential state;
3. credential-level `allowedModels`;
4. upstream `/models/user` visibility;
5. supported capability and pricing validation.

The session callable endpoint currently derives a first-party key identity but
does not load or apply a gateway API-key `allowedModels` filter, so its
`filters_applied` metadata must not claim that stage.

If the same ID exists in static and remote catalogs, the verified static model
wins. If multiple scoped credentials return the same remote ID, the result is
deduplicated by ID; dispatch still follows credential ordering and fallback
policy rather than leaking a key into the catalog object.

## 4. Availability and failure behavior

| State                             | Catalog behavior                     | Chat behavior                                                    |
| --------------------------------- | ------------------------------------ | ---------------------------------------------------------------- |
| No auth context                   | Static only; zero remote I/O         | Normal static routing                                            |
| Auth, no OpenRouter BYOK          | Static only; zero OpenRouter I/O     | Runtime ID is unknown/fails validation                           |
| BYOK catalog healthy              | Static + eligible runtime union      | Credential-only OpenRouter route                                 |
| Catalog timeout/non-2xx/malformed | Static fallback; remote rows omitted | Previously cached rows remain only until TTL; no shared fallback |
| BYOK rejected during inference    | Provider error/recovery evidence     | No platform-key retry                                            |

Remote catalog failures are isolated per credential. One failing credential does
not discard eligible rows returned by another authorized credential.

## 5. Non-functional requirements

- Security: server-only imports, encrypted credentials, HTTPS required except
  loopback test servers, no secret in cache key/output/logs.
- Performance: 8-second per-request timeout and five-minute per-credential
  cache; anonymous traffic never loads the provider source.
- Scalability: registry/source abstraction supports additional upstream catalog
  providers without growing the static array or branching every consumer.
- Consistency: list and count use the same composed catalog; request resolution
  uses the same model identity.
- Billing safety: external BYOK skips only local cost preauthorization/debit;
  usage and estimated upstream cost facts remain auditable.
- Money safety: upstream decimal-string prices are parsed only for runtime
  display and estimates; integer micro-USD ledger records remain authoritative.
- Compatibility: static model behavior and anonymous response shapes do not
  change.
- Information architecture: `/models` is canonical; `/models/reference` is a
  legacy redirect, not a second source of truth.

## 6. Threat model highlights

- Cross-workspace key use: prevented by scoped credential query and policy.
- Catalog cache confused-deputy: cache keyed by credential ID; allowedModels is
  reapplied on every read.
- SSR/client secret leak: runtime source and BYOK imports live in `.server.ts`.
- Platform key accidental use: OpenRouter adapter rejects missing
  `apiKeyOverride` even if an environment key exists.
- Catalog poisoning: rows require unique IDs, supported modality, non-expiry,
  finite non-negative prompt/completion prices, and normalized parameter names.

## 7. Architecture decision and review gate (DR2)

Decision: ship the first source as user BYOK-only. A platform-funded OpenRouter
route requires a separate ADR covering streaming terminal usage, missing-cost
reconciliation, wallet settlement, margin, and failure quarantine.

DR2 must verify module boundaries, policy intersection, zero-shared-fallback,
cache isolation, and billing behavior. Two independent zero-regression reviews
are still required before marking architecture locked.
