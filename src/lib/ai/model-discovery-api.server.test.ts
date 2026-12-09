import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("#/lib/api-keys.server", () => ({
  findUserIdByApiKey: vi.fn(),
}));

vi.mock("#/lib/byok.server", () => ({
  findByokCatalogCredentials: vi.fn(async () => []),
}));

vi.mock("#/lib/usage.server", () => ({
  applyLimitHeaders: vi.fn((response: Response) => {
    response.headers.set("x-ratelimit-limit", "1000");
  }),
  getApiKeyRateLimit: vi.fn(async () => ({
    limit: 1000,
    remaining: 999,
    resetSeconds: 60,
  })),
  getModelProviderOperationalSignals: vi.fn(async () => ({})),
  getProviderOperationalSignals: vi.fn(async () => ({})),
  getUsageQuotaForUser: vi.fn(async () => ({
    limitMicroUsd: null,
    remainingMicroUsd: null,
    usedMicroUsd: 0,
  })),
}));

import { handleModelCountRequest } from "#/lib/ai/model-count.server";
import { handleModelEndpointsRequest } from "#/lib/ai/model-endpoints.server";
import {
  handleModelListRequest,
  handleOpenRouterModelListRequest,
  handleUserModelListRequest,
} from "#/lib/ai/model-list.server";

const { findUserIdByApiKey } = vi.mocked(await import("#/lib/api-keys.server"));
const { getModelProviderOperationalSignals } = vi.mocked(
  await import("#/lib/usage.server"),
);

describe("public model discovery APIs", () => {
  beforeEach(() => {
    findUserIdByApiKey.mockReset();
    getModelProviderOperationalSignals.mockClear();
  });

  it("lists models without requiring a bearer key", async () => {
    const response = await handleOpenRouterModelListRequest(
      new Request(
        "https://gateway.example/api/v1/models?supported_parameters=tools",
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.has("x-ratelimit-limit")).toBe(false);
    expect(body.object).toBeUndefined();
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data[0].pricing).toMatchObject({
      audio: "0",
      audio_output: "0",
      discount: 0,
      image_output: "0",
      image_token: "0",
      input_audio_cache: "0",
      input_cache_read: "0",
      input_cache_write: "0",
      internal_reasoning: "0",
      web_search: "0",
    });
  });

  it("accepts OpenRouter root model query parameters without rejecting SDK clients", async () => {
    const response = await handleOpenRouterModelListRequest(
      new Request(
        "https://gateway.example/models?category=programming&input_modalities=audio&context=128000&max_price=10&min_price=0&providers=openai,unknown-host&q=gpt&sort=most-popular&arch=transformer&model_authors=openai&distillable=true&zdr=true&region=eu",
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.object).toBeUndefined();
    expect(body.data.length).toBeGreaterThan(0);
    expect(
      body.data.every(
        (model: { id: string; context_length: number }) =>
          model.id.includes("gpt") && model.context_length >= 128000,
      ),
    ).toBe(true);
  });

  it("keeps /v1/models OpenAI-compatible for SDK clients", async () => {
    const response = await handleModelListRequest(
      new Request(
        "https://gateway.example/v1/models?supported_parameters=tools",
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.object).toBe("list");
    expect(body.data.length).toBeGreaterThan(0);
  });

  it("renders the model catalog as RSS with optional chat links", async () => {
    const response = await handleModelListRequest(
      new Request(
        "https://gateway.example/api/v1/models?use_rss=true&use_rss_chat_links=true&q=gpt",
      ),
    );
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain(
      "application/rss+xml",
    );
    expect(text).toContain('<rss version="2.0">');
    expect(text).toContain("<title>WheelRouter Models</title>");
    expect(text).toContain("/chat?model=openai%2Fgpt");
  });

  it("counts filtered models without requiring a bearer key", async () => {
    const response = await handleModelCountRequest(
      new Request(
        "https://gateway.example/api/v1/models/count?input_modalities=image&max_input_price=2&max_output_price=8&min_context=128000",
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.count).toBeGreaterThanOrEqual(0);
    expect(body.data.total).toBeGreaterThanOrEqual(body.data.count);
    expect(body.data.filtered).toBe(true);
  });

  it("lists provider endpoints without requiring a bearer key", async () => {
    const response = await handleModelEndpointsRequest({
      author: "openai",
      modelSlug: "gpt-4.1-mini",
      request: new Request(
        "https://gateway.example/api/v1/models/openai/gpt-4.1-mini/endpoints?status=available&shared_credits=true",
      ),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.id).toBe("openai/gpt-4.1-mini");
    expect(body.data.summary.available_endpoints).toBe(
      body.data.endpoints.length,
    );
    expect(body.data.endpoints.length).toBeGreaterThan(0);
    expect(getModelProviderOperationalSignals).toHaveBeenCalledWith(
      "openai/gpt-4.1-mini",
    );
  });

  it("filters /models/user by the authenticated API key allow-list", async () => {
    findUserIdByApiKey.mockResolvedValue({
      allowedModels: ["openai/gpt-4.1-mini"],
      apiKeyId: "key_123",
      apiKeyHash: "hash_123",
      apiKeyName: "Scoped key",
      creatorUserId: "user_123",
      budgetResetInterval: "monthly",
      canManageKeys: false,
      expiresAt: null,
      includeByokUsageInLimits: true,
      lastUsedAt: null,
      monthlyBudgetMicroUsd: null,
      requestsPerMinute: 1000,
      userId: "user_123",
      workspaceId: null,
    });

    const response = await handleUserModelListRequest(
      new Request("https://gateway.example/models/user", {
        headers: { authorization: "Bearer sk-agw_scoped" },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("x-ratelimit-limit")).toBe("1000");
    expect(body.object).toBeUndefined();
    expect(body.data.map((model: { id: string }) => model.id)).toEqual([
      "openai/gpt-4.1-mini",
    ]);
  });
});
