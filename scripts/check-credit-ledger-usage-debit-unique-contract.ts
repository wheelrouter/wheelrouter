import { readFileSync } from "node:fs";

import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";

import { creditLedger } from "#/db/schema";

const migration = readFileSync(
  "drizzle/0066_credit_ledger_usage_debit_unique.sql",
  "utf8",
);
const smoke = readFileSync(
  "scripts/smoke/credit-ledger-usage-debit-unique.ts",
  "utf8",
);
const packageJson = readFileSync("package.json", "utf8");
const failures: Array<string> = [];
const dialect = new PgDialect();
const ledgerConfig = getTableConfig(creditLedger);
const usageDebitIndex = ledgerConfig.indexes.find(
  (index) => index.config.name === "credit_ledger_one_usage_debit",
)?.config;

check(
  "schema_has_partial_unique_usage_debit_index",
  usageDebitIndex?.unique === true &&
    JSON.stringify(
      usageDebitIndex.columns.map((column) =>
        "name" in column ? column.name : undefined,
      ),
    ) === JSON.stringify(["usage_event_id"]) &&
    Boolean(usageDebitIndex.where) &&
    normalizeSql(dialect.sqlToQuery(usageDebitIndex.where!).sql) ===
      normalizeSql(`"type" = 'debit' AND "usage_event_id" IS NOT NULL`),
);
check(
  "migration_refuses_existing_duplicates_before_indexing",
  includesAll(migration, [
    'GROUP BY "usage_event_id"',
    "HAVING count(*) > 1",
    "USING ERRCODE = '23505'",
    'CREATE UNIQUE INDEX CONCURRENTLY "credit_ledger_one_usage_debit"',
    'WHERE "type" = \'debit\' AND "usage_event_id" IS NOT NULL',
    "index_meta.indisunique",
    "index_meta.indisvalid",
    "RAISE EXCEPTION 'credit_ledger_one_usage_debit exists with an invalid definition.'",
  ]),
);
check(
  "runtime_smoke_proves_database_enforcement",
  includesAll(smoke, [
    "concurrent_debits_accept_exactly_one",
    "duplicate_rejected_by_usage_debit_constraint",
    "one_debit_persists_for_usage_event",
    "non_debit_entry_can_share_usage_event",
    "index_is_unique_and_partial",
  ]),
);
check(
  "package_exposes_contract_and_runtime_smoke",
  includesAll(packageJson, [
    '"billing-ledger-uniqueness:check"',
    '"billing-ledger-uniqueness:smoke"',
  ]),
);

if (failures.length > 0) {
  console.error("Credit ledger usage debit uniqueness contract failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Credit ledger usage debit uniqueness contract passed.");

function check(name: string, passed: boolean) {
  if (!passed) failures.push(name);
}

function includesAll(source: string, needles: Array<string>) {
  return needles.every((needle) => source.includes(needle));
}

function normalizeSql(value: string) {
  return value
    .replace(/"credit_ledger"\./g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}
