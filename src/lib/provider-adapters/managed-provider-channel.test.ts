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
  vi.stubEnv("SUB2API_ENABLED", "false");
  mocks.fetch.mockResolvedValue(
    Response.json({
      choices: [],
      id: "managed-channel-response",
      model: "runtime-model",
      object: "chat.completion",
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("managed provider-channel dispatch", () => {
  it.each([
    "deepseek",
    "gemini",
    "groq",
    "mistral",
    "moonshotai",
    "together",
    "xai",
  ] as const)("uses the injected key and base URL for %s", async (provider) => {
    vi.stubEnv("DEEPSEEK_API_KEY", "environment-key-must-not-be-used");
    vi.stubEnv("DEEPSEEK_BASE_URL", "https://environment.example/v1");

    const response = await executeChatCompletionRoute({
      body: requestBody(),
      byokCredential: { apiKey: "byok-key-must-not-be-used" },
      gatewayModelId: `${provider}/runtime-model`,
      managedProviderChannel: {
        apiKey: "fixture-managed-key",
        baseUrl: "https://managed-provider.example/v1/",
      },
      route: compatibleRoute(provider),
    });

    expect(response.status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.fetch).toHaveBeenCalledWith(
      "https://managed-provider.example/v1/chat/completions",
      expect.objectContaining({
        headers: {
          authorization: "Bearer fixture-managed-key",
          "content-type": "application/json",
        },
        method: "POST",
      }),
    );
    const serializedRequest = JSON.stringify(mocks.fetch.mock.calls[0]?.[1]);
    expect(serializedRequest).not.toContain("environment-key-must-not-be-used");
    expect(serializedRequest).not.toContain("byok-key-must-not-be-used");
    expect(String(mocks.fetch.mock.calls[0]?.[1]?.body)).not.toContain(
      "fixture-managed-key",
    );
  });

  it("keeps a managed OpenAI-compatible channel on its configured base URL when Sub2API is enabled", async () => {
    vi.stubEnv("SUB2API_ENABLED", "true");
    vi.stubEnv("SUB2API_BASE_URL", "https://sub2api.example/v1");

    await executeChatCompletionRoute({
      body: requestBody(),
      gatewayModelId: "deepseek/runtime-model",
      managedProviderChannel: {
        apiKey: "fixture-managed-key",
        baseUrl: "https://managed-provider.example/v1",
      },
      route: compatibleRoute("deepseek"),
    });

    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.fetch).toHaveBeenCalledWith(
      "https://managed-provider.example/v1/chat/completions",
      expect.any(Object),
    );
    expect(String(mocks.fetch.mock.calls[0]?.[0])).not.toContain(
      "sub2api.example",
    );
  });

  it("supports an injected base URL for the native OpenAI route", async () => {
    vi.stubEnv("OPENAI_API_KEY", "environment-key-must-not-be-used");
    vi.stubEnv("OPENAI_BASE_URL", "https://environment.example/v1");

    await executeChatCompletionRoute({
      body: requestBody(),
      gatewayModelId: "openai/runtime-model",
      managedProviderChannel: {
        apiKey: "fixture-openai-channel-key",
        baseUrl: "https://managed-openai.example/v1",
      },
      route: compatibleRoute("openai"),
    });

    expect(mocks.fetch).toHaveBeenCalledWith(
      "https://managed-openai.example/v1/chat/completions",
      expect.objectContaining({
        headers: {
          authorization: "Bearer fixture-openai-channel-key",
          "content-type": "application/json",
        },
      }),
    );
  });

  it("uses the managed key and base URL for Anthropic without passing through Sub2API", async () => {
    vi.stubEnv("SUB2API_ENABLED", "true");
    vi.stubEnv("SUB2API_BASE_URL", "https://sub2api.example/v1");
    vi.stubEnv("ANTHROPIC_API_KEY", "environment-key-must-not-be-used");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://environment.example");
    mocks.fetch.mockResolvedValueOnce(Response.json({
      content: [{ text: "managed", type: "text" }],
      id: "msg_managed",
      stop_reason: "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
    }));

    const response = await executeChatCompletionRoute({
      body: requestBody(),
      byokCredential: { apiKey: "byok-key-must-not-be-used" },
      gatewayModelId: "anthropic/claude-test",
      managedProviderChannel: {
        apiKey: "fixture-anthropic-channel-key",
        baseUrl: "https://managed-anthropic.example/v1/",
      },
      route: compatibleRoute("anthropic"),
    });

    expect(response.status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.fetch).toHaveBeenCalledWith(
      "https://managed-anthropic.example/v1/messages",
      expect.objectContaining({
        headers: {
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
          "x-api-key": "fixture-anthropic-channel-key",
        },
        method: "POST",
      }),
    );
    const serializedRequest = JSON.stringify(mocks.fetch.mock.calls[0]?.[1]);
    expect(serializedRequest).not.toContain("environment-key-must-not-be-used");
    expect(serializedRequest).not.toContain("byok-key-must-not-be-used");
    expect(String(mocks.fetch.mock.calls[0]?.[0])).not.toContain("sub2api.example");
  });

  it("does not log managed Anthropic transport details", async () => {
    const secret = "fixture-anthropic-secret-that-must-not-be-logged";
    const privateUrl = "https://private-anthropic.example/v1";
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.fetch.mockRejectedValueOnce(
      new Error(`request failed for ${secret} at ${privateUrl}`),
    );

    const response = await executeChatCompletionRoute({
      body: requestBody(),
      gatewayModelId: "anthropic/claude-test",
      managedProviderChannel: { apiKey: secret, baseUrl: privateUrl },
      route: compatibleRoute("anthropic"),
    });

    expect(response.status).toBe(502);
    const publicView = `${await response.text()} ${JSON.stringify(consoleError.mock.calls)}`;
    expect(publicView).not.toContain(secret);
    expect(publicView).not.toContain(privateUrl);
  });

  it("keeps the existing environment-backed behavior when no channel is injected", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "fixture-environment-key");
    vi.stubEnv("DEEPSEEK_BASE_URL", "https://environment.example/v1");

    await executeChatCompletionRoute({
      body: requestBody(),
      gatewayModelId: "deepseek/runtime-model",
      route: compatibleRoute("deepseek"),
    });

    expect(mocks.fetch).toHaveBeenCalledWith(
      "https://environment.example/v1/chat/completions",
      expect.objectContaining({
        headers: {
          authorization: "Bearer fixture-environment-key",
          "content-type": "application/json",
        },
      }),
    );
  });
});

function compatibleRoute(
  provider:
    | "anthropic"
    | "deepseek"
    | "gemini"
    | "groq"
    | "mistral"
    | "moonshotai"
    | "openai"
    | "together"
    | "xai",
): ModelRoute {
  return { provider, upstreamModel: "runtime-model" };
}

function requestBody() {
  return {
    messages: [{ content: "hello", role: "user" }],
    model: "provider/runtime-model",
  };
}
