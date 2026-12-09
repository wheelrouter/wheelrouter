import { describe, expect, it, vi } from "vitest";

import {
  GatewayCliAutomationRuntimeManifestRequestError,
  buildGatewayCliAutomationRuntimeManifestPath,
  parseGatewayCliAutomationRuntimeManifestResponse,
  queryGatewayCliAutomationRuntimeManifest,
} from "./gateway-cli-automation-runtime-manifest";

const commands = [
  "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
  "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
  "git diff --check -- src/routes/api/billing/support-tickets.ts src/lib/openapi-contract.server.ts scripts/check-openapi-contract.ts src/routes/support.tsx src/lib/i18n.tsx scripts/check-public-discovery-contract.ts",
  './node_modules/.bin/tsc --noEmit --pretty false 2>&1 | rg "(src/routes/api/billing/support-tickets\\.ts|src/lib/openapi-contract\\.server\\.ts|scripts/check-openapi-contract\\.ts|src/routes/support\\.tsx|src/lib/i18n\\.tsx|scripts/check-public-discovery-contract\\.ts)"',
] as const;

function response(overrides: Record<string, unknown> = {}) {
  return {
    object: "automation_runtime_manifest",
    automation_id: "openrouter",
    cadence: "FREQ=MINUTELY;INTERVAL=15",
    generated_at: "2026-09-25T10:00:00.000Z",
    account_user_id: "user_private",
    auth_type: "management_key",
    work_mode: "full_15_minute_product_slice",
    minimum_meaningful_items: 50,
    entrypoints: { hosted_smoke: "private arbitrary command" },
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
    priority_queue: [{ task: "private ticket evidence" }],
    required_work_items: ["private free text"],
    verification: {
      commands: [...commands],
      expected_signal: "private expected signal prose",
    },
    source_manifest: {
      recent_events: [{ user_id: "user_private", evidence: "raw private" }],
    },
    next_heartbeat_input: {
      priority_queue: ["api_key_risk/key_limit_readiness"],
      next_entrypoint_url: "/support",
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&format=next-input",
      verification_commands: [...commands],
      current_risks: ["private arbitrary risk prose"],
      next_full_slice: "private arbitrary next step prose",
    },
    ...overrides,
  };
}

