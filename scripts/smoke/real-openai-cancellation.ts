import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { parseEnv } from "node:util";

assert.equal(
  process.env.REAL_OPENAI_ACCEPTANCE,
  "1",
  "Explicit real-provider acceptance opt-in required.",
);
const base = "http://127.0.0.1:3002";
const source = parseEnv(await fs.readFile(".env.local", "utf8"));
const database = new URL(source.DATABASE_URL!);
assert.ok(
  ["127.0.0.1", "localhost"].includes(database.hostname) &&
    database.port === "55479",
);
database.pathname = "/wheelrouter_local_preview";
process.env.DATABASE_URL = database.toString();
process.env.NODE_ENV = "development";
process.env.SUB2API_MANAGED_ENABLED = "false";
const [{ db }, schema, { eq }, { createApiKeyForUser, revokeApiKeyForUser }] =
  await Promise.all([
    import("#/db"),
    import("#/db/schema"),
    import("drizzle-orm"),
    import("#/lib/api-keys.server"),
  ]);

// A distinct synthetic local actor prevents unknown-cost protection from
// blocking the user's working preview. No email, payment, or real user signup.
// Retain financial history and the pending case; never delete/refund to pass.
const actorId = randomUUID();
let key: Awaited<ReturnType<typeof createApiKeyForUser>> | undefined;
let generation: string | null = null;
let result: Record<string, unknown> = {};
try {
  await db.transaction(async (tx) => {
    await tx.insert(schema.user).values({
      id: actorId,
      name: "Real OpenAI cancellation acceptance",
      email: `real-openai-cancel-${actorId}@example.invalid`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await tx
      .insert(schema.userDataPolicy)
      .values({ id: randomUUID(), userId: actorId, paidTrain: true });
    await tx
      .insert(schema.creditWallet)
      .values({ id: randomUUID(), userId: actorId, balanceMicroUsd: 100_000 });
    await tx.insert(schema.creditLedger).values({
      id: randomUUID(),
      userId: actorId,
      type: "grant",
      amountMicroUsd: 100_000,
      balanceAfterMicroUsd: 100_000,
      description: "Isolated cancellation acceptance grant; not a payment.",
    });
  });
  key = await createApiKeyForUser(actorId, {
    name: "Real OpenAI cancel acceptance",
    allowedModels: "openai/gpt-6-luna",
    monthlyBudgetUsd: 0.01,
    requestsPerMinute: 5,
    tokensPerMinute: 2000,
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  let firstContentObserved = false;
  try {
    const response = await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key.plaintextKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "openai/gpt-6-luna",
        stream: true,
        max_tokens: 512,
        reasoning: { effort: "low" },
        messages: [
          {
            role: "user",
            content:
              "List the integers from 1 to 300, one integer on each line. No explanation.",
          },
        ],
        provider: { only: ["openai"], allow_fallbacks: false },
      }),
      signal: controller.signal,
    });
    assert.equal(response.status, 200);
    generation = response.headers.get("x-generation-id");
    assert.ok(generation);
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (!firstContentObserved) {
      const chunk = await reader.read();
      assert.equal(
        chunk.done,
        false,
        "Stream ended before a real mid-stream cancellation could be observed.",
      );
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const value = line.slice(5).trim();
        assert.notEqual(
          value,
          "[DONE]",
          "Stream completed before cancellation.",
        );
        if (!value) continue;
        if (JSON.parse(value).choices?.[0]?.delta?.content) {
          firstContentObserved = true;
          break;
        }
      }
    }
    controller.abort();
    await reader.cancel().catch(() => {});
  } finally {
    clearTimeout(timeout);
  }
  assert.ok(firstContentObserved);
  let usage: typeof schema.usageEvent.$inferSelect | undefined;
  let billing: typeof schema.inferenceBillingRequest.$inferSelect | undefined;
  for (let i = 0; i < 80; i++) {
    [usage] = await db
      .select()
      .from(schema.usageEvent)
      .where(eq(schema.usageEvent.id, generation!));
    [billing] = await db
      .select()
      .from(schema.inferenceBillingRequest)
      .where(eq(schema.inferenceBillingRequest.generationId, generation!));
    if (usage && billing?.state === "pending_reconciliation") break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(usage);
  assert.ok(billing);
  assert.equal(
    usage.costMicroUsd,
    null,
    "Cancellation is not proof of zero supplier cost.",
  );
  assert.equal(billing?.state, "pending_reconciliation");
  const debit = await db
    .select()
    .from(schema.creditLedger)
    .where(eq(schema.creditLedger.externalId, `usage:${generation}:debit`));
  assert.equal(
    debit.length,
    0,
    "Do not invent a final debit while supplier cost is unknown.",
  );
  const attemptsBefore = await db
    .select()
    .from(schema.inferenceBillingAttempt)
    .where(eq(schema.inferenceBillingAttempt.billingRequestId, billing.id));
  const requestsBefore = await db
    .select({ id: schema.inferenceBillingRequest.id })
    .from(schema.inferenceBillingRequest)
    .where(eq(schema.inferenceBillingRequest.userId, actorId));
  const retry = await fetch(`${base}/v1/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key.plaintextKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "openai/gpt-6-luna",
      max_tokens: 16,
      messages: [
        { role: "user", content: "Must remain protected, not redispatch." },
      ],
    }),
  });
  assert.equal(retry.status, 429);
  const attemptsAfter = await db
    .select()
    .from(schema.inferenceBillingAttempt)
    .where(eq(schema.inferenceBillingAttempt.billingRequestId, billing.id));
  assert.equal(attemptsAfter.length, attemptsBefore.length);
  const requestsAfter = await db
    .select({ id: schema.inferenceBillingRequest.id })
    .from(schema.inferenceBillingRequest)
    .where(eq(schema.inferenceBillingRequest.userId, actorId));
  assert.equal(requestsAfter.length, requestsBefore.length);
  result = {
    passed: true,
    actorId,
    generation,
    firstRealContentObserved: true,
    billingState: billing.state,
    usageStatus: usage.statusCode,
    costMicroUsd: null,
    finalDebitCount: 0,
    protectedRetryStatus: retry.status,
    limitation:
      "Real mid-stream cancellation works. Unknown supplier cost remains pending; automatic receipt-based recovery is not completed or certified.",
  };
  console.log(
    "PASS real mid-stream cancellation; unknown costs retained; follow-up protected (not recovery completion).",
  );
} catch (error) {
  result = {
    passed: false,
    actorId,
    generation,
    error: error instanceof Error ? error.message : "Unknown failure",
  };
  process.exitCode = 1;
  console.error(
    "FAIL cancellation acceptance; see redacted cancellation-result.json.",
  );
} finally {
  if (key)
    await revokeApiKeyForUser(actorId, key.id, null, { actorApiKeyId: null });
  await fs.mkdir(".artifacts/real-provider-acceptance-20261031", {
    recursive: true,
  });
  await fs.writeFile(
    ".artifacts/real-provider-acceptance-20261031/cancellation-result.json",
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        ...result,
        keyRevoked: Boolean(key),
        isolatedFinancialRecordsRetained: true,
        noEmailOrPayment: true,
        secretMaterialPersisted: false,
      },
      null,
      2,
    ),
  );
  await (
    globalThis as typeof globalThis & { pool?: { end(): Promise<void> } }
  ).pool?.end();
}
