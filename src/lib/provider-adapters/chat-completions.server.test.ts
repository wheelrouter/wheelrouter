import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  explainProviderRouteCandidates: vi.fn(),
  fetch: vi.fn(),
  getProviderOperationalSignals: vi.fn(),
  readConfiguredFallbacks: vi.fn(),
  resolveProviderRoutes: vi.fn(),
}));

vi.mock("undici", () => ({
  fetch: mocks.fetch,
  ProxyAgent: class ProxyAgent {},
}));

vi.mock("#/lib/routing-policy/provider-routing", () => ({
  explainProviderRouteCandidates: mocks.explainProviderRouteCandidates,
  readConfiguredFallbacks: mocks.readConfiguredFallbacks,
  resolveProviderRoutes: mocks.resolveProviderRoutes,
}));

vi.mock("#/lib/usage.server", () => ({
  getProviderOperationalSignals: mocks.getProviderOperationalSignals,
}));

import {
  executeChatCompletionRoute,
  listChatCompletionAdapterProviders,
  toProviderChatCompletionBody,
} from "#/lib/provider-adapters/chat-completions.server";
import { createChatCompletionForModel } from "#/lib/ai/providers/index.server";
import type { GatewayModel, ModelRoute } from "#/lib/ai/models";

describe("chat completion provider body normalization", () => {
  it("removes gateway-only OpenRouter controls before forwarding upstream", () => {
    expect(
      toProviderChatCompletionBody(
        {
          cache_control: { enabled: true },
          debug: true,
          image_config: { detail: "high" },
          include_reasoning: true,
          max_tool_calls: 3,
          metadata: { tenant: "acme" },
          messages: [{ content: "hi", role: "user" }],
          min_p: 0.05,
          modalities: ["text"],
          model: "openai/gpt-4.1-mini",
          models: ["openai/gpt-4.1-mini", "openai/gpt-4o-mini"],
          plugins: [{ id: "web" }],
          prompt_cache_key: "customer-thread-42",
          prediction: {
            content: "Mostly known response prefix",
            type: "content",
          },
          provider: { order: ["openai"] },
          reasoning: { effort: "high" },
          repetition_penalty: 1.1,
          response_format: { type: "json_object" },
          route: "fallback",
          service_tier: "auto",
          session_id: "sess_123",
          stop_server_tools_when: "required",
          structured_outputs: true,
          stream: true,
          stream_options: { include_usage: true },
          temperature: 0.2,
          tool_choice: "auto",
          tools: [{ function: { name: "lookup" }, type: "function" }],
          top_a: 0.1,
          top_k: 40,
          trace: "trace_123",
          transforms: ["middle-out"],
          usage: { include: true },
          user: "tenant_123",
          verbosity: "low",
          web_search_options: { search_context_size: "medium" },
        },
        { model: "gpt-4.1-mini" },
      ),
    ).toEqual({
      metadata: { tenant: "acme" },
      messages: [{ content: "hi", role: "user" }],
      model: "gpt-4.1-mini",
      response_format: { type: "json_object" },
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0.2,
      tool_choice: "auto",
      tools: [{ function: { name: "lookup" }, type: "function" }],
      user: "tenant_123",
    });
  });

  it("requests streaming usage chunks from OpenAI-compatible upstreams by default", () => {
    expect(
      toProviderChatCompletionBody(
        {
          messages: [{ content: "hi", role: "user" }],
          model: "openai/gpt-4.1-mini",
          stream: true,
          usage: { include: false },
        },
        { model: "gpt-4.1-mini" },
      ),
    ).toMatchObject({
      model: "gpt-4.1-mini",
      stream: true,
      stream_options: { include_usage: true },
    });
  });
});

const upstreamResponseHolder: { current: Response } = {
  current: Response.json({}),
};

vi.mock("#/lib/ai/providers/openai.server", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("#/lib/ai/providers/openai.server")>();

  return {
    ...actual,
    createOpenAIChatCompletion: () =>
      Promise.resolve(upstreamResponseHolder.current),
  };
});

vi.mock("#/lib/ai/providers/anthropic.server", () => ({
  createAnthropicChatCompletion: () =>
    Promise.resolve(upstreamResponseHolder.current),
}));

function openAiRoute(): ModelRoute {
  return { provider: "openai", upstreamModel: "gpt-4.1-mini" } as ModelRoute;
}

