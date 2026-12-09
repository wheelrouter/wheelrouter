import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { parseEnv } from "node:util";

// Deliberately excluded from automatic/fixture suites: these calls incur real
// OpenAI costs. Only a loopback app and the existing isolated preview DB qualify.
assert.equal(
  process.env.REAL_OPENAI_ACCEPTANCE,
  "1",
  "Explicit real-provider acceptance opt-in required.",
);
const base = process.env.REAL_OPENAI_BASE_URL || "http://127.0.0.1:3002";
assert.equal(new URL(base).origin, "http://127.0.0.1:3002");
const source = parseEnv(await fs.readFile(".env.local", "utf8"));
const database = new URL(source.DATABASE_URL!);
assert.ok(
  ["127.0.0.1", "localhost"].includes(database.hostname) &&
    database.port === "55479",
);
database.pathname = "/wheelrouter_local_preview";
process.env.DATABASE_URL = database.toString();
process.env.SMOKE_BASE_URL = base;
process.env.NODE_ENV = "development";
process.env.SUB2API_MANAGED_ENABLED = "false";

const [
  { db },
  schema,
  { eq, and, inArray },
  { createApiKeyForUser, revokeApiKeyForUser },
  { getAuthCookie },
  { estimateModelCostMicroUsd, findGatewayModel },
] = await Promise.all([
  import("#/db"),
  import("#/db/schema"),
  import("drizzle-orm"),
  import("#/lib/api-keys.server"),
  import("./auth"),
  import("#/lib/ai/models"),
]);
const ids = [
  "gpt-6.1-sol",
  "gpt-6.1-terra",
  "gpt-6-astra",
  "gpt-6-sol",
  "gpt-6-luna",
];
const [owner] = await db
  .select({ id: schema.user.id })
  .from(schema.user)
  .where(eq(schema.user.email, "preview@example.invalid"))
  .limit(1);
assert.ok(
  owner,
  "Existing isolated preview account required; never auto-seed real acceptance.",
);
const [before] = await db
  .select()
  .from(schema.creditWallet)
  .where(eq(schema.creditWallet.userId, owner.id));
assert.ok(before && before.balanceMicroUsd > 100_000);
const results: Record<string, unknown>[] = [];
const generations: string[] = [];
let key: Awaited<ReturnType<typeof createApiKeyForUser>> | undefined;
let failure: unknown;

