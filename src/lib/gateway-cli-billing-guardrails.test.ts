import { describe, expect, it, vi } from "vitest";

import {
  GatewayCliBillingGuardrailsError,
  buildGatewayCliBillingGuardrailsPath,
  buildGatewayCliBillingGuardrailsUrl,
  fetchGatewayCliBillingGuardrails,
  formatGatewayCliBillingGuardrails,
  parseGatewayCliBillingGuardrailsResponse,
} from "./gateway-cli-billing-guardrails";

function response(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const keys = [
    {
      id: "key-private-id",
      name: "Private production key",
      risk_codes: ["budget_exhausted"],
      dashboard_href: "/dashboard?api_key_id=key-private-id",
      remediation: {
        recommended_patch: { id: "key-private-id", monthlyBudgetUsd: 10 },
      },
    },
    {
      id: "key-private-id-2",
      name: "Private batch key",
      risk_codes: ["rate_limit_exhausted"],
      dashboard_href: "/dashboard?api_key_id=key-private-id-2",
      remediation: {
        recommended_patch: {
          id: "key-private-id-2",
          requestsPerMinute: 20,
        },
      },
    },
  ];
  return {
    object: "billing.guardrails",
    auth_type: "management_key",
    actor_api_key_id: "key-private-actor",
    account_user_id: "user-private",
    wallet: { balance_micro_usd: 5_000_000, secret: "wallet-private" },
    auto_top_up: { last_attempt_external_id: "pi_private" },
    paid_usage_readiness: {
      actionHref: "/api/billing/checkout",
      blockers: [],
      code: "ready_for_paid_usage",
      tone: "ready",
    },
    usage_30d: { requests: 100, raw_evidence: "private usage" },
    keys: {
      total: 5,
      limited: 3,
      unlimited: 1,
      disabled: 1,
      expired: 0,
      rate_limited: 4,
      exhausted_rate_limit: 1,
      exhausted_budget: 1,
      total_budget: 10,
      total_budget_micro_usd: 10_000_000,
      wallet_coverage_percent: 50,
    },
    guardrail_rejections_30d: {
      recent: [{ api_key_name: "Private production key" }],
      total: 1,
    },
    key_limits: keys,
    key_support_queues: [{ action: "review_budget", count: 1 }],
    key_risk_queue: {
      object: "billing.key_risk_queue",
      key_risk: "all",
      support_action: "all",
      selected: false,
      count: 2,
      keys,
      resolve_href: "/dashboard#api-keys",
      queue_href: "/api/billing/guardrails?key_risk=all",
      alerts_href: "/api/billing/alerts?private=evidence",
      csv_href: "/api/billing/alerts?format=csv",
      report_href: "/api/billing/investigation?format=markdown",
      remediation_plan: {
        object: "billing.key_risk_remediation_plan",
        key_risk: "all",
        support_action: "all",
        dry_run: true,
        management_patch_href: "/api/billing/key-risk-remediation",
        dashboard_patch_href: "/api/keys",
        review_summary: {
          object: "billing.key_risk_remediation_review_summary",
          patch_count: 2,
          budget_patch_count: 1,
          rate_limit_patch_count: 1,
          requires_review: true,
          audit_evidence_href: "/private/audit",
          support_ticket_manifest_href: "/private/ticket",
          safety_checks: ["private mutation guidance"],
        },
        review_items: [{ raw: "private" }, { raw: "private" }],
        patch_requests: [
          { id: "key-private-id", monthlyBudgetUsd: 10 },
          { id: "key-private-id-2", requestsPerMinute: 20 },
        ],
        resolution_notes: ["private note", "private note"],
      },
      suggested_next_action: "review_budget",
    },
    workspace_guardrails: [
      { workspace_id: "workspace-private", workspace_name: "Private" },
    ],
    findings: [{ message: "private support evidence" }],
    links: { self: "/api/billing/guardrails", support: "/private" },
    ...overrides,
  };
}

