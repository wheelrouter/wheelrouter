# Stripe Webhooks

The gateway grants credits from Stripe Checkout through:

```text
POST /api/stripe/webhook
```

Handled events:

```text
checkout.session.completed
checkout.session.async_payment_succeeded
charge.succeeded
charge.refunded
charge.dispute.created
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
```

## Local Test Mode

Start the app locally:

```bash
npm run dev
```

Forward Stripe test events to the local webhook:

```bash
stripe listen --forward-to localhost:3000/api/stripe/webhook
```

Copy the displayed signing secret into `.env.local`:

```env
STRIPE_WEBHOOK_SECRET="whsec_local_..."
```

Trigger a checkout from the dashboard or use Stripe's CLI/dashboard test tools.

## Production

Create a production webhook endpoint in Stripe:

```text
https://your-production-domain.com/api/stripe/webhook
```

Subscribe to:

```text
checkout.session.completed
checkout.session.async_payment_succeeded
charge.succeeded
charge.refunded
charge.dispute.created
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
```

Copy the production endpoint signing secret into the deploy environment:

```env
STRIPE_WEBHOOK_SECRET="whsec_production_..."
```

## Important Differences

- Local `stripe listen` secrets and production endpoint secrets are different.
- Test mode and live mode have separate API keys and webhook secrets.
- Production webhooks require a publicly reachable HTTPS URL.
- Keep webhook event handling idempotent. Event receipts and Checkout ledger
  external ids include the billing environment. Multiple event ids for the same
  Checkout session must still produce only one credit.
- A payment Checkout grants credits only when `payment_status` is `paid`.
  Delayed payments can complete through `checkout.session.async_payment_succeeded`.
- Test Checkout credits update the test wallet only. They do not fund live
  platform inference.
- Processing receipts have a five-minute database lease. A delivery whose event
  is still processing returns HTTP 503 with `Retry-After: 30`; only a completed
  event receives a successful duplicate acknowledgement. Expired claims can be
  taken over on redelivery, with token-fenced terminal updates and ledger
  idempotency. Apply migration 0084 before running this handler version.

## Debug Checklist

- `BILLING_ENVIRONMENT` is explicitly `test` or `live` and matches `STRIPE_SECRET_KEY`.
- `STRIPE_WEBHOOK_SECRET` is from the same mode and endpoint.
- Endpoint path is exactly `/api/stripe/webhook`.
- For a top-up, event is `checkout.session.completed` or
  `checkout.session.async_payment_succeeded`, with payment mode and paid status.
- Checkout metadata includes `userId`, `billingEnvironment` and `creditsMicroUsd`.
  Checkout creation sets these fields on the server.

## Isolated ledger regression

`scripts/check-stripe-webhook-postgres.ts` runs production signature validation
and wallet transactions against a dedicated loopback `agw_stripe_*test`
PostgreSQL database supplied in `STRIPE_ACCEPTANCE_TEST_DATABASE_URL`. All
events and Stripe receipt responses are local fixtures; external network calls
are blocked. It covers concurrency, replay, unpaid/async ordering, invalid
signatures, mode isolation and failed-event retry. It does not complete a real
Stripe payment. See the [acceptance record](team/openrouter-parity/2026-09-15-stripe-ledger-acceptance.md)
for prerequisites, results and the remaining external payment checks.
The [processing recovery record](team/openrouter-parity/2026-09-15-stripe-webhook-recovery.md)
adds crash recovery, concurrent takeover and stale-owner verification.

## Read-only recovery audit

Supply an explicit `STRIPE_AUDIT_DATABASE_URL` for the intended database, then run:

```sh
npx tsx scripts/audit-stripe-webhooks.ts --environment=test --limit=100 --json
```

The CLI uses a PostgreSQL read-only transaction, needs schema 0084, and never
creates payments, redelivers events or schedules work. It does not fall back to
the application's `DATABASE_URL`. No Stripe credential is required.

`--environment` accepts `test`, `live`, `legacy_unknown` or `all` (default).
`--limit` accepts 1–500 (default 100). Omit `--json` for text output. Failed and
expired events appear first, active processing follows, and processed events
appear last. `has_more` reports truncation; `page_counts` describes only the
returned page, never the entire database.

The output contains only event identity/type/environment, stored status,
lease classification/timestamps, age and an action suggestion. Raw errors,
processing tokens, user identity, payloads and connection details are excluded.
Database time and the handler's five-minute legacy fallback determine expiry.

- `none`: the receipt is processed; no recovery is suggested.
- `wait_for_lease`: processing remains within its lease; allow existing delivery
  attempts to complete or retry after the lease.
- `redeliver_event`: the processing lease expired; inspect the event in the
  matching Stripe environment and redeliver that existing event if appropriate.
- `review_failure_then_redeliver`: investigate the failure before redelivery.
- `review_environment` / `review_status`: resolve the unknown environment or
  status first; do not blindly redeliver.

The audit is a point-in-time observation and never authorizes or performs a
financial mutation. See the [audit evidence](team/openrouter-parity/2026-09-15-stripe-webhook-audit.md)
for classification, filtering and no-mutation checks.
