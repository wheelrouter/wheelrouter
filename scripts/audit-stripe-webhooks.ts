import { runWithRequestDatabase } from "#/db";
import { parseStripeWebhookAuditArgs } from "#/lib/stripe-webhook-audit";
import { auditStripeWebhooks } from "#/lib/stripe-webhook-audit.server";

const usage = "Usage: audit-stripe-webhooks.ts [--environment=test|live|legacy_unknown|all] [--limit=1..500] [--json]\nRequires STRIPE_AUDIT_DATABASE_URL; performs a read-only audit and never redelivers events.";

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") { console.log(usage); return; }
  let options: ReturnType<typeof parseStripeWebhookAuditArgs>;
  try { options = parseStripeWebhookAuditArgs(args); }
  catch { console.error(`Invalid audit options.\n${usage}`); process.exitCode = 1; return; }
  const connection = process.env.STRIPE_AUDIT_DATABASE_URL?.trim();
  if (!connection) { console.error("STRIPE_AUDIT_DATABASE_URL is required."); process.exitCode = 1; return; }
  try {
    await runWithRequestDatabase(connection, async () => {
      const result = await auditStripeWebhooks(options);
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else {
        console.log(`Stripe webhook audit: ${result.scanned} row(s) on this page; has_more=${result.has_more}.`);
        console.log(`Page counts: ${JSON.stringify(result.page_counts)}`);
        for (const row of result.events) console.log([
          row.event_id, row.billing_environment, row.type, row.status, row.lease_state,
          `lease=${row.effective_lease_expires_at}`, `age_seconds=${row.age_seconds}`, row.action,
        ].join("\t"));
      }
      return new Response(null);
    });
  } catch {
    // Database errors can carry connection details or raw query evidence. The
    // audit emits only a fixed failure message; secrets must never reach stdout.
    console.error("Stripe webhook audit failed. Check database access and schema migration 0084.");
    process.exitCode = 1;
  }
}

await main();
