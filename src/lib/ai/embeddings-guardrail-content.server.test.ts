import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  countFlags: vi.fn(),
  evaluateContent: vi.fn(),
  execute: vi.fn(),
  getRateLimit: vi.fn(),
  logRejection: vi.fn(),
  logUsage: vi.fn(),
  redactContent: vi.fn(),
  reserveTokens: vi.fn(),
  validateRequest: vi.fn(),
}));

vi.mock("#/lib/openai-compatible", async (original) => ({
  ...(await original<typeof import("#/lib/openai-compatible")>()),
  authenticateInferenceApiRequest: mocks.authenticate,
}));
vi.mock("#/lib/ai/embedding-runtime.server", async (original) => ({
  ...(await original<typeof import("#/lib/ai/embedding-runtime.server")>()),
  executeEmbeddingForModel: mocks.execute,
  findCallableEmbeddingModel: async () => model,
  validateEmbeddingRequest: mocks.validateRequest,
}));
vi.mock("#/lib/guardrails.server", () => ({
  countOpenRouterGuardrailFlagsForRequest: mocks.countFlags,
  evaluateOpenRouterGuardrailContentForRequest: mocks.evaluateContent,
  redactOpenRouterGuardrailContentForRequest: mocks.redactContent,
}));
vi.mock("#/lib/usage.server", () => ({
  applyLimitHeaders: () => {},
  getApiKeyRateLimit: mocks.getRateLimit,
  getApiKeySpendLimit: async () => ({ allowed: true, budgetMicroUsd: null }),
  getUsageQuotaForUser: async () => ({ allowed: true }),
  getWorkspaceSpendLimit: async () => ({
    allowed: true,
    budgetMicroUsd: null,
  }),
  logUsageEvent: mocks.logUsage,
  logUsageRejectionEvent: mocks.logRejection,
}));
vi.mock("#/lib/api-key-token-limit.server", async (original) => ({
  ...(await original<typeof import("#/lib/api-key-token-limit.server")>()),
  finalizeApiKeyTokenReservation: async () => undefined,
  markApiKeyTokenReservationDispatched: async () => undefined,
  reserveApiKeyTokens: mocks.reserveTokens,
}));

import { handleEmbeddingsApiPost } from "#/lib/ai/embeddings-api.server";
import type { executeEmbeddingForModel } from "#/lib/ai/embedding-runtime.server";
import { findGatewayModel } from "#/lib/ai/models";

const model = findGatewayModel("openai/text-embedding-3-small")!;
const credential = {
  apiKey: "fixture-provider-key",
  id: "credential-1",
  isFallback: false,
  label: "fixture",
  sortOrder: 0,
};

