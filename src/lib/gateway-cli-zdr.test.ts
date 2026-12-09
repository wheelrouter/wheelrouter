import { describe, expect, it, vi } from "vitest";

import {
  buildGatewayCliZdrUrl,
  fetchGatewayCliZdrWorkspaceStatus,
  formatGatewayCliZdrWorkspaceStatus,
  parseGatewayCliZdrResponse,
  runGatewayCliZdr,
} from "./gateway-cli-zdr";

function endpoint(overrides: Record<string, unknown> = {}) {
  return {
    context_length: 128_000,
    latency_last_30m: { p50: null, p75: null, p90: null, p99: null },
    max_completion_tokens: 16_384,
    max_prompt_tokens: 128_000,
    model_id: "private/model-a",
    model_name: "Private model name",
    name: "Private endpoint name",
    pricing: { prompt: "0.000001", completion: "0.000002" },
    provider_name: "Private Provider",
    quantization: "fp16",
    supported_parameters: ["stream", "tools"],
    supports_implicit_caching: false,
    tag: "private-provider",
    throughput_last_30m: { p50: 50, p75: 40, p90: 30, p99: 20 },
    uptime_last_1d: null,
    uptime_last_30m: 0.99,
    uptime_last_5m: 1,
    zero_data_retention: true,
    upstream_model: "sensitive/upstream-model",
    secret: "must-not-appear",
    ...overrides,
  };
}

describe("gateway CLI ZDR workspace status", () => {
  it("uses the exact authenticated ZDR endpoint without preserving unsafe query data", async () => {
    expect(buildGatewayCliZdrUrl("https://gateway.example/v1")).toBe(
      "https://gateway.example/api/v1/endpoints/zdr",
    );

    const apiKey = "sk-agw_private";
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      expect(url).toBe("https://gateway.example/api/v1/endpoints/zdr");
      expect(init).toMatchObject({
        headers: {
          accept: "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        method: "GET",
        redirect: "error",
      });
      return Response.json({ data: [] });
    });

    await expect(fetchGatewayCliZdrWorkspaceStatus({
      apiKey,
      baseUrl: "https://gateway.example/v1",
      fetchImpl,
    })).resolves.toEqual({
      endpoint_count: 0,
      model_count: 0,
      object: "zdr.workspace_status",
      provider_count: 0,
      status: "unavailable",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("returns only aggregate workspace-scoped availability", () => {
    const result = parseGatewayCliZdrResponse({
      data: [
        endpoint(),
        endpoint({ name: "fallback", provider_name: "Second Provider" }),
        endpoint({ model_id: "private/model-b", model_name: "Model B" }),
      ],
      api_key: "secret",
      workspace_id: "private-workspace-id",
      raw_request: { prompt: "private prompt" },
    });

    expect(result).toEqual({
      endpoint_count: 3,
      model_count: 2,
      object: "zdr.workspace_status",
      provider_count: 2,
      status: "available",
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /secret|private-workspace-id|model-a|model-b|Provider|prompt|upstream/,
    );
  });

  it("formats only fixed labels and aggregate counts", async () => {
    const status = parseGatewayCliZdrResponse({ data: [endpoint()] });
    expect(formatGatewayCliZdrWorkspaceStatus(status)).toBe(
      "Zero-data-retention: available\nEligible endpoints: 1\nModels: 1\nProviders: 1",
    );

    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ data: [endpoint()] }),
    );
    const output = await runGatewayCliZdr({
      apiKey: "sk-agw_private",
      baseUrl: "https://gateway.example",
      fetchImpl,
    });
    expect(output).not.toMatch(/sk-agw|private|sensitive|secret/);
  });

  it.each([
    undefined,
    null,
    [],
    {},
    { data: null },
    { data: [endpoint({ model_id: undefined })] },
    { data: [endpoint({ context_length: 0 })] },
    { data: [endpoint({ zero_data_retention: false })] },
    { data: [endpoint({ pricing: { prompt: "secret", completion: "1" } })] },
    { data: [endpoint({ uptime_last_30m: 1.1 })] },
  ])("rejects malformed endpoint responses %#", (input) => {
    expect(() => parseGatewayCliZdrResponse(input)).toThrowError(
      "Invalid ZDR endpoint response.",
    );
  });

  it("rejects proxies and accessors without invoking them", () => {
    expect(() =>
      parseGatewayCliZdrResponse(new Proxy({ data: [] }, {})),
    ).toThrowError("Invalid ZDR endpoint response.");

    let invoked = false;
    const input = { data: [endpoint()] };
    Object.defineProperty(input.data[0], "secret_accessor", {
      enumerable: true,
      get() {
        invoked = true;
        return "private";
      },
    });
    expect(() => parseGatewayCliZdrResponse(input)).toThrowError(
      "Invalid ZDR endpoint response.",
    );
    expect(invoked).toBe(false);
  });

  it.each([
    "https://user:password@gateway.example",
    "https://gateway.example?token=private",
    "http://gateway.example",
    "file:///tmp/gateway",
  ])("rejects an unsafe base URL %s before fetching", async (baseUrl) => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(fetchGatewayCliZdrWorkspaceStatus({
      apiKey: "sk-agw_private",
      baseUrl,
      fetchImpl,
    })).rejects.toMatchObject({ code: "invalid_client_config" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects unsafe credentials before fetching", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(fetchGatewayCliZdrWorkspaceStatus({
      apiKey: "private\r\nx-injected: yes",
      baseUrl: "https://gateway.example",
      fetchImpl,
    })).rejects.toMatchObject({ code: "invalid_client_config" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("uses fixed failures that do not include raw response bodies or credentials", async () => {
    const apiKey = "sk-agw_never-print";
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      new Response(`upstream leaked ${apiKey}`, { status: 503 }),
    );
    const failure = fetchGatewayCliZdrWorkspaceStatus({
      apiKey,
      baseUrl: "https://gateway.example",
      fetchImpl,
    });
    await expect(failure).rejects.toMatchObject({
      code: "gateway_response_error",
      status: 503,
    });
    await expect(failure).rejects.not.toThrow(apiKey);
  });

  it("rejects invalid JSON and oversized payloads", async () => {
    const common = {
      apiKey: "sk-agw_private",
      baseUrl: "https://gateway.example",
    };
    await expect(fetchGatewayCliZdrWorkspaceStatus({
      ...common,
      fetchImpl: vi.fn<typeof fetch>(async () => new Response("not-json")),
    })).rejects.toMatchObject({ code: "invalid_gateway_response" });

    await expect(fetchGatewayCliZdrWorkspaceStatus({
      ...common,
      fetchImpl: vi.fn<typeof fetch>(async () =>
        new Response("x".repeat(5_000_001))),
    })).rejects.toMatchObject({ code: "response_too_large" });
  });
});
