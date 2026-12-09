# Low-balance reminder delivery acceptance

This operator runbook defines evidence required to accept low-balance reminder
delivery. It is not production acceptance and does not authorize an email,
push, webhook, SMS, or any other external notification. Offline evidence,
isolated non-production adapter evidence, and live evidence are separate and
must never be promoted between stages.

## Non-negotiable safety boundary

- Use only an existing invited account with an existing, explicit opt-in
  preference for low-balance reminders. Do not create an account, enroll a
  user, or infer consent from account activity.
- Never send a real message unless the user gives explicit authorization in
  the current task immediately before that exact delivery. This document,
  old approval, configured credentials, or deployment approval is not
  authorization.
- Routine validation uses injected fixtures and disabled or isolated delivery
  transports. It sends no email or external notification and performs no
  production configuration change.
- Keep production delivery disabled until threshold, cooldown, deduplication,
  preference, privacy, failure-isolation, unsubscribe, audit, and rollback
  evidence is complete for the named revision.
- Stop on ambiguous balance, preference, recipient, delivery, or dedupe state.
  Never retry an uncertain delivery until its existing attempt is reconciled.

## Stage 1: offline fixture validation

This stage requires no credentials or network access. Use injected clocks,
wallet events, preferences, and delivery adapters; assert that the adapter
records an attempt without sending a message.

1. Verify the reminder is eligible only for an existing invited account whose
   low-balance reminder preference is explicitly opted in and enabled.
   Missing, stale, revoked, or ambiguous consent must fail closed.
2. Prove reminder eligibility uses the product's inclusive low-balance rule:
   the current balance is at or below the configured threshold. A balance
   above the threshold, unrelated ledger activity, and currency or Workspace
   mismatches must not create an attempt.
3. Exercise concurrent and replayed low-balance observations. Require one stable
   dedupe identity per account, Workspace, currency, threshold episode, and
   reminder policy version; concurrent workers must converge on one accepted
   delivery attempt.
4. Use an injected clock to prove the cooldown begins from the accepted
   attempt, suppresses retries and repeated crossings throughout the complete
   cooldown, and permits a later reminder only after cooldown expiry while the
   account remains eligible and opted in.
5. Verify delivery failure is isolated from wallet, ledger, checkout,
   Auto Top-Up, and API request success. A timeout or adapter rejection must
   record a fixed failure status, must not roll back financial state, and must
   not fan out duplicate messages.
6. Verify opt-out, unsubscribe, account removal, and administrative disable
   take effect before dispatch. Already queued work must re-check the current
   preference and feature state and become suppressed without contacting the
   adapter.

Offline evidence may record only revision, policy version, synthetic fixture
labels, aggregate pass/fail counts, fixed status codes, threshold relation,
cooldown/dedupe match results, and suppressed/delivered/failed counts. It does
not prove a non-production or production delivery integration.

## Stage 2: isolated non-production delivery adapter validation

This stage uses an isolated non-production adapter such as a local capture
sink or provider sandbox that cannot reach real recipients. Confirm the
adapter environment and recipient isolation out of band before enabling it.
Do not use a production distribution list, real customer address, or a
transport capable of forwarding externally.

1. Bind the check to the exact revision, adapter environment, existing
   invited test account, explicit opt-in preference, Workspace, currency,
   threshold, policy version, and bounded acceptance window.
2. Cause one controlled synthetic low-balance observation and require one captured
   reminder. Replays and concurrent workers must retain the same dedupe
   identity and produce no second capture during cooldown.
3. Inspect only the capture sink's approved metadata view. The reminder
   payload must be metadata-only: a fixed template identifier, locale,
   threshold relation, currency code, policy version, and opaque redacted
   account/Workspace references. It must not contain balances beyond the
   approved presentation value or unrelated billing and inference data.
4. Inject timeout, rejection, and temporary unavailability. Confirm failures
   remain isolated from billing and request processing, use bounded retry
   policy, preserve one dedupe identity, and expose only fixed error codes.
5. Opt out and disable reminders before a queued dispatch, then prove it is
   suppressed. Exercise the unsubscribe path and prove subsequent threshold
   crossings remain suppressed until the account explicitly opts in again.

Record the sink identifier only as an approved redacted reference. Isolated
adapter acceptance applies only to the named revision and window. It is not
production acceptance and must not be represented as proof that any real
recipient can be reached.

## Stage 3: explicitly authorized live delivery

Live delivery is a separate external operation. It remains blocked until the
user gives fresh, explicit authorization in the current task immediately
before one exact real message. The authorization must name the existing
invited account, its existing opt-in preference, delivery channel, approved
recipient, revision, threshold policy, and bounded acceptance window. Test or
deployment approval does not carry over.

Before any authorized message:

1. Keep the live adapter disabled while independently confirming the current
   opt-in, recipient ownership, unsubscribe route, exact threshold crossing,
   cooldown state, dedupe identity, policy version, and rollback owner.
2. Confirm no prior attempt is pending or ambiguous. Reconcile existing
   provider and internal metadata before considering another delivery.
3. Confirm the operator can immediately disable the reminder feature and
   destination. Do not rotate, retrieve, print, or copy transport credentials
   into chat, logs, shell history, or acceptance evidence.
4. Obtain current-task authorization for one message. General consent to use
   the product, run tests, or deploy is not authorization to contact a person.

Only after these gates may the operator permit one controlled delivery. Verify
one accepted attempt, one provider receipt status, cooldown activation,
dedupe suppression, and the unsubscribe/disable behavior. Disable live
delivery immediately after the bounded window unless continued operation is
separately authorized. A successful check applies only to the named account,
channel, recipient, revision, policy, and time window.

## Privacy and metadata-only payload

The delivery request, response, history, audit event, and acceptance evidence
must not expose destination URL, authorization headers, transport secret,
provider configuration, raw provider payload, raw error, stack trace, model,
generation, prompt, completion, API key, full account or Workspace identifier,
or unrelated wallet and ledger records.

Use only the minimum approved reminder fields and opaque redacted references.
Do not place URLs, headers, secrets, model or generation data, or raw errors in
template variables, metadata, diagnostic fields, logs, history responses, or
operator evidence. Provider failures are normalized to fixed status codes.

## Audit, rollback, and recovery

1. Audit the preference revision, policy version, threshold episode,
   cooldown/dedupe decision, adapter class, fixed delivery outcome, operator,
   authorization reference (not its contents), and timestamps. Keep the audit
   metadata-only and immutable.
2. Roll back by disabling reminder dispatch first, then cancel or suppress
   queued work and re-check current opt-in before any resumed attempt.
3. Reconcile an uncertain attempt using its existing dedupe identity and
   redacted receipt status. Never create a replacement attempt merely because
   the adapter timed out.
4. Verify unsubscribe and administrative disable suppress future deliveries
   without deleting financial history or prior immutable audit records.
5. If recipient or credential exposure is suspected, stop. Ask the authorized
   operator to revoke or rotate it out of band; do not retrieve or display it.

## Acceptance record

Record each stage as `not_started`, `blocked`, `accepted_offline`,
`accepted_isolated`, or `accepted_live`. Include only the revision, stage,
policy version, adapter class, operator, current-task authorization reference,
aggregate checks, fixed outcomes, redacted evidence location, and rollback
result. Missing current-task authorization, existing invited account, explicit
opt-in preference, verified recipient isolation, or unambiguous cooldown and
dedupe evidence remains `blocked`.
