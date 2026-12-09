import { describe, expect, it, vi } from "vitest";

import {
  GatewayCliAutomationWorkOrderError,
  buildGatewayCliAutomationWorkOrderPath,
  buildGatewayCliAutomationWorkOrderUrl,
  fetchGatewayCliAutomationWorkOrder,
  formatGatewayCliAutomationWorkOrder,
  parseGatewayCliAutomationWorkOrderResponse,
} from "./gateway-cli-automation-work-order";

const mediaType = "application/vnd.ai-gateway.automation-work-order+json";
const verificationCommands = [
  "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
  "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
  "git diff --check -- src/routes/api/billing/support-tickets.ts src/lib/openapi-contract.server.ts scripts/check-openapi-contract.ts src/routes/support.tsx src/lib/i18n.tsx scripts/check-public-discovery-contract.ts",
  './node_modules/.bin/tsc --noEmit --pretty false 2>&1 | rg "(src/routes/api/billing/support-tickets\\.ts|src/lib/openapi-contract\\.server\\.ts|scripts/check-openapi-contract\\.ts|src/routes/support\\.tsx|src/lib/i18n\\.tsx|scripts/check-public-discovery-contract\\.ts)"',
] as const;
const categories = [
  "diagnosis",
  "product_behavior",
  "api_contract",
  "automation_manifest",
  "support_export",
  "openapi",
  "source_contract",
  "smoke",
  "typescript",
  "handoff",
] as const;

function workItem(index: number) {
  const category = categories[index % categories.length];
  const command =
    category === "openapi" || category === "api_contract"
      ? verificationCommands[0]
      : category === "source_contract" || category === "automation_manifest"
        ? "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts"
        : category === "smoke"
          ? "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts"
          : category === "typescript"
            ? './node_modules/.bin/tsc --noEmit --pretty false 2>&1 | rg "(support-tickets|operator-checklist|work_item_status)"'
            : "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts";
  return {
    rank: index + 1,
    category,
    item: `private work item ${index + 1}`,
    evidence_href: `/private/ticket/evidence/${index + 1}`,
    expected_output: "private expected output",
    status: category === "smoke" ? "blocked" : "ready",
    status_reason: "private status prose",
    operator_action: "private operator action",
    owner_hint: "private identity hint",
    verification_command: command,
    required: true,
  };
}

function payload(overrides: Record<string, unknown> = {}) {
  const items = Array.from({ length: 50 }, (_, index) => workItem(index));
  return {
    object: "billing_support_automation_work_order",
    automation_id: "openrouter",
    cadence: "FREQ=MINUTELY;INTERVAL=15",
    generated_at: "2026-09-25T10:00:00.000Z",
    account_user_id: "user_private",
    auth_type: "management_key",
    work_mode: "full_15_minute_product_slice",
    minimum_meaningful_items: 50,
    filters: { category: "all", severity: "all", support_action: "all" },
    primary_objective: "private raw objective prose",
    entrypoints: {
      support_page: "/support",
      work_order_href: "/api/billing/support-tickets?format=work-order",
      mutation_href: "/api/private/mutation",
    },
    work_items: items,
    task_queue: [
      {
        account_user_id: "user_private",
        mutation_body: { secret: "must-not-escape" },
      },
    ],
    recent_events: [{ evidence: "private ticket evidence" }],
    blocker_taxonomy: [
      {
        blocker: "local_dev_server_unavailable",
        detection: "private detection prose",
        next_action: "private remediation prose",
        severity: "blocking",
      },
      {
        blocker: "database_unavailable",
        detection: "private database details",
        next_action: "private database remediation",
        severity: "blocking",
      },
      {
        blocker: "vite_rolldown_native_binding_failure",
        detection: "private binding details",
        next_action: "private binding remediation",
        severity: "blocking",
      },
    ],
    verification: {
      commands: [...verificationCommands],
      expected_signal: "private expected verification prose",
    },
    acceptance_report: {
      minimum_items: 50,
      actual_items: 50,
      rejects_padding: "private acceptance prose",
      expected_closeout: "private closeout prose",
    },
    next_heartbeat_input: {
      priority_queue: ["api_key_risk/private_queue"],
      next_entrypoint_url: "/support",
      next_api: "/api/billing/support-tickets?format=next-input",
      verification_commands: [...verificationCommands],
      current_risks: ["private risk prose"],
      next_full_slice: "private next-slice prose",
    },
    ...overrides,
  };
}

