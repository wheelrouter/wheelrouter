export const STRIPE_WEBHOOK_AUDIT_STATES = [
  "processed", "fresh_processing", "expired_processing", "failed",
  "legacy_processing", "unknown",
] as const;
export type StripeWebhookAuditState = (typeof STRIPE_WEBHOOK_AUDIT_STATES)[number];
export type StripeWebhookAuditEnvironment = "all" | "test" | "live" | "legacy_unknown";
export type StripeWebhookAuditOptions = {
  environment: StripeWebhookAuditEnvironment;
  limit: number;
};

export type StripeWebhookAuditSource = {
  eventId: string;
  type: string;
  environment: string;
  status: string;
  leaseExpiresAt: string | null;
  effectiveLeaseExpiresAt: string;
  observedAt: string;
  ageSeconds: number;
  // PostgreSQL compares full-precision timestamps; do not recompute this with
  // the application clock or Date's lower millisecond precision.
  leaseExpired: boolean;
};

export function classifyStripeWebhookAuditRow(row: StripeWebhookAuditSource) {
  let state: StripeWebhookAuditState;
  if (row.status === "processed") state = "processed";
  else if (row.status === "failed") state = "failed";
  else if (row.status !== "processing") state = "unknown";
  else if (row.leaseExpiresAt === null) state = "legacy_processing";
  else state = row.leaseExpired ? "expired_processing" : "fresh_processing";

  const action = state === "processed" ? "none"
    : state === "unknown" ? "review_status"
    : !["test", "live"].includes(row.environment) ? "review_environment"
    : state === "failed" ? "review_failure_then_redeliver"
    : row.leaseExpired ? "redeliver_event"
    : "wait_for_lease";

  // Explicit allowlist: never spread database rows into operator output.
  return {
    event_id: row.eventId,
    type: row.type,
    billing_environment: row.environment,
    status: row.status,
    lease_state: state,
    lease_expires_at: row.leaseExpiresAt,
    effective_lease_expires_at: row.effectiveLeaseExpiresAt,
    observed_at: row.observedAt,
    age_seconds: row.ageSeconds,
    action,
  };
}

export function normalizeStripeWebhookAuditOptions(input: {
  environment?: string;
  limit?: number;
} = {}): StripeWebhookAuditOptions {
  const environment = input.environment ?? "all";
  if (environment !== "all" && environment !== "test" && environment !== "live" && environment !== "legacy_unknown") {
    throw new Error("Environment must be test, live, legacy_unknown or all.");
  }
  const limit = input.limit ?? 100;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) {
    throw new Error("Limit must be an integer between 1 and 500.");
  }
  return { environment, limit };
}

export function parseStripeWebhookAuditArgs(args: readonly string[]) {
  let environment: string | undefined;
  let limit: number | undefined;
  let json = false;
  const seen = new Set<string>();
  for (const arg of args) {
    const name = arg.split("=", 1)[0];
    if (seen.has(name)) throw new Error("Duplicate audit option.");
    seen.add(name);
    if (arg === "--json") json = true;
    else if (arg.startsWith("--environment=")) environment = arg.slice("--environment=".length);
    else if (arg.startsWith("--limit=")) {
      const raw = arg.slice("--limit=".length);
      if (!/^\d+$/.test(raw)) throw new Error("Limit must be an integer between 1 and 500.");
      limit = Number(raw);
    } else throw new Error("Unknown audit option.");
  }
  return { ...normalizeStripeWebhookAuditOptions({ environment, limit }), json };
}