function conformantJsonResponse(content: string) {
  return Response.json({
    choices: [
      {
        finish_reason: "stop",
        index: 0,
        message: { content, role: "assistant" },
      },
    ],
    model: "gpt-4.1-mini",
  });
}

describe("Moonshot chat completion dispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("MOONSHOT_API_KEY", "moonshot-test-key");
    vi.stubEnv("MOONSHOT_MAX_ATTEMPTS", "1");
    mocks.explainProviderRouteCandidates.mockReturnValue([]);
    mocks.getProviderOperationalSignals.mockResolvedValue({});
    mocks.readConfiguredFallbacks.mockReturnValue([]);
    mocks.resolveProviderRoutes.mockReturnValue([
      { provider: "moonshotai", upstreamModel: "kimi-k2-0711-preview" },
    ]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("dispatches kimi through the OpenAI-compatible endpoint", async () => {
    const model = {
      id: "moonshotai/kimi-k2",
      provider: "moonshotai",
      upstreamModel: "kimi-k2-0711-preview",
    } as GatewayModel;
    mocks.fetch.mockResolvedValue(
      Response.json({
        choices: [
          {
            finish_reason: "stop",
            index: 0,
            message: { content: "Moonshot ready", role: "assistant" },
          },
        ],
        id: "chatcmpl_moonshot",
        model: "kimi-k2-0711-preview",
        object: "chat.completion",
      }),
    );

    const response = await createChatCompletionForModel(model, {
      messages: [{ content: "hello", role: "user" }],
      model: model.id,
    });

    expect(listChatCompletionAdapterProviders()).toContain("moonshotai");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledWith(
      "https://api.moonshot.ai/v1/chat/completions",
      expect.objectContaining({
        headers: {
          authorization: "Bearer moonshot-test-key",
          "content-type": "application/json",
        },
        method: "POST",
      }),
    );
    const request = mocks.fetch.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(request.body))).toMatchObject({
      model: "kimi-k2-0711-preview",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("x-gateway-provider")).toBe("moonshotai");
    expect(response.headers.get("x-gateway-route-trace")).toBe(
      "moonshotai:kimi-k2-0711-preview",
    );
    expect(response.headers.get("x-gateway-upstream-model")).toBe(
      "kimi-k2-0711-preview",
    );
    await expect(response.json()).resolves.toMatchObject({
      id: "chatcmpl_moonshot",
      model: "kimi-k2-0711-preview",
      object: "chat.completion",
    });
  });
});

describe("domestic open-weight model API dispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const cases = [
    {
      baseUrl: "https://api.deepseek.com",
      gatewayModelId: "deepseek/deepseek-v4.1-flash-1017",
      keyEnv: "DEEPSEEK_API_KEY",
      provider: "deepseek",
      upstreamModel: "deepseek-flash",
    },
    {
      baseUrl: "https://api.moonshot.ai/v1",
      gatewayModelId: "moonshotai/kimi-k3",
      keyEnv: "MOONSHOT_API_KEY",
      provider: "moonshotai",
      upstreamModel: "kimi-k3",
    },
    {
      baseUrl: "https://tokenhub-intl.tencentmaas.com/v1",
      gatewayModelId: "tencent/hy3",
      keyEnv: "HUNYUAN_API_KEY",
      provider: "tencent",
      upstreamModel: "hy3",
    },
    {
      baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      gatewayModelId: "qwen/qwen3.8-2.4t-a95b",
      keyEnv: "DASHSCOPE_API_KEY",
      provider: "qwen",
      upstreamModel: "qwen3.8-2.4t-a95b",
    },
    {
      baseUrl: "https://api.z.ai/api/paas/v4",
      gatewayModelId: "z-ai/glm-5.3-flash",
      keyEnv: "ZAI_API_KEY",
      provider: "z-ai",
      upstreamModel: "glm-5.3-flash",
    },
  ] as const;

  it.each(cases)(
    "dispatches $gatewayModelId to the official $provider-compatible route",
    async ({ baseUrl, gatewayModelId, keyEnv, provider, upstreamModel }) => {
      vi.stubEnv(keyEnv, `test-${provider}-key`);
      mocks.fetch.mockResolvedValue(
        Response.json({
          choices: [
            {
              finish_reason: "stop",
              index: 0,
              message: { content: "ok", role: "assistant" },
            },
          ],
          id: `chatcmpl_${provider}`,
          model: upstreamModel,
          object: "chat.completion",
        }),
      );

      const response = await executeChatCompletionRoute({
        body: {
          messages: [{ content: "hello", role: "user" }],
          model: gatewayModelId,
        },
        byokCredential: { apiKey: `test-${provider}-key` },
        gatewayModelId,
        route: { provider, upstreamModel },
      });

      expect(response.status).toBe(200);
      expect(mocks.fetch).toHaveBeenCalledOnce();
      const [requestUrl, requestInit] = mocks.fetch.mock.calls[0] ?? [];
      expect(requestUrl).toBe(`${baseUrl}/chat/completions`);
      expect(new Headers(requestInit?.headers).get("authorization")).toBe(
        `Bearer test-${provider}-key`,
      );
      expect(JSON.parse(String(requestInit?.body))).toMatchObject({
        model: upstreamModel,
      });
    },
  );
});

