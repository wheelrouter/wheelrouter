# Saved-card and off-session Auto Top-Up acceptance

This operator runbook is a release gate, not authorization to charge a card.
It keeps offline contract checks, authorized Stripe test-mode acceptance, and
authorized live acceptance separate. Never promote offline or test-mode
evidence to live acceptance.

## Non-negotiable safety boundary

- Any Stripe operation requires explicit user authorization in the current
  task immediately before that operation. An old approval, this runbook, or a
  configured key is not authorization.
- Use only an existing invited test account and an existing payment method
  supplied by the user. The agent MUST NOT create an account, card, payment
  method, or synthetic saved-card consent record.
- Routine checks exercise no real card, charge, saved payment method, email,
  or production configuration. They make no Stripe or other network request.
- If `STRIPE_SECRET_KEY` is absent, Stripe acceptance remains blocked. Do not
  add, retrieve, print, rotate, or infer a key to bypass that blocker.
- Disable Auto Top-Up first before investigation or rollback. Do not retry an
  uncertain off-session charge until the exact PaymentIntent and order state
  have been reconciled.

## Stage 1: offline contract checks

This stage uses injected Stripe fixtures and isolated local persistence only.
It is safe without credentials and does not prove Stripe integration.

Run the dependency-free Auto Top-Up simulation with:

```bash
npm run billing:auto-top-up:simulate
```

The command emits metadata-only evidence: fixed stage/status codes, aggregate
counts, approved canonical amounts, timestamps, and redacted fixture
references. It must not emit credentials, card or customer data, Stripe object
payloads, real identifiers, raw errors, or unredacted logs. Its
`accepted_offline` result can never satisfy
`OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF`, authorize a Stripe operation, or be
promoted to test/live charging evidence.

1. Verify configuration fails closed when `STRIPE_SECRET_KEY`, the exact
   billing environment, saved-card acceptance reference, threshold, amount,
   currency, or feature flag is absent or inconsistent.
2. Confirm the low-balance threshold and Auto Top-Up amount are integer values
   in the canonical unit, strictly within approved minimum and maximum
   boundaries, and that the amount restores balance above the threshold.
   Reject zero, negative, fractional, overflow, cross-currency, and
   environment-mismatched values.
3. Exercise threshold concurrency with injected fixtures. Concurrent workers
   for one threshold crossing must converge on one order, one PaymentIntent,
   one charge outcome, and one wallet grant.
4. Verify retry and replay use the same idempotency identity. A persisted
   PaymentIntent is retrieved instead of creating a second one; repeated
   success delivery does not duplicate the ledger credit.
5. Verify recovery from timeout, process interruption, webhook replay, and
   credit-delivery failure. A captured payment may remain pending recovery,
   but it must not trigger a replacement charge.
6. Where persistence is exercised, label results **isolated local PostgreSQL
   evidence**. Verify reload, unique constraints, order attachment, and ledger
   idempotency; do not call this production database acceptance.

Offline acceptance records only the revision, command names, aggregate
pass/fail counts, fixed blocker codes, and isolated-database outcomes. It does
not save or display Stripe objects, payment-method details, customer identity,
or secrets.

## Stage 2: authorized Stripe test-mode acceptance

This stage performs Stripe operations and therefore remains blocked until the
user gives explicit authorization in the current task. The operator must also
confirm the exact billing environment is `test`, `livemode=false`, the intended
test Stripe account, the existing invited local account, and the existing
user-supplied test payment method. Do not create a new test card or account.

Before the authorized window:

1. Disable Auto Top-Up first and freeze unrelated billing changes.
2. Name the operator, rollback owner, revision, Workspace, currency, exact
   threshold, exact top-up amount, and acceptance window.
3. Confirm `STRIPE_SECRET_KEY` is present out of band and belongs to the exact
   test environment. Do not copy its value into evidence, logs, chat, or shell
   history.
