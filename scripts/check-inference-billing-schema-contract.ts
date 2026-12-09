import { existsSync, readFileSync } from "node:fs";

import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";

import {
  inferenceBillingAttempt,
  inferenceBillingRequest,
  usageEvent,
} from "#/db/schema";

// Inspect declarations only. This check neither opens a database nor proves
// that PostgreSQL has applied or enforced the migration.
const filename = "0073_inference_billing_contracts.sql";
const migrationPath = `drizzle/${filename}`;
const reconciliationFilename = "0075_inference_billing_reconciliation.sql";
const reconciliationMigrationPath = `drizzle/${reconciliationFilename}`;
const providerChannelAttributionFilename =
  "0100_provider_channel_billing_attribution.sql";
const providerChannelAttributionMigrationPath =
  `drizzle/${providerChannelAttributionFilename}`;
const failures: string[] = [];
let total = 0;
check("0073 migration exists", existsSync(migrationPath));
check(
  "0075 reconciliation migration exists",
  existsSync(reconciliationMigrationPath),
);
check(
  "0100 provider channel billing attribution migration exists",
  existsSync(providerChannelAttributionMigrationPath),
);
const migration = existsSync(migrationPath)
  ? readFileSync(migrationPath, "utf8")
      .replace(/--[^\n]*/g, "")
      .trim()
  : "";
const reconciliationMigration = existsSync(reconciliationMigrationPath)
  ? readFileSync(reconciliationMigrationPath, "utf8")
      .replace(/--[^\n]*/g, "")
      .trim()
  : "";
const providerChannelAttributionMigration = existsSync(
  providerChannelAttributionMigrationPath,
)
  ? readFileSync(providerChannelAttributionMigrationPath, "utf8")
      .replace(/--[^\n]*/g, "")
      .trim()
  : "";
const providerChannelDestructiveOperations =
  findDestructiveMigrationOperations(providerChannelAttributionMigration);
check(
  `0100 contains no destructive migration SQL (found: ${providerChannelDestructiveOperations.join(", ") || "none"})`,
  providerChannelDestructiveOperations.length === 0,
);
const persistenceSource = readFileSync(
  "src/lib/inference-billing/non-streaming-persistence.server.ts",
  "utf8",
);
const declaredBillingSql = `${migration}\n${reconciliationMigration}\n${providerChannelAttributionMigration}`;
const dialect = new PgDialect();
const request = getTableConfig(inferenceBillingRequest);
const attempt = getTableConfig(inferenceBillingAttempt);
const usage = getTableConfig(usageEvent);

for (const runner of [
  "scripts/apply-sql-migrations.ts",
  "scripts/apply-sql-migrations.mjs",
]) {
  const source = readFileSync(runner, "utf8");
  const files = Array.from(
    source.matchAll(/['"](\d{4}_[^'"\n]+\.sql)['"]/g),
    (match) => match[1],
  );
  check(
    `${runner} includes 0073 exactly once`,
    files.filter((file) => file === filename).length === 1,
  );
  check(
    `${runner} includes 0075 exactly once`,
    files.filter((file) => file === reconciliationFilename).length === 1,
  );
  check(
    `${runner} includes 0100 exactly once`,
    files.filter((file) => file === providerChannelAttributionFilename)
      .length === 1,
  );
}

const tables = [
  {
    config: request,
    name: "inference_billing_request",
    fields: [
      ["id", "text", true],
      ["generation_id", "text", true],
      ["user_id", "text", true],
      ["workspace_id", "text", false],
      ["api_key_id", "text", false],
      ["api_surface", "text", true],
      ["authorized_platform_charge_micro_usd", "integer", true],
      ["settled_platform_charge_micro_usd", "integer", false],
      ["platform_dispatch_risk", "boolean", true],
      ["state", "text", true],
      ["created_at", "timestamp", true],
      ["closed_at", "timestamp", false],
    ],
  },
  {
    config: attempt,
    name: "inference_billing_attempt",
    fields: [
      ["id", "text", true],
      ["billing_request_id", "text", true],
      ["attempt_index", "integer", true],
      ["model_id", "text", true],
      ["provider", "text", true],
      ["upstream_model_id", "text", false],
      ["endpoint_ref", "text", false],
      ["funding_kind", "text", true],
      ["byok_credential_id", "text", false],
      ["price_snapshot", "jsonb", true],
      ["state", "text", true],
      ["provider_request_id", "text", false],
      ["upstream_cost_micro_usd", "integer", false],
      ["upstream_cost_evidence", "text", true],
      ["created_at", "timestamp", true],
      ["closed_at", "timestamp", false],
    ],
  },
] satisfies Array<{
  config: ReturnType<typeof getTableConfig>;
  name: string;
  fields: Array<[string, string, boolean]>;
}>;

