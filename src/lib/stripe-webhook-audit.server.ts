import { sql } from "drizzle-orm";

import { db } from "#/db";
import {
  classifyStripeWebhookAuditRow,
  normalizeStripeWebhookAuditOptions,
  STRIPE_WEBHOOK_AUDIT_STATES,
  type StripeWebhookAuditSource,
} from "#/lib/stripe-webhook-audit";
import { STRIPE_WEBHOOK_PROCESSING_LEASE_SECONDS } from "#/lib/stripe-webhook-event";

export async function auditStripeWebhooks(input: { environment?: string; limit?: number } = {}) {
  const options = normalizeStripeWebhookAuditOptions(input);
  const filter = options.environment === "all" ? sql`true` : sql`billing_environment = ${options.environment}`;
  const result = await db.transaction(async (tx) => tx.execute<StripeWebhookAuditSource>(sql`
    WITH audit_clock AS MATERIALIZED (
      SELECT clock_timestamp() AS observed_at
    ), receipts AS (
      SELECT stripe_event_id, type, billing_environment, status, created_at,
        processing_lease_expires_at,
        coalesce(processing_lease_expires_at,
          created_at + ${STRIPE_WEBHOOK_PROCESSING_LEASE_SECONDS} * interval '1 second') AS effective_lease_expires_at,
        audit_clock.observed_at
      FROM stripe_webhook_event CROSS JOIN audit_clock
      WHERE ${filter}
    )
    SELECT stripe_event_id AS "eventId", type,
      billing_environment AS "environment", status,
      to_char(processing_lease_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "leaseExpiresAt",
      to_char(effective_lease_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "effectiveLeaseExpiresAt",
      to_char(observed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "observedAt",
      floor(greatest(0, extract(epoch FROM observed_at - created_at)))::double precision AS "ageSeconds",
      effective_lease_expires_at <= observed_at AS "leaseExpired"
    FROM receipts
    ORDER BY CASE
      WHEN status = 'failed' THEN 0
      WHEN status = 'processing' AND effective_lease_expires_at <= observed_at THEN 1
      WHEN status = 'processing' THEN 2
      WHEN status = 'processed' THEN 4
      ELSE 3
    END, created_at, billing_environment, stripe_event_id
    LIMIT ${options.limit + 1}
  `), { accessMode: "read only" });

  const events = result.rows.slice(0, options.limit).map(classifyStripeWebhookAuditRow);
  const pageCounts = Object.fromEntries(STRIPE_WEBHOOK_AUDIT_STATES.map((state) => [state, 0]));
  for (const event of events) pageCounts[event.lease_state]++;
  return {
    object: "stripe_webhook_audit" as const,
    environment: options.environment,
    limit: options.limit,
    scanned: events.length,
    has_more: result.rows.length > options.limit,
    page_counts: pageCounts,
    events,
  };
}
