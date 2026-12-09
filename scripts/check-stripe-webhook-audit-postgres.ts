import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import pg from "pg";

import { runWithRequestDatabase } from "#/db";
import { auditStripeWebhooks } from "#/lib/stripe-webhook-audit.server";

const connection = process.env.STRIPE_ACCEPTANCE_TEST_DATABASE_URL?.trim();
if (!connection) throw new Error("STRIPE_ACCEPTANCE_TEST_DATABASE_URL is required.");
const target = new URL(connection);
if (!["postgres:", "postgresql:"].includes(target.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
    !/^\/agw_stripe_[a-z0-9_]*test$/.test(target.pathname) || target.search) {
  throw new Error("Use a dedicated loopback agw_stripe_*test database without connection overrides.");
}

const sql = new pg.Client({ connectionString: connection });
await sql.connect();
const run = promisify(execFile);
const userId = `stripe-audit-${randomUUID()}`;
const privateSentinel = `private-audit-fixture-${randomUUID()}`;
const eventIds: string[] = [];
const names = new Map<string, string>();
const originalDateNow = Date.now;
try {
  assert.equal((await sql.query("SELECT count(*)::int AS count FROM stripe_webhook_event")).rows[0].count, 0,
    "Use an empty dedicated Stripe audit fixture database migrated through 0084.");
  await sql.query('INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$2,$3,true,now(),now())', [userId, privateSentinel, `${userId}@example.invalid`]);
  await sql.query("INSERT INTO credit_wallet(id,user_id,balance_micro_usd,test_balance_micro_usd,legacy_balance_micro_usd) VALUES($1,$2,12345,6789,999)", [randomUUID(), userId]);
  await sql.query("INSERT INTO credit_ledger(id,user_id,type,amount_micro_usd,balance_after_micro_usd,billing_environment,description) VALUES($1,$2,'grant',12345,12345,'live',$3)", [randomUUID(), userId, privateSentinel]);
  await seed("failed", "failed", "test", -7200, 300);
  await seed("expired", "processing", "test", -3600, -1);
  await seed("fresh", "processing", "test", -60, 300);
  await seed("legacy_expired", "processing", "test", -600, null);
  await seed("legacy_fresh", "processing", "test", -60, null);
  await seed("processed", "processed", "test", -86400, null);
  await seed("unknown", "unrecognized", "test", -3600, null);
  await seed("live_expired", "processing", "live", -3600, -1);
  await seed("legacy_environment", "processing", "legacy_unknown", -3600, null);
  for (let index = 0; index < 6; index++) await seed(`processed_noise_${index}`, "processed", "test", -86400, 300);
  const before = await snapshot();

  // The application's wall clock must not decide whether a lease is expired.
  Date.now = () => 0;
  const all = await audit({ limit: 100 });
  Date.now = originalDateNow;
  assert.equal(all.scanned, 15);
  assert.equal(all.has_more, false);
  assert.deepEqual(all.page_counts, { processed: 7, fresh_processing: 1, expired_processing: 2, failed: 1, legacy_processing: 3, unknown: 1 });
  const byName = (name: string) => {
    const row = all.events.find((row) => row.event_id === names.get(name));
    assert.ok(row, `Missing fixture ${name}`);
    return row;
  };
  assert.equal(byName("failed").action, "review_failure_then_redeliver");
  assert.equal(byName("expired").action, "redeliver_event");
  assert.equal(byName("fresh").action, "wait_for_lease");
  assert.equal(byName("legacy_expired").action, "redeliver_event");
  assert.equal(byName("legacy_fresh").action, "wait_for_lease");
  assert.equal(byName("legacy_environment").action, "review_environment");
  assert.equal(byName("unknown").action, "review_status");
  assert.ok(all.events.every((row) => row.observed_at === all.events[0].observed_at));
  assert.ok(byName("expired").age_seconds >= 3600);
  assert.equal(all.events.at(-1)?.lease_state, "processed");

  const limited = await audit({ environment: "test", limit: 2 });
  assert.deepEqual(limited.events.map((row) => row.event_id), [names.get("failed"), names.get("expired")]);
  assert.equal(limited.has_more, true);
  assert.equal(Object.values(limited.page_counts).reduce((sum, value) => sum + value, 0), 2);
  const live = await audit({ environment: "live", limit: 100 });
  assert.deepEqual(live.events.map((row) => row.event_id), [names.get("live_expired")]);
  const legacy = await audit({ environment: "legacy_unknown", limit: 100 });
  assert.deepEqual(legacy.events.map((row) => row.event_id), [names.get("legacy_environment")]);
  const recheck = await audit({ environment: "test", limit: 2 });
  assert.deepEqual(recheck.events.map((row) => [row.event_id, row.lease_state, row.action]), limited.events.map((row) => [row.event_id, row.lease_state, row.action]));

  const eligible = await sql.query("SELECT stripe_event_id, (status='failed' OR (status='processing' AND coalesce(processing_lease_expires_at,created_at+interval '300 seconds')<=clock_timestamp())) AS eligible FROM stripe_webhook_event WHERE billing_environment IN ('test','live')");
  for (const row of eligible.rows) {
    const entry = all.events.find((item) => item.event_id === row.stripe_event_id);
    assert.ok(entry);
    assert.equal(["redeliver_event", "review_failure_then_redeliver"].includes(entry.action), row.eligible);
  }

  const env = { ...process.env, STRIPE_AUDIT_DATABASE_URL: connection, DATABASE_URL: "must-not-be-used" };
  const cli = await run("node_modules/.bin/tsx", ["scripts/audit-stripe-webhooks.ts", "--environment=test", "--limit=2", "--json"], { env });
  assert.equal(cli.stderr, "");
  const output = JSON.parse(cli.stdout);
  assert.equal(output.scanned, 2);
  assert.equal(output.has_more, true);
  const textOutput = await run("node_modules/.bin/tsx", ["scripts/audit-stripe-webhooks.ts", "--environment=live", "--limit=2"], { env });
  for (const result of [JSON.stringify(all), cli.stdout, cli.stderr, textOutput.stdout, textOutput.stderr]) {
    assert.ok(!result.includes(privateSentinel));
    assert.ok(!result.includes(userId));
    assert.ok(!result.includes("error_message"));
    assert.ok(!result.includes("processing_token"));
  }
  assert.deepEqual(Object.keys(all.events[0]).sort(), ["event_id", "type", "billing_environment", "status", "lease_state", "lease_expires_at", "effective_lease_expires_at", "observed_at", "age_seconds", "action"].sort());
  assert.deepEqual(await snapshot(), before, "Audit changed receipt, ledger or wallet snapshots.");
  console.log(JSON.stringify({ passed: true, fixture_events: 15, checks: [
    "database-clock classification and legacy fallback match claim eligibility",
    "actionable-first ordering, bounded limit, environment filters and page counts",
    "JSON and text CLI output exclude raw errors, tokens and user identity",
    "repeated read-only audits leave complete receipt, ledger and wallet snapshots unchanged",
  ] }, null, 2));
} finally {
  Date.now = originalDateNow;
  try {
    await sql.query("BEGIN");
    await sql.query("DELETE FROM stripe_webhook_event WHERE stripe_event_id=ANY($1::text[])", [eventIds]);
    await sql.query("DELETE FROM credit_ledger WHERE user_id=$1", [userId]);
    await sql.query("DELETE FROM credit_wallet WHERE user_id=$1", [userId]);
    await sql.query('DELETE FROM "user" WHERE id=$1', [userId]);
    await sql.query("COMMIT");
  } catch (error) { await sql.query("ROLLBACK"); throw error; }
  finally { await sql.end(); }
}

async function seed(name: string, status: string, environment: "test" | "live" | "legacy_unknown", createdSeconds: number, expiresSeconds: number | null) {
  const id = `evt_audit_${randomUUID()}`;
  eventIds.push(id);
  names.set(name, id);
  await sql.query("INSERT INTO stripe_webhook_event(id,stripe_event_id,billing_environment,livemode,type,status,error_message,processing_token,created_at,processing_lease_expires_at) VALUES($1,$2,$3,$4,'checkout.session.completed',$5,$6,$6,clock_timestamp()+$7*interval '1 second', CASE WHEN $8::integer IS NULL THEN NULL ELSE clock_timestamp()+$8*interval '1 second' END)", [
    `stripe:${environment}:${id}`, id, environment, environment === "legacy_unknown" ? null : environment === "live",
    status, privateSentinel, createdSeconds, expiresSeconds,
  ]);
}
async function audit(options: Parameters<typeof auditStripeWebhooks>[0]) {
  let result: Awaited<ReturnType<typeof auditStripeWebhooks>> | undefined;
  await runWithRequestDatabase(connection!, async () => {
    result = await auditStripeWebhooks(options);
    return new Response(null);
  });
  assert.ok(result);
  return result;
}
async function snapshot() {
  const statements = [
    "SELECT * FROM stripe_webhook_event ORDER BY id",
    "SELECT * FROM credit_ledger ORDER BY id",
    "SELECT * FROM credit_wallet ORDER BY id",
  ];
  const hashes: string[] = [];
  for (const statement of statements) {
    const rows = (await sql.query(statement)).rows;
    hashes.push(createHash("sha256").update(JSON.stringify(rows)).digest("hex"));
  }
  return hashes;
}