for (const { config, name, fields } of tables) {
  const sqlTable =
    migration.match(
      new RegExp(`CREATE TABLE public\\."${name}" \\([\\s\\S]*?;`),
    )?.[0] ?? "";
  check(
    `${name} exists in schema and migration`,
    config.name === name && sqlTable.length > 0,
  );
  for (const [field, type, required] of fields) {
    const column = config.columns.find((value) => value.name === field);
    const definition = sqlTable.match(
      new RegExp(`^\\s*"${field}"\\s+${type}\\b([^\\n]*)`, "m"),
    )?.[1];
    check(
      `${name}.${field} type/nullability`,
      column?.getSQLType() === type &&
        column.notNull === required &&
        definition !== undefined &&
        /NOT NULL|PRIMARY KEY/.test(definition) === required,
    );
  }
  check(
    `${name}.id primary key`,
    config.columns.find((column) => column.name === "id")?.primary === true &&
      /"id" text PRIMARY KEY/.test(sqlTable),
  );
  for (const constraint of config.checks) {
    const expression = normalize(dialect.sqlToQuery(constraint.value).sql);
    check(
      `${constraint.name} matches migration`,
      normalize(declaredBillingSql).includes(
        normalize(`CONSTRAINT "${constraint.name}" CHECK (`) + expression + ")",
      ),
    );
  }
}

const requiredChecks: Array<[typeof request, string, string[]]> = [
  [
    request,
    "identity",
    [
      'length(btrim("generation_id")) > 0',
      'length(btrim("user_id")) > 0',
      "\"api_surface\" IN ('chat', 'responses', 'embeddings')",
    ],
  ],
  [
    request,
    "charge",
    [
      '"authorized_platform_charge_micro_usd" >= 0',
      '"settled_platform_charge_micro_usd" >= 0',
      '"settled_platform_charge_micro_usd" <= "authorized_platform_charge_micro_usd"',
    ],
  ],
  [
    request,
    "state",
    [
      "IN ('open', 'pending_reconciliation')",
      "\"state\" = 'settled'",
      "\"state\" = 'released'",
      '"settled_platform_charge_micro_usd" IS NULL',
      '"settled_platform_charge_micro_usd" IS NOT NULL',
      '"settled_platform_charge_micro_usd" = 0',
      '"platform_dispatch_risk" = false',
      '"closed_at" IS NULL',
      '"closed_at" IS NOT NULL',
    ],
  ],
  [
    attempt,
    "identity",
    [
      '"attempt_index" >= 0',
      'length(btrim("model_id")) > 0',
      'length(btrim("provider")) > 0',
    ],
  ],
  [
    attempt,
    "funding",
    [
      '"funding_kind" = \'platform\' AND "byok_credential_id" IS NULL',
      '"funding_kind" = \'byok\' AND "byok_credential_id" IS NOT NULL',
      'length(btrim("byok_credential_id")) > 0',
    ],
  ],
  [
    attempt,
    "price_snapshot",
    [
      "jsonb_typeof(\"price_snapshot\") = 'object'",
      "\"price_snapshot\"->'schemaVersion' = '1'::jsonb",
      "jsonb_typeof(\"price_snapshot\"->'id') = 'string'",
      "length(btrim(\"price_snapshot\"->>'id')) > 0",
      '"price_snapshot"->>\'modelId\' = "model_id"',
      '"price_snapshot"->>\'provider\' = "provider"',
      "jsonb_typeof(\"price_snapshot\"->'upstreamPricing') = 'object'",
      "jsonb_typeof(\"price_snapshot\"->'platformChargePricing') = 'object'",
      ") IS TRUE",
    ],
  ],
  [
    attempt,
    "cost",
    [
      '"upstream_cost_evidence" = \'unknown\' AND "upstream_cost_micro_usd" IS NULL',
      "IN ('provider_reported', 'price_calculated')",
      '"upstream_cost_micro_usd" IS NOT NULL',
      '"upstream_cost_micro_usd" >= 0',
    ],
  ],
  [
    attempt,
    "state",
    [
      "IN ('prepared', 'dispatched')",
      "\"state\" = 'finalized'",
      '"state" = \'unknown\' AND "closed_at" IS NOT NULL',
      '"state" = \'failed\' AND "closed_at" IS NOT NULL',
      '"upstream_cost_micro_usd" IS NOT NULL',
    ],
  ],
];
for (const [config, suffix, markers] of requiredChecks) {
  const name = `${config.name}_${suffix}_check`;
  const constraint = config.checks.find((value) => value.name === name);
  const expression = constraint
    ? normalize(dialect.sqlToQuery(constraint.value).sql)
    : "";
  check(
    `${name} preserves required conditions`,
    markers.every((marker) => expression.includes(normalize(marker))),
  );
}

