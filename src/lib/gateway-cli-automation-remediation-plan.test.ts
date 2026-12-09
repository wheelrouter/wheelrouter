import { describe, expect, it, vi } from "vitest";

import {
  buildGatewayCliAutomationRemediationPlanPath,
  formatGatewayCliAutomationRemediationPlan,
  GatewayCliAutomationRemediationPlanError,
  parseGatewayCliAutomationRemediationPlanResponse,
  runGatewayCliAutomationRemediationPlan,
} from "./gateway-cli-automation-remediation-plan";

const mediaType = "application/vnd.ai-gateway.runtime-remediation-plan+json";

function remediationItem(index: number) {
  const rank = index + 1;
  const phase = ["environment", "runtime", "automation", "verification"][
    index % 4
  ];
  return {
    object: "automation_runtime_remediation_item",
    rank,
    phase,
    blocker_type: index % 2 === 0 ? "automation" : "http",
    check_name: `check_${rank}`,
    severity: rank === 1 ? "critical" : "warning",
    action: `private support action ${rank}`,
    expected_signal: `private expected signal ${rank}`,
    verification_command: `private-command-${rank}`,
    evidence_href: `/private/evidence/${rank}`,
    can_execute_offline: index % 5 !== 0,
  };
}

function response(overrides: Record<string, unknown> = {}) {
  const remediationItems = Array.from({ length: 50 }, (_, index) =>
    remediationItem(index),
  );
  return {
    object: "automation_runtime_remediation_plan",
    automation_id: "openrouter",
    generated_at: "2026-09-25T01:00:00.000Z",
    source_artifact: ".artifacts/automation/openrouter-runtime-blockers.json",
    base_url: "https://private-runtime.example",
    summary: {
      blocker_count: 3,
      critical_count: 1,
      warning_count: 2,
      remediation_item_count: 50,
      offline_work_order_ready: true,
    },
    remediation_items: remediationItems,
    support_ticket: {
      title: "private ticket title",
      severity: "critical",
      queue: "automation_runtime_remediation",
      evidence_hrefs: ["/private/ticket/evidence"],
      next_action: "private ticket next action",
    },
    entrypoints: {
      blockers_csv_href:
        "/api/billing/support-tickets?format=runtime-blockers-csv",
      blockers_json_href:
        "/api/billing/support-tickets?format=runtime-blockers",
      blockers_markdown_href:
        "/api/billing/support-tickets?format=runtime-blockers-markdown",
      remediation_plan_csv_href:
        "/api/billing/support-tickets?format=runtime-remediation-plan-csv",
      remediation_plan_href:
        "/api/billing/support-tickets?format=runtime-remediation-plan",
      remediation_plan_markdown_href:
        "/api/billing/support-tickets?format=runtime-remediation-plan-markdown",
      support_page_href: "/support",
    },
    next_heartbeat_input: {
      priority_queue: remediationItems
        .slice(0, 10)
        .map((item) => `${item.rank}:${item.phase}:${item.check_name}`),
      ready_work_items: [
        {
          name: "private-ready-item",
          command: "private-ready-command",
          secret: "private-ready-secret",
        },
      ],
      blocked_work_items: [
        { name: "private-blocked-item", raw_ticket: "private-ticket-body" },
      ],
      verification_commands: remediationItems
        .slice(0, 4)
        .map((item) => item.verification_command),
      next_full_slice: "private heartbeat prose",
    },
    ...overrides,
  };
}

function vendorResponse(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("content-type", `${mediaType}; charset=utf-8`);
  return new Response(JSON.stringify(body), { ...init, headers });
}

