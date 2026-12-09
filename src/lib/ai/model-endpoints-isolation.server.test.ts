import { describe, expect, it, vi } from "vitest";

vi.mock("#/lib/api-keys.server", () => ({
  findUserIdByApiKey: vi.fn(),
}));

vi.mock("#/lib/byok.server", () => ({
  findByokCatalogCredentials: vi.fn(async () => []),
}));

const { getModelProviderOperationalSignals } = vi.hoisted(() => ({
  getModelProviderOperationalSignals: vi.fn(
    async (modelId: string) => ({
      openai: {
        latencyLast30m: {
          p50: modelId === "openai/gpt-4.1-mini" ? 1 : 2,
          p75: modelId === "openai/gpt-4.1-mini" ? 1.1 : 2.1,
          p90: modelId === "openai/gpt-4.1-mini" ? 1.2 : 2.2,
          p99: modelId === "openai/gpt-4.1-mini" ? 1.3 : 2.3,
        },
        sampleCount: modelId === "openai/gpt-4.1-mini" ? 10 : 20,
        status: 0 as const,
        throughputLast30m: {
          p50: modelId === "openai/gpt-4.1-mini" ? 100 : 200,
          p75: modelId === "openai/gpt-4.1-mini" ? 110 : 210,
          p90: modelId === "openai/gpt-4.1-mini" ? 120 : 220,
          p99: modelId === "openai/gpt-4.1-mini" ? 130 : 230,
        },
        uptimeLast30m: modelId === "openai/gpt-4.1-mini" ? 99.1 : 99.2,
      },
    }),
  ),
}));

vi.mock("#/lib/usage.server", () => ({
  applyLimitHeaders: vi.fn(),
  getApiKeyRateLimit: vi.fn(),
  getModelProviderOperationalSignals,
  getUsageQuotaForUser: vi.fn(),
}));

import { handleModelEndpointsRequest } from "#/lib/ai/model-endpoints.server";

describe("model endpoint telemetry isolation", () => {
  it("keeps telemetry separate for two models served by the same provider", async () => {
    const miniResponse = await handleModelEndpointsRequest({
      author: "openai",
      modelSlug: "gpt-4.1-mini",
      request: new Request(
        "https://gateway.example/api/v1/models/openai/gpt-4.1-mini/endpoints",
      ),
    });
    const fullResponse = await handleModelEndpointsRequest({
      author: "openai",
      modelSlug: "gpt-4.1",
      request: new Request(
        "https://gateway.example/api/v1/models/openai/gpt-4.1/endpoints",
      ),
    });

    expect(getModelProviderOperationalSignals.mock.calls).toEqual([
      ["openai/gpt-4.1-mini"],
      ["openai/gpt-4.1"],
    ]);

    const miniBody = await miniResponse.json();
    const fullBody = await fullResponse.json();
    const miniEndpoint = miniBody.data.endpoints.find(
      (endpoint: { provider_id: string }) => endpoint.provider_id === "openai",
    );
    const fullEndpoint = fullBody.data.endpoints.find(
      (endpoint: { provider_id: string }) => endpoint.provider_id === "openai",
    );

    expect(miniEndpoint).toMatchObject({
      latency_last_30m: { p50: 1 },
      model_id: "openai/gpt-4.1-mini",
      sample_count: 10,
      throughput_last_30m: { p50: 100 },
      uptime_last_30m: 99.1,
    });
    expect(fullEndpoint).toMatchObject({
      latency_last_30m: { p50: 2 },
      model_id: "openai/gpt-4.1",
      sample_count: 20,
      throughput_last_30m: { p50: 200 },
      uptime_last_30m: 99.2,
    });
  });
});