function request(body: Record<string, unknown>) {
  return new Request("https://gateway.test/v1/embeddings", {
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authenticate.mockResolvedValue({
    allowedModels: [],
    apiKeyHash: "key-hash",
    apiKeyId: "key-id",
    apiKeyName: "Guarded embeddings key",
    includeByokUsageInLimits: true,
    userId: "user-id",
    workspaceId: "workspace-id",
  });
  mocks.validateRequest.mockImplementation((value: unknown) => {
    const body = value as Record<string, unknown>;
    return { body, input: body.input, model: body.model };
  });
  mocks.evaluateContent.mockResolvedValue(null);
  mocks.countFlags.mockResolvedValue(0);
  mocks.redactContent.mockImplementation(
    async ({ inputTexts }: { inputTexts: ReadonlyArray<string> }) => ({
      changed: false,
      redactionCount: 0,
      texts: [...inputTexts],
    }),
  );
  mocks.getRateLimit.mockResolvedValue({ allowed: true });
  mocks.reserveTokens.mockResolvedValue({ created: true });
  mocks.logRejection.mockResolvedValue({ id: "rejected-generation" });
  mocks.logUsage.mockResolvedValue({ id: "usage-generation" });
  mocks.execute.mockImplementation(
    async (input: Parameters<typeof executeEmbeddingForModel>[0]) => {
      await input.beforeAttempt?.({ attemptIndex: 0, credential });
      return {
        attempts: [{ byok: true, latencyMs: 1, status: 200 }],
        credential,
        response: Response.json({
          data: [{ embedding: [0.1], index: 0 }],
          usage: { prompt_tokens: 1, total_tokens: 1 },
        }),
      };
    },
  );
});

describe("Embeddings content guardrails", () => {
  it("blocks text before controls, reservations, or provider dispatch with fixed rejection evidence", async () => {
    const secret = "matched-sensitive-plaintext";
    mocks.evaluateContent.mockResolvedValue({
      action: "block",
      code: "guardrail_content_blocked",
      guardrailId: "private-rule-id",
      guardrailName: "Private rule details",
      message: `Matched ${secret}`,
    });

    const response = await handleEmbeddingsApiPost(
      request({ input: `embed ${secret}`, model: model.id }),
    );
    const metadata = JSON.stringify({
      body: await response.json(),
      headers: Object.fromEntries(response.headers),
      rejection: mocks.logRejection.mock.calls,
    });

    expect(response.status).toBe(403);
    expect(metadata).toContain("guardrail_content_blocked");
    expect(metadata).not.toContain(secret);
    expect(metadata).not.toContain("private-rule-id");
    expect(metadata).not.toContain("Private rule details");
    expect(mocks.logRejection).toHaveBeenCalledWith(
      expect.objectContaining({
        apiType: "embeddings",
        errorMessage: "guardrail_content_blocked",
        statusCode: 403,
      }),
    );
    expect(mocks.getRateLimit).not.toHaveBeenCalled();
    expect(mocks.reserveTokens).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("redacts a cloned string-array body and records aggregate audit counts", async () => {
    const original = {
      dimensions: 128,
      input: ["first secret", "second secret"],
      model: model.id,
    };
    const before = structuredClone(original);
    mocks.countFlags.mockResolvedValue(2);
    mocks.redactContent.mockResolvedValue({
      changed: true,
      redactionCount: 3,
      texts: ["first [REDACTED]", "second [REDACTED]"],
    });

    const response = await handleEmbeddingsApiPost(request(original));

    expect(response.status).toBe(200);
    expect(original).toEqual(before);
    expect(mocks.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          ...before,
          input: ["first [REDACTED]", "second [REDACTED]"],
        },
      }),
    );
    expect(mocks.execute.mock.calls[0]?.[0].body).not.toBe(original);
    expect(mocks.logUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        guardrailFlagCount: 2,
        guardrailRedactionCount: 3,
      }),
    );
    expect(JSON.stringify(mocks.logUsage.mock.calls)).not.toContain(
      "first secret",
    );
  });

  it.each([
    [
      "cardinality changes",
      { changed: true, redactionCount: 1, texts: ["only one replacement"] },
    ],
    [
      "contains malformed entries",
      { changed: true, redactionCount: 1, texts: ["first", 42] },
    ],
    [
      "exceeds the evaluator output bound",
      {
        changed: true,
        redactionCount: 1,
        texts: ["x".repeat(65_537), "second"],
      },
    ],
    [
      "claims no change for changed text",
      { changed: false, redactionCount: 0, texts: ["changed", "second"] },
    ],
    [
      "claims a change for identical text",
      { changed: true, redactionCount: 1, texts: ["first", "second"] },
    ],
    [
      "reports zero redactions for changed text",
      { changed: true, redactionCount: 0, texts: ["changed", "second"] },
    ],
    [
      "reports redactions for unchanged text",
      { changed: false, redactionCount: 1, texts: ["first", "second"] },
    ],
    [
      "contains an invalid redaction count",
      { changed: true, redactionCount: -1, texts: ["changed", "second"] },
    ],
  ])("fails closed without dispatch when redaction %s", async (_, result) => {
    mocks.redactContent.mockResolvedValue(result);

    const response = await handleEmbeddingsApiPost(
      request({ input: ["first", "second"], model: model.id }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "guardrail_content_blocked",
        message: "Request blocked by content guardrails.",
      },
    });
    expect(mocks.getRateLimit).not.toHaveBeenCalled();
    expect(mocks.reserveTokens).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN])(
    "fails closed before redaction or dispatch for invalid flag count %s",
    async (flagCount) => {
      mocks.countFlags.mockResolvedValue(flagCount);

      const response = await handleEmbeddingsApiPost(
        request({ input: "guarded text", model: model.id }),
      );

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        error: {
          code: "guardrail_content_blocked",
          message: "Request blocked by content guardrails.",
        },
      });
      expect(mocks.redactContent).not.toHaveBeenCalled();
      expect(mocks.getRateLimit).not.toHaveBeenCalled();
      expect(mocks.reserveTokens).not.toHaveBeenCalled();
      expect(mocks.execute).not.toHaveBeenCalled();
    },
  );

  it("fails closed before evaluation when aggregate text exceeds the evaluator bound", async () => {
    const response = await handleEmbeddingsApiPost(
      request({
        input: ["a".repeat(40_000), "b".repeat(25_536)],
        model: model.id,
      }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "guardrail_content_blocked",
        message: "Request blocked by content guardrails.",
      },
    });
    expect(mocks.evaluateContent).not.toHaveBeenCalled();
    expect(mocks.getRateLimit).not.toHaveBeenCalled();
    expect(mocks.reserveTokens).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("does not inspect or rewrite numeric token arrays", async () => {
    const numericInput = [101, 202, 303];
    const original = { input: numericInput, model: model.id };

    const response = await handleEmbeddingsApiPost(request(original));

    expect(response.status).toBe(200);
    expect(mocks.evaluateContent).not.toHaveBeenCalled();
    expect(mocks.countFlags).not.toHaveBeenCalled();
    expect(mocks.redactContent).not.toHaveBeenCalled();
    expect(mocks.execute).toHaveBeenCalledWith(
      expect.objectContaining({ body: original }),
    );
    expect(original.input).toEqual(numericInput);
  });
});
