import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";

import { runWithRequestDatabase } from "../src/db/index";
import { deleteFixtureUsers } from "./lib/delete-fixture-users";

// Explicit local test target only; never fall back to runtime credentials.
const connectionString = process.env.FINANCIAL_RETENTION_TEST_DATABASE_URL;
if (!connectionString) throw new Error("FINANCIAL_RETENTION_TEST_DATABASE_URL is required.");
const target = new URL(connectionString);
if (!["postgres:", "postgresql:"].includes(target.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
    !/^\/agw_[a-z0-9_]+_test$/.test(target.pathname) || target.search || target.hash) {
  throw new Error("Expected an explicit loopback-only agw_*_test database.");
}

const client = new Client({ connectionString });
await client.connect();
try {
  await client.query("BEGIN");
  const owner = await createUser();
  const walletOwner = await createUser();
  const customerOwner = await createUser();
  const emptyOwner = await createUser();
  const generation = randomUUID();
  const key = randomUUID();
  const workspace = randomUUID();
  await client.query('INSERT INTO workspace(id,user_id,name,slug,created_by) VALUES($1,$2,$1,$1,$2)', [workspace, owner]);
  await client.query('INSERT INTO api_key(id,user_id,workspace_id,name,key_hash,key_prefix,key_last4) VALUES($1,$2,$3,$1,$1,\'fixture\',\'test\')', [key, owner, workspace]);
  await client.query('INSERT INTO usage_event(id,user_id,api_key_id,workspace_id,model,provider,status_code) VALUES($1,$2,$3,$4,\'fixture\',\'openai\',\'200\')', [generation, owner, key, workspace]);
  await client.query('INSERT INTO credit_ledger (id,user_id,usage_event_id,type,amount_micro_usd,balance_after_micro_usd) VALUES ($1,$1,$2,\'debit\',-100,100)', [owner, generation]);
  await client.query('INSERT INTO credit_wallet(id,user_id,balance_micro_usd,test_balance_micro_usd,legacy_balance_micro_usd) VALUES($1,$1,-50,200,300)', [walletOwner]);
  await client.query('INSERT INTO billing_customer(id,user_id,stripe_customer_id) VALUES($1,$1,$1)', [customerOwner]);
  const ledgerBefore = await rows("credit_ledger", owner);
  const walletBefore = await rows("credit_wallet", walletOwner);
  const customerBefore = await rows("billing_customer", customerOwner);

  // Rehearse the real migration against populated old-schema rows; the outer
  // transaction rolls back both DDL and fixtures, even if a check fails.
  if (process.argv.includes("--rehearse-migration")) {
    await client.query(await readFile(new URL("../drizzle/0081_financial_record_retention.sql", import.meta.url), "utf8"));
    assert.deepEqual(await rows("credit_ledger", owner), ledgerBefore);
    assert.deepEqual(await rows("credit_wallet", walletOwner), walletBefore);
    assert.deepEqual(await rows("billing_customer", customerOwner), customerBefore);
    console.log("PASS: migration preserves populated financial rows exactly.");
  }

  for (const [name, id] of [["ledger", owner], ["wallet", walletOwner], ["customer", customerOwner]]) {
    await rejected(() => client.query('DELETE FROM "user" WHERE id=$1', [id]), "23503");
    assert.equal((await client.query('SELECT id FROM "user" WHERE id=$1', [id])).rowCount, 1);
    console.log(`PASS: ${name} prevents owner deletion.`);
  }
  await rejected(() => client.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [[emptyOwner, owner]]), "23503");
  assert.equal((await client.query('SELECT id FROM "user" WHERE id=$1', [emptyOwner])).rowCount, 1);
  assert.deepEqual(await rows("credit_ledger", owner), ledgerBefore);
  assert.deepEqual(await rows("credit_wallet", walletOwner), walletBefore);
  assert.deepEqual(await rows("billing_customer", customerOwner), customerBefore);
  console.log("PASS: multi-owner deletion is atomic; balances and receipts are unchanged.");

  await client.query('DELETE FROM workspace WHERE id=$1', [workspace]);
  assert.equal((await client.query('SELECT id FROM api_key WHERE id=$1', [key])).rowCount, 0);
  assert.deepEqual(await rows("credit_ledger", owner), ledgerBefore);
  await client.query('DELETE FROM usage_event WHERE id=$1', [generation]);
  assert.deepEqual(await rows("credit_ledger", owner), ledgerBefore,
    "Usage retention must not erase the original debit identity.");
  await rejected(() => client.query('INSERT INTO credit_ledger(id,user_id,usage_event_id,type,amount_micro_usd,balance_after_micro_usd) VALUES($1,$2,$3,\'debit\',-100,0)', [randomUUID(), owner, generation]), "23505");
  console.log("PASS: workspace/key/usage cleanup preserves ledger and duplicate-debit protection.");
  await client.query('DELETE FROM "user" WHERE id=$1', [emptyOwner]);
  assert.equal((await client.query('SELECT id FROM "user" WHERE id=$1', [emptyOwner])).rowCount, 0);
  console.log("PASS: unrelated account deletion remains available.");
} finally {
  await client.query("ROLLBACK");
  await client.end();
}

// Run fixture teardown on committed rows through the same Drizzle helper used
// by existing smoke tests. A sentinel owner proves cleanup scope isolation.
if (!process.argv.includes("--rehearse-migration")) {
  await checkFixtureTeardown();
  await checkConcurrentDeletion();
}