function record(name: string, details: Record<string, unknown> = {}) {
  results.push({ name, passed: true, ...details });
  console.log(`PASS ${name}`);
}
async function call(
  path: string,
  body: object,
  headers: Record<string, string>,
) {
  return fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
}
async function checkResult(
  response: Response,
  modelId: string,
  expected: string,
  stream: boolean,
) {
  assert.equal(
    response.status,
    200,
    `Real ${modelId} ${stream ? "SSE" : "JSON"} returned ${response.status}: ${response.ok ? "" : (await response.text()).slice(0, 350)}`,
  );
  const generation = response.headers.get("x-generation-id");
  assert.ok(generation);
  generations.push(generation);
  let content = "";
  let usage:
    | { prompt_tokens: number; completion_tokens: number; total_tokens: number }
    | undefined;
  let chunkCount = 0;
  let done = 0;
  if (stream) {
    assert.match(
      response.headers.get("content-type") || "",
      /text\/event-stream/,
    );
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      chunkCount++;
      text += decoder.decode(item.value, { stream: true });
    }
    text += decoder.decode();
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const value = line.slice(5).trim();
      if (value === "[DONE]") {
        done++;
        continue;
      }
      if (!value) continue;
      const frame = JSON.parse(value);
      content += frame.choices?.[0]?.delta?.content || "";
      if (frame.usage) usage = frame.usage;
    }
    assert.equal(done, 1);
    assert.ok(
      chunkCount > 1,
      "Streaming must arrive in multiple transport chunks.",
    );
  } else {
    const body = await response.json();
    content = body.choices?.[0]?.message?.content || "";
    usage = body.usage;
  }
  assert.ok(
    content.includes(expected),
    `Reply did not contain the request-specific answer ${expected}.`,
  );
  assert.ok(!content.includes("controlled OpenAI-compatible fixture"));
  assert.ok(
    usage &&
      Number.isSafeInteger(usage.prompt_tokens) &&
      usage.prompt_tokens > 0,
  );
  assert.ok(
    Number.isSafeInteger(usage.completion_tokens) &&
      usage.completion_tokens > 0,
  );
  assert.equal(
    usage.total_tokens,
    usage.prompt_tokens + usage.completion_tokens,
  );
  const model = findGatewayModel(modelId)!;
  const cost = estimateModelCostMicroUsd({
    model,
    promptTokens: usage.prompt_tokens,
    completionTokens: usage.completion_tokens,
  });
  let persisted: typeof schema.usageEvent.$inferSelect | undefined;
  for (let i = 0; i < 40; i++) {
    [persisted] = await db
      .select()
      .from(schema.usageEvent)
      .where(eq(schema.usageEvent.id, generation));
    if (persisted?.costMicroUsd != null && persisted.statusCode === "200")
      break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(persisted);
  assert.equal(persisted.userId, owner.id);
  assert.equal(persisted.model, modelId);
  assert.equal(persisted.provider, "openai");
  assert.equal(persisted.totalTokens, usage.total_tokens);
  assert.equal(persisted.costMicroUsd, cost);
  assert.ok(
    persisted.providerRequestId,
    "Real upstream request ID must be persisted.",
  );
  assert.equal(persisted.isByok, false);
  const [billing] = await db
    .select()
    .from(schema.inferenceBillingRequest)
    .where(eq(schema.inferenceBillingRequest.generationId, generation));
  assert.equal(billing?.state, "settled");
  assert.equal(billing.settledPlatformChargeMicroUsd, cost);
  const [attempt] = await db
    .select()
    .from(schema.inferenceBillingAttempt)
    .where(
      and(
        eq(schema.inferenceBillingAttempt.billingRequestId, billing.id),
        eq(schema.inferenceBillingAttempt.attemptIndex, 0),
      ),
    );
  assert.equal(attempt?.state, "finalized");
  assert.equal(attempt.upstreamCostEvidence, "price_calculated");
  assert.equal(attempt.upstreamCostMicroUsd, cost);
  const debits = await db
    .select()
    .from(schema.creditLedger)
    .where(eq(schema.creditLedger.externalId, `usage:${generation}:debit`));
  assert.equal(debits.length, 1);
  assert.equal(debits[0].amountMicroUsd, -cost);
  record(
    `${modelId} ${stream ? "SSE" : "JSON"} / usage / billing / single debit`,
    {
      generation,
      providerRequestId: persisted.providerRequestId,
      usage,
      costMicroUsd: cost,
      costEvidence: "price_calculated",
      chunkCount,
    },
  );
  return content;
}