for (const [config, suffix, columns, unique] of [
  [request, "generation_unique", ["generation_id"], true],
  [request, "user_created_idx", ["user_id", "created_at"], false],
  [request, "unresolved_created_idx", ["created_at", "id"], false],
  [
    attempt,
    "request_sequence_unique",
    ["billing_request_id", "attempt_index"],
    true,
  ],
] as const) {
  const name = `${config.name}_${suffix}`;
  const index = config.indexes.find(
    (value) => value.config.name === name,
  )?.config;
  const actualColumns = index?.columns.map((column) =>
    "name" in column ? column.name : undefined,
  );
  const statement =
    migration.match(
      new RegExp(`CREATE (?:UNIQUE )?INDEX "${name}"[\\s\\S]*?;`),
    )?.[0] ?? "";
  const expected = `CREATE ${unique ? "UNIQUE " : ""}INDEX "${name}" ON public."${config.name}" (${columns.map((name) => `"${name}"`).join(", ")})`;
  check(
    `${name} columns and uniqueness`,
    index?.unique === unique &&
      JSON.stringify(actualColumns) === JSON.stringify(columns) &&
      normalize(statement).startsWith(normalize(expected)),
  );
  if (suffix === "unresolved_created_idx") {
    const predicate = normalize(
      "\"state\" IN ('open', 'pending_reconciliation')",
    );
    check(
      `${name} partial predicate`,
      Boolean(index?.where) &&
        normalize(dialect.sqlToQuery(index!.where!).sql) === predicate &&
        normalize(statement).includes(`where${predicate}`),
    );
  } else {
    check(
      `${name} is not partial`,
      index?.where === undefined && !/\bWHERE\b/i.test(statement),
    );
  }
}

const foreignKey = attempt.foreignKeys.find(
  (value) => value.getName() === "inference_billing_attempt_request_fk",
);
const reference = foreignKey?.reference();
check(
  "attempt request FK preserves financial records",
  foreignKey?.onDelete === "restrict" &&
    reference?.foreignTable === inferenceBillingRequest &&
    reference.columns.length === 1 &&
    reference.columns[0].name === "billing_request_id" &&
    reference.foreignColumns.length === 1 &&
    reference.foreignColumns[0].name === "id" &&
    normalize(migration).includes(
      normalize(
        'CONSTRAINT "inference_billing_attempt_request_fk" FOREIGN KEY ("billing_request_id") REFERENCES public."inference_billing_request" ("id") ON DELETE RESTRICT',
      ),
    ),
);
check(
  "financial snapshots have no account/usage cascade",
  request.foreignKeys.length === 0 &&
    attempt.foreignKeys.length === 1 &&
    !/ON DELETE CASCADE/i.test(migration),
);

const providerChannelColumn = attempt.columns.find(
  (column) => column.name === "provider_channel_id",
);
check(
  "attempt provider channel attribution is nullable text in schema and migration",
  providerChannelColumn?.getSQLType() === "text" &&
    providerChannelColumn.notNull === false &&
    /ALTER TABLE (?:public\.)?"inference_billing_attempt"\s+ADD COLUMN(?: IF NOT EXISTS)? "provider_channel_id" text\s*;/i.test(
      providerChannelAttributionMigration,
    ),
);

const providerChannelCheck = attempt.checks.find(
  (value) =>
    normalize(dialect.sqlToQuery(value.value).sql).includes(
      normalize(
        '"provider_channel_id" IS NULL OR length(btrim("provider_channel_id")) > 0',
      ),
    ),
);
const providerChannelCheckExpression = providerChannelCheck
  ? normalize(dialect.sqlToQuery(providerChannelCheck.value).sql)
  : "";
