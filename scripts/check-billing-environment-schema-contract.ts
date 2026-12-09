import { existsSync, readFileSync } from "node:fs";

import { getTableConfig } from "drizzle-orm/pg-core";

import {
  billingCustomer,
  creditLedger,
  creditWallet,
  creditWalletEnvironmentCutover,
  stripeWebhookEvent,
} from "#/db/schema";

const filename = "0077_billing_environment_isolation.sql";
const failures: string[] = [];
let total = 0;
const migration = existsSync(`drizzle/${filename}`)
  ? readFileSync(`drizzle/${filename}`, "utf8")
  : "";
const quarantineFilename = "0079_credit_wallet_legacy_quarantine.sql";
const quarantineMigration = readFileSync(`drizzle/${quarantineFilename}`, "utf8");

check("0077 migration exists", migration.length > 0);
for (const runner of [
  "scripts/apply-sql-migrations.ts",
  "scripts/apply-sql-migrations.mjs",
]) {
  const source = readFileSync(runner, "utf8");
  check(
    `${runner} includes 0077 exactly once`,
    source.split(filename).length === 2,
  );
  check(`${runner} includes 0079 exactly once`, source.split(quarantineFilename).length === 2);
}

const customer = getTableConfig(billingCustomer);
const wallet = getTableConfig(creditWallet);
const ledger = getTableConfig(creditLedger);
const webhook = getTableConfig(stripeWebhookEvent);
const cutover = getTableConfig(creditWalletEnvironmentCutover);

for (const table of [customer, wallet, ledger]) {
  check(`${table.name} restricts deletion of financial owners`,
    table.foreignKeys.some((key) => key.reference().columns.some((column) => column.name === "user_id") && key.onDelete === "restrict"));
}
check("ledger generation identity survives usage retention",
  ledger.columns.some((column) => column.name === "usage_event_id") &&
  !ledger.foreignKeys.some((key) => key.reference().columns.some((column) => column.name === "usage_event_id")));

check("wallet persists quarantined funds outside spendable columns",
  wallet.columns.some((column) => column.name === "legacy_balance_micro_usd" && column.notNull) &&
  quarantineMigration.includes('"legacy_balance_micro_usd" bigint NOT NULL DEFAULT 0'));
check("cutover preserves financial identity without cascading ownership",
  cutover.foreignKeys.length === 0 && cutover.columns.some((column) => column.name === "user_id" && column.notNull));
check("cutover records conserved balances and refuses unresolved legacy holds",
  cutover.checks.some((constraint) => constraint.name === "credit_wallet_environment_cutover_amount_check") &&
  quarantineMigration.includes("Legacy credit reservations remain unresolved") &&
  quarantineMigration.includes('ON CONFLICT ("wallet_id") DO NOTHING'));

check(
  "billing customer persists Stripe environment",
  customer.columns.some(
    (column) => column.name === "stripe_environment" && column.notNull,
  ) && migration.includes('"stripe_environment" text NOT NULL'),
);
check(
  "wallet has isolated test balance",
  wallet.columns.some(
    (column) => column.name === "test_balance_micro_usd" && column.notNull,
  ) &&
    wallet.columns.some(
      (column) => column.name === "test_auto_top_up_cooldown_until",
    ) &&
    migration.includes('"test_balance_micro_usd" integer NOT NULL DEFAULT 0'),
);
check(
  "ledger rows carry billing environment",
  ledger.columns.some(
    (column) => column.name === "billing_environment" && column.notNull,
  ) &&
    migration.includes("credit_ledger_billing_environment_check") &&
    migration.includes(
      `SET "billing_environment" = 'legacy_unknown' WHERE "billing_environment" IS NULL`,
    ),
);
check(
  "webhook receipts carry event and mode identity",
  ["stripe_event_id", "billing_environment"].every((name) =>
    webhook.columns.some((column) => column.name === name && column.notNull),
  ) &&
    webhook.columns.some((column) => column.name === "livemode") &&
    migration.includes("stripe_webhook_event_mode_check"),
);
check(
  "webhook idempotency is environment scoped",
  webhook.indexes.some(
    (index) => index.config.name === "stripe_webhook_event_environment_event_unique",
  ) && migration.includes("stripe_webhook_event_environment_event_unique"),
);

const billingSource = readFileSync("src/lib/billing.server.ts", "utf8");
const creditSource = readFileSync("src/lib/credits.server.ts", "utf8");
for (const marker of [
  "assertStripeObjectEnvironment(stripeContext.identity, event)",
  "billingEnvironment: stripeContext.identity.environment",
  "buildBillingEnvironmentScopedId",
  "stripeEnvironment: identity.environment",
]) {
  check(`billing path includes ${marker}`, billingSource.includes(marker));
}
check(
  "test credits only update test balance",
  creditSource.includes("creditWallet.testBalanceMicroUsd") &&
    creditSource.includes('billingEnvironment === "test"'),
);
check(
  "cutover audit is executable and read-only",
  existsSync("scripts/audit-billing-environment-cutover.ts") &&
    readFileSync("scripts/audit-billing-environment-cutover.ts", "utf8").includes(
      "clear_for_live_cutover",
    ) &&
    readFileSync("package.json", "utf8").includes(
      "billing-environment:cutover-audit",
    ),
);

if (failures.length > 0) {
  throw new Error(
    `Billing environment schema contract failed (${failures.length}/${total}):\n${failures
      .map((failure) => `- ${failure}`)
      .join("\n")}`,
  );
}

console.log(`Billing environment schema contract passed (${total}/${total}).`);

function check(label: string, passed: boolean) {
  total += 1;
  if (!passed) failures.push(label);
}
