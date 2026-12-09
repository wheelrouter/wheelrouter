import { describe, expect, it, vi } from "vitest";

import {
  GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT,
  GatewayCliBillingKeyRiskPlanError,
  buildGatewayCliBillingKeyRiskPlanPath,
  buildGatewayCliBillingKeyRiskPlanUrl,
  fetchGatewayCliBillingKeyRiskPlan,
  parseGatewayCliBillingKeyRiskPlanResponse,
} from "./gateway-cli-billing-key-risk-plan";

function patch(id: string, kind: "budget" | "rate") {
  return kind === "budget"
    ? { id, monthlyBudgetUsd: 25 }
    : { id, requestsPerMinute: 120 };
}

function sourceHandoff(requestedPatchCount = 2) {
  return {
    object: "billing.key_risk_remediation_source_handoff",
    source: "direct_key_risk_queue",
    support_action: "all",
    key_risk: "all",
    requested_patch_count: requestedPatchCount,
    readiness_review_pack_href: null,
    readiness_review_markdown_href: null,
    remediation_preview_href: "/api/billing/key-risk-remediation?key_risk=all",
    remediation_audit_href:
      "/api/billing/key-risk-remediation/audit?key_risk=all&limit=25&offset=0",
    operator_step: "private operator evidence",
  };
}

function requestTemplate(dryRun: boolean) {
  return {
    body: {
      dry_run: dryRun,
      key_risk: "all",
      operator_approval: {
        approved: false,
        approved_at: null,
        approval_note: null,
        approved_patch_ids: ["key-private-1", "key-private-2"],
        reviewer: null,
      },
      patch_requests: [
        patch("key-private-1", "budget"),
        patch("key-private-2", "rate"),
      ],
      support_action: "all",
    },
    href: GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT,
    method: "POST",
  };
}

function reviewItem(index: number, kind: "budget" | "rate") {
  const id = `key-private-${index}`;
  return {
    object: "billing.key_risk_remediation_review_item",
    rank: index,
    key_id: id,
    key_name: `Private key ${index}`,
    key_risk: "all",
    support_action: "all",
    reason: kind === "budget" ? "budget_exhausted" : "rate_limit_exhausted",
    approval_status: "requires_review",
    risk_level: "warning",
    patch_request: patch(id, kind),
    current_controls: {
      monthly_budget_micro_usd: 10_000_000,
      monthly_budget_remaining_micro_usd: 0,
      monthly_cost_used_micro_usd: 10_000_000,
      known_monthly_cost_used_micro_usd: 10_000_000,
      unknown_cost_requests: 0,
      requests_per_minute: 60,
      requests_remaining_this_minute: 0,
    },
    recommended_change:
      kind === "budget" ? { monthlyBudgetUsd: 25 } : { requestsPerMinute: 120 },
    evidence_hrefs: {
      audit_evidence_href: `/private/audit/${id}`,
      dashboard_key_href: `/private/dashboard/${id}`,
      guardrails_href: `/private/guardrails/${id}`,
      support_ticket_manifest_href: `/private/support/${id}`,
    },
    safety_checks: ["private check one", "private check two"],
    operator_note: `private note for ${id}`,
  };
}

function response(overrides: Record<string, unknown> = {}) {
  const dryRunRequest = requestTemplate(true);
  const applyRequest = requestTemplate(false);
  const links = {
    audit_evidence: "/private/audit",
    activity: "/private/activity",
    alerts: "/private/alerts",
    dashboard_keys: "/private/dashboard",
    guardrails: "/private/guardrails",
    key_management: "/private/keys",
    report: "/private/report",
    support_report: "/private/support",
  };
  return {
    object: "billing.key_risk_remediation_plan_preview",
    auth_type: "management_key",
    actor_api_key_id: "management-key-private-id",
    account_user_id: "user-private-id",
    key_risk: "all",
    support_action: "all",
    selected_queue: false,
    source_handoff: sourceHandoff(),
    requested: 2,
    remediation_plan: {
      object: "billing.key_risk_remediation_plan",
      key_risk: "all",
      support_action: "all",
      dry_run: true,
      management_patch_href: GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT,
      dashboard_patch_href: "/api/keys",
      review_summary: {
        object: "billing.key_risk_remediation_review_summary",
        patch_count: 2,
        budget_patch_count: 1,
        rate_limit_patch_count: 1,
        requires_review: true,
        audit_evidence_href: "/private/audit",
        support_ticket_manifest_href: "/private/support",
        safety_checks: ["private plan check one", "private plan check two"],
      },
      review_items: [reviewItem(1, "budget"), reviewItem(2, "rate")],
      patch_requests: [
        patch("key-private-1", "budget"),
        patch("key-private-2", "rate"),
      ],
      resolution_notes: ["private resolution one", "private resolution two"],
    },
    dry_run_request: dryRunRequest,
    apply_request: applyRequest,
    automation_next_input: {
      object: "billing.key_risk_remediation_automation_next_input",
      automation_id: "openrouter",
      account_user_id: "user-private-id",
      minimum_meaningful_items: 50,
      work_mode: "full_30_minute_product_slice",
      priority: "all/all",
      selected_queue: false,
      next_entrypoint_href: GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT,
      operator_review_href: "/api/billing/key-risk-remediation?key_risk=all",
      dry_run_request: dryRunRequest,
      reviewed_apply_request: applyRequest,
      review_package: {
        object: "billing.key_risk_remediation_review_package",
        patch_count: 2,
        queue: "all/all",
        audit_evidence_href: "/private/audit",
        guardrails_href: "/private/guardrails",
        support_ticket_manifest_href: "/private/support",
        source_handoff: sourceHandoff(),
        required_operator_decision: "private decision",
      },
      required_work_items: Array.from(
        { length: 50 },
        (_, index) => `private work item ${index + 1}`,
      ),
      verification: {
        commands: ["private verification 1", "private verification 2"],
        expected_signal: "private signal",
      },
      links: { ...links, support_ticket_manifest: "/private/support" },
      source_handoff: sourceHandoff(),
      risks: ["private risk"],
      next_candidate_slices: [
        { title: "private candidate", entrypoint_href: "/private/next" },
      ],
      structured_handoff: "private handoff",
    },
    links,
    next_action: "private next action",
    ...overrides,
  };
}

