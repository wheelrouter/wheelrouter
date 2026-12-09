import { describe, expect, it } from "vitest";

import {
  buildGatewayCliBillingAlertsPath,
  parseGatewayCliBillingAlertsResponse,
} from "./gateway-cli-billing-alerts";

const alert = {
  code: "low_balance",
  requires_support_follow_up: true,
  severity: "warning",
  support_action: "top_up_credits",
  id: "billing_low_balance",
  message: "Sensitive account-specific free text",
  action: "Add funds",
  href: "/billing?account_user_id=user_private",
  alert_href: "/api/billing/alerts?api_key_id=key_private",
  api_key_id: "key_private",
  api_key_name: "Private key name",
  account_user_id: "user_private",
  resolve_href: "/dashboard#api-key-key_private",
  stripe_customer_id: "cus_private",
  payment_method: "pm_private",
  raw_error: "private processor failure",
  secret: "private-secret",
};

function validResponse(overrides: Record<string, unknown> = {}) {
  return {
    object: "list",
    auth_type: "management_key",
    actor_api_key_id: "actor_private",
    account_user_id: "user_private",
    data: [alert],
    generated_at: "2026-09-25T01:00:00.000Z",
    summary: {
      filtered_alerts: 1,
      page_remaining: 0,
      returned_alerts: 1,
      support_follow_up_alerts: 2,
      total_alerts: 3,
      warning_alerts: 2,
      stripe_failures: 1,
    },
    page_info: {
      current_page: 1,
      range_end: 1,
      range_start: 1,
      remaining: 0,
      total_pages: 1,
      private_cursor: "secret",
    },
    links: {
      self: "/api/billing/alerts?api_key_id=key_private",
      csv: "/private.csv",
    },
    api_key_id_filter: null,
    code_filter: null,
    follow_up_filter: true,
    support_action_filter: null,
    support_follow_up_by_action: { top_up_credits: 1 },
    support_follow_up_by_code: { low_balance: 1 },
    support_follow_up_total: 2,
    limit: 50,
    offset: 0,
    severity_filter: "warning",
    total: 1,
    has_more: false,
    ...overrides,
  };
}

