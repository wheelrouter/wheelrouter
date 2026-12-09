import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { Pool } from "pg";

loadLocalEnvDefaults([".env.local", ".env"]);

if (process.env.NODE_ENV === "production") {
  throw new Error("Credit ledger uniqueness smoke refuses production.");
}
if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is required for credit ledger uniqueness smoke.",
  );
}

const databaseHost = new URL(process.env.DATABASE_URL).hostname;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 4,
  ssl: ["localhost", "127.0.0.1", "::1"].includes(databaseHost)
    ? false
    : { rejectUnauthorized: false },
});
const suffix = randomUUID();
const userId = `usr_debit_unique_${suffix}`;
const usageEventId = `usage_debit_unique_${suffix}`;
const assertions: Array<{ name: string; passed: boolean; value?: unknown }> =
  [];
const ledgerInsertSql = `INSERT INTO public."credit_ledger"
  ("id", "user_id", "usage_event_id", "type", "amount_micro_usd", "balance_after_micro_usd")
 VALUES ($1, $2, $3, $4, $5, 7000000)`;

try {
  const index = await pool.query<{
    indexdef: string;
    indisunique: boolean;
    valid: boolean;
  }>(`
    SELECT pg_get_indexdef(index_class.oid) AS indexdef,
           index_meta.indisunique,
           index_meta.indisvalid AS valid
    FROM pg_class AS index_class
    JOIN pg_index AS index_meta ON index_meta.indexrelid = index_class.oid
    WHERE index_class.relname = 'credit_ledger_one_usage_debit'
  `);
  record(
    "index_is_unique_and_partial",
    index.rows.length === 1 &&
      index.rows[0]?.indisunique === true &&
      index.rows[0]?.valid === true &&
      index.rows[0]?.indexdef.includes(
        "WHERE ((type = 'debit'::text) AND (usage_event_id IS NOT NULL))",
      ),
    index.rows[0] ?? null,
  );

  const now = new Date();
  await pool.query(
    `INSERT INTO public."user"
      ("id", "name", "email", "email_verified", "created_at", "updated_at")
     VALUES ($1, $2, $3, true, $4, $4)`,
    [
      userId,
      "Debit uniqueness smoke",
      `debit-unique-${suffix}@example.test`,
      now,
    ],
  );
  await pool.query(
    `INSERT INTO public."usage_event"
      ("id", "user_id", "model", "provider", "status_code", "created_at")
     VALUES ($1, $2, 'openai/gpt-4.1-mini', 'openai', '200', $3)`,
    [usageEventId, userId, now],
  );

  const debitWrites = await raceDebitWrites();
  const fulfilled = debitWrites.filter(
    (result) => result.status === "fulfilled",
  );
  const rejected = debitWrites.filter((result) => result.status === "rejected");
  const rejectedError =
    rejected[0]?.status === "rejected" ? rejected[0].reason : null;
  record(
    "concurrent_debits_accept_exactly_one",
    fulfilled.length === 1 && rejected.length === 1,
    {
      fulfilled: fulfilled.length,
      rejected: rejected.length,
    },
  );
  record(
    "duplicate_rejected_by_usage_debit_constraint",
    readPgCode(rejectedError) === "23505" &&
      readConstraint(rejectedError) === "credit_ledger_one_usage_debit",
    {
      code: readPgCode(rejectedError),
      constraint: readConstraint(rejectedError),
    },
  );

  const debitCount = await pool.query<{ value: string }>(
    `SELECT count(*) AS value
     FROM public."credit_ledger"
     WHERE "usage_event_id" = $1 AND "type" = 'debit'`,
    [usageEventId],
  );
  record(
    "one_debit_persists_for_usage_event",
    Number(debitCount.rows[0]?.value) === 1,
    debitCount.rows[0]?.value ?? null,
  );

  await insertLedger("adjustment", `ledger_adjustment_${suffix}`, 0);
  const adjustmentCount = await pool.query<{ value: string }>(
    `SELECT count(*) AS value
     FROM public."credit_ledger"
     WHERE "usage_event_id" = $1 AND "type" = 'adjustment'`,
    [usageEventId],
  );
  record(
    "non_debit_entry_can_share_usage_event",
    Number(adjustmentCount.rows[0]?.value) === 1,
  );

  const failed = assertions.filter((assertion) => !assertion.passed);
  console.log(
    JSON.stringify(
      {
        assertions,
        object: "credit_ledger_usage_debit_unique_smoke",
        status: failed.length === 0 ? "passed" : "failed",
      },
      null,
      process.argv.includes("--json") ? 2 : 0,
    ),
  );
  if (failed.length > 0) process.exitCode = 1;
} finally {
  await pool.query('DELETE FROM public.credit_ledger WHERE user_id = $1', [userId]);
  await pool.query('DELETE FROM public."user" WHERE "id" = $1', [userId]);
  await pool.end();
}

function insertLedger(type: string, id: string, amountMicroUsd: number) {
  return pool.query(ledgerInsertSql, [
    id,
    userId,
    usageEventId,
    type,
    amountMicroUsd,
  ]);
}

async function raceDebitWrites() {
  const first = await pool.connect();
  const second = await pool.connect();
  let firstTransactionOpen = false;
  let secondTransactionOpen = false;
  try {
    await first.query("BEGIN");
    firstTransactionOpen = true;
    await second.query("BEGIN");
    secondTransactionOpen = true;
    await first.query(ledgerInsertSql, [
      `ledger_debit_a_${suffix}`,
      userId,
      usageEventId,
      "debit",
      -11,
    ]);
    const secondWrite = second
      .query(ledgerInsertSql, [
        `ledger_debit_b_${suffix}`,
        userId,
        usageEventId,
        "debit",
        -11,
      ])
      .then(
        () => ({ status: "fulfilled" as const }),
        (reason: unknown) => ({ reason, status: "rejected" as const }),
      );

    await new Promise((resolve) => setTimeout(resolve, 50));
    await first.query("COMMIT");
    firstTransactionOpen = false;
    const secondResult = await secondWrite;
    await second.query("ROLLBACK");
    secondTransactionOpen = false;
    return [{ status: "fulfilled" as const }, secondResult];
  } finally {
    if (firstTransactionOpen) {
      await first.query("ROLLBACK").catch(() => undefined);
    }
    if (secondTransactionOpen) {
      await second.query("ROLLBACK").catch(() => undefined);
    }
    first.release();
    second.release();
  }
}

function readPgCode(error: unknown) {
  return readErrorProperty(error, "code");
}

function readConstraint(error: unknown) {
  return readErrorProperty(error, "constraint");
}

function readErrorProperty(error: unknown, property: string): string | null {
  if (!error || typeof error !== "object") return null;
  const value = Reflect.get(error, property);
  return typeof value === "string" ? value : null;
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function loadLocalEnvDefaults(files: Array<string>) {
  for (const file of files) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("="))
        continue;
      const separator = trimmed.indexOf("=");
      const key = trimmed.slice(0, separator).trim();
      let value = trimmed.slice(separator + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}
