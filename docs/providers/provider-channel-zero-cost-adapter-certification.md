# Provider Channel zero-cost adapter certification

This specification defines the evidence required before one concrete Provider
adapter may authorize another Provider attempt after a failed attempt. It is a
certification gate, not a retry implementation and not proof of production
readiness.

## Default state

- The trusted zero-cost adapter registry stays empty until a real adapter has
  completed every stage in this document.
- Multiple Provider attempts remain disabled while the registry is empty.
- An offline fixture pass, a generic transport failure, or an operator opinion
  MUST NOT add an adapter to the registry or enable multiple attempts.
- Certification is scoped to one adapter, one authoritative Provider contract,
  one exact contract/API version, one product and account scope, and one
  gateway revision. Evidence is not transferable to another scope or version.

## What is not zero-cost evidence

HTTP status, response headers, an error body, and transport errors are
insufficient, individually or together. A timeout, reset, cancellation, DNS or
TLS failure, connection refusal, empty response, retry hint, Provider error
code, or apparent pre-inference rejection cannot prove that the Provider
consumed zero tokens or incurred zero upstream cost. Absence of a usage field
is unknown, not zero.

Only an adapter backed by an authoritative Provider contract can interpret a
Provider-specific terminal outcome. The contract must explicitly guarantee
that the exact outcome occurs before any billable work, token consumption, or
upstream charge. Inference from observed behavior, pricing pages, support
messages, historical samples, or another adapter fails closed.

## Certification record

Before fixture work starts, record a reviewable, non-secret certification
record containing:

1. the Provider and adapter name as a redacted label;
2. the authoritative Provider contract title and owner;
3. the exact contract/API version, effective date, endpoint family, product,
   account/tier, region, request mode, and billing scope covered;
4. the gateway and adapter revision under review;
5. the Provider outcomes that the contract authoritatively classifies as
   pre-billable and the clauses that make that guarantee;
6. expiry and recertification triggers, including any contract, API, adapter,
   billing, endpoint, or account-scope change.

Do not copy secret values, request examples, Provider responses, URLs, account
identifiers, or credential references into the record. A reviewer must be able
to confirm the contract out of band without exposing those values.

## Injected fixture matrix

All routine certification work uses injected transports and synthetic fixtures;
it performs no network or Provider operation. For every candidate authoritative
outcome, the matrix must cover:

- the exact success-shaped zero-cost receipt expected from the adapter;
- zero prompt tokens, zero completion tokens, zero total tokens, and zero
  upstream cost in the canonical accounting unit;
- a finalized failed attempt bound to the exact reservation;
- durable reservation settlement or release with zero reserved tokens left;
- cancellation and timeout boundaries before and after the authoritative
  terminal outcome;
- duplicate delivery, replay, reordering, process restart, and concurrent
  finalization;
- additive Provider fields and the exact supported contract version;
- every supported request mode and billing scope claimed by the certification.

Fixtures must drive the real adapter interpretation and attempt/reservation
finalization boundaries. A mock that directly manufactures an accepted receipt
does not certify the adapter.

## Negative and ambiguous cases

The matrix must fail closed for missing, delayed, partial, estimated, sampled,
conflicting, malformed, or version-unknown evidence. It must also reject:

- any nonzero or absent token/cost field;
- HTTP status, headers, error body, or transport error without the exact
  authoritative Provider outcome;
- a Provider outcome outside the certified endpoint, product, account/tier,
  region, request mode, billing scope, or contract version;
- mismatched, missing, reused, or already-finalized attempt/reservation state;
- an accepted receipt that exists only in memory or was written after another
  attempt was selected;
- cancellation races, late Provider usage, contradictory billing data, and
  indeterminate upstream processing;
- unknown Provider fields that alter billing semantics.

Ambiguity is never coerced to zero. The attempt remains terminally uncertain,
the reservation is quarantined for reconciliation, and no next attempt is
authorized.

## Durable finalization and replay evidence

Certification requires the adapter result, failed attempt, zero-cost accounting
receipt, and reservation settlement to finalize durably in one fail-closed
ordering before routing can select another attempt. The authorization decision
must survive process restart and must not depend on transient adapter memory.

Run the persistence suite against an isolated local PostgreSQL database. Prove:

1. the exact attempt and reservation are bound once;
2. zero token and zero upstream-cost values persist and reload unchanged;
3. the failed attempt is finalized before retry authorization;
4. the reservation is settled or released with zero remaining reservation;
5. duplicate, concurrent, and out-of-order finalization cannot authorize two
   next attempts or overwrite contradictory evidence;
6. replay after restart produces the same decision without another Provider
   operation;
7. ambiguous or incomplete rows remain blocked across reload.

Label this output **isolated PostgreSQL replay evidence**. It is not evidence
that a running application database or production database was migrated or
accepted.

## Live certification authorization

No live certification may run from routine automation. Before any live request,
the user must give explicit authorization in the current task for the named
adapter, Provider environment, exact operation count, expected cost boundary,
and acceptance window. Prior deployment, generic testing permission, or
authorization for another adapter does not count.

After authorization, an operator must independently verify credentials,
Provider account scope, spending controls, one-attempt routing, observability
redaction, database target, and rollback owner. Start with one controlled
attempt. Do not enable fallback, hedging, or multiple attempts during
certification. A live result can certify only the exact version and scope that
were authorized; any ambiguous result fails closed.

## Registry admission

Admission requires all of the following to be reviewed together:

- the authoritative Provider contract and exact version/scope record;
- the complete injected fixture matrix, including negative and ambiguous cases;
- durable attempt and reservation finalization evidence;
- isolated PostgreSQL replay evidence;
- separately authorized live certification evidence, when the product decision
  requires live acceptance;
- an expiry date, owner, monitoring condition, and tested rollback plan.

Until a real adapter satisfies the complete gate, the registry stays empty and
multiple attempts remain disabled. Expiry or any material scope change removes
the certification before new traffic is considered.

## Rollback

Prepare rollback before admission or any authorized live certification:

1. keep or restore single-attempt routing and remove/disable the adapter's
   certification entry;
2. stop the certification window and cancel controlled work where safe;
3. quarantine uncertain attempts and reservations for reconciliation; never
   rewrite unknown usage or cost as zero;
4. restore the prior adapter/routing revision and verify that reload preserves
   the blocked decision;
5. if credential exposure is suspected, ask the authorized operator to revoke
   or rotate it out of band—do not retrieve or print it;
6. retain only a redacted rollback status, timestamp, revision, and fixed safe
   reason code.

## Evidence minimization

Certification evidence may contain only aggregate check counts, timestamps,
revisions, contract version/scope labels, fixed safe status/reason codes, and
isolated-database constraint outcomes.

Evidence MUST exclude URLs, headers, credentials, request/response payloads,
model or generation data, all Provider/channel/workspace/API-key/attempt/
reservation/account/request identifiers and IDs, and raw errors. It must also
exclude stack traces, copied Provider messages, secret-store references, and
unredacted logs. Tests and tooling must assert the redacted shape rather than
collecting a sensitive value and masking it later.
