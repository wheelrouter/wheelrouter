import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import pg from "pg";
import Stripe from "stripe";
import { db, runWithRequestDatabase } from "#/db";
import { user } from "#/db/schema";
import {
  createCreditOrder,
  attachOrderCheckout,
  fulfillCheckoutOrder,
  fulfillPaymentIntentOrder,
  getOrCreateAutoTopUpOrder,
  retryPendingNativeCreditOrders,
} from "#/lib/payment-order.server";
import { handleStripeWebhook } from "#/lib/billing.server";
import { createApiKeyForUser } from "#/lib/api-keys.server";
import { ensureDefaultWorkspaceForUser } from "#/lib/workspaces.server";
import { handleChatCompletionsApiPost } from "#/lib/ai/chat-completions-api.server";
import { handleResponsesApiPost } from "#/lib/ai/responses-api.server";
import { handleImageGenerationApiPost } from "#/lib/ai/image-api.server";
import {
  ensureManagedCoreAccount,
  getManagedCoreBalance,
  resolveManagedCoreKey,
} from "#/lib/sub2api-managed-account.server";
import { readManagedCoreConfig } from "#/lib/sub2api-managed-client.server";
import {
  reconcileManagedUsage,
  reconcilePendingManagedUsage,
} from "#/lib/sub2api-managed-reconciliation.server";
import { getUsageSummaryForUser } from "#/lib/usage.server";
import { getCreditSummaryForUser } from "#/lib/credits.server";
import { createManagedSandboxAcceptanceReport } from "#/lib/managed-sandbox-acceptance-report";

const connection = process.env.STRIPE_ACCEPTANCE_TEST_DATABASE_URL;
if (!connection) throw new Error("Dedicated test database required");
const dbUrl = new URL(connection);
if (
  dbUrl.hostname !== "127.0.0.1" ||
  !/^\/agw_stripe_[a-z0-9_]*test$/.test(dbUrl.pathname) ||
  dbUrl.search
)
  throw new Error("Unsafe test database");
// Do not trust the sandbox environment flag alone: verify actual topology.
const network = JSON.parse(
  execFileSync(
    "docker",
    ["network", "inspect", "wheelrouter-core-sandbox_sandbox"],
    { encoding: "utf8" },
  ),
)[0];
assert.equal(network.Internal, true);
for (const name of ["sub2api", "fixture"]) {
  const container = JSON.parse(
    execFileSync("docker", ["inspect", `wheelrouter-core-sandbox-${name}-1`], {
      encoding: "utf8",
    }),
  )[0];
  assert.deepEqual(Object.keys(container.NetworkSettings.Networks), [
    "wheelrouter-core-sandbox_sandbox",
  ]);
}