async function createUser() {
  const id = `retention-${randomUUID()}`;
  await client.query('INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$1,$2,true,now(),now())', [id, `${id}@example.invalid`]);
  return id;
}

async function rows(table: "credit_ledger" | "credit_wallet" | "billing_customer", owner: string) {
  return (await client.query(`SELECT * FROM "${table}" WHERE user_id=$1 ORDER BY id`, [owner])).rows;
}

async function rejected(action: () => Promise<unknown>, code: string) {
  await client.query("SAVEPOINT expected_failure");
  await assert.rejects(action, { code });
  await client.query("ROLLBACK TO SAVEPOINT expected_failure");
  await client.query("RELEASE SAVEPOINT expected_failure");
}

async function checkFixtureTeardown() {
  const setup = new Client({ connectionString });
  const owners = [randomUUID(), randomUUID()];
  await setup.connect();
  try {
    for (const id of owners) {
      await setup.query('INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$1,$2,true,now(),now())', [id, `${id}@example.invalid`]);
      await setup.query('INSERT INTO credit_wallet(id,user_id,balance_micro_usd) VALUES($1,$1,100)', [id]);
      await setup.query('INSERT INTO credit_ledger(id,user_id,type,amount_micro_usd,balance_after_micro_usd) VALUES($1,$1,\'grant\',100,100)', [id]);
      await setup.query('INSERT INTO billing_customer(id,user_id,stripe_customer_id) VALUES($1,$1,$1)', [id]);
      await setup.query('INSERT INTO credit_wallet_environment_cutover(wallet_id,user_id,original_balance_micro_usd,verified_live_net_micro_usd,spendable_balance_micro_usd,quarantined_balance_micro_usd) VALUES($1,$1,100,100,100,0)', [id]);
    }
    await cleanupOwners([owners[0]]);
    await cleanupOwners([owners[0]]); // Idempotent even when the owner is gone.
    for (const table of ["user", "credit_wallet", "credit_ledger", "billing_customer", "credit_wallet_environment_cutover"]) {
      const identity = table === "user" ? "id" : "user_id";
      const result = await setup.query(`SELECT "${identity}" AS owner FROM "${table}" WHERE "${identity}"=ANY($1::text[])`, [owners]);
      assert.deepEqual(result.rows, [{ owner: owners[1] }], `${table}: cleanup must preserve the other owner.`);
    }
    console.log("PASS: explicit fixture cleanup is isolated, complete and replay-safe.");
  } finally {
    try { await cleanupOwners(owners); } finally { await setup.end(); }
  }
}

async function cleanupOwners(ids: string[]) {
  await runWithRequestDatabase(connectionString!, async () => {
    await deleteFixtureUsers(ids);
    return new Response(null, { status: 204 });
  });
}

async function checkConcurrentDeletion() {
  const writer = new Client({ connectionString });
  const deleter = new Client({ connectionString });
  await writer.connect();
  await deleter.connect();
  const owners = [randomUUID(), randomUUID()];
  try {
    for (const id of owners) {
      await writer.query('INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$1,$2,true,now(),now())', [id, `${id}@example.invalid`]);
    }
    // A concurrent credit wins: deletion waits for the real FK key-share lock,
    // then fails rather than erasing the committed transaction.
    const deletePid = Number((await deleter.query("SELECT pg_backend_pid() AS pid")).rows[0].pid);
    await writer.query("BEGIN");
    await writer.query('INSERT INTO credit_ledger(id,user_id,type,amount_micro_usd,balance_after_micro_usd) VALUES($1,$1,\'grant\',100,100)', [owners[0]]);
    const deletion = deleter.query('DELETE FROM "user" WHERE id=$1', [owners[0]]).then(() => "deleted", (error: { code: string }) => error.code);
    await waitForLock(writer, deletePid);
    await writer.query("COMMIT");
    assert.equal(await deletion, "23503");
    assert.equal((await writer.query('SELECT id FROM credit_ledger WHERE user_id=$1', [owners[0]])).rowCount, 1);

    // A deletion wins: a later financial insert must fail instead of creating
    // an ownerless record. Use the opposite lock order and two connections.
    const writePid = Number((await writer.query("SELECT pg_backend_pid() AS pid")).rows[0].pid);
    await deleter.query("BEGIN");
    await deleter.query('DELETE FROM "user" WHERE id=$1', [owners[1]]);
    const insertion = writer.query('INSERT INTO credit_ledger(id,user_id,type,amount_micro_usd,balance_after_micro_usd) VALUES($1,$1,\'grant\',100,100)', [owners[1]]).then(() => "inserted", (error: { code: string }) => error.code);
    await waitForLock(deleter, writePid);
    await deleter.query("COMMIT");
    assert.equal(await insertion, "23503");
    assert.equal((await writer.query('SELECT id FROM credit_ledger WHERE user_id=$1', [owners[1]])).rowCount, 0);
    console.log("PASS: concurrent credit/deletion in both lock orders cannot lose money or orphan a ledger.");
  } finally {
    // Close both sockets, releasing any lock even if a barrier assertion failed.
    await Promise.allSettled([writer.end(), deleter.end()]);
    await cleanupOwners(owners);
  }
}

async function waitForLock(observer: Client, pid: number) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const result = await observer.query("SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1", [pid]);
    if (result.rows[0]?.wait_event_type === "Lock") return;
    await new Promise((resolve) => setTimeout(resolve, 10));
    await observer.query("SELECT pg_stat_clear_snapshot()");
  }
  throw new Error("Concurrent regression did not reach its PostgreSQL lock barrier.");
}
