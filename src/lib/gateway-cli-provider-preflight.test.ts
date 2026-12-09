import { describe, expect, it, vi } from "vitest";

import {
  createGatewayCliProviderPreflight,
  formatGatewayCliProviderPreflight,
  GatewayCliProviderPreflightError,
  runGatewayCliProviderPreflight,
} from "./gateway-cli-provider-preflight";

const checkedAt = "2026-09-25T10:00:00.000Z";

function readiness(status: "ready" | "unavailable" = "ready") {
  return {
    checked_at: checkedAt,
    checks: {
      database: status === "ready" ? "ready" : "unavailable",
      server: "ready",
    },
    commit: "abcdef1",
    object: "deployment_readiness",
    status,
  };
}

function channel(overrides: Record<string, unknown> = {}) {
  return {
    base_url: "https://private-upstream.example/v1",
    created_at: "2026-09-24T00:00:00.000Z",
    credential_reference: "secret/provider/openai",
    data_policy: "zero-data-retention",
    failure_count: 0,
    features: { streaming: true, structured_outputs: true, tools: true },
    id: "channel-private-id",
    key_configured: true,
    last_error_code: null,
    last_healthy_at: null,
    name: "Private production account",
    next_recovery_probe_at: null,
    priority: 10,
    provider: "openai",
    recovery_probe_due: false,
    regions: ["us-east"],
    routing_group: "default",
    secret: "sk-private",
    status: "enabled",
    supported_models: ["openai/gpt-5"],
    updated_at: "2026-09-24T00:00:30.000Z",
    weight: 100,
    ...overrides,
  };
}

function channels(data: unknown[]) {
  return { data, object: "list" };
}

describe("Gateway Provider production preflight", () => {
  it("derives a frozen, secret-safe control-plane readiness report", () => {
    const report = createGatewayCliProviderPreflight({
      providerChannels: channels([
        channel(),
        channel({
          id: "channel-degraded",
          failure_count: 2,
          key_configured: false,
          last_error_code: "provider_request_failed",
          provider: "anthropic",
          status: "degraded",
        }),
        channel({ id: "channel-disabled", status: "disabled" }),
      ]),
      readiness: readiness(),
    });

    expect(report).toMatchObject({
      blockers: [],
      channels: {
        credential_configured: 2,
        credential_missing: 0,
        degraded: 1,
        disabled: 1,
        dispatch_ready: 1,
        enabled: 1,
        total: 3,
      },
      object: "provider_production_preflight",
      provider_traffic_sent: false,
      scope: "control_plane_only",
      status: "ready",
    });
    expect(
      report.providers.map(({ provider, status }) => ({ provider, status })),
    ).toEqual([
      { provider: "anthropic", status: "blocked" },
      { provider: "openai", status: "ready" },
    ]);
    expect(Object.isFrozen(report)).toBe(true);
    expect(Object.isFrozen(report.channels)).toBe(true);
    expect(Object.isFrozen(report.providers)).toBe(true);
    expect(Object.isFrozen(report.providers[0])).toBe(true);
    expect(JSON.stringify(report)).not.toMatch(
      /base_url|channel-private|credential_reference|Private production|secret|sk-private/,
    );
  });

  it("blocks unavailable deployment, absent channels, and enabled missing credentials", () => {
    const empty = createGatewayCliProviderPreflight({
      providerChannels: channels([]),
      readiness: readiness("unavailable"),
    });
    expect(empty.status).toBe("blocked");
    expect(empty.blockers).toEqual([
      "deployment_unavailable",
      "no_provider_channels",
      "no_dispatch_ready_channel",
    ]);

    const missingCredential = createGatewayCliProviderPreflight({
      providerChannels: channels([channel({ key_configured: false })]),
      readiness: readiness(),
    });
    expect(missingCredential.blockers).toEqual([
      "no_dispatch_ready_channel",
      "enabled_channel_missing_credential",
    ]);
  });

  it("fetches only safe Gateway control-plane endpoints with an injected fetch", async () => {
    const requested: Array<{ authorization: string | null; path: string }> = [];
    const fetchMock = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        const parsed = new URL(String(url));
        requested.push({
          authorization: new Headers(init?.headers).get("authorization"),
          path: parsed.pathname,
        });
        if (parsed.pathname === "/api/readiness") {
          return Response.json(readiness());
        }
        if (parsed.pathname === "/api/v1/provider-channels") {
          return Response.json(channels([channel()]));
        }
        throw new Error("unexpected request");
      },
    );

    const report = await runGatewayCliProviderPreflight({
      apiKey: "management-key-not-output",
      baseUrl: "https://gateway.example/v1",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(report.status).toBe("ready");
    expect(requested).toEqual([
      { authorization: null, path: "/api/readiness" },
      {
        authorization: "Bearer management-key-not-output",
        path: "/api/v1/provider-channels",
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).toMatchObject({ method: "GET", redirect: "error" });
    }
    expect(JSON.stringify(report)).not.toContain("management-key-not-output");
    expect(requested.map(({ path }) => path)).not.toContain(
      "/api/providers/preflight",
    );
  });

  it("formats only fixed readiness fields and validated Provider slugs", () => {
    const report = createGatewayCliProviderPreflight({
      providerChannels: channels([channel()]),
      readiness: readiness(),
    });

    expect(formatGatewayCliProviderPreflight(report)).toBe(
      "Provider production preflight: READY\n" +
        "Scope: control-plane only; provider traffic sent: no\n" +
        "Deployment: ready; database: ready\n" +
        "Channels: 1 dispatch-ready / 1 total (0 degraded, 0 disabled, 0 enabled without credential)\n" +
        "Provider openai: ready; 1 dispatch-ready / 1 total\n" +
        "Blockers: none\n",
    );
  });

  it("fails closed on malformed responses, accessors, oversized data, and unsafe configuration", async () => {
    let accessorReads = 0;
    const hostile = channel();
    Object.defineProperty(hostile, "secret", {
      enumerable: true,
      get() {
        accessorReads += 1;
        return "private";
      },
    });
    expect(() =>
      createGatewayCliProviderPreflight({
        providerChannels: channels([hostile]),
        readiness: readiness(),
      }),
    ).toThrow("Invalid provider-channels response");
    expect(accessorReads).toBe(0);

    const invalidFetch = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith("/api/readiness")
        ? Response.json(readiness())
        : new Response("not json"),
    ) as unknown as typeof fetch;
    await expect(
      runGatewayCliProviderPreflight({
        apiKey: "management-key",
        baseUrl: "https://gateway.example/v1",
        fetchImpl: invalidFetch,
      }),
    ).rejects.toMatchObject({ code: "invalid_gateway_response" });

    const oversizedFetch = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith("/api/readiness")
        ? Response.json(readiness())
        : new Response("{}", { headers: { "content-length": "5000001" } }),
    ) as unknown as typeof fetch;
    await expect(
      runGatewayCliProviderPreflight({
        apiKey: "management-key",
        baseUrl: "https://gateway.example/v1",
        fetchImpl: oversizedFetch,
      }),
    ).rejects.toMatchObject({ code: "response_too_large" });

    const unusedFetch = vi.fn() as unknown as typeof fetch;
    await expect(
      runGatewayCliProviderPreflight({
        apiKey: "management-key",
        baseUrl: "http://external.example/v1",
        fetchImpl: unusedFetch,
      }),
    ).rejects.toBeInstanceOf(GatewayCliProviderPreflightError);
    expect(unusedFetch).not.toHaveBeenCalled();
  });
});