describe("gateway CLI billing alerts", () => {
  it("builds a fixed warning follow-up first-page path", () => {
    expect(buildGatewayCliBillingAlertsPath()).toBe(
      "/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0",
    );
  });

  it("returns only a deeply frozen safe allowlisted projection", () => {
    const result = parseGatewayCliBillingAlertsResponse(validResponse());

    expect(result).toEqual({
      data: [
        {
          code: "low_balance",
          requires_support_follow_up: true,
          severity: "warning",
          support_action: "top_up_credits",
        },
      ],
      generated_at: "2026-09-25T01:00:00.000Z",
      has_more: false,
      limit: 50,
      object: "list",
      offset: 0,
      page_info: {
        current_page: 1,
        range_end: 1,
        range_start: 1,
        remaining: 0,
        total_pages: 1,
      },
      summary: {
        filtered_alerts: 1,
        page_remaining: 0,
        returned_alerts: 1,
        support_follow_up_alerts: 2,
        total_alerts: 3,
        warning_alerts: 2,
      },
      total: 1,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(Object.isFrozen(result.page_info)).toBe(true);
    expect(Object.isFrozen(result.summary)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|actor|api_key|message|href|stripe|payment|raw_error|secret|private/i,
    );
  });

  it("accepts an empty first page with consistent pagination", () => {
    const result = parseGatewayCliBillingAlertsResponse(
      validResponse({
        data: [],
        summary: {
          filtered_alerts: 0,
          page_remaining: 0,
          returned_alerts: 0,
          support_follow_up_alerts: 0,
          total_alerts: 0,
          warning_alerts: 0,
        },
        page_info: {
          current_page: 1,
          range_end: null,
          range_start: null,
          remaining: 0,
          total_pages: 1,
        },
        total: 0,
      }),
    );

    expect(result.data).toEqual([]);
    expect(result.page_info.range_start).toBeNull();
  });

  it("rejects responses that do not match the fixed request filters", () => {
    for (const [field, value] of [
      ["object", "billing_alerts"],
      ["limit", 49],
      ["offset", 1],
      ["severity_filter", "all"],
      ["follow_up_filter", false],
      ["code_filter", "low_balance"],
      ["support_action_filter", "top_up_credits"],
      ["api_key_id_filter", "key_private"],
    ] as const) {
      expect(() =>
        parseGatewayCliBillingAlertsResponse(validResponse({ [field]: value })),
      ).toThrow("Invalid billing alerts response");
    }
  });

  it("rejects unsafe or malformed alert fields", () => {
    for (const candidate of [
      { ...alert, code: "Low balance" },
      { ...alert, code: "a".repeat(97) },
      { ...alert, severity: "info" },
      { ...alert, requires_support_follow_up: false },
      { ...alert, support_action: "Review payment" },
      { ...alert, support_action: "a".repeat(97) },
    ]) {
      expect(() =>
        parseGatewayCliBillingAlertsResponse(validResponse({ data: [candidate] })),
      ).toThrow("Invalid billing alerts response");
    }
  });

  it("rejects oversized and sparse arrays", () => {
    expect(() =>
      parseGatewayCliBillingAlertsResponse(
        validResponse({ data: new Array(51).fill(alert), total: 51 }),
      ),
    ).toThrow("Invalid billing alerts response");
    expect(() =>
      parseGatewayCliBillingAlertsResponse(validResponse({ data: new Array(1) })),
    ).toThrow("Invalid billing alerts response");
  });

  it("rejects inconsistent totals and pagination relationships", () => {
    for (const overrides of [
      { total: 0 },
      { has_more: true },
      { summary: { ...validResponse().summary, filtered_alerts: 2 } },
      { summary: { ...validResponse().summary, returned_alerts: 0 } },
      { summary: { ...validResponse().summary, page_remaining: 1 } },
      { summary: { ...validResponse().summary, total_alerts: 1 } },
      { page_info: { ...validResponse().page_info, range_start: 2 } },
      { page_info: { ...validResponse().page_info, range_end: 2 } },
      { page_info: { ...validResponse().page_info, remaining: 1 } },
      { page_info: { ...validResponse().page_info, total_pages: 2 } },
    ]) {
      expect(() =>
        parseGatewayCliBillingAlertsResponse(validResponse(overrides)),
      ).toThrow("Invalid billing alerts response");
    }
  });

  it("rejects malformed scalar values with a fixed error", () => {
    for (const overrides of [
      { generated_at: "2026-02-30T00:00:00.000Z" },
      { total: -1 },
      { has_more: "false" },
      { summary: { ...validResponse().summary, total_alerts: Number.NaN } },
    ]) {
      expect(() =>
        parseGatewayCliBillingAlertsResponse(validResponse(overrides)),
      ).toThrowError(new TypeError("Invalid billing alerts response"));
    }
  });

  it("rejects proxies at every parsed structured boundary", () => {
    expect(() =>
      parseGatewayCliBillingAlertsResponse(new Proxy(validResponse(), {})),
    ).toThrow("Invalid billing alerts response");

    for (const field of ["data", "summary", "page_info"] as const) {
      const input = validResponse();
      Reflect.set(input, field, new Proxy(input[field], {}));
      expect(() => parseGatewayCliBillingAlertsResponse(input)).toThrow(
        "Invalid billing alerts response",
      );
    }

    const input = validResponse();
    input.data[0] = new Proxy(input.data[0]!, {});
    expect(() => parseGatewayCliBillingAlertsResponse(input)).toThrow(
      "Invalid billing alerts response",
    );
  });

  it("rejects accessors without executing them", () => {
    for (const location of ["envelope", "array", "alert", "summary", "page"] as const) {
      const input = validResponse();
      const target =
        location === "envelope"
          ? input
          : location === "array"
            ? input.data
            : location === "alert"
              ? input.data[0]!
              : location === "summary"
                ? input.summary
                : input.page_info;
      let reads = 0;
      Object.defineProperty(target, "hostile", {
        enumerable: true,
        get() {
          reads += 1;
          return "private";
        },
      });

      expect(() => parseGatewayCliBillingAlertsResponse(input)).toThrow(
        "Invalid billing alerts response",
      );
      expect(reads).toBe(0);
    }
  });
});
