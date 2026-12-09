import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import Stripe from "stripe";

import { runWithRequestDatabase } from "#/db";
import {
  handleStripeWebhook,
  markStripeWebhookEventFailed,
  markStripeWebhookEventProcessed,
  startStripeWebhookEvent,
} from "#/lib/billing.server";
import { buildCreditsCheckoutParams } from "#/lib/credits-checkout";
import { grantCredits } from "#/lib/credits.server";
import { createCreditOrder } from "#/lib/payment-order.server";
import { STRIPE_WEBHOOK_PROCESSING_LEASE_SECONDS, STRIPE_WEBHOOK_RETRY_AFTER_SECONDS } from "#/lib/stripe-webhook-event";

// Synthetic Stripe events exercise real signature verification and PostgreSQL
// transactions. No Stripe payment is created or completed by this harness.
const connection = process.env.STRIPE_ACCEPTANCE_TEST_DATABASE_URL?.trim();
if (!connection) throw new Error("STRIPE_ACCEPTANCE_TEST_DATABASE_URL is required; runtime DATABASE_URL is never used.");
const target = new URL(connection);
if (!["postgres:", "postgresql:"].includes(target.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
    !/^\/agw_stripe_[a-z0-9_]*test$/.test(target.pathname) || target.search) {
  throw new Error("Use a dedicated loopback agw_stripe_*test database without connection overrides.");
}

const secret = `whsec_fixture_${randomUUID()}`;
process.env.DATABASE_URL = connection;
process.env.BILLING_ENVIRONMENT = "test";
process.env.STRIPE_SECRET_KEY = "sk_test_local_fixture_not_a_credential";
process.env.STRIPE_WEBHOOK_SECRET = secret;
const originalFetch = globalThis.fetch;
const runId = randomUUID();
const users = [`stripe-${runId}`, `stripe-retry-${runId}`, `stripe-orders-${runId}`, `stripe-orders-retry-${runId}`];
const eventIds: string[] = [];
const receiptUrl = "https://receipt.example.invalid/fixture";
let receiptLookups = 0;
let beforeReceipt: (() => Promise<void>) | null = null;
const unexpectedRequests: string[] = [];
globalThis.fetch = async (input) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin === "https://api.stripe.com" &&
      url.pathname === `/v1/payment_intents/pi_fixture_${runId}`) {
    receiptLookups++;
    const callback = beforeReceipt;
    beforeReceipt = null;
    await callback?.();
    return Response.json({ id: `pi_fixture_${runId}`, object: "payment_intent", livemode: false,
      latest_charge: { id: `ch_fixture_${runId}`, object: "charge", receipt_url: receiptUrl } });
  }
  unexpectedRequests.push(`${url.origin}${url.pathname}`);
  throw new Error("Network access is disabled in Stripe acceptance fixtures.");
};
const sql = new pg.Client({ connectionString: connection });
await sql.connect();
const checks: string[] = [];
try {
  await sql.query("SELECT legacy_balance_micro_usd, test_balance_micro_usd FROM credit_wallet LIMIT 0");
  await addUser(users[0]);
  // Non-zero unrelated balances make accidental cross-environment updates visible.
  await sql.query("INSERT INTO credit_wallet(id,user_id,balance_micro_usd,test_balance_micro_usd,legacy_balance_micro_usd) VALUES($1,$2,12345,0,67890)", [randomUUID(), users[0]]);
  const paid = checkout("paid");
  const completed = event("checkout.session.completed", paid);
  const initialDeliveries = await settleAll(Array.from({ length: 8 }, () => deliver(completed, [200, 503])));
  assert.ok(initialDeliveries.includes(200));
  await assertWallet(5_000_000, 1);
  const ledger = (await sql.query("SELECT * FROM credit_ledger WHERE user_id=$1", [users[0]])).rows[0];
  assert.equal(ledger.stripe_checkout_session_id, paid.id);
  assert.equal(ledger.stripe_payment_intent_id, paid.payment_intent);
  assert.equal(ledger.stripe_receipt_url, receiptUrl);
  assert.equal(ledger.balance_after_micro_usd, 5_000_000);
  assert.equal(ledger.external_id, `stripe:test:checkout:${paid.id}`);
  assert.equal(ledger.billing_environment, "test");
  checks.push("signed paid Checkout: exact amount, session, PaymentIntent, receipt and test wallet");

  await settleAll(Array.from({ length: 8 }, () => deliver(completed, 200)));
  await settleAll(Array.from({ length: 8 }, () => deliver(event("checkout.session.async_payment_succeeded", paid), 200)));
  await assertWallet(5_000_000, 1);
  checks.push("concurrent repeated event and distinct event IDs for one session: exactly one credit");

  const delayed = checkout("unpaid");
  const unpaid = event("checkout.session.completed", delayed);
  await deliver(unpaid, 200);
  await assertWallet(5_000_000, 1);
  await deliver(event("checkout.session.async_payment_succeeded", { ...delayed, payment_status: "paid" }), 200);
  await deliver(unpaid, 200);
  await deliver(event("checkout.session.completed", delayed), 200);
  await assertWallet(10_000_000, 2);
  checks.push("unpaid completion gives no credit; later async success and out-of-order completion credit once");

  const rejected = event("checkout.session.completed", checkout("paid"));
  await deliver(rejected, 400, { signature: null });
  await deliver(rejected, 400, { secret: "whsec_wrong_fixture" });
  await deliver(rejected, 400, { tamper: true });
  await deliver(rejected, 400, { timestamp: Math.floor(Date.now() / 1000) - 600 });
  await assertNoEvent(rejected.id);
  checks.push("missing, forged, tampered and expired signatures rejected before persistence");

  const wrongMode = { ...rejected, livemode: true };
  await deliver(wrongMode, 400);
  await assertNoEvent(wrongMode.id);
  // This is a local configuration fixture, never an external live payment.
  process.env.BILLING_ENVIRONMENT = "live";
  process.env.STRIPE_SECRET_KEY = "sk_live_local_fixture_not_a_credential";
  try { await deliver(rejected, 400); } finally {
    process.env.BILLING_ENVIRONMENT = "test";
    process.env.STRIPE_SECRET_KEY = "sk_test_local_fixture_not_a_credential";
  }
  await assertNoEvent(rejected.id);
  const mismatchedObject = event("checkout.session.completed", { ...checkout("paid"), livemode: true });
  await deliver(mismatchedObject, 500);
  const mismatchedMetadata = event("checkout.session.completed", {
    ...checkout("paid"), metadata: { userId: users[0], billingEnvironment: "live", creditsMicroUsd: "5000000" },
  });
  await deliver(mismatchedMetadata, 500);
  await assertWallet(10_000_000, 2);
  checks.push("test/live event, Checkout object and metadata mismatch never change balances");

  const retry = event("checkout.session.completed", checkout("paid", users[1]));
  await deliver(retry, 500); // FK failure: account does not exist yet.
  assert.equal(await status(retry.id), "failed");
  assert.equal((await sql.query("SELECT count(*)::int AS count FROM credit_ledger WHERE user_id=$1", [users[1]])).rows[0].count, 0);
  await addUser(users[1]);
  const retries = await settleAll(Array.from({ length: 8 }, () => deliver(retry, [200, 503])));
  assert.ok(retries.includes(200));
  assert.equal(await status(retry.id), "processed");
  const retried = (await sql.query("SELECT test_balance_micro_usd,balance_micro_usd FROM credit_wallet WHERE user_id=$1", [users[1]])).rows[0];
  assert.deepEqual(retried, { test_balance_micro_usd: 5_000_000, balance_micro_usd: 0 });
  assert.equal((await sql.query("SELECT count(*)::int AS count FROM credit_ledger WHERE user_id=$1", [users[1]])).rows[0].count, 1);
  checks.push("missing-account failure remains retryable; concurrent retries grant once");
  const abandoned = event("checkout.session.completed", checkout("paid"));
  await sql.query("INSERT INTO stripe_webhook_event(id,stripe_event_id,billing_environment,livemode,type,status,created_at) VALUES($1,$2,'test',false,$3,'processing',now()-interval '10 minutes')", [`stripe:test:${abandoned.id}`, abandoned.id, abandoned.type]);
  await deliver(abandoned, 200);
  await assertWallet(15_000_000, 3);
  assert.equal(await status(abandoned.id), "processed");
  checks.push("abandoned processing event recovers on redelivery without losing its credit");

  const fresh = event("checkout.session.completed", checkout("paid"));
  const owner = await inDatabase(() => startStripeWebhookEvent("test", fresh));
  assert.equal(owner.status, "claimed");
  if (owner.status !== "claimed") throw new Error("Initial event was not claimed.");
  const duration = (await sql.query("SELECT extract(epoch FROM processing_lease_expires_at-clock_timestamp()) AS seconds FROM stripe_webhook_event WHERE stripe_event_id=$1", [fresh.id])).rows[0].seconds;
  assert.ok(Number(duration) > 0 && Number(duration) <= STRIPE_WEBHOOK_PROCESSING_LEASE_SECONDS);
  await deliver(fresh, 503);
  await assertWallet(15_000_000, 3);
  assert.equal((await receipt(fresh.id)).processing_token, owner.token);
  checks.push("fresh database lease returns retryable 503 and Retry-After without acknowledging or crediting");

  await expire(fresh.id);
  assert.equal(await inDatabase(() => markStripeWebhookEventProcessed("test", fresh, owner.token)), false);
  assert.equal(await inDatabase(() => markStripeWebhookEventFailed("test", fresh, owner.token, new Error("expired owner"))), false);
  const contenders = await settleAll(Array.from({ length: 8 }, () => inDatabase(() => startStripeWebhookEvent("test", fresh))));
  const winners = contenders.filter((claim) => claim.status === "claimed");
  assert.equal(winners.length, 1);
  assert.equal(contenders.filter((claim) => claim.status === "busy").length, 7);
  const successor = winners[0];
  assert.notEqual(successor.token, owner.token);
  assert.equal(await inDatabase(() => markStripeWebhookEventProcessed("test", fresh, owner.token)), false);
  assert.equal(await inDatabase(() => markStripeWebhookEventFailed("test", fresh, owner.token, new Error("stale owner"))), false);
  assert.equal((await receipt(fresh.id)).processing_token, successor.token);
  assert.equal(await status(fresh.id), "processing");
  assert.equal(await inDatabase(() => markStripeWebhookEventFailed("test", fresh, successor.token, new Error("fixture retry"))), true);
  await deliver(fresh, 200);
  await assertWallet(20_000_000, 4);
  assert.equal(await inDatabase(() => markStripeWebhookEventFailed("test", fresh, successor.token, new Error("late failure"))), false);
  assert.equal(await status(fresh.id), "processed");
  checks.push("eight concurrent expired-lease contenders elect one owner; expired/stale tokens cannot write terminal states");

  const credited = event("checkout.session.completed", checkout("paid"));
  const beforeCrash = await inDatabase(() => startStripeWebhookEvent("test", credited));
  assert.equal(beforeCrash.status, "claimed");
  // Simulate termination after the real financial transaction commits but before
  // the receipt is marked processed. Recovery must reuse the same ledger key.
  await inDatabase(() => grantCredits({ userId: users[0], amountMicroUsd: 5_000_000,
    billingEnvironment: "test", description: "Fixture crash after grant",
    externalId: `stripe:test:checkout:${credited.data.object.id}`,
    stripeCheckoutSessionId: credited.data.object.id,
    stripePaymentIntentId: credited.data.object.payment_intent }));
  await assertWallet(25_000_000, 5);
  await expire(credited.id);
  await deliver(credited, 200);
  await assertWallet(25_000_000, 5);
  assert.equal(await status(credited.id), "processed");
  checks.push("crash after committed credit but before processed marker recovers without duplicate credit");

  const expiredDuringWork = event("checkout.session.completed", checkout("paid"));
  beforeReceipt = () => expire(expiredDuringWork.id);
  await deliver(expiredDuringWork, 503);
  await assertWallet(30_000_000, 6);
  assert.equal(await status(expiredDuringWork.id), "processing");
  await deliver(expiredDuringWork, 200);
  await assertWallet(30_000_000, 6);
  assert.equal(await status(expiredDuringWork.id), "processed");
  checks.push("handler losing its lease during work returns 503; later delivery completes without a second credit");
  // New durable-order path uses the real signed webhook, not only the pure
  // coordinator. Legacy Checkout coverage above remains unchanged.
  await addUser(users[2]);
  const createOrder = (userId: string) => inDatabase(() => createCreditOrder({
    userId, environment: 'test', amountMicroUsd: 5_000_000, chargeAmountCents: 500,
    stripeCustomerId: `cus_fixture_${runId}`,
  }));
  const order = await createOrder(users[2]);
  const orderCheckout = { ...checkout('unpaid', users[2]), metadata: {
    userId: users[2], billingEnvironment: 'test', creditsMicroUsd: '5000000', wheelrouterOrderId: order.id,
  } };
  const orderStatus = async (id: string) => (await sql.query('SELECT status FROM billing_credit_order WHERE id=$1', [id])).rows[0]?.status;
  await deliver(event('checkout.session.completed', orderCheckout), 200);
  assert.equal(await orderStatus(order.id), 'pending_payment');
  await deliver(event('checkout.session.completed', { ...orderCheckout, payment_status: 'paid', amount_total: 499 }), 500);
  assert.equal(await orderStatus(order.id), 'pending_payment');
  const confirmed = { ...orderCheckout, payment_status: 'paid' as const };
  await settleAll(Array.from({ length: 8 }, () => deliver(event('checkout.session.completed', confirmed), [200, 503])));
  assert.equal(await orderStatus(order.id), 'credited');
  const assertOrderWallet = async (userId: string) => {
    assert.equal((await sql.query('SELECT test_balance_micro_usd FROM credit_wallet WHERE user_id=$1', [userId])).rows[0]?.test_balance_micro_usd, 5_000_000);
    assert.equal((await sql.query('SELECT count(*)::int AS n FROM credit_ledger WHERE user_id=$1', [userId])).rows[0].n, 1);
  };
  await assertOrderWallet(users[2]);
  await deliver(event('checkout.session.completed', { ...confirmed, metadata: {
    userId: users[2], billingEnvironment: 'test', creditsMicroUsd: '5000000',
  } }), 500);
  await assertOrderWallet(users[2]);
  await sql.query("UPDATE billing_credit_order SET status='pending_credit', credited_at=NULL WHERE id=$1", [order.id]);
  await deliver(event('checkout.session.async_payment_succeeded', confirmed), 200);
  await assertOrderWallet(users[2]);
  assert.equal(await orderStatus(order.id), 'credited');
  checks.push('durable order: unpaid and wrong amount cannot grant; concurrent distinct events and post-grant crash replay deliver exactly once');

  const retryOrder = await createOrder(users[3]);
  const retryCheckout = { ...checkout('paid', users[3]), metadata: {
    userId: users[3], billingEnvironment: 'test', creditsMicroUsd: '5000000', wheelrouterOrderId: retryOrder.id,
  } };
  await deliver(event('checkout.session.completed', retryCheckout), 500);
  assert.equal(await orderStatus(retryOrder.id), 'pending_credit');
  await addUser(users[3]);
  await deliver(event('checkout.session.completed', retryCheckout), 200);
  await assertOrderWallet(users[3]);
  assert.equal(await orderStatus(retryOrder.id), 'credited');
  checks.push('paid but failed delivery remains pending_credit; redelivery recovers without a second payment');

  const nativeTestOrder = await createOrder(users[3]);
  await sql.query("UPDATE billing_credit_order SET authority='sub2api',core_user_id=2,core_instance_id='fixture-core',core_redemption_code=$2 WHERE id=$1", [nativeTestOrder.id, `wrp_${randomUUID()}`]);
  await deliver(event('checkout.session.completed', { ...retryCheckout, id: `cs_test_fixture_${randomUUID()}`, metadata: {
    ...retryCheckout.metadata, wheelrouterOrderId: nativeTestOrder.id,
  } }), 500);
  assert.equal(await orderStatus(nativeTestOrder.id), 'pending_credit');
  await assertOrderWallet(users[3]);
  checks.push('native-target test credit is rejected without native network access or fallback WheelRouter grant');
  assert.ok(receiptLookups > 0);
  assert.deepEqual(unexpectedRequests, [], "Unexpected network requests were blocked.");
  console.log(JSON.stringify({ passed: true, evidence: "synthetic Stripe events + real PostgreSQL, no external payment", checks }, null, 2));
} finally {
  globalThis.fetch = originalFetch;
  try {
    await sql.query("BEGIN");
    await sql.query("DELETE FROM billing_credit_order WHERE user_id=ANY($1::text[])", [users]);
    await sql.query("DELETE FROM stripe_webhook_event WHERE stripe_event_id=ANY($1::text[])", [eventIds]);
    await sql.query("DELETE FROM credit_ledger WHERE user_id=ANY($1::text[])", [users]);
    await sql.query("DELETE FROM credit_wallet WHERE user_id=ANY($1::text[])", [users]);
    await sql.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [users]);
    await sql.query("COMMIT");
  } catch (error) { await sql.query("ROLLBACK"); throw error; }
  finally { await sql.end(); }
}

