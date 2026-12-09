import { describe, expect, it } from "vitest";

import {
  buildGatewayCliBillingInvestigationPath,
  parseGatewayCliBillingInvestigationResponse,
} from "./gateway-cli-billing-investigation";

function response(overrides: Record<string, unknown> = {}) {
  return {
    object: "billing.investigation",
    auth_type: "management_key",
    actor_api_key_id: "key_private",
    account_user_id: "user_private",
    generated_at: "2026-09-25T01:00:00.000Z",
    alert_severity_filter: "warning",
    alert_support_action_filter: "all",
    receipt_evidence_status_filter: "all",
    receipt_support_action_filter: "all",
    escalation_filter: "follow_up",
    escalation_level: "high",
    matches_escalation_filter: true,
    requires_support_follow_up: true,
    limit: 10,
    summary: {
      wallet: {
        balance_micro_usd: 5_000_000,
        billing_environment: "test",
        is_low_balance: true,
        auto_top_up_enabled: false,
        runway_days: 12,
        secret: "wallet-secret",
      },
      usage_30d: {
        requests: 20,
        tokens: 1_000,
        cost_micro_usd: 250_000,
        known_cost_micro_usd: 250_000,
        unknown_cost_requests: 0,
        daily_burn_micro_usd: 8_333,
        generation_id: "gen_private",
      },
      key_risk: {
        total: 4,
        limited: 3,
        unlimited: 1,
        disabled: 0,
        expired: 0,
        exhausted_rate_limit: 1,
        exhausted_budget: 1,
      },
      paid_usage_readiness: {
        actionHref: "/api/billing/status",
        blockers: ["stripe_checkout_missing"],
        code: "checkout_not_configured",
        tone: "warning",
      },
      guardrail_rejections_30d: {
        total: 2,
        recent: [{ api_key_name: "private-name", raw_error: "private" }],
      },
      warning_alerts: 3,
      support_follow_up_alerts: 2,
      recent_ledger_entries: 10,
      recent_receipts: 10,
      auto_top_up: { last_attempt_external_id: "pi_private" },
    },
    links: { self: "/private", stripe: "https://stripe.example/private" },
    next_actions: [
      {
        code: "low_balance",
        action: "free text must not escape",
        href: "/billing",
        api_key_name: "private-key-name",
      },
      {
        code: "guardrail_rejections_30d",
        message: "raw support prose",
        generation_href: "/generation/private",
      },
    ],
    recent_ledger: {
      data: [{ external_id: "pi_private", description: "private ledger" }],
    },
    recent_receipts: {
      data: [{ receipt_url: "https://receipt.example/private" }],
    },
    alerts: { data: [{ message: "private alert" }] },
    ...overrides,
  };
}