function vendorResponse(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("content-type", `${mediaType}; charset=utf-8`);
  return new Response(JSON.stringify(body), { ...init, headers });
}

describe("gateway CLI automation work order", () => {
  it("uses only the fixed default-filter read-only path", () => {
    expect(buildGatewayCliAutomationWorkOrderPath()).toBe(
      "/api/billing/support-tickets?format=work-order",
    );
    expect(
      buildGatewayCliAutomationWorkOrderUrl(
        "https://gateway.example/unsafe/base/path",
      ),
    ).toBe(
      "https://gateway.example/api/billing/support-tickets?format=work-order",
    );
  });

  it("returns only deeply frozen status, counts, blockers, and verification", () => {
    const result = parseGatewayCliAutomationWorkOrderResponse(payload());

    expect(result).toEqual({
      blockerTaxonomy: [
        { blocker: "local_dev_server_unavailable", severity: "blocking" },
        { blocker: "database_unavailable", severity: "blocking" },
        {
          blocker: "vite_rolldown_native_binding_failure",
          severity: "blocking",
        },
      ],
      counts: {
        actualItems: 50,
        minimumItems: 50,
        recentEvents: 1,
        requiredItems: 50,
        taskQueueItems: 1,
      },
      generatedAt: "2026-09-25T10:00:00.000Z",
      object: "billing_support_automation_work_order.summary",
      statusCounts: { blocked: 5, done: 0, ready: 45 },
      verification: {
        commandCount: 4,
        uniqueWorkItemCommandCount: 5,
        workItemCommandCount: 50,
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.blockerTaxonomy)).toBe(true);
    expect(Object.isFrozen(result.blockerTaxonomy[0])).toBe(true);
    expect(Object.isFrozen(result.counts)).toBe(true);
    expect(Object.isFrozen(result.statusCounts)).toBe(true);
    expect(Object.isFrozen(result.verification)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|action|auth_type|command-|evidence|href|identity|mutation|private|prose|secret|ticket|user_/i,
    );
  });

  it("authenticates one injected GET for the vendor representation", async () => {
    const apiKey = "management-key-must-not-leak";
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      expect(String(url)).toBe(
        "https://gateway.example/api/billing/support-tickets?format=work-order",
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
      expect(headers.get("authorization")).toBe(`Bearer ${apiKey}`);
      return vendorResponse(payload());
    });

    const result = await fetchGatewayCliAutomationWorkOrder({
      apiKey,
      baseUrl: "https://gateway.example/v1",
      fetchImpl,
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(JSON.stringify(result)).not.toContain(apiKey);
  });

  it("formats only the safe validated projection", () => {
    const result = parseGatewayCliAutomationWorkOrderResponse(payload());
    expect(formatGatewayCliAutomationWorkOrder(result)).toBe(
      "Automation work order\n" +
        "Generated: 2026-09-25T10:00:00.000Z\n" +
        "Items: 50 (45 ready, 5 blocked, 0 done)\n" +
        "Required: 50\n" +
        "Queue entries: 1\n" +
        "Recent events: 1\n" +
        "Blocker types: 3\n" +
        "Verification: 4 commands, 5 work-item command types",
    );
    expect(() =>
      formatGatewayCliAutomationWorkOrder(structuredClone(result)),
    ).toThrow("Invalid automation work order response.");
  });

  it.each([
    null,
    [],
    {},
    payload({ object: "billing_support_automation_work_order.v2" }),
    payload({ extra_identity: "private-user" }),
    payload({
      filters: {
        category: "api_key_risk",
        severity: "all",
        support_action: "all",
      },
    }),
    payload({ generated_at: "2026-02-30T10:00:00.000Z" }),
    payload({ work_items: [] }),
    payload({ verification: { commands: [], expected_signal: "private" } }),
  ])("rejects malformed, unsafe, or non-default work orders %#", (input) => {
    expect(() => parseGatewayCliAutomationWorkOrderResponse(input)).toThrow(
      "Invalid automation work order response.",
    );
  });

  it("rejects inconsistent counts, ranks, statuses, and verification commands", () => {
    const badCount = payload();
    (badCount.acceptance_report as Record<string, unknown>).actual_items = 51;
    expect(() =>
      parseGatewayCliAutomationWorkOrderResponse(badCount),
    ).toThrow();

    const badRank = payload();
    (badRank.work_items as Array<Record<string, unknown>>)[1].rank = 1;
    expect(() => parseGatewayCliAutomationWorkOrderResponse(badRank)).toThrow();

    const badStatus = payload();
    (badStatus.work_items as Array<Record<string, unknown>>)[0].status =
      "failed";
    expect(() =>
      parseGatewayCliAutomationWorkOrderResponse(badStatus),
    ).toThrow();

    const badCommand = payload();
    (
      badCommand.work_items as Array<Record<string, unknown>>
    )[0].verification_command = "curl -X POST --data private";
    expect(() =>
      parseGatewayCliAutomationWorkOrderResponse(badCommand),
    ).toThrow();
  });

  it("rejects proxies and accessors without invoking hostile code", () => {
    let calls = 0;
    const accessor = payload();
    Object.defineProperty(accessor, "secret", {
      enumerable: true,
      get() {
        calls += 1;
        return "private";
      },
    });
    expect(() =>
      parseGatewayCliAutomationWorkOrderResponse(accessor),
    ).toThrow();

    const target = payload();
    const proxy = new Proxy(target, {
      ownKeys() {
        calls += 1;
        return Reflect.ownKeys(target);
      },
    });
    expect(() => parseGatewayCliAutomationWorkOrderResponse(proxy)).toThrow();
    expect(calls).toBe(0);
  });

  it.each([
    "https://user:password@gateway.example",
    "https://gateway.example?token=private",
    "http://gateway.example",
    "file:///tmp/gateway",
  ])("rejects unsafe base URL %s before fetching", async (baseUrl) => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(
      fetchGatewayCliAutomationWorkOrder({
        apiKey: "management-key",
        baseUrl,
        fetchImpl,
      }),
    ).rejects.toMatchObject({ code: "invalid_client_config" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("uses fixed failures and never reads unsuccessful response bodies", async () => {
    let bodyRead = false;
    const failure = fetchGatewayCliAutomationWorkOrder({
      apiKey: "management-key-never-print",
      baseUrl: "https://gateway.example",
      fetchImpl: vi.fn<typeof fetch>(async () => {
        const response = new Response(null, { status: 401 });
        Object.defineProperty(response, "body", {
          get() {
            bodyRead = true;
            throw new Error("private ticket evidence");
          },
        });
        return response;
      }),
    });
    await expect(failure).rejects.toMatchObject({
      code: "gateway_response_error",
      message: "Automation work order endpoint returned an error.",
    });
    expect(bodyRead).toBe(false);
  });

  it("rejects bad media, JSON, and declared or streamed oversized bodies", async () => {
    const common = {
      apiKey: "management-key",
      baseUrl: "https://gateway.example",
    };
    await expect(
      fetchGatewayCliAutomationWorkOrder({
        ...common,
        fetchImpl: vi.fn<typeof fetch>(async () => Response.json(payload())),
      }),
    ).rejects.toMatchObject({ code: "invalid_gateway_response" });
    await expect(
      fetchGatewayCliAutomationWorkOrder({
        ...common,
        fetchImpl: vi.fn<typeof fetch>(async () =>
          vendorResponse(payload(), {
            headers: { "content-length": "524289" },
          }),
        ),
      }),
    ).rejects.toMatchObject({ code: "response_too_large" });
    await expect(
      fetchGatewayCliAutomationWorkOrder({
        ...common,
        fetchImpl: vi.fn<typeof fetch>(
          async () =>
            new Response("x".repeat(524_289), {
              headers: { "content-type": mediaType },
            }),
        ),
      }),
    ).rejects.toMatchObject({ code: "response_too_large" });
    await expect(
      fetchGatewayCliAutomationWorkOrder({
        ...common,
        fetchImpl: vi.fn<typeof fetch>(
          async () =>
            new Response("not-json", {
              headers: { "content-type": mediaType },
            }),
        ),
      }),
    ).rejects.toMatchObject({ code: "invalid_gateway_response" });
  });

  it("uses a fixed request failure without exposing transport details", async () => {
    const promise = fetchGatewayCliAutomationWorkOrder({
      apiKey: "management-key-never-print",
      baseUrl: "https://gateway.example",
      fetchImpl: vi.fn<typeof fetch>(async () => {
        throw new Error("private transport secret");
      }),
    });
    await expect(promise).rejects.toBeInstanceOf(
      GatewayCliAutomationWorkOrderError,
    );
    await expect(promise).rejects.toMatchObject({ code: "request_failed" });
    await expect(promise).rejects.not.toThrow(/private|secret|transport/i);
  });
});
