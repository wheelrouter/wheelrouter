import { describe, expect, it } from "vitest";

import {
  classifyStripeWebhookAuditRow,
  normalizeStripeWebhookAuditOptions,
  parseStripeWebhookAuditArgs,
  type StripeWebhookAuditSource,
} from "./stripe-webhook-audit";

const observedAt = "2026-09-15T06:00:00.000000Z";
const source: StripeWebhookAuditSource = {
  eventId: "evt_fixture", type: "checkout.session.completed", environment: "test",
  status: "processing", observedAt, ageSeconds: 600,
  leaseExpiresAt: "2026-09-15T06:01:00.000000Z",
  effectiveLeaseExpiresAt: "2026-09-15T06:01:00.000000Z", leaseExpired: false,
};

describe("Stripe webhook audit classification", () => {
  it.each([
    ["processed", false, "processed", "none"],
    ["failed", false, "failed", "review_failure_then_redeliver"],
    ["processing", false, "fresh_processing", "wait_for_lease"],
    ["processing", true, "expired_processing", "redeliver_event"],
    ["unexpected", true, "unknown", "review_status"],
  ] as const)("classifies %s with database expiry=%s", (status, leaseExpired, state, action) => {
    expect(classifyStripeWebhookAuditRow({ ...source, status, leaseExpired })).toMatchObject({ lease_state: state, action });
  });

  it.each([false, true])("keeps legacy NULL leases visible with database expiry=%s", (leaseExpired) => {
    expect(classifyStripeWebhookAuditRow({ ...source, leaseExpiresAt: null, leaseExpired })).toMatchObject({
      lease_state: "legacy_processing", lease_expires_at: null,
      action: leaseExpired ? "redeliver_event" : "wait_for_lease",
    });
  });

  it("does not recommend blind redelivery for an unknown billing environment", () => {
    expect(classifyStripeWebhookAuditRow({ ...source, environment: "legacy_unknown", leaseExpired: true }).action).toBe("review_environment");
  });

  it("preserves the database boundary verdict even when JavaScript timestamps round equal", () => {
    const row = { ...source, observedAt, effectiveLeaseExpiresAt: observedAt, leaseExpiresAt: observedAt };
    expect(classifyStripeWebhookAuditRow({ ...row, leaseExpired: false }).lease_state).toBe("fresh_processing");
    expect(classifyStripeWebhookAuditRow({ ...row, leaseExpired: true }).lease_state).toBe("expired_processing");
  });

  it("outputs only allowlisted fields even if an adapter supplies sensitive extras", () => {
    const row = { ...source, errorMessage: "private-error-sentinel", processingToken: "private-token-sentinel", userId: "private-user-sentinel", body: "private-body-sentinel" };
    const result = classifyStripeWebhookAuditRow(row);
    expect(Object.keys(result).sort()).toEqual([
      "event_id", "type", "billing_environment", "status", "lease_state", "lease_expires_at",
      "effective_lease_expires_at", "observed_at", "age_seconds", "action",
    ].sort());
    expect(JSON.stringify(result)).not.toContain("private-");
  });
});

describe("Stripe webhook audit options", () => {
  it("defaults to a bounded all-environment page", () => {
    expect(normalizeStripeWebhookAuditOptions()).toEqual({ environment: "all", limit: 100 });
  });
  it.each(["test", "live", "legacy_unknown", "all"])("accepts environment %s", (environment) => {
    expect(parseStripeWebhookAuditArgs([`--environment=${environment}`, "--limit=3", "--json"])).toEqual({ environment, limit: 3, json: true });
  });
  it("parses the complete option list regardless of argument order", () => {
    expect(parseStripeWebhookAuditArgs(["--json", "--limit=500", "--environment=test"])).toEqual({ environment: "test", limit: 500, json: true });
    expect(parseStripeWebhookAuditArgs(["--limit=1", "--environment=live"])).toEqual({ environment: "live", limit: 1, json: false });
  });
  it.each([0, 501, 1.5, NaN, Infinity])("rejects invalid limit %s", (limit) => {
    expect(() => normalizeStripeWebhookAuditOptions({ limit })).toThrow();
  });
  it.each([
    ["--environment=production"], ["--environment="], ["--limit=1e2"], ["--limit=-1"],
    ["--limit=5", "--limit=6"], ["--json", "--json"], ["--replay"],
    ["--environment=test", "--environment=live"],
  ].map((args) => ({ args })))("rejects unsafe or ambiguous arguments $args", ({ args }) => {
    expect(() => parseStripeWebhookAuditArgs(args)).toThrow();
  });
});