const origin = "http://127.0.0.1:8091";
async function native<T>(
  path: string,
  body?: unknown,
  token?: string,
): Promise<T> {
  const response = await fetch(`${origin}/api/v1${path}`, {
    method: body === undefined ? "GET" : "POST",
    redirect: "error",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  assert.equal(response.ok, true, `sandbox ${path}: status ${response.status}`);
  const result = (await response.json()) as {
    code: number;
    data: T;
    message?: string;
  };
  assert.equal(
    response.ok && result.code === 0,
    true,
    `sandbox ${path}: status ${response.status}`,
  );
  return result.data;
}
const admin = await native<{ access_token: string }>("/auth/login", {
  email: "admin@sandbox.wheelrouter.invalid",
  password: "sandbox-fixture-admin-not-a-real-secret",
});
const compliance = await native<{ required: boolean }>(
  "/admin/compliance",
  undefined,
  admin.access_token,
);
if (compliance.required)
  throw new Error(
    "Sandbox administrator must personally review and accept the native compliance commitment at http://127.0.0.1:8091. The harness will not accept it.",
  );
const adminKey = await native<{ key: string }>(
  "/admin/settings/admin-api-key/regenerate",
  {},
  admin.access_token,
);
const runId = randomUUID();
const group = await native<{ id: number }>(
  "/admin/groups",
  {
    name: `sandbox-${runId}`,
    platform: "openai",
    rate_multiplier: 1,
    subscription_type: "standard",
    is_exclusive: true,
    allow_image_generation: true,
    image_price_1k: 0.001,
    image_price_2k: 0.002,
    image_price_4k: 0.004,
  },
  admin.access_token,
);
await native(
  "/admin/accounts",
  {
    name: `fixture-${runId}`,
    platform: "openai",
    type: "apikey",
    credentials: {
      api_key: "sk-fixture-not-a-provider-secret",
      base_url: "https://fixture:8080",
    },
    concurrency: 5,
    priority: 1,
    group_ids: [group.id],
  },
  admin.access_token,
);
Object.assign(process.env, {
  DATABASE_URL: connection,
  BILLING_ENVIRONMENT: "test",
  STRIPE_SECRET_KEY: "sk_test_fixture_no_payment",
  STRIPE_WEBHOOK_SECRET: "whsec_managed_fixture",
  SUB2API_MANAGED_ENABLED: "true",
  SUB2API_MANAGED_ENVIRONMENT: "test",
  SUB2API_MANAGED_INSTANCE_ID: "sandbox-local",
  SUB2API_MANAGED_API_BASE_URL: `${origin}/api/v1`,
  SUB2API_MANAGED_ADMIN_KEY: adminKey.key,
  SUB2API_MANAGED_SECRET: "sandbox-fixture-encryption-00000000000000000000",
  SUB2API_MANAGED_GROUP_ID: String(group.id),
  SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: '1000000',
  SUB2API_MANAGED_SANDBOX: "isolated",
  SUB2API_MANAGED_IMAGE_MODELS_JSON: JSON.stringify([
    {
      id: "openai/gpt-image-2",
      name: "GPT Image 2 sandbox",
      upstream_model: "gpt-image-2",
      max_cost_micro_usd: 10_000,
      max_images: 1,
      allowed_sizes: ["1024x1024"],
      allowed_qualities: ["auto"],
    },
  ]),
  FREE_DAILY_REQUEST_LIMIT: "1000",
  FREE_MONTHLY_COST_LIMIT_MICRO_USD: "100000000",
});
const config = readManagedCoreConfig()!;
const sql = new pg.Client({ connectionString: connection });
await sql.connect();
const alice = `managed-alice-${runId}`,
  bob = `managed-bob-${runId}`;
const acceptanceAssertions: Array<{ name: string; passed: boolean }> = [];
try {
  const deliverStripeEvent = async (payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(payload);
    const signed = Stripe.webhooks.generateTestHeaderString({
      payload: serialized,
      secret: process.env.STRIPE_WEBHOOK_SECRET!,
    });
    const response = await runWithRequestDatabase(connection, () =>
      handleStripeWebhook(
        new Request("http://localhost/api/stripe/webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "stripe-signature": signed,
          },
          body: serialized,
        }),
      ),
    );
    assert.equal(response.status, 200, await response.text());
  };
  for (const id of [alice, bob])
    await db
      .insert(user)
      .values({
        id,
        name: "Managed acceptance fixture",
        email: `${id}@example.invalid`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
  const [a1, a2] = await Promise.all([
    ensureManagedCoreAccount(alice, config),
    ensureManagedCoreAccount(alice, config),
  ]);
  const b = await ensureManagedCoreAccount(bob, config);
  assert.equal(a1.coreUserId, a2.coreUserId);
  assert.notEqual(a1.coreUserId, b.coreUserId);
  acceptanceAssertions.push({
    name: "managed_identity_is_created_or_reused_once",
    passed: true,
  });
  console.error(
    "PASS automatic native identity, concurrent recovery, distinct users",
  );
  const workspace = await ensureDefaultWorkspaceForUser(alice);
  const key = await createApiKeyForUser(alice, {
    workspaceId: workspace.id,
    name: "Managed fixture",
  });
  const credential = await resolveManagedCoreKey(
    { userId: alice, apiKeyId: key.id },
    config,
  );
  await assert.rejects(
    resolveManagedCoreKey({ userId: bob, apiKeyId: key.id }, config),
    /not_authorized/,
  );
  assert.equal(credential.coreUserId, a1.coreUserId);
  console.error(
    "PASS frontend key maps to its native owner; cross-user mint denied",
  );
  const order = await createCreditOrder({
    userId: alice,
    environment: "test",
    amountMicroUsd: 5_000_000,
    chargeAmountCents: 500,
    stripeCustomerId: `cus_${runId}`,
  });
  assert.equal(order.authority, "sub2api");
  const checkout = {
    id: `cs_${runId}`,
    mode: "payment",
    payment_status: "paid",
    livemode: false,
    currency: "usd",
    amount_total: 500,
    customer: `cus_${runId}`,
    payment_intent: null,
    metadata: {
      wheelrouterOrderId: order.id,
      userId: alice,
      billingEnvironment: "test",
      creditsMicroUsd: "5000000",
    },
  };
  await attachOrderCheckout(order.id, checkout.id);
  const event = JSON.stringify({
    id: `evt_${runId}`,
    type: "checkout.session.completed",
    livemode: false,
    data: { object: checkout },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload: event,
    secret: process.env.STRIPE_WEBHOOK_SECRET!,
  });
  for (let repeat = 0; repeat < 2; repeat++) {
    const response = await runWithRequestDatabase(connection, () =>
      handleStripeWebhook(
        new Request("http://localhost/api/stripe/webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "stripe-signature": signature,
          },
          body: event,
        }),
      ),
    );
    assert.equal(response.status, 200, await response.text());
  }
  assert.equal(
    (await getManagedCoreBalance(alice))!.balanceMicroUsd,
    5_000_000,
  );
  assert.equal((await getManagedCoreBalance(bob))!.balanceMicroUsd, 0);
  assert.equal(
    (
      await sql.query(
        "SELECT count(*)::int AS count FROM credit_ledger WHERE user_id=$1",
        [alice],
      )
    ).rows[0].count,
    0,
  );
  acceptanceAssertions.push({
    name: "native_test_credit_is_replay_safe",
    passed: true,
  });
  console.error(
    "PASS signed paid order + replay: one native grant, zero WR grants, Bob unchanged",
  );
  const ids: string[] = [];
  for (const endpoint of ["chat/completions", "responses"]) {
    for (const stream of [false, true]) {
      const response = await runWithRequestDatabase(connection, () => {
        const request = new Request(`http://localhost/v1/${endpoint}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${key.plaintextKey}`,
          },
          body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            stream,
            ...(endpoint === "responses"
              ? { input: "hi", max_output_tokens: 32 }
              : {
                  messages: [{ role: "user", content: "hi" }],
                  max_tokens: 32,
                }),
          }),
        });
        return endpoint === "responses"
          ? handleResponsesApiPost(request)
          : handleChatCompletionsApiPost(request);
      });
      const text = await response.text();
      assert.equal(
        response.status,
        200,
        `${endpoint}/${stream}: ${text.slice(0, 200)}`,
      );
      assert.equal(response.headers.get("x-gateway-core"), "sub2api-managed");
      assert.ok(text.includes("SANDBOX OK"));
      ids.push(response.headers.get("x-generation-id")!);
      // Native persistence can lag the response. This is the same durable
      // recovery module a separate worker uses, not another inference request.
      let state: string = "pending";
      for (let attempt = 0; attempt < 12 && state === "pending"; attempt++) {
        state = await reconcileManagedUsage(ids.at(-1)!, config);
        if (state === "pending")
          await new Promise((resolve) => setTimeout(resolve, 500));
      }
      assert.equal(
        state,
        "finalized",
        "native receipt must eventually reconcile",
      );
    }
  }
  const records = (
    await sql.query(
      "SELECT id,cost_micro_usd,native_cost_usd,prompt_tokens,completion_tokens,cached_tokens,total_tokens,stream_accounting_state FROM usage_event WHERE id=ANY($1)",
      [ids],
    )
  ).rows;
  assert.equal(records.length, 4);
  for (const row of records) {
    assert.equal(row.stream_accounting_state, "finalized");
    assert.ok(row.cost_micro_usd > 0);
    assert.equal(row.prompt_tokens, 20);
    assert.equal(row.completion_tokens, 5);
    assert.equal(row.cached_tokens, 6);
    assert.equal(row.total_tokens, 25);
  }
  const spent = Math.round(
    records.reduce((sum, row) => sum + Number(row.native_cost_usd), 0) *
      1_000_000,
  );
  assert.equal(
    (await getManagedCoreBalance(alice))!.balanceMicroUsd,
    5_000_000 - spent,
  );
  assert.equal((await getManagedCoreBalance(bob))!.balanceMicroUsd, 0);
  acceptanceAssertions.push({
    name: "synthetic_text_receipt_reconciles_exact_cost",
    passed: true,
  });
  console.error(
    `PASS Chat + Responses, sync + streaming: 4 native receipts, balance delta = displayed spend (${spent} micro-USD)`,
  );
  assert.equal(
    (await getUsageSummaryForUser(alice)).totalCostMicroUsd30d,
    spent,
  );
  const summary = (await getCreditSummaryForUser(alice)).data;
  assert.equal(summary.total_credits_micro_usd, 5_000_000);
  assert.equal(summary.total_usage_micro_usd, spent);
  assert.equal(summary.balance_micro_usd, 5_000_000 - spent);
  assert.equal(summary.auto_top_up_enabled, false);
  console.error(
    "PASS dashboard aggregate sums native decimal costs before rounding, including cached/reasoning tokens",
  );

  const imageIdempotencyKey = `sandbox-image-${runId}`;
  const imageResponse = await runWithRequestDatabase(connection, () =>
    handleImageGenerationApiPost(
      new Request("http://localhost/v1/images/generations", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key.plaintextKey}`,
          "idempotency-key": imageIdempotencyKey,
        },
        body: JSON.stringify({
          model: "openai/gpt-image-2",
          prompt: "A synthetic routing wheel acceptance fixture",
          size: "1024x1024",
          n: 1,
        }),
      }),
    ),
  );
  const imageBody = await imageResponse.text();
  assert.equal(imageResponse.status, 200, imageBody.slice(0, 200));
  assert.equal(imageResponse.headers.get("x-gateway-core"), "sub2api-managed");
  assert.ok(imageBody.includes("b64_json"));
  acceptanceAssertions.push({
    name: "image_request_uses_account_scoped_native_key",
    passed: true,
  });
  const imageGenerationId = imageResponse.headers.get("x-generation-id")!;
  let imageState: string = "pending";
  for (let attempt = 0; attempt < 12 && imageState === "pending"; attempt++) {
    imageState = await reconcileManagedUsage(imageGenerationId, config);
    if (imageState === "pending")
      await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.equal(imageState, "finalized", "image receipt must eventually reconcile");
  const imageUsage = (
    await sql.query(
      `SELECT cost_micro_usd,native_billing_mode,native_media_type,native_image_count,
              native_image_size,stream_accounting_state
         FROM usage_event WHERE id=$1`,
      [imageGenerationId],
    )
  ).rows[0];
  assert.equal(imageUsage.stream_accounting_state, "finalized");
  assert.equal(imageUsage.native_billing_mode, "image");
  assert.equal(imageUsage.native_image_count, 1);
  assert.ok(imageUsage.cost_micro_usd > 0);
  acceptanceAssertions.push({
    name: "image_receipt_reconciles_exact_cost",
    passed: true,
  });
  const balanceAfterImage = (await getManagedCoreBalance(alice))!.balanceMicroUsd;
  const replay = await runWithRequestDatabase(connection, () =>
    handleImageGenerationApiPost(
      new Request("http://localhost/v1/images/generations", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key.plaintextKey}`,
          "idempotency-key": imageIdempotencyKey,
        },
        body: JSON.stringify({ model: "openai/gpt-image-2", prompt: "must not replay", size: "1024x1024" }),
      }),
    ),
  );
  await replay.body?.cancel();
  assert.equal(replay.status, 409);
  acceptanceAssertions.push({
    name: "image_idempotency_replay_is_rejected",
    passed: true,
  });
  assert.equal((await getManagedCoreBalance(alice))!.balanceMicroUsd, balanceAfterImage);
  assert.equal(
    (
      await sql.query("SELECT count(*)::int AS count FROM usage_event WHERE id=$1", [imageGenerationId])
    ).rows[0].count,
    1,
  );
  acceptanceAssertions.push({
    name: "image_replay_creates_no_second_debit",
    passed: true,
  });
  console.error(
    "PASS image generation: account-scoped native request, exact media receipt, replay denied without a second debit",
  );

  const transport = globalThis.fetch;
  // Fault injection only hides usage reads; the native request still executes
  // once. Restore transport before running the same worker as after a restart.
  let delayedId: string;
  try {
    globalThis.fetch = async (url, init) =>
      String(url).includes("/api/v1/admin/usage?")
        ? Response.json({ code: 0, data: { items: [], total: 0 } })
        : transport(url, init);
    const response = await runWithRequestDatabase(connection, () =>
      handleResponsesApiPost(
        new Request("http://localhost/v1/responses", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${key.plaintextKey}`,
          },
          body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            input: "hi",
            max_output_tokens: 32,
          }),
        }),
      ),
    );
    assert.equal(response.status, 200);
    await response.text();
    delayedId = response.headers.get("x-generation-id")!;
  } finally {
    globalThis.fetch = transport;
  }
  const pending = (
    await sql.query(
      "SELECT cost_micro_usd,stream_accounting_state FROM usage_event WHERE id=$1",
      [delayedId!],
    )
  ).rows[0];
  assert.equal(pending.cost_micro_usd, null);
  assert.equal(pending.stream_accounting_state, "pending");
  const afterDelayed = (await getManagedCoreBalance(alice))!.balanceMicroUsd;
  await Promise.all([
    reconcilePendingManagedUsage(100),
    reconcilePendingManagedUsage(100),
  ]);
  assert.equal(
    (
      await sql.query(
        "SELECT stream_accounting_state FROM usage_event WHERE id=$1",
        [delayedId!],
      )
    ).rows[0].stream_accounting_state,
    "finalized",
  );
  assert.equal(
    (await getManagedCoreBalance(alice))!.balanceMicroUsd,
    afterDelayed,
  );
  await assert.rejects(
    reconcileManagedUsage(delayedId!, {
      ...config,
      instanceId: "sandbox-other",
    }),
    /target_mismatch/,
  );
  console.error(
    "PASS delayed receipt recovery + concurrent workers: no new inference/debit; wrong instance denied",
  );

  // Simulate a response lost AFTER native committed the grant. Keep order paid
  // and retry the SAME persistent code (not a new credit or another charge).
  const recoveryOrder = await createCreditOrder({
    userId: alice,
    environment: "test",
    amountMicroUsd: 1_000_000,
    chargeAmountCents: 100,
    stripeCustomerId: `cus_${runId}`,
  });
  const recoveryCheckout = {
    ...checkout,
    id: `cs_recovery_${runId}`,
    amount_total: 100,
    metadata: {
      ...checkout.metadata,
      wheelrouterOrderId: recoveryOrder.id,
      creditsMicroUsd: "1000000",
    },
  };
  await attachOrderCheckout(recoveryOrder.id, recoveryCheckout.id);
  try {
    globalThis.fetch = async (url, init) => {
      const response = await transport(url, init);
      if (String(url).endsWith("/admin/redeem-codes/create-and-redeem")) {
        await response.arrayBuffer();
        throw new Error("fixture_lost_response_after_commit");
      }
      return response;
    };
    await assert.rejects(
      fulfillCheckoutOrder(recoveryCheckout, {
        stripeInvoiceId: null,
        stripePaymentIntentId: null,
        stripeReceiptUrl: null,
      }),
      /payment_credit_pending/,
    );
  } finally {
    globalThis.fetch = transport;
  }
  assert.equal(
    (await getManagedCoreBalance(alice))!.balanceMicroUsd,
    afterDelayed + 1_000_000,
  );
  await Promise.all([
    retryPendingNativeCreditOrders(100),
    retryPendingNativeCreditOrders(100),
  ]);
  assert.equal(
    (
      await sql.query("SELECT status FROM billing_credit_order WHERE id=$1", [
        recoveryOrder.id,
      ])
    ).rows[0].status,
    "credited",
  );
  assert.equal(
    (await getManagedCoreBalance(alice))!.balanceMicroUsd,
    afterDelayed + 1_000_000,
  );
  assert.equal((await getManagedCoreBalance(bob))!.balanceMicroUsd, 0);
  assert.equal(
    (
      await sql.query(
        "SELECT count(*)::int AS count FROM credit_ledger WHERE user_id=$1 AND amount_micro_usd<>0",
        [alice],
      )
    ).rows[0].count,
    0,
  );
  console.error(
    "PASS credit committed + response lost: concurrent durable recovery grants once, no second WR wallet",
  );

  const autoTopUpInput = {
    userId: alice,
    environment: "test" as const,
    amountMicroUsd: 2_000_000,
    chargeAmountCents: 200,
    stripeCustomerId: `cus_${runId}`,
    sourceIdempotencyKey: `auto-${runId}`,
  };
  const [autoOrderA, autoOrderB] = await Promise.all([
    getOrCreateAutoTopUpOrder(autoTopUpInput),
    getOrCreateAutoTopUpOrder(autoTopUpInput),
  ]);
  assert.equal(autoOrderA.id, autoOrderB.id);
  const autoPaymentIntent = {
    id: `pi_auto_${runId}`,
    status: "succeeded",
    livemode: false,
    currency: "usd",
    amount: 200,
    customer: `cus_${runId}`,
    latest_charge: `ch_auto_${runId}`,
    metadata: {
      wheelrouterOrderId: autoOrderA.id,
      userId: alice,
      billingEnvironment: "test",
      creditsMicroUsd: "2000000",
      purpose: "auto_top_up",
    },
  };
  const beforeAutoTopUp = (await getManagedCoreBalance(alice))!.balanceMicroUsd;
  const concurrentAutoResults = await Promise.allSettled([
    fulfillPaymentIntentOrder(autoPaymentIntent, {
      stripeChargeId: autoPaymentIntent.latest_charge,
      stripeReceiptUrl: null,
    }),
    fulfillPaymentIntentOrder(autoPaymentIntent, {
      stripeChargeId: autoPaymentIntent.latest_charge,
      stripeReceiptUrl: null,
    }),
  ]);
  assert.ok(
    concurrentAutoResults.some((result) => result.status === "fulfilled"),
  );
  await retryPendingNativeCreditOrders(100);
  assert.equal(
    (await getManagedCoreBalance(alice))!.balanceMicroUsd,
    beforeAutoTopUp + 2_000_000,
  );
  assert.deepEqual(
    (
      await sql.query(
        "SELECT status,stripe_payment_intent_id,stripe_charge_id FROM billing_credit_order WHERE id=$1",
        [autoOrderA.id],
      )
    ).rows[0],
    {
      status: "credited",
      stripe_payment_intent_id: autoPaymentIntent.id,
      stripe_charge_id: autoPaymentIntent.latest_charge,
    },
  );
  assert.equal(
    (
      await sql.query(
        "SELECT count(*)::int AS count FROM credit_ledger WHERE user_id=$1 AND amount_micro_usd<>0",
        [alice],
      )
    ).rows[0].count,
    0,
  );
  console.error(
    "PASS concurrent auto top-up recovery: one immutable order and one native grant, zero WR grants",
  );

  const adjustmentPaymentIntent = `pi_adjust_${runId}`;
  const adjustmentCharge = `ch_adjust_${runId}`;
  await sql.query(
    "UPDATE billing_credit_order SET stripe_payment_intent_id=$2,stripe_charge_id=$3 WHERE id=$1",
    [order.id, adjustmentPaymentIntent, adjustmentCharge],
  );
  const refundId = `re_${runId}`;
  const refundEvent = {
    id: `evt_refund_${runId}`,
    type: "charge.refunded",
    livemode: false,
    data: {
      object: {
        id: adjustmentCharge,
        amount: 500,
        amount_refunded: 100,
        currency: "usd",
        customer: `cus_${runId}`,
        metadata: { wheelrouterOrderId: order.id },
        payment_intent: adjustmentPaymentIntent,
        receipt_url: null,
        refunds: {
          data: [
            {
              id: refundId,
              amount: 100,
              metadata: { wheelrouterOrderId: order.id },
            },
          ],
        },
      },
    },
  };
  const beforeRefund = (await getManagedCoreBalance(alice))!.balanceMicroUsd;
  await deliverStripeEvent(refundEvent);
  await deliverStripeEvent({
    ...refundEvent,
    id: `evt_refund_replay_${runId}`,
  });
  assert.equal(
    (await getManagedCoreBalance(alice))!.balanceMicroUsd,
    beforeRefund - 1_000_000,
  );
  const refund = (
    await sql.query(
      "SELECT status,requested_credit_micro_usd,applied_credit_micro_usd,outstanding_debt_micro_usd FROM billing_credit_adjustment WHERE stripe_adjustment_id=$1",
      [refundId],
    )
  ).rows[0];
  assert.deepEqual(refund, {
    status: "applied",
    requested_credit_micro_usd: "1000000",
    applied_credit_micro_usd: "1000000",
    outstanding_debt_micro_usd: "0",
  });
  console.error(
    "PASS partial refund + distinct Stripe event replay: native debit applied exactly once",
  );

  // Simulate already-consumed credits without external inference, leaving only
  // 0.25 USD collectible. The disputed remainder becomes debt and blocks use.
  const beforeDrain = (await getManagedCoreBalance(alice))!.balanceMicroUsd;
  const drainMicroUsd = beforeDrain - 250_000;
  assert.ok(drainMicroUsd > 0);
  await fetch(`${origin}/api/v1/admin/users/${a1.coreUserId}/balance`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": adminKey.key,
      "idempotency-key": `sandbox-drain-${runId}`,
    },
    body: JSON.stringify({
      balance: drainMicroUsd / 1_000_000,
      operation: "subtract",
      notes: `Sandbox spent-credit debt fixture ${runId}`,
    }),
  }).then(async (response) =>
    assert.equal(response.ok, true, await response.text()),
  );
  const disputeId = `dp_${runId}`;
  const dispute = {
    id: disputeId,
    amount: 400,
    currency: "usd",
    status: "warning_needs_response",
    customer: `cus_${runId}`,
    metadata: { wheelrouterOrderId: order.id },
    payment_intent: adjustmentPaymentIntent,
    charge: {
      id: adjustmentCharge,
      customer: `cus_${runId}`,
      metadata: { wheelrouterOrderId: order.id },
      payment_intent: adjustmentPaymentIntent,
    },
  };
  await deliverStripeEvent({
    id: `evt_dispute_${runId}`,
    type: "charge.dispute.created",
    livemode: false,
    data: { object: dispute },
  });
  assert.equal((await getManagedCoreBalance(alice))!.balanceMicroUsd, 0);
  const debt = (
    await sql.query(
      "SELECT status,requested_credit_micro_usd,applied_credit_micro_usd,outstanding_debt_micro_usd FROM billing_credit_adjustment WHERE stripe_adjustment_id=$1",
      [disputeId],
    )
  ).rows[0];
  assert.deepEqual(debt, {
    status: "debt",
    requested_credit_micro_usd: "4000000",
    applied_credit_micro_usd: "250000",
    outstanding_debt_micro_usd: "3750000",
  });
  await assert.rejects(
    resolveManagedCoreKey({ userId: alice, apiKeyId: key.id }, config),
    /account_debt/,
  );
  console.error(
    "PASS insufficient disputed balance: available credit removed, remainder retained as debt, inference blocked",
  );

  await deliverStripeEvent({
    id: `evt_dispute_won_${runId}`,
    type: "charge.dispute.closed",
    livemode: false,
    data: { object: { ...dispute, status: "won" } },
  });
  await deliverStripeEvent({
    id: `evt_dispute_late_created_${runId}`,
    type: "charge.dispute.created",
    livemode: false,
    data: { object: dispute },
  });
  assert.equal((await getManagedCoreBalance(alice))!.balanceMicroUsd, 250_000);
  const reversed = (
    await sql.query(
      "SELECT status,reversed_credit_micro_usd,outstanding_debt_micro_usd FROM billing_credit_adjustment WHERE stripe_adjustment_id=$1",
      [disputeId],
    )
  ).rows[0];
  assert.deepEqual(reversed, {
    status: "reversed",
    reversed_credit_micro_usd: "250000",
    outstanding_debt_micro_usd: "0",
  });
  await resolveManagedCoreKey({ userId: alice, apiKeyId: key.id }, config);
  console.error(
    "PASS won dispute: restores only actually removed credit, cancels debt, late event cannot re-open debit",
  );

  const beforeDisabledRequest = (await getManagedCoreBalance(alice))!
    .balanceMicroUsd;
  await sql.query("UPDATE api_key SET disabled_at=now() WHERE id=$1", [key.id]);
  const disabled = await runWithRequestDatabase(connection, () =>
    handleChatCompletionsApiPost(
      new Request("http://localhost/v1/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key.plaintextKey}`,
        },
        body: JSON.stringify({
          model: "openai/gpt-4o-mini",
          messages: [{ role: "user", content: "hi" }],
        }),
      }),
    ),
  );
  await disabled.text();
  assert.equal(disabled.status, 403);
  assert.equal(
    (await getManagedCoreBalance(alice))!.balanceMicroUsd,
    beforeDisabledRequest,
  );
  acceptanceAssertions.push({
    name: "disabled_frontend_key_is_rejected",
    passed: true,
  });
  console.error("PASS disabled frontend key cannot consume native credits");
  console.error(
    "PASS no-egress native sandbox; no real Stripe charge or provider request",
  );
  process.stdout.write(
    `${createManagedSandboxAcceptanceReport({ assertions: acceptanceAssertions })}\n`,
  );
} finally {
  await sql.end();
}
// Records deliberately retained as local acceptance evidence, never delete money history.
process.exit(0);
