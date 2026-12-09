# Implementation Plan and Delivery Record: Runtime Model Catalog

- Date: 2026-07-16
- Status: Tracer implemented and focused gates green; reviews/UAT pending
- Owner: AI Gateway lead + Plan agents

## 1. Work breakdown and dependencies

| Order | Slice                     | Dependency                           | Deliverable                                                   | Status                                 |
| ----- | ------------------------- | ------------------------------------ | ------------------------------------------------------------- | -------------------------------------- |
| 1     | Stability baseline        | Existing app                         | focused tests, full TypeScript, production build              | Passed                                 |
| 2     | Provider-neutral registry | 1                                    | source/context interfaces and local-first composition         | Implemented                            |
| 3     | Scoped OpenRouter source  | 2, encrypted BYOK                    | `/models/user` mapping, policy, timeout/cache                 | Implemented                            |
| 4     | Authenticated list/count  | 2-3                                  | same callable catalog in list and count                       | Implemented                            |
| 5     | Exact chat dispatch       | 2-3                                  | runtime resolution, BYOK-only route attempts, adapter         | Implemented                            |
| 6     | Billing safety            | 5                                    | external-BYOK preauthorization/debit boundary, usage evidence | DB runtime gate passed                 |
| 7     | Runtime smoke             | 4-6                                  | DB/session/fake-upstream vertical gate                        | Passed 15/15                           |
| 8     | Real-key/UAT              | 7, explicit credential authorization | current live count + one receipt + UI confirmation            | Pending                                |
| 9     | Milestone delivery        | reviews and all gates                | release notes, commit/PR/deploy                               | Authorized; release gates in progress  |

Parallel ownership is intentionally disjoint: Build Guardian owns compile/build;
Auth and Keys owns scope; Billing owns settlement evidence; Chat owns dispatch;
Scout owns public-contract comparison; the main agent owns the critical path.

## 2. Definition of done

- PRD AC-01 through AC-10 are traced to passing automated evidence.
- Full TypeScript and production build pass on the delivery revision.
- Fake-upstream application smoke proves authenticated list -> exact dispatch ->
  usage evidence -> cleanup with 300+ catalog rows.
- Real-key smoke, if authorized, proves the current live count and one receipt.
- DR1, DR2, interface review, test review, and UAT are recorded by their actual
  reviewers; no self-signed placeholders.
- Docs and OpenAPI describe only shipped behavior.
- Worktree artifacts and exact test fixtures are cleaned.

## 3. Delivery/operations notes

- No migration is required for runtime catalog rows.
- Rollback is code-only: disable the runtime source registration. Static models
  remain the fallback throughout.
- Monitor source latency, success/failure count, mapped/rejected row count, and
  cache hit rate without model prompts or secrets.
- Credential rotation/revocation takes effect on dispatch immediately through
  credential lookup; cached model visibility expires within five minutes.
- A provider outage reduces the visible runtime catalog but must not cause SSR
  500 or remove static models.

## 4. Current evidence (2026-07-16)

- Deterministic 305-row catalog fixture passes.
- No-credential/no-network and per-credential allow-list union pass.
- Expired, non-text, and invalid-price rows fail closed.
- Exact OpenRouter model forwarding and missing-BYOK failure pass.
- Runtime preflight preserves the exact model recovery link.
- Focused OpenRouter suite passed 86/86 tests.
- Full `tsc --noEmit --pretty false` and production `vite build` exited 0.
- The controlled production build completed, and the follow-up application
  runtime gate passed 15/15 assertions: 18 static/no-network without BYOK,
  323 callable rows after one scoped 305-row source, exact dynamic-model chat,
  exact persisted usage and route attempt, zero platform wallet/debit/ledger
  delta at a zero balance, and zero residue across ten table categories.
- The gate is registered as `smoke:openrouter-runtime-catalog` and
  `runtime-smokes:openrouter-runtime-catalog`; fixture request logs contain only
  method/path/model and a credential alias, never a token or prompt/body.
- The canonical 15-minute prompt and Roadmap now require the 300+ scalable
  catalog, DB/session/fake-upstream evidence, multi-agent ownership, and the
  complete PRD/HLD/LLD/API/test/delivery documentation gate. Both the aggregate
  heartbeat contract and focused runtime-catalog heartbeat contract pass.
- Public `/models` now unions the 344-row discovery snapshot with the 18-row
  verified local inventory by exact model id. The result is 350 unique display
  rows: 18 available and 332 discovery-only, with 12 overlapping ids. The
  snapshot remains client-fetched and isolated from unrelated SSR chunks.
- `/models/reference` is a compatibility redirect to `/models`. Compatibility
  APIs and provider routing remain callable-context-only and do not inherit
  discovery-only rows.
- Live OpenRouter callable count and real inference receipt are not yet claimed.

## 5. Known risks and next highest-value gate

The largest remaining risk is live credential/UAT evidence: the controlled
authenticated path is now proven, but no current OpenRouter eligible count or
real upstream receipt is claimed. Provider-routing body controls and
platform-funded OpenRouter settlement remain separate future slices and must
not be implied by this delivery.

## 6. Release authorization

Routine autonomous work does not commit, push, tag, deploy, or migrate
production. The user explicitly authorized commit and deployment for this
milestone; success must still be backed by command output and hosted smoke.