describe("OpenRouter BYOK chat completion dispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("OPENROUTER_API_KEY", "platform-key-must-not-be-used");
    vi.stubEnv("OPENROUTER_BASE_URL", "http://127.0.0.1:41999/api/v1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("forwards the exact runtime model id with only the scoped BYOK key", async () => {
    mocks.fetch.mockResolvedValue(
      Response.json({
        choices: [
          {
            finish_reason: "stop",
            index: 0,
            message: { content: "ok", role: "assistant" },
          },
        ],
        id: "chatcmpl_openrouter",
        model: "vendor/runtime-model-305",
        object: "chat.completion",
      }),
    );

    const response = await executeChatCompletionRoute({
      body: {
        messages: [{ content: "hello", role: "user" }],
        model: "vendor/runtime-model-305",
      },
      byokCredential: { apiKey: "scoped-openrouter-user-key" },
      gatewayModelId: "vendor/runtime-model-305",
      route: {
        provider: "openrouter",
        upstreamModel: "vendor/runtime-model-305",
      },
    });

    expect(response.status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:41999/api/v1/chat/completions",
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
      model: "vendor/runtime-model-305",
    });
  });

  it("fails closed instead of using a platform key without BYOK", async () => {
    const response = await executeChatCompletionRoute({
      body: {
        messages: [{ content: "hello", role: "user" }],
        model: "vendor/runtime-model-305",
      },
      gatewayModelId: "vendor/runtime-model-305",
      route: {
        provider: "openrouter",
        upstreamModel: "vendor/runtime-model-305",
      },
    });

    expect(response.status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "openrouter_byok_required" },
    });
  });
});

describe("executeChatCompletionRoute structured-output enforcement", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("passes through and flags a conformant json_object response", async () => {
    upstreamResponseHolder.current = conformantJsonResponse('{"ok": true}');

    const response = await executeChatCompletionRoute({
      body: {
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
        response_format: { type: "json_object" },
      },
      gatewayModelId: "openai/gpt-4.1-mini",
      route: openAiRoute(),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("x-gateway-structured-output")).toBe(
      "verified",
    );
    await expect(response.json()).resolves.toMatchObject({
      choices: expect.any(Array),
    });
  });

  it("rejects a malformed json_object response with a 502 error", async () => {
    upstreamResponseHolder.current = conformantJsonResponse("not json");

    const response = await executeChatCompletionRoute({
      body: {
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
        response_format: { type: "json_object" },
      },
      gatewayModelId: "openai/gpt-4.1-mini",
      route: openAiRoute(),
    });

    expect(response.status).toBe(502);
    expect(response.headers.get("x-gateway-structured-output")).toBe(
      "rejected",
    );
    const body = (await response.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("structured_output_not_json");
  });

  it("rejects a schema-mismatch json_schema response", async () => {
    upstreamResponseHolder.current = conformantJsonResponse('{"name": "Ada"}');

    const response = await executeChatCompletionRoute({
      body: {
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "person",
            schema: {
              type: "object",
              required: ["name", "age"],
              properties: {
                name: { type: "string" },
                age: { type: "integer" },
              },
            },
          },
        },
      },
      gatewayModelId: "openai/gpt-4.1-mini",
      route: openAiRoute(),
    });

    expect(response.status).toBe(502);
    const body = (await response.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("structured_output_schema_mismatch");
  });

  it("leaves responses untouched when no response_format was requested", async () => {
    upstreamResponseHolder.current = conformantJsonResponse(
      "plain non-json text",
    );

    const response = await executeChatCompletionRoute({
      body: {
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
      },
      gatewayModelId: "openai/gpt-4.1-mini",
      route: openAiRoute(),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("x-gateway-structured-output")).toBeNull();
  });
});
