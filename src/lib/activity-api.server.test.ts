import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("#/lib/api-keys.server", () => ({
  findUserIdByApiKey: vi.fn(),
}));

vi.mock("#/lib/usage.server", () => ({
  listActivitySummaryForApiKey: vi.fn(async () => ({
    data: [
      {
        byok_usage_inference: 0,
        completion_tokens: 12,
        date: "2026-05-27",
        endpoint_id: "/v1/chat/completions:openai/gpt-4.1-mini",
        model: "openai/gpt-4.1-mini",
        model_permaslug: "openai/gpt-4.1-mini",
        prompt_tokens: 8,
        provider_name: "OpenAI",
        reasoning_tokens: 0,
        requests: 2,
        usage: 0.000004,
      },
    ],
  })),
}));

const { findUserIdByApiKey } = vi.mocked(await import("#/lib/api-keys.server"));
const { listActivitySummaryForApiKey } = vi.mocked(
  await import("#/lib/usage.server"),
);
const { handleActivitySummaryRequest } =
  await import("#/lib/activity-api.server");

describe("activity API compatibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findUserIdByApiKey.mockResolvedValue({
      allowedModels: [],
      apiKeyId: "key_activity",
      apiKeyHash: "hash_activity",
      apiKeyName: "Activity key",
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
  });

  it("returns the official data-only activity response envelope", async () => {
    const response = await handleActivitySummaryRequest(
      new Request("https://gateway.example/activity?date=2026-05-27", {
        headers: { authorization: "Bearer sk-agw_activity" },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.object).toBeUndefined();
    expect(body.has_more).toBeUndefined();
    expect(body.data[0]).toMatchObject({
      date: "2026-05-27",
      model: "openai/gpt-4.1-mini",
      model_permaslug: "openai/gpt-4.1-mini",
      provider_name: "OpenAI",
    });
    expect(listActivitySummaryForApiKey).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKeyId: "key_activity",
        date: "2026-05-27",
        userId: "user_123",
      }),
    );
  });
});