function checkout(paymentStatus: "paid" | "unpaid", userId = users[0]) {
  const params = buildCreditsCheckoutParams({ mode: "payment", amountUsd: 5, crypto: false,
    customerId: `cus_fixture_${runId}`, userId, environment: "test", appUrl: "https://gateway.example.invalid" });
  assert.equal(params.line_items?.[0].price_data?.unit_amount, 500);
  return { id: `cs_test_fixture_${randomUUID()}`, object: "checkout.session", livemode: false,
    mode: params.mode, currency: "usd", amount_total: 500, payment_status: paymentStatus, customer: `cus_fixture_${runId}`,
    metadata: params.metadata, payment_intent: `pi_fixture_${runId}`, invoice: null };
}
function event(type: Stripe.Event.Type, object: ReturnType<typeof checkout>) {
  const id = `evt_fixture_${randomUUID()}`;
  eventIds.push(id);
  return { id, object: "event", type, livemode: false, created: Math.floor(Date.now() / 1000), data: { object } };
}
async function deliver(payload: ReturnType<typeof event>, expectedStatus: number | readonly number[],
  options: { signature?: null; secret?: string; timestamp?: number; tamper?: boolean } = {}) {
  const body = JSON.stringify(payload);
  const headers = new Headers({ "content-type": "application/json" });
  if (options.signature !== null) headers.set("stripe-signature", Stripe.webhooks.generateTestHeaderString({
    payload: body, secret: options.secret ?? secret, timestamp: options.timestamp,
  }));
  const response = await runWithRequestDatabase(connection!, () => handleStripeWebhook(new Request("https://gateway.example.invalid/api/stripe/webhook", {
    method: "POST", headers, body: options.tamper ? `${body} ` : body,
  })));
  const result = await response.text();
  assert.ok((typeof expectedStatus === "number" ? [expectedStatus] : expectedStatus).includes(response.status), `${payload.type}: status ${response.status}, ${result}`);
  if (response.status === 503) assert.equal(response.headers.get("Retry-After"), String(STRIPE_WEBHOOK_RETRY_AFTER_SECONDS));
  return response.status;
}
async function addUser(id: string) {
  await sql.query('INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$2,$3,true,now(),now())', [id, "Stripe acceptance fixture", `${id}@example.invalid`]);
}
async function assertWallet(testBalance: number, ledgerCount: number) {
  const wallet = (await sql.query("SELECT balance_micro_usd,test_balance_micro_usd,legacy_balance_micro_usd FROM credit_wallet WHERE user_id=$1", [users[0]])).rows[0];
  assert.deepEqual(wallet, { balance_micro_usd: 12345, test_balance_micro_usd: testBalance, legacy_balance_micro_usd: "67890" });
  const ledger = (await sql.query("SELECT count(*)::int AS count,coalesce(sum(amount_micro_usd),0)::int AS total FROM credit_ledger WHERE user_id=$1", [users[0]])).rows[0];
  assert.deepEqual(ledger, { count: ledgerCount, total: testBalance });
}
async function status(id: string) {
  return (await sql.query("SELECT status FROM stripe_webhook_event WHERE stripe_event_id=$1", [id])).rows[0]?.status;
}
async function assertNoEvent(id: string) { assert.equal(await status(id), undefined); }
async function receipt(id: string) {
  return (await sql.query("SELECT status,processing_token FROM stripe_webhook_event WHERE stripe_event_id=$1", [id])).rows[0];
}
async function expire(id: string) {
  await sql.query("UPDATE stripe_webhook_event SET processing_lease_expires_at=clock_timestamp()-interval '1 second' WHERE stripe_event_id=$1", [id]);
}
async function inDatabase<T>(operation: () => Promise<T>): Promise<T> {
  let result: { value: T } | undefined;
  await runWithRequestDatabase(connection!, async () => {
    result = { value: await operation() };
    return new Response(null);
  });
  if (!result) throw new Error("Database operation did not run.");
  return result.value;
}

async function settleAll<T>(operations: Promise<T>[]): Promise<T[]> {
  const results = await Promise.allSettled(operations);
  return results.map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
}
