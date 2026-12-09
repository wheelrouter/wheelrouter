import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("#/lib/api-keys.server", () => ({
  findUserIdByApiKey: vi.fn(),
}));

vi.mock("#/lib/generation-feedback.server", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("#/lib/generation-feedback.server")>();

  return {
    ...original,
    createGenerationFeedbackForUser: vi.fn(),
  };
});

const { findUserIdByApiKey } = vi.mocked(await import("#/lib/api-keys.server"));
const { createGenerationFeedbackForUser } = vi.mocked(
  await import("#/lib/generation-feedback.server"),
);
const { handleGenerationFeedbackRequest } =
  await import("#/lib/ai/generation-feedback-api.server");

describe("generation feedback compatibility API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("requires a management key", async () => {
    mockApiKey({ canManageKeys: false });

    const response = await submitFeedback({
      category: "incorrect_response",
      generation_id: "gen_123",
    });
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.error.code).toBe(401);
    expect(createGenerationFeedbackForUser).not.toHaveBeenCalled();
  });

  it("accepts only the exact feedback category enum", async () => {
    mockApiKey({ canManageKeys: true });

    const response = await submitFeedback({
      category: " incorrect_response ",
      generation_id: "gen_123",
    });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toEqual({
      code: 400,
      message:
        "category must be one of: api_error, billing, formatting, incoherence, incorrect_response, latency, other.",
    });
    expect(createGenerationFeedbackForUser).not.toHaveBeenCalled();
  });

  it("trims generation id and comment and records account-scoped ownership", async () => {
    mockApiKey({ canManageKeys: true });
    createGenerationFeedbackForUser.mockResolvedValue({
      category: "incorrect_response",
      comment: "Expected a source citation.",
      createdAt: new Date("2026-07-16T00:00:00.000Z"),
      generationId: "gen_from_another_account_key",
      id: "feedback_123",
    });

    const response = await submitFeedback({
      category: "incorrect_response",
      comment: "  Expected a source citation.  ",
      generation_id: "  gen_from_another_account_key  ",
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: { success: true },
    });
    expect(createGenerationFeedbackForUser).toHaveBeenCalledWith({
      apiKeyId: "key_management",
      category: "incorrect_response",
      comment: "Expected a source citation.",
      generationId: "gen_from_another_account_key",
      userId: "user_123",
    });
  });

  it.each([
    {
      body: { category: "other", generation_id: "   " },
      message: "generation_id must be a non-empty string.",
    },
    {
      body: {
        category: "other",
        comment: "x".repeat(1001),
        generation_id: "gen_123",
      },
      message: "comment must be at most 1000 characters.",
    },
    {
      body: {
        category: "other",
        comment: 42,
        generation_id: "gen_123",
      },
      message: "comment must be a string.",
    },
  ])("rejects invalid feedback input", async ({ body, message }) => {
    mockApiKey({ canManageKeys: true });

    const response = await submitFeedback(body);
    const responseBody = await response.json();

    expect(response.status).toBe(400);
    expect(responseBody.error).toEqual({ code: 400, message });
    expect(createGenerationFeedbackForUser).not.toHaveBeenCalled();
  });

  it("returns a generation-not-found envelope for another account generation", async () => {
    mockApiKey({ canManageKeys: true });
    createGenerationFeedbackForUser.mockResolvedValue(null);

    const response = await submitFeedback({
      category: "other",
      generation_id: "gen_owned_by_someone_else",
    });
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.error).toEqual({
      code: 404,
      message: "Generation not found.",
    });
  });
});

function mockApiKey(input: { canManageKeys: boolean }) {
  findUserIdByApiKey.mockResolvedValue({
    allowedModels: [],
    apiKeyHash: "hash_management",
    apiKeyId: "key_management",
    apiKeyName: "Management key",
    budgetResetInterval: "monthly",
    canManageKeys: input.canManageKeys,
    creatorUserId: "user_123",
    expiresAt: null,
    includeByokUsageInLimits: true,
    lastUsedAt: null,
    monthlyBudgetMicroUsd: null,
    requestsPerMinute: 1000,
    userId: "user_123",
    workspaceId: null,
  });
}

function submitFeedback(body: unknown) {
  return handleGenerationFeedbackRequest(
    new Request("https://gateway.example/api/v1/generation/feedback", {
      body: JSON.stringify(body),
      headers: {
        authorization: "Bearer sk-agw_management",
        "content-type": "application/json",
      },
      method: "POST",
    }),
  );
}
