import { readFileSync } from "node:fs";

import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";

import { usageEvent } from "#/db/schema";

const migration = readFileSync(
  "drizzle/0067_stream_accounting_state.sql",
  "utf8",
);
const chat = readFileSync("src/lib/ai/chat-completions-api.server.ts", "utf8");
const credits = readFileSync("src/lib/credits.server.ts", "utf8");
const smoke = readFileSync("scripts/smoke/stream-accounting-state.ts", "utf8");
const packageJson = readFileSync("package.json", "utf8");
const contractRunner = readFileSync("scripts/check-contracts.ts", "utf8");
const failures: Array<string> = [];
const dialect = new PgDialect();
const usageEventConfig = getTableConfig(usageEvent);
const streamStateColumn = usageEventConfig.columns.find(
  (column) => column.name === "stream_accounting_state",
);
const streamClosedAtColumn = usageEventConfig.columns.find(
  (column) => column.name === "stream_accounting_closed_at",
);
const pendingIndex = usageEventConfig.indexes.find(
  (index) => index.config.name === "usage_event_stream_accounting_pending_idx",
)?.config;

check(
  "schema_persists_stream_accounting_lifecycle",
  streamStateColumn?.getSQLType() === "text" &&
    streamStateColumn.notNull === false &&
    streamClosedAtColumn?.getSQLType() === "timestamp" &&
    streamClosedAtColumn.notNull === false &&
    pendingIndex?.unique === false &&
    JSON.stringify(
      pendingIndex.columns.map((column) =>
        "name" in column ? column.name : undefined,
      ),
    ) === JSON.stringify(["created_at", "id"]) &&
    Boolean(pendingIndex.where) &&
    normalizeSql(dialect.sqlToQuery(pendingIndex.where!).sql) ===
      normalizeSql(`"stream_accounting_state" = 'pending'`),
);
check(
  "migration_backfills_and_constrains_state",
  includesAll(migration, [
    'ADD COLUMN IF NOT EXISTS "stream_accounting_state" text',
    "SET \"stream_accounting_state\" = 'pending'",
    "SET \"stream_accounting_state\" = 'finalized'",
    "\"error_message\" IS DISTINCT FROM 'stream_accounting_pending'",
    "usage_event_stream_accounting_state_check",
    "conrelid = 'public.\"usage_event\"'::regclass",
    "('pending', 'finalized', 'quarantined')",
    'CREATE INDEX CONCURRENTLY "usage_event_stream_accounting_pending_idx"',
    "index_meta.indisvalid",
    "index_meta.indrelid = 'public.\"usage_event\"'::regclass",
  ]),
);
check(
  "chat_opens_pending_state_without_overloading_errors",
  includesAll(chat, [
    "errorMessage: usage.errorMessage",
    "streamAccountingClosedAt:",
    "isStreaming && !shouldFinalizeStreamingUsage ? new Date() : null",
  ]) &&
    /streamAccountingState:\s*isStreaming\s*\?\s*shouldFinalizeStreamingUsage\s*\?\s*["']pending["']\s*:\s*["']finalized["']\s*:\s*null/.test(
      chat,
    ) &&
    !/\?\s*["']stream_accounting_pending["']/.test(chat),
);
check(
  "billing_enforces_dedicated_atomic_finalizer",
  includesAll(credits, [
    "if (event.streamed)",
    'event.streamAccountingState === "quarantined"',
    '"Streaming usage must be settled by the streaming finalizer."',
    'throw new Error("Quarantined streaming usage cannot be debited.")',
    'throw new Error("Quarantined streaming usage cannot be finalized.")',
    'accountingState !== "pending"',
    'streamAccountingState: "finalized"',
    "streamAccountingClosedAt: new Date()",
  ]),
);
check(
  "runtime_smoke_proves_state_machine_and_single_debit",
  includesAll(smoke, [
    "pending_state_is_a_server_fact",
    "legacy_backfill_migrates_historical_rows",
    "generic_debit_cannot_bypass_pending_state",
    "concurrent_finalizers_debit_exactly_once",
    "finalized_state_closes_with_exact_usage",
    "replay_is_idempotent",
    "finalized_stream_rejects_generic_debit",
    "quarantined_stream_cannot_be_debited_or_finalized",
  ]),
);
check(
  "package_and_contract_runner_expose_state_gate",
  includesAll(`${packageJson}\n${contractRunner}`, [
    '"stream-accounting-state:check"',
    '"stream-accounting-state:smoke"',
    "scripts/check-stream-accounting-state-contract.ts",
  ]),
);

if (failures.length > 0) {
  console.error("Stream accounting state contract failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Stream accounting state contract passed.");

function check(name: string, passed: boolean) {
  if (!passed) failures.push(name);
}

function includesAll(source: string, needles: Array<string>) {
  return needles.every((needle) => source.includes(needle));
}

function normalizeSql(value: string) {
  return value
    .replace(/"usage_event"\./g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}
