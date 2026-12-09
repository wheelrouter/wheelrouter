import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Client } from "pg";

import { runWithRequestDatabase } from "#/db";
import {
  releasePlatformCredits,
  reservePlatformCredits,
} from "#/lib/inference-billing/platform-credit-reservation.server";
import { captureUsageBillingTerms } from "#/lib/inference-billing/usage-billing-terms";

// Use a disposable database migrated through 0078. Never use runtime DATABASE_URL.
const connectionString = process.env.CREDIT_QUARANTINE_TEST_DATABASE_URL;
if (!connectionString) throw new Error("CREDIT_QUARANTINE_TEST_DATABASE_URL is required.");
const target = new URL(connectionString);
if (!["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
    !/^\/agw_[a-z0-9_]+$/.test(target.pathname)) {
  throw new Error("Expected an explicitly named, loopback-only agw_ test database.");
}
const client = new Client({ connectionString });
const exec = promisify(execFile);
await client.connect();
try {
  assert.equal((await client.query('SELECT count(*)::int AS count FROM public."credit_wallet"')).rows[0].count, 0,
    "Use an empty disposable database migrated through 0078.");
  assert.equal((await client.query("SELECT to_regclass('public.credit_wallet_environment_cutover') AS table_name")).rows[0].table_name, null);

  for (const [name, balance] of [
    ["legacy", 100], ["mixed", 100], ["debt", -20], ["drift", 50],
    ["no-ledger", 75], ["old-hold", 80], ["live-hold", 100],
    ["live-only", 0], ["spent-legacy", 100],
  ] as const) {
    await client.query('INSERT INTO public."user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$1,$2,true,now(),now())', [name, `${name}@example.invalid`]);
    await client.query('INSERT INTO public."credit_wallet" (id,user_id,balance_micro_usd) VALUES ($1,$1,$2)', [name, balance]);
    if (!["no-ledger", "live-only"].includes(name)) {
      await ledger(name, name === "old-hold" || name === "drift" ? 100 : balance, "legacy_unknown", "grant");
    }
  }
  await ledger("old-hold", -20, "legacy_unknown", "reservation", "inference:old-hold:reservation");
  await credit("mixed", 50, "live");
  await credit("mixed", -10, "live");
  await credit("mixed", 70, "test");
  await credit("debt", 10, "live");
  await credit("drift", 10, "live");
  await credit("live-hold", 50, "live");
  await credit("live-only", 80, "live");
  await credit("spent-legacy", -20, "live");

  // Reproduce through the production wallet+reservation transaction, not a model.
  const legacyTerms = terms("legacy", "baseline", 10);
  assert.equal((await inDatabase(() => reservePlatformCredits({ terms: legacyTerms }))).reserved, true);
  await inDatabase(() => releasePlatformCredits({ terms: legacyTerms }));
  console.log("REPRODUCED: 0077 legacy balance funded a production platform reservation.");
  const holdTerms = terms("live-hold", "live-hold", 20);
  await inDatabase(() => reservePlatformCredits({ terms: holdTerms }));
  const ledgerBefore = (await client.query('SELECT * FROM public."credit_ledger" ORDER BY id')).rows;

  // Existing unproven holds must block the entire transaction (DDL included).
  await assert.rejects(migrate, /Legacy credit reservations remain unresolved/);
  assert.equal((await client.query("SELECT to_regclass('public.credit_wallet_environment_cutover') AS table_name")).rows[0].table_name, null);
  assert.equal((await wallet("legacy")).balance_micro_usd, 100);
  await inDatabase(() => releasePlatformCredits({ terms: terms("old-hold", "old-hold", 20) }));
  const ledgerAtCutover = (await client.query('SELECT * FROM public."credit_ledger" ORDER BY id')).rows;
  assert.equal(ledgerAtCutover.length, ledgerBefore.length + 1);

  await migrate();
  const expected: Record<string, [number, string, number]> = {
    legacy: [0, "100", 0], mixed: [40, "100", 70], debt: [-10, "0", 0],
    drift: [10, "50", 0], "no-ledger": [0, "75", 0], "old-hold": [0, "100", 0],
    "live-hold": [30, "100", 0], "live-only": [80, "0", 0], "spent-legacy": [-20, "100", 0],
  };
  for (const [name, [live, legacy, test]] of Object.entries(expected)) {
    const row = await wallet(name);
    assert.deepEqual([row.balance_micro_usd, row.legacy_balance_micro_usd, row.test_balance_micro_usd], [live, legacy, test], name);
  }
  assert.deepEqual((await client.query('SELECT * FROM public."credit_ledger" ORDER BY id')).rows, ledgerAtCutover,
    "Cutover must not rewrite/delete historical financial evidence.");
  await assert.rejects(() => inDatabase(() => reservePlatformCredits({ terms: terms("legacy", "after", 1) })), /Insufficient credits/);
  await inDatabase(() => releasePlatformCredits({ terms: holdTerms }));
  assert.equal((await wallet("live-hold")).balance_micro_usd, 50, "A known live hold releases only into known live funds.");
  await credit("mixed", 25, "live");
  await credit("mixed", 30, "test");
  await migrate();
  assert.equal((await wallet("mixed")).balance_micro_usd, 65, "Migration replay must preserve subsequent credits.");
  assert.equal((await wallet("mixed")).test_balance_micro_usd, 100);
  assert.equal((await wallet("mixed")).legacy_balance_micro_usd, "100");

  // Concurrent real transactions can spend only the verified 80, never legacy.
  const results = await Promise.allSettled(["one", "two"].map((id) => inDatabase(() => reservePlatformCredits({ terms: terms("live-only", id, 60) }))));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal((await wallet("live-only")).balance_micro_usd, 20);
  assert.equal((await client.query('SELECT count(*)::int AS count FROM public."credit_wallet_environment_cutover"')).rows[0].count, 9);
  console.log("PASS: quarantine, mixed modes, negative debt, ledger drift, old/live holds, atomic refusal, replay, evidence preservation, production reserve and concurrent spend.");
} finally {
  await client.end();
}

async function ledger(userId: string, amount: number, environment: string, type: string, externalId?: string) {
  await client.query('INSERT INTO public."credit_ledger" (id,user_id,type,billing_environment,external_id,amount_micro_usd,balance_after_micro_usd) VALUES (gen_random_uuid()::text,$1,$2,$3,$4,$5,0)', [userId, type, environment, externalId ?? null, amount]);
}
async function credit(userId: string, amount: number, environment: "live" | "test") {
  await ledger(userId, amount, environment, amount >= 0 ? "topup" : "debit");
  const column = environment === "test" ? "test_balance_micro_usd" : "balance_micro_usd";
  await client.query(`UPDATE public."credit_wallet" SET "${column}" = "${column}" + $2 WHERE user_id = $1`, [userId, amount]);
}
async function wallet(id: string) {
  return (await client.query<{ balance_micro_usd: number; test_balance_micro_usd: number; legacy_balance_micro_usd: string }>('SELECT * FROM public."credit_wallet" WHERE id=$1', [id])).rows[0];
}
function terms(userId: string, request: string, authorization: number) {
  return captureUsageBillingTerms({
    identity: { userId, gatewayRequestId: request, generationId: request, workspaceId: null, apiKeyId: null, surface: "chat" },
    price: { id: "test-price", modelId: "openai/test-model", provider: "openai", upstreamPricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 1 }, platformChargePricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 1 } },
    fundingSource: { kind: "platform", provider: "openai" },
    authorizedPlatformChargeMicroUsd: authorization,
  });
}
async function inDatabase<T>(operation: () => Promise<T>): Promise<T> {
  let result: { value: T } | undefined;
  await runWithRequestDatabase(connectionString!, async () => {
    result = { value: await operation() };
    return new Response(null);
  });
  if (!result) throw new Error("Operation did not run.");
  return result.value;
}
async function migrate() {
  await exec(process.execPath, ["scripts/apply-sql-migrations.mjs"], {
    env: { ...process.env, MIGRATION_DATABASE_URL: connectionString, MIGRATION_FILES: "0079_credit_wallet_legacy_quarantine.sql" },
  });
}