describe("Gateway CLI automation remediation plan", () => {
  it("uses the fixed read-only warning remediation-plan path", () => {
    expect(buildGatewayCliAutomationRemediationPlanPath()).toBe(
      "/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan",
    );
  });

  it("strictly validates the full contract and projects only allowlisted counts", () => {
    const plan = parseGatewayCliAutomationRemediationPlanResponse(response());

    expect(plan).toEqual({
      automationId: "openrouter",
      generatedAt: "2026-09-25T01:00:00.000Z",
      nextHeartbeat: {
        blockedWorkItemCount: 1,
        priorityCount: 10,
        readyWorkItemCount: 1,
        verificationCommandCount: 4,
      },
      object: "automation_runtime_remediation_plan",
      summary: {
        blockerCount: 3,
        criticalCount: 1,
        offlineExecutableItems: 40,
        offlineWorkOrderReady: true,
        phaseCounts: {
          automation: 12,
          environment: 13,
          runtime: 13,
          verification: 12,
        },
        remediationItemCount: 50,
        runtimeRequiredItems: 10,
        severityCounts: { critical: 1, warning: 49 },
        warningCount: 2,
      },
      supportTicket: {
        queue: "automation_runtime_remediation",
        severity: "critical",
      },
    });
    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(plan.summary.phaseCounts)).toBe(true);
    expect(Object.isFrozen(plan.nextHeartbeat)).toBe(true);
    expect(JSON.stringify(plan)).not.toMatch(
      /base_url|identity|management-key|payment|private|provider|raw_ticket|secret|ticket title/i,
    );
  });

  it("fetches once with only GET and the authenticated vendor representation", async () => {
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        vendorResponse(response()),
    );
    const plan = await runGatewayCliAutomationRemediationPlan({
      apiKey: "management-key-must-not-leak",
      baseUrl: "https://gateway.example/v1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(
      "https://gateway.example/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan",
    );
    expect(init).toMatchObject({
      cache: "no-store",
      credentials: "omit",
      method: "GET",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    const headers = new Headers(init?.headers);
    expect(headers.get("accept")).toBe(mediaType);
    expect(headers.get("authorization")).toBe(
      "Bearer management-key-must-not-leak",
    );
    expect(JSON.stringify(plan)).not.toContain("management-key-must-not-leak");
  });

  it("formats only the validated allowlisted summary", () => {
    const plan = parseGatewayCliAutomationRemediationPlanResponse(response());

    expect(formatGatewayCliAutomationRemediationPlan(plan)).toBe(
      "Runtime remediation plan: CRITICAL\n" +
        "Generated: 2026-09-25T01:00:00.000Z\n" +
        "Blockers: 3 (1 critical, 2 warning)\n" +
        "Remediation items: 50 (40 offline, 10 runtime-required)\n" +
        "Phases: 13 environment, 13 runtime, 12 automation, 12 verification\n" +
        "Next heartbeat: 10 priorities, 1 ready, 1 blocked, 4 verification commands\n" +
        "Offline work order ready: yes\n",
    );
    expect(formatGatewayCliAutomationRemediationPlan(plan)).not.toMatch(
      /evidence|href|payment|private|provider|secret|ticket title/i,
    );
    expect(() =>
      formatGatewayCliAutomationRemediationPlan(structuredClone(plan)),
    ).toThrow("invalid automation remediation plan response");
  });

  it.each([
    null,
    [],
    {},
    response({ object: "automation_runtime_remediation_plan.v2" }),
    response({ automation_id: "private-automation" }),
    response({ generated_at: "2026-02-30T01:00:00.000Z" }),
    response({ source_artifact: "/private/source" }),
    response({ base_url: "https://user:secret@example.com" }),
    response({ extra_identity: "private-user" }),
    response({ remediation_items: [] }),
  ])("rejects malformed envelopes", (input) => {
    expect(() =>
      parseGatewayCliAutomationRemediationPlanResponse(input),
    ).toThrow("Invalid automation remediation plan response");
  });

  it("rejects inconsistent counts, ranks, ticket severity, and heartbeat references", () => {
    const invalidCounts = response();
    (invalidCounts.summary as Record<string, unknown>).remediation_item_count =
      51;
    expect(() =>
      parseGatewayCliAutomationRemediationPlanResponse(invalidCounts),
    ).toThrow("Invalid automation remediation plan response");

    const invalidRank = response();
    (invalidRank.remediation_items as Array<Record<string, unknown>>)[1].rank =
      1;
    expect(() =>
      parseGatewayCliAutomationRemediationPlanResponse(invalidRank),
    ).toThrow("Invalid automation remediation plan response");

    const invalidSeverity = response();
    (invalidSeverity.support_ticket as Record<string, unknown>).severity =
      "warning";
    expect(() =>
      parseGatewayCliAutomationRemediationPlanResponse(invalidSeverity),
    ).toThrow("Invalid automation remediation plan response");

    const invalidHeartbeat = response();
    (
      invalidHeartbeat.next_heartbeat_input as Record<string, unknown>
    ).priority_queue = ["1:automation:unrelated_private_check"];
    expect(() =>
      parseGatewayCliAutomationRemediationPlanResponse(invalidHeartbeat),
    ).toThrow("Invalid automation remediation plan response");
  });

  it("rejects accessors and proxies without invoking hostile code", () => {
    let getterCalls = 0;
    let proxyCalls = 0;
    const accessorInput = response();
    Object.defineProperty(accessorInput.support_ticket, "raw_secret", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private";
      },
    });
    expect(() =>
      parseGatewayCliAutomationRemediationPlanResponse(accessorInput),
    ).toThrow("Invalid automation remediation plan response");
    expect(getterCalls).toBe(0);

    const target = response();
    const proxyInput = new Proxy(target, {
      ownKeys() {
        proxyCalls += 1;
        return Reflect.ownKeys(target);
      },
    });
    expect(() =>
      parseGatewayCliAutomationRemediationPlanResponse(proxyInput),
    ).toThrow("Invalid automation remediation plan response");
    expect(proxyCalls).toBe(0);
  });

  it("fails closed for bad media, status, body size, JSON, and configuration", async () => {
    const badMedia = vi.fn(async () => Response.json(response()));
    await expect(
      runGatewayCliAutomationRemediationPlan({
        apiKey: "management-key",
        baseUrl: "https://gateway.example",
        fetchImpl: badMedia as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "invalid_gateway_response" });

    const badStatus = vi.fn(async () =>
      vendorResponse({ error: "private" }, { status: 401 }),
    );
    await expect(
      runGatewayCliAutomationRemediationPlan({
        apiKey: "management-key",
        baseUrl: "https://gateway.example",
        fetchImpl: badStatus as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "request_failed" });

    const oversized = vi.fn(async () =>
      vendorResponse(response(), { headers: { "content-length": "1000001" } }),
    );
    await expect(
      runGatewayCliAutomationRemediationPlan({
        apiKey: "management-key",
        baseUrl: "https://gateway.example",
        fetchImpl: oversized as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "response_too_large" });

    const invalidJson = vi.fn(
      async () =>
        new Response("not json", { headers: { "content-type": mediaType } }),
    );
    await expect(
      runGatewayCliAutomationRemediationPlan({
        apiKey: "management-key",
        baseUrl: "https://gateway.example",
        fetchImpl: invalidJson as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "invalid_gateway_response" });

    const unusedFetch = vi.fn() as unknown as typeof fetch;
    await expect(
      runGatewayCliAutomationRemediationPlan({
        apiKey: "management-key",
        baseUrl: "http://external.example",
        fetchImpl: unusedFetch,
      }),
    ).rejects.toBeInstanceOf(GatewayCliAutomationRemediationPlanError);
    expect(unusedFetch).not.toHaveBeenCalled();
  });
});