describe("Gateway CLI billing guardrails", () => {
  it("uses only the fixed authenticated JSON endpoint", () => {
    expect(buildGatewayCliBillingGuardrailsPath()).toBe(
      "/api/billing/guardrails?format=json",
    );
    expect(
      buildGatewayCliBillingGuardrailsUrl("https://gateway.example/v1"),
    ).toBe("https://gateway.example/api/billing/guardrails?format=json");
  });

  it("projects only deeply frozen aggregate key-risk and limit readiness", () => {
    const result = parseGatewayCliBillingGuardrailsResponse(response());
    expect(result).toEqual({
      key_risk: {
        budget_patch_count: 1,
        count: 2,
        patch_count: 2,
        rate_limit_patch_count: 1,
        requires_review: true,
      },
      limit_readiness: {
        disabled: 1,
        exhausted_budget: 1,
        exhausted_rate_limit: 1,
        expired: 0,
        limited: 3,
        rate_limited: 4,
        total: 5,
        unlimited: 1,
      },
      object: "billing.guardrails.summary",
      paid_usage_readiness: {
        blockers: [],
        code: "ready_for_paid_usage",
        tone: "ready",
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.key_risk)).toBe(true);
    expect(Object.isFrozen(result.limit_readiness)).toBe(true);
    expect(Object.isFrozen(result.paid_usage_readiness)).toBe(true);
    expect(Object.isFrozen(result.paid_usage_readiness.blockers)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|actor|api.?key.?id|dashboard|evidence|href|link|name|patch_requests|private|raw|secret|user|workspace/i,
    );
  });

  it("accepts the zero-risk warning-readiness boundary", () => {
    const input = response({
      auth_type: "session",
      actor_api_key_id: null,
      paid_usage_readiness: {
        actionHref: "/api/billing/status",
        blockers: ["stripe_checkout_missing"],
        code: "checkout_not_configured",
        tone: "warning",
      },
    });
    input.keys = {
      total: 0,
      limited: 0,
      unlimited: 0,
      disabled: 0,
      expired: 0,
      rate_limited: 0,
      exhausted_rate_limit: 0,
      exhausted_budget: 0,
      total_budget: 0,
      total_budget_micro_usd: 0,
      wallet_coverage_percent: null,
    };
    input.key_risk_queue = {
      ...(input.key_risk_queue as Record<string, unknown>),
      count: 0,
      keys: [],
      remediation_plan: {
        ...((input.key_risk_queue as Record<string, unknown>)
          .remediation_plan as Record<string, unknown>),
        review_summary: {
          ...((
            (input.key_risk_queue as Record<string, unknown>)
              .remediation_plan as Record<string, unknown>
          ).review_summary as Record<string, unknown>),
          patch_count: 0,
          budget_patch_count: 0,
          rate_limit_patch_count: 0,
          requires_review: false,
        },
        review_items: [],
        patch_requests: [],
        resolution_notes: [],
      },
    };
    expect(parseGatewayCliBillingGuardrailsResponse(input)).toMatchObject({
      key_risk: { count: 0, requires_review: false },
      limit_readiness: { total: 0 },
      paid_usage_readiness: { code: "checkout_not_configured" },
    });
  });

  it("sends one authenticated GET and never returns the credential", async () => {
    const apiKey = "management-key-must-not-leak";
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        Response.json(response()),
    );
    const result = await fetchGatewayCliBillingGuardrails({
      apiKey,
      baseUrl: "https://gateway.example/v1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(
      "https://gateway.example/api/billing/guardrails?format=json",
    );
    expect(init).toMatchObject({
      cache: "no-store",
      credentials: "omit",
      method: "GET",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    expect(new Headers(init?.headers).get("authorization")).toBe(
      `Bearer ${apiKey}`,
    );
    expect(JSON.stringify(result)).not.toContain(apiKey);
  });

  it("formats only the validated safe projection", () => {
    const output = formatGatewayCliBillingGuardrails(response());
    expect(JSON.parse(output)).toEqual(
      parseGatewayCliBillingGuardrailsResponse(response()),
    );
    expect(output).not.toMatch(/private|href|patch_requests|workspace/i);
    expect(() =>
      formatGatewayCliBillingGuardrails({
        object: "billing.guardrails.summary",
        secret: "private",
      }),
    ).toThrow("Invalid billing guardrails response");
  });

  it("rejects response drift, malformed aggregates, and inconsistencies", () => {
    const cases = [
      null,
      {},
      response({ object: "billing.guardrails.v2" }),
      response({ unknown_contract_field: true }),
      response({ auth_type: "cookie" }),
      response({ actor_api_key_id: null }),
      response({ keys: { ...(response().keys as object), total: -1 } }),
      response({ keys: { ...(response().keys as object), limited: 6 } }),
      response({
        keys: { ...(response().keys as object), total_budget: 9 },
      }),
      response({
        paid_usage_readiness: {
          actionHref: "/api/billing/checkout",
          blockers: ["stripe_checkout_missing"],
          code: "ready_for_paid_usage",
          tone: "ready",
        },
      }),
      response({
        key_risk_queue: {
          ...(response().key_risk_queue as object),
          selected: true,
        },
      }),
    ];
    for (const input of cases) {
      expect(() => parseGatewayCliBillingGuardrailsResponse(input)).toThrow(
        "Invalid billing guardrails response",
      );
    }
  });

  it("rejects accessors and proxies without invoking hostile code", () => {
    let calls = 0;
    const accessor = response();
    Object.defineProperty(accessor.wallet as object, "secret", {
      enumerable: true,
      get() {
        calls += 1;
        return "private";
      },
    });
    expect(() => parseGatewayCliBillingGuardrailsResponse(accessor)).toThrow(
      "Invalid billing guardrails response",
    );

    const target = response();
    const proxy = new Proxy(target, {
      ownKeys() {
        calls += 1;
        return Reflect.ownKeys(target);
      },
    });
    expect(() => parseGatewayCliBillingGuardrailsResponse(proxy)).toThrow(
      "Invalid billing guardrails response",
    );
    expect(calls).toBe(0);
  });

  it("uses fixed safe errors and does not read unsuccessful bodies", async () => {
    const text = vi.fn(async () => "private account evidence");
    const fetchImpl = vi.fn(async () => ({ ok: false, text }));
    const promise = fetchGatewayCliBillingGuardrails({
      apiKey: "management-key",
      baseUrl: "https://gateway.example",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(promise).rejects.toMatchObject({
      code: "gateway_response_error",
    });
    expect(text).not.toHaveBeenCalled();
    await expect(promise).rejects.not.toThrow(/private|account|evidence/i);
  });

  it("bounds the body and rejects unsafe client configuration", async () => {
    const oversized = vi.fn(async () =>
      Response.json(response(), {
        headers: { "content-length": "5000001" },
      }),
    );
    await expect(
      fetchGatewayCliBillingGuardrails({
        apiKey: "management-key",
        baseUrl: "https://gateway.example",
        fetchImpl: oversized as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "response_too_large" });

    const unused = vi.fn();
    await expect(
      fetchGatewayCliBillingGuardrails({
        apiKey: "management-key",
        baseUrl: "http://external.example",
        fetchImpl: unused as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(GatewayCliBillingGuardrailsError);
    expect(unused).not.toHaveBeenCalled();
  });
});