describe("gateway CLI billing investigation", () => {
  it("uses the fixed warning follow-up first-page JSON path", () => {
    expect(buildGatewayCliBillingInvestigationPath()).toBe(
      "/api/billing/investigation?severity=warning&escalation=follow_up&limit=10",
    );
  });

  it("projects only bounded support totals and action codes", () => {
    const result = parseGatewayCliBillingInvestigationResponse(response());

    expect(result).toEqual({
      escalationLevel: "high",
      generatedAt: "2026-09-25T01:00:00.000Z",
      matchesEscalationFilter: true,
      nextActionCodes: ["low_balance", "guardrail_rejections_30d"],
      object: "billing.investigation",
      requiresSupportFollowUp: true,
      summary: {
        readiness: {
          blockers: ["stripe_checkout_missing"],
          code: "checkout_not_configured",
          tone: "warning",
        },
        risk: {
          exhaustedBudgetKeys: 1,
          exhaustedRateLimitKeys: 1,
          guardrailRejections30d: 2,
          limitedKeys: 3,
          supportFollowUpAlerts: 2,
          totalKeys: 4,
          unlimitedKeys: 1,
          warningAlerts: 3,
        },
        usage30d: {
          costMicroUsd: 250_000,
          dailyBurnMicroUsd: 8_333,
          knownCostMicroUsd: 250_000,
          requests: 20,
          tokens: 1_000,
          unknownCostRequests: 0,
        },
        wallet: {
          autoTopUpEnabled: false,
          balanceMicroUsd: 5_000_000,
          billingEnvironment: "test",
          isLowBalance: true,
          runwayDays: 12,
        },
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.summary)).toBe(true);
    expect(Object.isFrozen(result.summary.risk)).toBe(true);
    expect(Object.isFrozen(result.nextActionCodes)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|actor|api.?key|external|free text|generation|href|ledger|link|message|payment|pi_private|raw|receipt|secret|url|user/i,
    );
  });

  it("accepts a normal filtered-out snapshot and unknown-cost evidence", () => {
    const input = response({
      escalation_level: "normal",
      matches_escalation_filter: false,
      requires_support_follow_up: false,
      next_actions: [],
    });
    const summary = input.summary as Record<string, unknown>;
    summary.usage_30d = {
      requests: 2,
      tokens: 30,
      cost_micro_usd: null,
      known_cost_micro_usd: 100,
      unknown_cost_requests: 1,
      daily_burn_micro_usd: null,
    };

    expect(parseGatewayCliBillingInvestigationResponse(input)).toMatchObject({
      escalationLevel: "normal",
      matchesEscalationFilter: false,
      nextActionCodes: [],
      requiresSupportFollowUp: false,
      summary: { usage30d: { costMicroUsd: null, unknownCostRequests: 1 } },
    });
  });

  it.each([
    null,
    [],
    {},
    response({ object: "billing.investigation.v2" }),
    response({ alert_severity_filter: "all" }),
    response({ escalation_filter: "all" }),
    response({ limit: 11 }),
    response({ generated_at: "2026-02-30T01:00:00.000Z" }),
    response({ escalation_level: "critical" }),
    response({ matches_escalation_filter: false }),
    response({ requires_support_follow_up: false }),
    response({ next_actions: [{ code: "../../private" }] }),
    response({ next_actions: Array.from({ length: 11 }, () => ({ code: "x" })) }),
    response({ summary: null }),
  ])("rejects malformed or inconsistent envelopes", (input) => {
    expect(() => parseGatewayCliBillingInvestigationResponse(input)).toThrow(
      "Invalid billing investigation response",
    );
  });

  it("rejects inconsistent totals and readiness contracts", () => {
    const invalidTotals = response();
    (invalidTotals.summary as Record<string, unknown>).key_risk = {
      total: 1,
      limited: 2,
      unlimited: 0,
      exhausted_rate_limit: 0,
      exhausted_budget: 0,
    };
    expect(() =>
      parseGatewayCliBillingInvestigationResponse(invalidTotals),
    ).toThrow("Invalid billing investigation response");

    const invalidReadiness = response();
    (invalidReadiness.summary as Record<string, unknown>).paid_usage_readiness = {
      blockers: [],
      code: "checkout_not_configured",
      tone: "warning",
    };
    expect(() =>
      parseGatewayCliBillingInvestigationResponse(invalidReadiness),
    ).toThrow("Invalid billing investigation response");
  });

  it("rejects oversized strings and unsafe integers", () => {
    expect(() =>
      parseGatewayCliBillingInvestigationResponse(
        response({ unknown: "x".repeat(4_097) }),
      ),
    ).toThrow("Invalid billing investigation response");

    const input = response();
    (input.summary as Record<string, unknown>).warning_alerts =
      Number.MAX_SAFE_INTEGER + 1;
    expect(() => parseGatewayCliBillingInvestigationResponse(input)).toThrow(
      "Invalid billing investigation response",
    );
  });

  it("rejects accessors without executing them", () => {
    let getterCalls = 0;
    const input = response();
    Object.defineProperty(input, "secret", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private";
      },
    });

    expect(() => parseGatewayCliBillingInvestigationResponse(input)).toThrow(
      "Invalid billing investigation response",
    );
    expect(getterCalls).toBe(0);
  });

  it("rejects nested accessors without executing them", () => {
    let getterCalls = 0;
    const input = response();
    const ledger = input.recent_ledger as Record<string, unknown>;
    Object.defineProperty(ledger, "raw_error", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private";
      },
    });

    expect(() => parseGatewayCliBillingInvestigationResponse(input)).toThrow(
      "Invalid billing investigation response",
    );
    expect(getterCalls).toBe(0);
  });

  it("rejects proxies without invoking their traps", () => {
    let trapCalls = 0;
    const target = response();
    const hostile = new Proxy(target, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(target);
      },
    });

    expect(() => parseGatewayCliBillingInvestigationResponse(hostile)).toThrow(
      "Invalid billing investigation response",
    );
    expect(trapCalls).toBe(0);
  });

  it("uses a fixed error that cannot reflect hostile values", () => {
    expect(() =>
      parseGatewayCliBillingInvestigationResponse(
        response({ object: "customer-secret-value" }),
      ),
    ).toThrowError(new TypeError("Invalid billing investigation response"));
  });
});
