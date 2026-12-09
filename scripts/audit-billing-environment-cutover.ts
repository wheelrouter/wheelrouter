import { Client } from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for the billing environment audit.");
}

const client = new Client({ connectionString: databaseUrl });
await client.connect();
try {
  // Missing 0079 must fail closed instead of reporting a safe cutover based
  // solely on old Stripe references. Non-Stripe grants can be unknown too.
  const quarantine = await client.query<{
    quarantined_balance_micro_usd: string;
    quarantined_wallets: number;
  }>(`
    SELECT coalesce(sum("legacy_balance_micro_usd"), 0)::text AS quarantined_balance_micro_usd,
      count(*) FILTER (WHERE "legacy_balance_micro_usd" > 0)::integer AS quarantined_wallets
    FROM public."credit_wallet"
  `);
  const quarantineSummary = quarantine.rows[0];
  const result = await client.query<{
    amount_micro_usd: number;
    external_id: string | null;
    id: string;
    user_id: string;
  }>(`
    SELECT "id", "user_id", "external_id", "amount_micro_usd"
    FROM public."credit_ledger"
    WHERE "billing_environment" = 'legacy_unknown'
      AND (
        "stripe_checkout_session_id" IS NOT NULL
        OR "stripe_payment_intent_id" IS NOT NULL
        OR "stripe_invoice_id" IS NOT NULL
        OR "external_id" LIKE 'stripe%'
      )
    ORDER BY "created_at", "id"
    LIMIT 101
  `);
  process.stdout.write(
    `${JSON.stringify({
      clear_for_live_cutover: result.rows.length === 0 && quarantineSummary.quarantined_wallets === 0,
      ...quarantineSummary,
      legacy_resolution_required: result.rows.length > 0 || quarantineSummary.quarantined_wallets > 0,
      legacy_stripe_rows: result.rows.slice(0, 100),
      more_than_100: result.rows.length > 100,
    })}\n`,
  );
  if (result.rows.length > 0 || quarantineSummary.quarantined_wallets > 0) process.exitCode = 2;
} finally {
  await client.end();
}