describe("gateway CLI automation runtime manifest", () => {
  it("uses the fixed read-only runtime-manifest endpoint", () => {
    expect(buildGatewayCliAutomationRuntimeManifestPath()).toBe(
      "/api/billing/support-tickets?format=runtime-manifest",
    );
  });

  it("returns only a deeply frozen bounded automation projection", () => {
    const result = parseGatewayCliAutomationRuntimeManifestResponse(response());

    expect(result).toEqual({
      automation: {
        automation_id: "openrouter",
        cadence: "FREQ=MINUTELY;INTERVAL=15",
        generated_at: "2026-09-25T10:00:00.000Z",
        minimum_meaningful_items: 50,
        work_mode: "full_15_minute_product_slice",
      },
      blocker_taxonomy: [
        { blocker: "local_dev_server_unavailable", severity: "blocking" },
        { blocker: "database_unavailable", severity: "blocking" },
        {
          blocker: "vite_rolldown_native_binding_failure",
          severity: "blocking",
        },
      ],
      next_input: {
        next_api:
          "/api/billing/support-tickets?category=api_key_risk&format=next-input",
        next_entrypoint_url: "/support",
        priority_queue: ["api_key_risk/key_limit_readiness"],
        verification_commands: commands,
      },
      object: "automation_runtime_manifest",
      verification: { commands },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.automation)).toBe(true);
    expect(Object.isFrozen(result.blocker_taxonomy)).toBe(true);
    expect(Object.isFrozen(result.blocker_taxonomy[0])).toBe(true);
    expect(Object.isFrozen(result.next_input.priority_queue)).toBe(true);
    expect(Object.isFrozen(result.verification.commands)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|auth_type|detection|entrypoints|evidence|expected_signal|free text|private|recent_events|required_work_items|risk prose|source_manifest|user_/i,
    );
  });

  it("authenticates an injected GET and validates the bounded response", async () => {
    const apiKey = "private-runtime-key";
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe(
          "https://gateway.example/api/billing/support-tickets?format=runtime-manifest",
        );
        expect(init).toMatchObject({
          headers: { authorization: `Bearer ${apiKey}` },
          method: "GET",
          redirect: "error",
        });
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        return Response.json(response());
      },
    ) as unknown as typeof fetch;

    const result = await queryGatewayCliAutomationRuntimeManifest({
      environment: {
        AI_GATEWAY_API_KEY: apiKey,
        AI_GATEWAY_BASE_URL: "https://gateway.example/v1",
      },
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(result.object).toBe("automation_runtime_manifest");
    expect(JSON.stringify(result)).not.toContain(apiKey);
  });

  it.each([
    response({ object: "billing.support_ticket_manifest" }),
    response({ account_user_id: "x".repeat(4_097) }),
    response({ generated_at: "2026-02-30T10:00:00.000Z" }),
    response({ minimum_meaningful_items: 49 }),
    response({ blocker_taxonomy: [] }),
    response({
      next_heartbeat_input: {
        ...response().next_heartbeat_input,
        priority_queue: ["api_key_risk/private ticket prose"],
      },
    }),
    response({
      next_heartbeat_input: {
        ...response().next_heartbeat_input,
        next_api: "/api/billing/support-tickets?format=json&user_id=private",
      },
    }),
    response({
      next_heartbeat_input: {
        ...response().next_heartbeat_input,
        next_api:
          "/api/billing/support-tickets?format=next-input&support_action=private%20free%20text",
      },
    }),
    response({ verification: { commands: [commands[0]] } }),
  ])("rejects malformed, oversized, or unsafe runtime data", (input) => {
    expect(() =>
      parseGatewayCliAutomationRuntimeManifestResponse(input),
    ).toThrow("Invalid automation runtime manifest response");
  });

  it("rejects accessors and proxies without executing hostile code", () => {
    let calls = 0;
    const hostile = response();
    Object.defineProperty(hostile, "raw_ticket", {
      enumerable: true,
      get() {
        calls += 1;
        return "private";
      },
    });
    expect(() =>
      parseGatewayCliAutomationRuntimeManifestResponse(hostile),
    ).toThrow("Invalid automation runtime manifest response");

    const target = response();
    const proxy = new Proxy(target, {
      ownKeys() {
        calls += 1;
        return Reflect.ownKeys(target);
      },
    });
    expect(() =>
      parseGatewayCliAutomationRuntimeManifestResponse(proxy),
    ).toThrow("Invalid automation runtime manifest response");
    expect(calls).toBe(0);
  });

  it("does not read or reflect unsuccessful response bodies", async () => {
    const text = vi.fn(async () => "private upstream ticket evidence");
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      text,
    })) as unknown as typeof fetch;
    const promise = queryGatewayCliAutomationRuntimeManifest({
      environment: {
        AI_GATEWAY_API_KEY: "private-runtime-key",
        AI_GATEWAY_BASE_URL: "https://gateway.example/v1",
      },
      fetchImpl,
    });

    await expect(promise).rejects.toMatchObject({
      code: "automation_runtime_manifest_response_error",
    });
    expect(text).not.toHaveBeenCalled();
    await expect(promise).rejects.not.toThrow(/private|evidence/i);
  });

  it("rejects declared and streamed oversized responses", async () => {
    const declared = vi.fn(
      async () =>
        new Response("{}", { headers: { "content-length": "262145" } }),
    ) as unknown as typeof fetch;
    const streamed = vi.fn(
      async () => new Response("x".repeat(262_145)),
    ) as unknown as typeof fetch;

    for (const fetchImpl of [declared, streamed]) {
      await expect(
        queryGatewayCliAutomationRuntimeManifest({
          environment: {
            AI_GATEWAY_API_KEY: "private-runtime-key",
            AI_GATEWAY_BASE_URL: "https://gateway.example/v1",
          },
          fetchImpl,
        }),
      ).rejects.toMatchObject({
        code: "automation_runtime_manifest_response_too_large",
      });
    }
  });

  it("uses fixed safe request errors", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("private transport details");
    }) as unknown as typeof fetch;

    const promise = queryGatewayCliAutomationRuntimeManifest({
      environment: {
        AI_GATEWAY_API_KEY: "private-runtime-key",
        AI_GATEWAY_BASE_URL: "https://gateway.example/v1",
      },
      fetchImpl,
    });
    await expect(promise).rejects.toBeInstanceOf(
      GatewayCliAutomationRuntimeManifestRequestError,
    );
    await expect(promise).rejects.not.toThrow(/private|transport/i);
  });
});
