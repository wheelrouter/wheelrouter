import { describe, expect, it, vi } from "vitest";

import {
  buildGatewayCliAutomationRuntimeBlockersPath,
  buildGatewayCliAutomationRuntimeBlockersUrl,
  fetchGatewayCliAutomationRuntimeBlockers,
  formatGatewayCliAutomationRuntimeBlockers,
  parseGatewayCliAutomationRuntimeBlockersResponse,
  runGatewayCliAutomationRuntimeBlockers,
} from "./gateway-cli-automation-runtime-blockers";

const contentType =
  "application/vnd.ai-gateway.runtime-blockers+json; charset=utf-8";

function blocker(overrides: Record<string, unknown> = {}) {
  return {
    action: "Inspect private diagnostic details.",
    blocker_type: "database",
    check_name: "database_connectivity",
    evidence: {
      account_user_id: "user_private",
      authorization: "Bearer secret",
      ticket_payload: "must-not-escape",
    },
    object: "automation_runtime_blocker_record",
    rank: 1,
    severity: "critical",
    status: "failed",
    verification_command: "run private command --token secret",
    ...overrides,
  };
}

function summary() {
  return {
    blocked_count: 1,
    blocker_count: 3,
    critical_count: 1,
    failed_count: 1,
    offline_work_order_ready: true,
    warning_count: 1,
  };
}

function payload(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    artifact_paths: {
      csv: ".artifacts/private.csv",
      json: ".artifacts/private.json",
      markdown: ".artifacts/private.md",
    },
    automation_id: "openrouter",
    base_url: "https://private-gateway.example",
    blocker_records: [
      blocker(),
      blocker({
        blocker_type: "environment",
        check_name: "environment_configuration",
        rank: 2,
        severity: "warning",
        status: "blocked",
      }),
      blocker({
        blocker_type: "smoke",
        check_name: "authenticated_smoke",
        rank: 3,
        severity: "warning",
        status: "warning",
      }),
    ],
    checked_at: "2026-09-25T01:02:03.000Z",
    next_heartbeat_input: {
      blocked_work_items: [{ ticket_payload: "private-ticket" }],
      ready_work_items: [{ identity: "private-user" }],
      recommended_next_feature: "Private support instructions",
      verification_commands: ["private command"],
    },
    object: "automation_runtime_blockers",
    summary: summary(),
    support_ticket: { requester_email: "private@example.com" },
    ...overrides,
  };
}

