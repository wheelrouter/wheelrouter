import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("undici", () => ({
  fetch: mocks.fetch,
  ProxyAgent: class ProxyAgent {},
}));

import type { ModelRoute } from "#/lib/ai/models";
import { executeChatCompletionRoute } from "#/lib/provider-adapters/chat-completions.server";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OPENROUTER_API_KEY", "platform-openrouter-key");
  vi.stubEnv("OPENROUTER_MAX_ATTEMPTS", "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("OpenRouter adapter BYOK enforcement", () => {
  it("does not use OPENROUTER_API_KEY as shared fallback without a credential", async () => {
    const response = await executeChatCompletionRoute({
      body: requestBody(),
      gatewayModelId: "vendor/runtime-model",
      route: openRouterRoute(),
    });
    const body = (await response.json()) as { error?: { code?: string } };

    expect(response.status).toBe(400);
    expect(body.error?.code).toBe("openrouter_byok_required");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("uses the scoped credential and preserves the exact OpenRouter model id", async () => {
    mocks.fetch.mockResolvedValue(
      Response.json({
        choices: [
          {
            finish_reason: "stop",
            index: 0,
            message: { content: "ready", role: "assistant" },
          },
        ],
        id: "generation-1",
        model: "vendor/runtime-model",
        object: "chat.completion",
        usage: {
          completion_tokens: 1,
          cost: 0.000003,
          prompt_tokens: 2,
          total_tokens: 3,
        },
      }),
    );

    const response = await executeChatCompletionRoute({
      body: requestBody(),
      byokCredential: { apiKey: "scoped-openrouter-user-key" },
      gatewayModelId: "vendor/runtime-model",
      route: openRouterRoute(),
    });

    expect(response.status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledWith(
      "https://openrouter.ai/api/v1/chat/completions",
      expect.objectContaining({
        headers: {
          authorization: "Bearer scoped-openrouter-user-key",
          "content-type": "application/json",
        },
        method: "POST",
      }),
    );
    const request = mocks.fetch.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(request.body))).toMatchObject({
      model: "vendor/runtime-model",
    });
    expect(String(request.body)).not.toContain("platform-openrouter-key");
  });
});

function openRouterRoute(): ModelRoute {
  return {
    provider: "openrouter",
    upstreamModel: "vendor/runtime-model",
  };
}

function requestBody() {
  return {
    messages: [{ content: "hello", role: "user" }],
    model: "vendor/runtime-model",
  };
}