4. Confirm saved-card consent and off-session eligibility already exist for
   that invited account and payment method. The agent does not manufacture
   consent or attach a payment method.

With authorization, enable one controlled threshold crossing. Acceptance
requires exact attribution across the Stripe PaymentIntent, internal payment
order, wallet ledger entry, billing environment, Workspace, currency, and
amount. Confirm one order, one attached PaymentIntent, at most one successful
charge, and one ledger grant. Verify idempotent webhook/API replay,
concurrency convergence, process-restart recovery, and failure recovery before
the window closes. Disable Auto Top-Up again after the check unless continued
test-mode operation is separately authorized.

Test-mode acceptance proves only the named account, payment method, revision,
environment, and window. It is not live acceptance and does not authorize a
production charge, production key, or production configuration change.

## Stage 3: authorized live acceptance

Live acceptance is a separate production operation. It requires fresh,
explicit user authorization in the current task immediately before every
Stripe operation. Test-mode approval does not carry over. The user must supply
the existing invited production account and existing saved payment method;
the agent MUST NOT create or save a real card or payment method.

Before any authorized live operation:

1. Keep Auto Top-Up disabled while independently verifying the exact
   production billing environment, `livemode=true`, deployment revision,
   Workspace, currency, saved-card consent, threshold, and amount boundaries.
2. Confirm the rollback owner can disable the feature immediately and that
   order, PaymentIntent, webhook, and ledger investigation views are ready.
3. Obtain authorization for the exact amount and bounded acceptance window;
   do not interpret general deployment approval as charge authorization.
4. Stop if `STRIPE_SECRET_KEY` is absent, mismatched, or cannot be verified out
   of band. Never switch environments or configuration to make the check pass.

If specifically authorized, permit one controlled threshold crossing and
reconcile exact PaymentIntent/order/ledger attribution before any further
action. Verify idempotent replay, concurrency convergence, restart recovery,
and that failures cannot create a second charge or grant. Disable Auto Top-Up
immediately after the acceptance window unless continued production operation
was explicitly authorized. A successful live check applies only to the named
revision, account, payment method, environment, amount, and time window.

## Rollback and recovery

1. Disable Auto Top-Up first. Freeze new attempts before inspecting state.
2. Reconcile the exact environment, order, PaymentIntent, charge outcome, and
   ledger record. Unknown or delayed Stripe state is not a failed charge and
   must not be retried blindly.
3. Resume fulfillment for an already captured PaymentIntent rather than
   creating another charge. Replays must reuse the persisted idempotency and
   attribution identity.
4. Quarantine mismatched amount, currency, account, environment, order, or
   ledger evidence for operator review. Never coerce ambiguity into success.
5. If credential or payment-method exposure is suspected, stop and ask the
   authorized operator to rotate or revoke it out of band; never retrieve or
   print it for diagnosis.

## Metadata-only evidence

Evidence may include only revision identifiers, timestamps, stage, exact
billing environment name, aggregate check counts, fixed status/blocker codes,
approved threshold and amount in canonical units, and redacted attribution
match results.

Evidence MUST NOT include `STRIPE_SECRET_KEY`, publishable or webhook secrets,
card number, expiry, CVC, payment-method fingerprint, customer email, billing
address, receipt URL, Stripe object payloads, authorization headers, raw
errors, stack traces, or unredacted logs. Do not record full PaymentIntent,
order, charge, ledger, customer, Workspace, or payment-method identifiers;
record only fixed match/mismatch status and approved redacted references.

## Acceptance record

Record each stage as `not_started`, `blocked`, `accepted_offline`,
`accepted_test`, or `accepted_live`. Include the revision, exact billing
environment, operator, current-task authorization reference (not its contents),
checks run, metadata-only evidence location, and rollback result. Missing
`STRIPE_SECRET_KEY`, current-task authorization, existing invited account, or
existing payment method remains `blocked`.