describe("gateway CLI automation runtime blockers", () => {
  it("uses only the fixed authenticated runtime-blockers URL and query", async () => {
    expect(buildGatewayCliAutomationRuntimeBlockersPath()).toBe(
      "/api/billing/support-tickets?format=runtime-blockers",
    );
    expect(
      buildGatewayCliAutomationRuntimeBlockersUrl(
        "https://gateway.example/unsafe/base",
      ),
    ).toBe(
      "https://gateway.example/api/billing/support-tickets?format=runtime-blockers",
    );

    const apiKey = "sk-agw_private";
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      expect(url).toBe(
        "https://gateway.example/api/billing/support-tickets?format=runtime-blockers",
      );
      expect(init).toMatchObject({
        headers: {
          accept: "application/vnd.ai-gateway.runtime-blockers+json",
          authorization: `Bearer ${apiKey}`,
        },
        method: "GET",
        redirect: "error",
      });
      return new Response(JSON.stringify(payload()), {
        headers: { "content-type": contentType },
      });
    });

    await expect(fetchGatewayCliAutomationRuntimeBlockers({
      apiKey,
      baseUrl: "https://gateway.example/unsafe/base",
      fetchImpl,
    })).resolves.toMatchObject({ blocker_count: 3 });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("returns a frozen aggregate projection without records or ticket data", () => {
    const result = parseGatewayCliAutomationRuntimeBlockersResponse(payload());

    expect(result).toEqual({
      blocked_count: 1,
      blocker_count: 3,
      checked_at: "2026-09-25T01:02:03.000Z",
      critical_count: 1,
      failed_count: 1,
      object: "automation_runtime_blockers.summary",
      offline_work_order_ready: true,
      warning_count: 1,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|action|artifact|authorization|command|email|evidence|identity|private|record|secret|ticket|user/i,
    );
  });

  it("accepts the endpoint's empty artifact shape without blocked_count", () => {
    const input = payload({ blocker_records: [] });
    input.summary = {
      blocker_count: 0,
      critical_count: 0,
      failed_count: 0,
      offline_work_order_ready: true,
      warning_count: 0,
    };
    expect(parseGatewayCliAutomationRuntimeBlockersResponse(input)).toMatchObject({
      blocked_count: 0,
      blocker_count: 0,
    });
  });

  it("formats only fixed labels, a validated timestamp, booleans, and counts", async () => {
    const result = parseGatewayCliAutomationRuntimeBlockersResponse(payload());
    expect(formatGatewayCliAutomationRuntimeBlockers(result)).toBe(
      "Automation runtime blockers\n" +
        "Checked at: 2026-09-25T01:02:03.000Z\n" +
        "Blockers: 3\n" +
        "Critical: 1\n" +
        "Failed: 1\n" +
        "Blocked: 1\n" +
        "Warnings: 1\n" +
        "Offline work order ready: yes",
    );

    const output = await runGatewayCliAutomationRuntimeBlockers({
      apiKey: "sk-agw_never-output",
      baseUrl: "https://gateway.example",
      fetchImpl: vi.fn<typeof fetch>(async () =>
        new Response(JSON.stringify(payload()), {
          headers: { "content-type": contentType },
        })),
    });
    expect(output).not.toMatch(/private|secret|ticket|sk-agw/);
  });

  it.each([
    null,
    [],
    {},
    payload({ object: "billing_support_ticket" }),
    payload({ automation_id: "private-automation" }),
    payload({ checked_at: "2026-02-30T01:00:00.000Z" }),
    payload({ blocker_records: new Array(257).fill(blocker()) }),
    payload({ blocker_records: [blocker({ blocker_type: "secret" })] }),
    payload({ blocker_records: [blocker({ status: "ready" })] }),
    payload({ blocker_records: [blocker({ severity: "warning" })] }),
    payload({ summary: { ...summary(), blocker_count: 4 } }),
    payload({ summary: { ...summary(), failed_count: 2 } }),
    payload({ summary: { ...summary(), blocked_count: 2 } }),
  ])("rejects malformed, unbounded, or inconsistent payloads %#", (input) => {
    expect(() =>
      parseGatewayCliAutomationRuntimeBlockersResponse(input),
    ).toThrow("Invalid runtime blockers response.");
  });

  it("rejects proxies and accessors without reading arbitrary fields", () => {
    expect(() =>
      parseGatewayCliAutomationRuntimeBlockersResponse(
        new Proxy(payload(), {}),
      ),
    ).toThrow("Invalid runtime blockers response.");

    let invoked = false;
    const input = payload();
    Object.defineProperty(input, "secret", {
      enumerable: true,
      get() {
        invoked = true;
        return "must-not-read";
      },
    });
    expect(() =>
      parseGatewayCliAutomationRuntimeBlockersResponse(input),
    ).toThrow("Invalid runtime blockers response.");
    expect(invoked).toBe(false);
  });

  it.each([
    "https://user:password@gateway.example",
    "https://gateway.example?token=private",
    "http://gateway.example",
    "file:///tmp/gateway",
  ])("rejects unsafe base URL %s before fetching", async (baseUrl) => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(fetchGatewayCliAutomationRuntimeBlockers({
      apiKey: "sk-agw_private",
      baseUrl,
      fetchImpl,
    })).rejects.toMatchObject({ code: "invalid_client_config" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects unsafe credentials before fetching", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(fetchGatewayCliAutomationRuntimeBlockers({
      apiKey: "private\r\nx-injected: yes",
      baseUrl: "https://gateway.example",
      fetchImpl,
    })).rejects.toMatchObject({ code: "invalid_client_config" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("uses fixed errors and never reads an unsuccessful response body", async () => {
    let bodyRead = false;
    const apiKey = "sk-agw_never-print";
    const failure = fetchGatewayCliAutomationRuntimeBlockers({
      apiKey,
      baseUrl: "https://gateway.example",
      fetchImpl: vi.fn<typeof fetch>(async () => {
        const response = new Response(null, { status: 503 });
        Object.defineProperty(response, "body", {
          get() {
            bodyRead = true;
            throw new Error(`leaked ${apiKey}`);
          },
        });
        return response;
      }),
    });
    await expect(failure).rejects.toMatchObject({
      code: "gateway_response_error",
      message: "Runtime blockers endpoint returned an error.",
    });
    expect(bodyRead).toBe(false);
  });

  it("rejects invalid media, JSON, and declared or streamed oversized bodies", async () => {
    const common = {
      apiKey: "sk-agw_private",
      baseUrl: "https://gateway.example",
    };
    await expect(fetchGatewayCliAutomationRuntimeBlockers({
      ...common,
      fetchImpl: vi.fn<typeof fetch>(async () => Response.json(payload())),
    })).rejects.toMatchObject({ code: "invalid_gateway_response" });

    await expect(fetchGatewayCliAutomationRuntimeBlockers({
      ...common,
      fetchImpl: vi.fn<typeof fetch>(async () =>
        new Response("not-json", { headers: { "content-type": contentType } })),
    })).rejects.toMatchObject({ code: "invalid_gateway_response" });

    await expect(fetchGatewayCliAutomationRuntimeBlockers({
      ...common,
      fetchImpl: vi.fn<typeof fetch>(async () =>
        new Response("{}", {
          headers: {
            "content-length": "65537",
            "content-type": contentType,
          },
        })),
    })).rejects.toMatchObject({ code: "response_too_large" });

    await expect(fetchGatewayCliAutomationRuntimeBlockers({
      ...common,
      fetchImpl: vi.fn<typeof fetch>(async () =>
        new Response("x".repeat(65_537), {
          headers: { "content-type": contentType },
        })),
    })).rejects.toMatchObject({ code: "response_too_large" });
  });
});