check(
  "attempt provider channel nonblank constraint matches migration",
  Boolean(providerChannelCheck) &&
    normalize(providerChannelAttributionMigration).includes(
      normalize(`CONSTRAINT "${providerChannelCheck!.name}" CHECK (`) +
        providerChannelCheckExpression +
        ")",
    ),
);

const usageAttemptColumn = usage.columns.find(
  (column) => column.name === "inference_billing_attempt_id",
);
check(
  "usage attempt attribution is nullable text in schema and migration",
  usageAttemptColumn?.getSQLType() === "text" &&
    usageAttemptColumn.notNull === false &&
    /ALTER TABLE (?:public\.)?"usage_event"\s+ADD COLUMN(?: IF NOT EXISTS)? "inference_billing_attempt_id" text\s*;/i.test(
      providerChannelAttributionMigration,
    ),
);

const usageAttemptForeignKey = usage.foreignKeys.find((value) => {
  const candidate = value.reference();
  return (
    candidate.columns.length === 1 &&
    candidate.columns[0].name === "inference_billing_attempt_id"
  );
});
const usageAttemptReference = usageAttemptForeignKey?.reference();
check(
  "usage attempt attribution FK preserves billing attempts",
  usageAttemptForeignKey?.onDelete === "restrict" &&
    usageAttemptReference?.foreignTable === inferenceBillingAttempt &&
    usageAttemptReference.foreignColumns.length === 1 &&
    usageAttemptReference.foreignColumns[0].name === "id" &&
    normalize(providerChannelAttributionMigration).includes(
      normalize(
        `CONSTRAINT "${usageAttemptForeignKey!.getName()}" FOREIGN KEY ("inference_billing_attempt_id") REFERENCES public."inference_billing_attempt" ("id") ON DELETE RESTRICT`,
      ),
    ),
);

const usageAttemptIndexName = "usage_event_inference_billing_attempt_idx";
const usageAttemptIndex = usage.indexes.find(
  (value) => value.config.name === usageAttemptIndexName,
)?.config;
const usageAttemptIndexColumns = usageAttemptIndex?.columns.map((column) =>
  "name" in column ? column.name : undefined,
);
check(
  "usage attempt attribution index matches migration",
  usageAttemptIndex?.unique === false &&
    usageAttemptIndex?.where === undefined &&
    JSON.stringify(usageAttemptIndexColumns) ===
      JSON.stringify(["inference_billing_attempt_id"]) &&
    normalize(providerChannelAttributionMigration).includes(
      normalize(
        'CREATE INDEX "usage_event_inference_billing_attempt_idx" ON public."usage_event" ("inference_billing_attempt_id")',
      ),
    ),
);

const statements = migration
  .split(
    'CREATE OR REPLACE FUNCTION public."lock_inference_billing_platform_dispatch_risk"',
  )[0]
  .split(";")
  .map((statement) => statement.trim())
  .filter(Boolean);
