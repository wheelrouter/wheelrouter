import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { Client } from "pg";

const connection = process.env.TEST_DATABASE_URL;
if (!connection) throw new Error("TEST_DATABASE_URL is required.");
const target = new URL(connection);
if (!["postgres:", "postgresql:"].includes(target.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
    !/^\/agw_[a-z0-9_]+_test$/.test(target.pathname) || target.search || target.hash) {
  throw new Error("Use an explicit loopback-only agw_*_test database without URL overrides.");
}
process.env.DATABASE_URL = connection;
process.env.HTTP_PROXY = "";
process.env.HTTPS_PROXY = "";
process.env.OPENAI_API_KEY = "local-stream-fixture";

const client = new Client({ connectionString: connection });
await client.connect();
let owner = "";
let key = "";
let secret = "";
const owners: string[] = [];
let mode: "cancel" | "partial_usage" | "complete_usage_without_done" | "error" | "complete" = "cancel";
let disconnected = 0;
let dispatched = 0;
const upstream = createServer(async (req, res) => {
  for await (const _chunk of req) { /* Drain the complete request. */ }
  dispatched += 1;
  const activeMode = mode;
  res.writeHead(200, { "content-type": "text/event-stream", "x-request-id": `fixture-stream-${dispatched}` });
  const chunk = { id: "fixture", choices: [{ index: 0, delta: { content: "Partial answer" }, finish_reason: null }] };
  const usage = activeMode === "partial_usage"
    ? { prompt_tokens: 3 }
    : { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 };
  res.write(`data: ${JSON.stringify({ ...chunk, ...(["partial_usage", "complete_usage_without_done", "complete"].includes(activeMode) ? { usage } : {}) })}\n\n`);
  if (activeMode === "complete") {
    res.end("data: [DONE]\n\n");
  } else if (activeMode === "error") {
    res.end(`data: ${JSON.stringify({ error: { code: 502, message: "Fixture stream failure" }, choices: [{ index: 0, delta: {}, finish_reason: "error" }] })}\n\n`);
  } else {
    const timeout = setTimeout(() => res.destroy(), 5000);
    res.once("close", () => { clearTimeout(timeout); disconnected += 1; });
  }
});
try {
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const address = upstream.address();
  assert(address && typeof address !== "string");
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${address.port}/v1`;
  const { runWithRequestDatabase } = await import("../src/db/index");
  const { handleChatCompletionsApiPost } = await import("../src/lib/ai/chat-completions-api.server");
  const { getGenerationForApiKey } = await import("../src/lib/usage.server");
  const { recordPendingPlatformStream } = await import("../src/lib/inference-billing/platform-credit-reservation.server");
  const { captureUsageBillingTerms } = await import("../src/lib/inference-billing/usage-billing-terms");
  for (const scenario of ["cancel", "partial_usage", "complete_usage_without_done", "error", "complete"] as const) {
    mode = scenario;
    owner = randomUUID(); key = randomUUID(); secret = `sk-agw_${randomUUID()}`; owners.push(owner);
  await client.query('INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$1,$2,true,now(),now())', [owner, `${owner}@example.invalid`]);
  await client.query('INSERT INTO api_key(id,user_id,name,key_hash,key_prefix,key_last4,tokens_per_minute) VALUES($1,$2,$1,$3,\'fixture\',\'test\',100000)', [key, owner, createHash("sha256").update(secret).digest("hex")]);
  await client.query('INSERT INTO credit_wallet(id,user_id,balance_micro_usd) VALUES($1,$1,10000000)', [owner]);
  await client.query('INSERT INTO user_data_policy(id,user_id,paid_train) VALUES($1,$1,true)', [owner]);

    const before = await wallet();
    const response = await runWithRequestDatabase(connection, () => handleChatCompletionsApiPost(new Request("http://fixture.test/v1/chat/completions", {
      method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ model: "openai/gpt-4.1-mini", messages: [{ role: "user", content: "stream fixture" }], stream: true, provider: { only: ["openai"], allow_fallbacks: false } }),
    })));
    assert.equal(response.status, 200);
    const generation = response.headers.get("x-generation-id");
    assert(generation);
    if (scenario === "complete" || scenario === "error") {
      await response.text();
    } else {
      const reader = response.body!.getReader();
      const first = await reader.read();
      assert.equal(first.done, false);
      assert.match(new TextDecoder().decode(first.value), /Partial answer/);
      const cancelledBefore = disconnected;
      await reader.cancel("fixture client cancelled");
      await reader.cancel("repeat cancel");
      const deadline = Date.now() + 1000;
      while (disconnected === cancelledBefore && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(disconnected, cancelledBefore + 1, "Cancel must close the upstream socket.");
    }
    const row = (await client.query('SELECT * FROM usage_event WHERE id=$1 AND user_id=$2', [generation, owner])).rows[0];
    assert(row);
    assert.equal(row.status_code, scenario === "complete" ? "200" : scenario === "error" ? "502" : "499",
      `${scenario}: persisted outcome must match the interrupted stream.`);
    const billing = (await client.query('SELECT * FROM inference_billing_request WHERE generation_id=$1 AND user_id=$2', [generation, owner])).rows[0];
    const entries = (await client.query('SELECT type,amount_micro_usd FROM credit_ledger WHERE user_id=$1 AND (usage_event_id=$2 OR external_id LIKE $3)', [owner, generation, `inference:${billing.id}:%`])).rows;
    const attempt = (await client.query('SELECT * FROM inference_billing_attempt WHERE billing_request_id=$1', [billing.id])).rows[0];
    const tpm = (await client.query('SELECT state FROM api_key_token_reservation WHERE api_key_id=$1 AND id=$2', [key, `chat:${billing.id}:0`])).rows[0];
    const metadata = await getGenerationForApiKey({ apiKeyId: key, generationId: generation, userId: owner });
    assert.equal(metadata?.data.status_code, Number(row.status_code));
    assert.equal(metadata?.data.total_cost_micro_usd, row.cost_micro_usd);
    assert.equal(metadata?.data.stream_accounting_state, row.stream_accounting_state);
    assert.equal(await getGenerationForApiKey({ apiKeyId: key, generationId: generation, userId: randomUUID() }), null);
    const terms = captureUsageBillingTerms({
      identity: { gatewayRequestId: billing.id, generationId: generation, userId: owner, apiKeyId: key, workspaceId: null, surface: "chat" },
      price: attempt.price_snapshot, fundingSource: { kind: "platform", provider: "openai" },
      authorizedPlatformChargeMicroUsd: billing.authorized_platform_charge_micro_usd,
    });
    const pendingInput = { terms, usage: { id: generation, userId: owner, apiKeyId: key, workspaceId: null, model: "openai/gpt-4.1-mini", provider: "openai", isByok: false, streamed: true, streamAccountingState: "pending" as const, costMicroUsd: null, statusCode: 499 } };
    await recordPendingPlatformStream(pendingInput);
    await recordPendingPlatformStream(pendingInput);
    assert.deepEqual((await client.query('SELECT * FROM usage_event WHERE id=$1', [generation])).rows[0], row,
      "Repeated or late finalization must not rewrite the original outcome.");
    assert.deepEqual((await client.query('SELECT * FROM inference_billing_request WHERE id=$1', [billing.id])).rows[0], billing);
    assert.deepEqual((await client.query('SELECT type,amount_micro_usd FROM credit_ledger WHERE user_id=$1 AND (usage_event_id=$2 OR external_id LIKE $3)', [owner, generation, `inference:${billing.id}:%`])).rows, entries);
    await assert.rejects(() => recordPendingPlatformStream({
      ...pendingInput,
      terms: captureUsageBillingTerms({ ...terms, identity: { ...terms.identity, apiKeyId: randomUUID() } }),
    }), /Credit reservation does not match/);
    if (scenario === "complete") {
      assert.equal(row.stream_accounting_state, "finalized");
      assert.equal(billing.state, "settled");
      assert.equal(tpm.state, "settled");
      assert.equal(entries.filter(entry => entry.type === "debit").length, 1);
      assert.equal(before - await wallet(), row.cost_micro_usd);
    } else {
      assert.equal(row.stream_accounting_state, "pending");
      assert.equal(row.cost_micro_usd, null);
      assert.equal(row.finish_reason, scenario === "error" ? "error" : "cancelled");
      assert.equal(row.error_message, scenario === "error" ? "Fixture stream failure" : "client_cancelled");
      assert.equal(billing.state, "pending_reconciliation");
      assert.equal(billing.settled_platform_charge_micro_usd, null);
      assert.equal(attempt.upstream_cost_micro_usd, null);
      assert.equal(tpm.state, "pending_reconciliation");
      assert.equal(entries.length, 1);
      assert.equal(entries[0].type, "reservation");
      assert.equal(entries[0].amount_micro_usd, -billing.authorized_platform_charge_micro_usd);
      assert.equal(before - await wallet(), billing.authorized_platform_charge_micro_usd);
      for (const update of ["stream_accounting_state=NULL", "stream_accounting_state='finalized'", "streamed=false"]) {
        await assert.rejects(() => client.query(`UPDATE usage_event SET ${update} WHERE id=$1`, [generation]), { code: "23514" });
      }
      const dispatchesBeforeRetry = dispatched;
      const blocked = await runWithRequestDatabase(connection, () => handleChatCompletionsApiPost(new Request("http://fixture.test/v1/chat/completions", {
        method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
        body: JSON.stringify({ model: "openai/gpt-4.1-mini", messages: [{ role: "user", content: "retry unknown cost" }], stream: true }),
      })));
      await blocked.text();
      assert.equal(blocked.status, 429, "Unresolved cost must continue blocking the finite owner budget.");
      assert.equal(dispatched, dispatchesBeforeRetry);
    }
    console.log(`PASS: ${scenario}, persisted status ${row.status_code}, ${billing.state}, wallet/ledger/TPM agree.`);
  }
  assert.equal(dispatched, 5, "No hidden retry or duplicate dispatch.");
} finally {
  upstream.closeAllConnections();
  await new Promise<void>(resolve => upstream.close(() => resolve()));
  try {
    const { deleteFixtureUsers } = await import("./lib/delete-fixture-users");
    await deleteFixtureUsers(owners);
  } finally {
    await client.end();
    await (globalThis as { pool?: import("pg").Pool }).pool?.end();
  }
}

async function wallet(): Promise<number> {
  return (await client.query('SELECT balance_micro_usd FROM credit_wallet WHERE user_id=$1', [owner])).rows[0].balance_micro_usd;
}
