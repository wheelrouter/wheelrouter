import { existsSync, readFileSync } from "node:fs";

import { getTableConfig } from "drizzle-orm/pg-core";

import {
  apiKey,
  apiKeyAuthCode,
  apiKeyTokenReservation,
  apiKeyTokenWindow,
} from "#/db/schema";

// Static declarations only. This does not prove that PostgreSQL applied the migration.
const filename = "0076_api_key_token_reservations.sql";
const migrationPath = `drizzle/${filename}`;
const failures: string[] = [];
let total = 0;

check("0076 migration exists", existsSync(migrationPath));
const migration = existsSync(migrationPath)
  ? readFileSync(migrationPath, "utf8").replace(/--[^\n]*/g, "")
  : "";

for (const runner of [
  "scripts/apply-sql-migrations.ts",
  "scripts/apply-sql-migrations.mjs",
]) {
  const files = Array.from(
    readFileSync(runner, "utf8").matchAll(/['"](\d{4}_[^'"\n]+\.sql)['"]/g),
    (match) => match[1],
  );
  check(
    `${runner} includes 0076 exactly once`,
    files.filter((file) => file === filename).length === 1,
  );
}

const key = getTableConfig(apiKey);
const authCode = getTableConfig(apiKeyAuthCode);
const window = getTableConfig(apiKeyTokenWindow);
const reservation = getTableConfig(apiKeyTokenReservation);

for (const config of [key, authCode]) {
  check(
    `${config.name}.tokens_per_minute is nullable integer`,
    config.columns.some(
      (column) =>
        column.name === "tokens_per_minute" &&
        column.dataType === "number" &&
        !column.notNull,
    ),
  );
  check(
    `${config.name} has positive TPM check`,
    config.checks.some(
      (constraint) =>
        constraint.name === `${config.name}_tokens_per_minute_positive_check`,
    ),
  );
  check(
    `0076 declares ${config.name} positive TPM check`,
    migration.includes(
      `CONSTRAINT "${config.name}_tokens_per_minute_positive_check"`,
    ) &&
      migration.includes(
        'CHECK ("tokens_per_minute" IS NULL OR "tokens_per_minute" > 0)',
      ),
  );
}

check(
  "token window schema matches migration",
  window.name === "api_key_token_window" &&
    migration.includes('CREATE TABLE IF NOT EXISTS public."api_key_token_window"'),
);
check(
  "reservation schema matches migration",
  reservation.name === "api_key_token_reservation" &&
    migration.includes(
      'CREATE TABLE IF NOT EXISTS public."api_key_token_reservation"',
    ),
);
for (const columnName of [
  "id",
  "api_key_id",
  "window_started_at",
  "reserved_tokens",
  "counts_toward_limit",
  "actual_tokens",
  "state",
  "created_at",
  "dispatched_at",
  "closed_at",
]) {
  check(
    `reservation declares ${columnName}`,
    reservation.columns.some((column) => column.name === columnName) &&
      migration.includes(`"${columnName}"`),
  );
}
check(
  "reservation marker is independent from TPM counting",
  migration.includes('"counts_toward_limit" boolean NOT NULL DEFAULT true') &&
    migration.includes('"dispatched_at" timestamptz'),
);
check(
  "pending and settled reservations require dispatch evidence",
  migration.includes(
    `"state" = 'pending_reconciliation' AND "actual_tokens" IS NULL AND "dispatched_at" IS NOT NULL`,
  ) &&
    migration.includes(
      `"state" = 'settled' AND "actual_tokens" IS NOT NULL AND "dispatched_at" IS NOT NULL`,
    ),
);
check(
  "released reservations prohibit dispatch evidence",
  migration.includes(
    `"state" = 'released' AND "actual_tokens" = 0 AND "dispatched_at" IS NULL`,
  ),
);
check(
  "reservation retains idempotent request identity and pending index",
  migration.includes('"id" text PRIMARY KEY') &&
    migration.includes('"api_key_token_reservation_pending_idx"'),
);

const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
check(
  "package exposes the focused 0076 gate",
  packageJson.scripts?.["api-key-token-reservation-schema:check"] ===
    "tsx scripts/check-api-key-token-reservation-schema-contract.ts",
);

if (failures.length > 0) {
  console.error(
    `API key token reservation schema contract failed (${failures.length}/${total}):`,
  );
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `API key token reservation schema contract passed (${total} checks). Static declarations only; database enforcement not tested.`,
  );
}

function check(name: string, passed: boolean) {
  total += 1;
  if (!passed) failures.push(name);
}