describe("Gateway CLI billing key-risk plan", () => {
  it("uses only the fixed read-only endpoint", () => {
    expect(buildGatewayCliBillingKeyRiskPlanPath()).toBe(
      "/api/billing/key-risk-remediation",
    );
    expect(
      buildGatewayCliBillingKeyRiskPlanUrl("https://gateway.example/v1"),
    ).toBe("https://gateway.example/api/billing/key-risk-remediation");
  });

  it("derives a deeply frozen aggregate-only dry-run projection", () => {
    const result = parseGatewayCliBillingKeyRiskPlanResponse(response());

    expect(result).toEqual({
      counts: {
        budget_patches: 1,
        patch_requests: 2,
        plan_safety_checks: 2,
        rate_limit_patches: 1,
        required_work_items: 50,
        review_items: 2,
        review_safety_checks: 4,
        verification_commands: 2,
      },
      dry_run: true,
      object: "billing.key_risk_remediation_plan_preview",
      readiness: "review_required",
      selected_queue: false,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.counts)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|actor|api.?key|apply|body|evidence|href|identity|management|name|note|private|secret|user/i,
    );
  });

  it("fetches once with authenticated GET and never sends a body", async () => {
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        Response.json(response()),
    );
    const result = await fetchGatewayCliBillingKeyRiskPlan({
      apiKey: "management-secret",
      baseUrl: "https://gateway.example/v1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(
      "https://gateway.example/api/billing/key-risk-remediation",
    );
    expect(init).toMatchObject({
      cache: "no-store",
      credentials: "omit",
      method: "GET",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    expect(init).not.toHaveProperty("body");
    expect(new Headers(init?.headers).get("authorization")).toBe(
      "Bearer management-secret",
    );
    expect(JSON.stringify(result)).not.toContain("management-secret");
  });

  it("rejects contract drift and inconsistent counts", () => {
    expect(() =>
      parseGatewayCliBillingKeyRiskPlanResponse(
        response({ object: "billing.key_risk_remediation_apply" }),
      ),
    ).toThrow("Invalid billing key-risk plan response");

    const inconsistent = response();
    (inconsistent.remediation_plan as Record<string, unknown>).review_summary =
      {
        ...(
          inconsistent.remediation_plan as {
            review_summary: Record<string, unknown>;
          }
        ).review_summary,
        patch_count: 1,
      };
    expect(() =>
      parseGatewayCliBillingKeyRiskPlanResponse(inconsistent),
    ).toThrow("Invalid billing key-risk plan response");
  });

  it("rejects accessors and proxies without invoking hostile code", () => {
    let calls = 0;
    const accessor = response();
    Object.defineProperty(accessor, "secret", {
      enumerable: true,
      get() {
        calls += 1;
        return "private";
      },
    });
    expect(() => parseGatewayCliBillingKeyRiskPlanResponse(accessor)).toThrow(
      TypeError,
    );
    const target = response();
    const proxy = new Proxy(target, {
      ownKeys() {
        calls += 1;
        return Reflect.ownKeys(target);
      },
    });
    expect(() => parseGatewayCliBillingKeyRiskPlanResponse(proxy)).toThrow(
      TypeError,
    );
    expect(calls).toBe(0);
  });

  it("fails closed for errors, invalid JSON, oversized bodies, and bad configuration", async () => {
    const request = (fetchImpl: typeof fetch) =>
      fetchGatewayCliBillingKeyRiskPlan({
        apiKey: "management-secret",
        baseUrl: "https://gateway.example",
        fetchImpl,
      });

    await expect(
      request(
        vi.fn(
          async () => new Response("private", { status: 401 }),
        ) as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ code: "request_failed" });
    await expect(
      request(
        vi.fn(
          async () =>
            new Response("not-json", {
              headers: { "content-type": "application/json" },
            }),
        ) as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ code: "invalid_gateway_response" });
    await expect(
      request(
        vi.fn(async () =>
          Response.json(response(), {
            headers: { "content-length": "524289" },
          }),
        ) as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ code: "response_too_large" });

    const unusedFetch = vi.fn() as unknown as typeof fetch;
    await expect(
      fetchGatewayCliBillingKeyRiskPlan({
        apiKey: "management-secret",
        baseUrl: "http://external.example",
        fetchImpl: unusedFetch,
      }),
    ).rejects.toBeInstanceOf(GatewayCliBillingKeyRiskPlanError);
    expect(unusedFetch).not.toHaveBeenCalled();
  });
});