try {
  const cookie = await getAuthCookie({
    authEmail: "preview@example.invalid",
    authPassword: "LocalPreview2026!",
  });
  assert.ok(cookie);
  const sessionHeaders = { cookie };
  const preflight = await fetch(
    `${base}/api/providers/preflight?provider=openai&model=openai%2Fgpt-6.1-sol`,
    { headers: sessionHeaders },
  );
  const facts = await preflight.json();
  assert.equal(facts.providers?.[0]?.base_url_origin, "https://api.openai.com");
  assert.equal(facts.providers?.[0]?.status, "ready");
  record("official OpenAI endpoint preflight (not chat proof)");
  const catalogResponse = await fetch(`${base}/api/models/callable`, {
    headers: sessionHeaders,
  });
  const catalog = await catalogResponse.json();
  assert.equal(catalog.data?.length, 5);
  for (const id of ids)
    assert.ok(
      catalog.data.some((m: { id: string }) => m.id === `openai/${id}`),
    );
  record("session catalog exposes the five exact GPT-6 routes");
  key = await createApiKeyForUser(owner.id, {
    name: "Real OpenAI bounded acceptance",
    allowedModels: ids.map((id) => `openai/${id}`).join(","),
    monthlyBudgetUsd: 0.1,
    requestsPerMinute: 30,
    tokensPerMinute: 12_000,
  });
  const keyHeaders = { authorization: `Bearer ${key.plaintextKey}` };
  for (const id of ids) {
    for (const stream of [false, true]) {
      const a = Math.floor(Math.random() * 100) + 300;
      const b = Math.floor(Math.random() * 100) + 500;
      const response = await call(
        "/v1/chat/completions",
        {
          model: `openai/${id}`,
          max_tokens: 512,
          reasoning: { effort: "low" },
          messages: [
            {
              role: "user",
              content: `What is ${a} + ${b}? Reply with only the integer.`,
            },
          ],
          stream,
          provider: { only: ["openai"], allow_fallbacks: false },
        },
        keyHeaders,
      );
      await checkResult(response, `openai/${id}`, String(a + b), stream);
    }
  }
  const marker = `orchid-${randomUUID().slice(0, 8)}`;
  const firstMessages = [
    {
      role: "user",
      content: `Remember this code for the next turn: ${marker}. Reply only with that exact code.`,
    },
  ];
  const first = await call(
    "/api/chat/completions",
    {
      model: "openai/gpt-6.1-sol",
      max_tokens: 512,
      reasoning: { effort: "low" },
      messages: firstMessages,
      stream: true,
    },
    sessionHeaders,
  );
  const answer = await checkResult(first, "openai/gpt-6.1-sol", marker, true);
  const second = await call(
    "/api/chat/completions",
    {
      model: "openai/gpt-6.1-sol",
      max_tokens: 512,
      reasoning: { effort: "low" },
      stream: true,
      messages: [
        ...firstMessages,
        { role: "assistant", content: answer },
        {
          role: "user",
          content: "What code did I give you? Reply only with the exact code.",
        },
      ],
    },
    sessionHeaders,
  );
  await checkResult(second, "openai/gpt-6.1-sol", marker, true);
  record(
    "authenticated session multi-turn context through the first-party Chat handler",
  );
  const rejected = await call(
    "/v1/chat/completions",
    {
      model: "openai/gpt-6.1-sol",
      reasoning_effort: "none",
      messages: [{ role: "user", content: "Must reject before dispatch." }],
    },
    keyHeaders,
  );
  assert.equal(rejected.status, 400);
  assert.equal(
    (await rejected.json()).error.code,
    "unsupported_reasoning_effort",
  );
  record("unsupported effort rejected before upstream / billing");
  const disallowed = await call(
    "/v1/chat/completions",
    {
      model: "openai/gpt-4.1",
      messages: [{ role: "user", content: "Must not dispatch." }],
    },
    keyHeaders,
  );
  assert.equal(disallowed.status, 403);
  record("non-enabled model is denied");
  const activity = await fetch(
    `${base}/api/activity/events?generation=${generations[0]}&limit=5&page=1`,
    { headers: sessionHeaders },
  );
  assert.ok(
    (await activity.json()).rows?.some(
      (row: { generationId: string }) => row.generationId === generations[0],
    ),
  );
  record("Activity API links the real generation");
  const [after] = await db
    .select()
    .from(schema.creditWallet)
    .where(eq(schema.creditWallet.userId, owner.id));
  const rows = await db
    .select()
    .from(schema.usageEvent)
    .where(inArray(schema.usageEvent.id, generations));
  const total = rows.reduce((sum, row) => sum + row.costMicroUsd!, 0);
  assert.equal(before.balanceMicroUsd - after.balanceMicroUsd, total);
  assert.ok(total > 0 && total < 100_000);
  record("wallet debit exactly reconciles with all real generation costs", {
    totalCostMicroUsd: total,
  });
} catch (error) {
  failure = error;
  results.push({
    name: "real-provider acceptance",
    passed: false,
    error: error instanceof Error ? error.message : "Unknown failure",
  });
} finally {
  if (key)
    await revokeApiKeyForUser(owner.id, key.id, null, { actorApiKeyId: null });
  await fs.mkdir(".artifacts/real-provider-acceptance-20261031", {
    recursive: true,
  });
  await fs.writeFile(
    ".artifacts/real-provider-acceptance-20261031/chat-result.json",
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        base,
        upstream: "https://api.openai.com/v1",
        database: "wheelrouter_local_preview",
        keyRevoked: Boolean(key),
        secretMaterialPersisted: false,
        scope:
          "Real text inference; isolated granted local wallet. Calculated tariffs are not OpenAI invoices. No production or global cap certification.",
        generations,
        results,
      },
      null,
      2,
    ),
  );
  await (
    globalThis as typeof globalThis & { pool?: { end(): Promise<void> } }
  ).pool?.end();
}
if (failure) {
  console.error(
    "FAIL real-provider acceptance; see redacted chat-result.json.",
  );
  process.exitCode = 1;
}
