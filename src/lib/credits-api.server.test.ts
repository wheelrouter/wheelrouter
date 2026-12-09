import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("#/lib/api-keys.server", () => ({
  findUserIdByApiKey: vi.fn(),
}));

vi.mock("#/lib/credits.server", () => ({
  getCreditSummaryForUser: vi.fn(async () => ({
    data: {
      balance: 3.75,
      balance_micro_usd: 3_750_000,
      auto_top_up_amount: 10,
      auto_top_up_amount_micro_usd: 10_000_000,
      auto_top_up_enabled: false,
      currency: "USD",
      is_low_balance: false,
      low_balance_alert: 1,
      low_balance_alert_micro_usd: 1_000_000,
      top_up_required_to_threshold: 0,
      top_up_required_to_threshold_micro_usd: 0,
      total_credits: 5,
      total_credits_micro_usd: 5_000_000,
      total_usage: 1.25,
      total_usage_micro_usd: 1_250_000,
    },
  })),
}));

const { findUserIdByApiKey } = vi.mocked(await import("#/lib/api-keys.server"));
const { getCreditSummaryForUser } = vi.mocked(
  await import("#/lib/credits.server"),
);
const { handleCreditsSummaryRequest } =
  await import("#/lib/credits-api.server");

describe("credits API compatibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the official credits summary fields for management keys", async () => {
    findUserIdByApiKey.mockResolvedValue({
      allowedModels: [],
      apiKeyId: "key_management",
      apiKeyHash: "hash_management",
      apiKeyName: "Management key",
      creatorUserId: "user_123",
      budgetResetInterval: "monthly",
      canManageKeys: true,
      expiresAt: null,
      includeByokUsageInLimits: true,
      lastUsedAt: null,
      monthlyBudgetMicroUsd: null,
      requestsPerMinute: 1000,
      userId: "user_123",
      workspaceId: null,
    });

    const response = await handleCreditsSummaryRequest(
      new Request("https://gateway.example/credits", {
        headers: { authorization: "Bearer sk-agw_management" },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      balance: 3.75,
      currency: "USD",
      is_low_balance: false,
      total_credits: 5,
      total_usage: 1.25,
    });
    expect(getCreditSummaryForUser).toHaveBeenCalledWith("user_123");
  });

  it("rejects non-management keys before reading account credits", async () => {
    findUserIdByApiKey.mockResolvedValue({
      allowedModels: [],
      apiKeyId: "key_child",
      apiKeyHash: "hash_child",
      apiKeyName: "Child key",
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

    const response = await handleCreditsSummaryRequest(
      new Request("https://gateway.example/credits", {
        headers: { authorization: "Bearer sk-agw_child" },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error.code).toBe("management_permission_required");
    expect(getCreditSummaryForUser).not.toHaveBeenCalled();
  });
});
