# Provider Channel production acceptance

This runbook is an operator gate, not proof that production is ready. It keeps
four acceptance stages separate so that offline checks, a single live
dispatch, a recovery probe, and future multi-attempt routing cannot be
mistaken for one another.

## Non-negotiable safety boundary

- Routine checks MUST NOT send real Provider traffic.
- Production or live acceptance requires explicit user authorization in the
  current task immediately before any live operation.
- Do not create, rotate, reveal, copy, or persist a production secret while
  following this document. Never put a secret, secret-store ID, account ID,
  binding value, credential reference, request payload, response body, or raw
  error in source control, tickets, screenshots, chat, logs, or evidence.
- Use injected fixtures and controlled transports for offline checks. A passing
  fixture is only offline readiness; it is not live Provider acceptance.
- Keep Provider dispatch at one attempt unless the multi-attempt gate below is
  independently satisfied.

## Stage 1: offline readiness

This stage is safe to run without production credentials or network access.

1. Run the focused secret-store configuration, recovery configuration, retry
   evidence, and billing-attribution contract checks with injected fixtures.
2. Confirm the runtime fails closed when a mapping, binding, credential,
   adapter capability, recovery flag, or accounting receipt is absent or
   malformed.
3. Confirm all test transports are injected and their network call count is
   zero. Do not substitute a low-cost model or a test prompt for this rule.
4. If persistence behavior changed, capture evidence from an isolated local
   PostgreSQL database only: migration identity, constraint result,
   persistence, and reload behavior. Label it **isolated local database
   evidence**, never production migration evidence.
5. Record only command names, revision, timestamp, aggregate pass/fail counts,
   and redacted blocker codes.

Passing Stage 1 does not authorize a Provider request, enable a channel, prove
Cloudflare bindings, or prove production database state.

## Stage 2: single-dispatch enablement

This stage is a live production operation and remains blocked until the user
explicitly authorizes it in the current task.

Before enablement, an operator must supply and verify the Cloudflare Secrets
Store mapping and Worker bindings out of band. The application may consume the
approved mapping and binding names, but this runbook, repository, and evidence
bundle MUST NOT record secret values, Secrets Store IDs, account IDs, resource
IDs, credential references, or copied dashboard output. A second operator
should verify that each approved Provider Channel reference resolves to the
intended write-scoped binding without exposing its value.

With explicit authorization:

1. Freeze unrelated routing and billing changes and name the rollback owner.
2. Verify deployment revision, expected channel, workspace scope, billing
   attribution, timeout, and one-attempt policy.
3. Enable only one approved channel for one controlled acceptance window.
4. Permit exactly one dispatch. Do not enable fallback, hedging, retries, or a
   second Provider attempt.
5. Verify a finalized attempt, durable billing attribution, reservation
   settlement, and metadata-only observability. Store no prompt or response.
6. Disable the channel after the window unless continued operation was
   separately authorized.

A successful single dispatch proves only that specific revision, binding,
channel, scope, and window. It does not authorize recovery probes or multiple
attempts.

## Stage 3: recovery probe acceptance

Recovery is default-off. Routine acceptance uses an injected transport or a
controlled probe that cannot reach a real Provider. A production recovery
probe requires separate explicit user authorization in the current task; do
not infer it from single-dispatch authorization.

Before any authorized live probe, verify the probe allowlist, exact target,
timeout, cancellation behavior, maximum response bytes, concurrency of one,
and fail-closed persistence. The probe must be independently disableable and
must not carry customer prompts, customer API keys, model generations, or
billable inference input.

Acceptance requires:

- a durable, metadata-only probe receipt tied to the intended channel and
  deployment revision;
- deterministic timeout, cancellation, and failure handling;
- a reload proving the accepted state is persisted where persistence applies;
- rollback to recovery disabled when any invariant is missing.

An injected or controlled probe does not prove live Provider reachability. A
live probe does not authorize customer traffic, fallback, retries, or
multi-attempt routing.

## Stage 4: future multi-attempt enablement

Multiple Provider attempts remain disabled. They may not be enabled merely
because offline contracts, a single dispatch, or a recovery probe passed.

The gate requires a trusted Provider adapter to emit durable evidence for the
exact failed attempt and exact reservation. The evidence must be finalized and
committed before another attempt is selected, and must prove all of the
following exactly:

- zero prompt tokens;
- zero completion tokens;
- zero total tokens;
- zero upstream cost in the canonical accounting unit;
- the reservation is settled/released with zero reserved tokens remaining.

Unknown, estimated, delayed, inferred, sampled, in-memory-only, or
provider-ambiguous evidence fails closed. Missing adapter capability fails
closed. A transport error alone is never zero-cost evidence. Until this exact
durable evidence exists and has been accepted in an isolated database test and
then a separately authorized live acceptance, dispatch remains single-attempt.

## Rollback

Prepare rollback before every authorized live stage:

1. Disable the channel or recovery flag first; restore the previous routing
   revision and keep multiple attempts disabled.
2. Cancel in-flight controlled work where cancellation is supported. Do not
   manufacture a successful receipt for uncertain work.
3. Reconcile the exact attempt and reservation. Quarantine ambiguous billing
   evidence for operator review; never coerce unknown cost to zero.
4. If credential exposure is suspected, stop and ask the authorized operator
   to rotate/revoke it in Cloudflare. Do not retrieve or print it for diagnosis.
5. Preserve metadata-only audit evidence and document the rollback revision,
   time, safe blocker code, and operator decision.

## Evidence and redaction

An acceptance bundle may contain only revision identifiers, timestamps,
stage, aggregate check counts, safe status/blocker codes, redacted channel
labels, migration filenames, and isolated-database constraint outcomes.

It MUST NOT contain secret values, binding values, Secrets Store IDs, account
or resource IDs, authorization headers, URLs with credentials or query data,
request/response payloads, prompts, model generations, customer/API-key
identities, reservation/attempt IDs, raw Provider errors, stack traces, or
unredacted logs. Review evidence before sharing; when in doubt, omit the value
and retain only a fixed safe code.

## Acceptance record

For each stage, record `not_started`, `blocked`, `accepted_offline`, or
`accepted_live`. Include the revision, operator, authorization reference (not
its contents), checks executed, redacted evidence location, and rollback
result. Never promote `accepted_offline` to `accepted_live` without performing
the separately authorized live stage.