const tableAndIndexMigration = migration.split(
  'CREATE OR REPLACE FUNCTION public."lock_inference_billing_platform_dispatch_risk"',
)[0];
check(
  "0073 only expands new billing tables without legacy usage backfill",
  statements.length === 6 &&
    statements.every((statement) =>
      /^(CREATE TABLE public\."inference_billing_(request|attempt)"|CREATE (?:UNIQUE )?INDEX "inference_billing_)/.test(
        statement,
      ),
    ) &&
    !/\b(UPDATE|INSERT\s+INTO|DELETE\s+FROM|ALTER\s+TABLE|DROP|TRUNCATE)\b/i.test(
      tableAndIndexMigration,
    ),
);
check(
  "platform dispatch trigger locks the request and permanently blocks release",
  migration.includes(
    'CREATE OR REPLACE FUNCTION public."lock_inference_billing_platform_dispatch_risk"()',
  ) &&
    migration.includes("FOR UPDATE;") &&
    migration.includes(
      `NEW."state" IN ('dispatched', 'unknown', 'finalized')`,
    ) &&
    migration.includes('SET "platform_dispatch_risk" = true') &&
    migration.includes("IF request_state = 'released'") &&
    migration.includes(
      'CREATE TRIGGER "inference_billing_attempt_platform_dispatch_risk_trigger"',
    ) &&
    migration.includes(
      'CREATE OR REPLACE FUNCTION public."enforce_inference_billing_request_release"()',
    ) &&
    migration.includes('AND OLD."platform_dispatch_risk"') &&
    migration.includes(
      `AND "state" IN ('dispatched', 'unknown', 'finalized')`,
    ) &&
    migration.includes(
      'CREATE TRIGGER "inference_billing_request_release_guard_trigger"',
    ),
);
check(
  "0075 is expand-only lease metadata with a due-work partial index",
  /ADD COLUMN "reconciliation_lease_owner" text/.test(
    reconciliationMigration,
  ) &&
    /ADD COLUMN "reconciliation_lease_expires_at" timestamp/.test(
      reconciliationMigration,
    ) &&
    /ADD COLUMN "reconciliation_attempt_count" integer NOT NULL DEFAULT 0/.test(
      reconciliationMigration,
    ) &&
    /ADD COLUMN "reconciliation_max_attempts" integer NOT NULL DEFAULT 12/.test(
      reconciliationMigration,
    ) &&
    /ADD COLUMN "reconciliation_status" text NOT NULL DEFAULT 'active'/.test(
      reconciliationMigration,
    ) &&
    /ADD COLUMN "reconciliation_fencing_token" text/.test(
      reconciliationMigration,
    ) &&
    /ADD COLUMN "reconciliation_next_attempt_at" timestamp NOT NULL DEFAULT now\(\)/.test(
      reconciliationMigration,
    ) &&
    /CREATE INDEX "inference_billing_request_reconciliation_due_idx"/.test(
      reconciliationMigration,
    ) &&
    /WHERE "state" IN \('open', 'pending_reconciliation'\)/.test(
      reconciliationMigration,
    ) &&
    /AND "reconciliation_status" = 'active'/.test(reconciliationMigration) &&
    !/\b(UPDATE|INSERT\s+INTO|DELETE\s+FROM|DROP|TRUNCATE)\b/i.test(
      reconciliationMigration,
    ),
);
const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
check(
  "package exposes the focused schema gate",
  packageJson.scripts?.["inference-billing-schema:check"] ===
    "tsx scripts/check-inference-billing-schema-contract.ts",
);
check(
  "release requires a prepared attempt and cannot release after dispatch",
  persistenceSource.includes('expectedState: "prepared"') &&
    persistenceSource.includes(
      "input.expectedState\n              ? eq(inferenceBillingAttempt.state, input.expectedState)",
    ) &&
    persistenceSource.includes("notExists(") &&
    persistenceSource.includes(
      'inArray(inferenceBillingAttempt.state, [\n                      "dispatched",\n                      "unknown",\n                      "finalized",',
    ),
);

if (failures.length > 0) {
  console.error(
    `Inference billing schema contract failed (${failures.length}/${total}):`,
  );
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `Inference billing schema contract passed (${total} checks). Static declarations only; database enforcement not tested.`,
  );
}

function check(name: string, passed: boolean) {
  total += 1;
  if (!passed) failures.push(name);
}

function normalize(value: string) {
  return value
    .replace(/"inference_billing_(?:request|attempt)"\./g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

export function findDestructiveMigrationOperations(source: string) {
  const tokens = tokenizeSql(source);
  const operations = new Set<string>();

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const previous = tokens[index - 1];
    if (token === "DROP" || token === "TRUNCATE") operations.add(token);
    if (token === "DELETE" && previous !== "ON") operations.add(token);
    if (token === "UPDATE" && previous !== "ON") operations.add(token);
  }

  return [...operations].sort();
}

function tokenizeSql(source: string) {
  const tokens: string[] = [];
  let index = 0;

  while (index < source.length) {
    const character = source[index];
    if (character === "-" && source[index + 1] === "-") {
      index += 2;
      while (index < source.length && source[index] !== "\n") index += 1;
      continue;
    }
    if (character === "/" && source[index + 1] === "*") {
      index += 2;
      while (
        index < source.length &&
        !(source[index] === "*" && source[index + 1] === "/")
      ) {
        index += 1;
      }
      index += 2;
      continue;
    }
    if (character === "'" || character === '"') {
      const quote = character;
      index += 1;
      while (index < source.length) {
        if (source[index] === quote && source[index + 1] === quote) {
          index += 2;
          continue;
        }
        if (source[index] === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }
    if (/[A-Za-z_]/.test(character)) {
      const start = index;
      index += 1;
      while (index < source.length && /[A-Za-z0-9_$]/.test(source[index])) {
        index += 1;
      }
      tokens.push(source.slice(start, index).toUpperCase());
      continue;
    }
    index += 1;
  }

  return tokens;
}
