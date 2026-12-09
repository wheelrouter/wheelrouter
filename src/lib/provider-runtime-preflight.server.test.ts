import { afterEach, describe, expect, it, vi } from "vitest";

const proxyMocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("undici", () => ({
  fetch: proxyMocks.fetch,
  ProxyAgent: class {
    destroy() {}
  },
}));

import { createProviderRuntimePreflight } from "./provider-runtime-preflight.server";

const environmentVariables = [
  "ARK_API_KEY",
  "ARK_BASE_URL",
  "DASHSCOPE_API_KEY",
  "DASHSCOPE_BASE_URL",
  "GEMINI_API_KEY",
  "GEMINI_BASE_URL",
  "HUNYUAN_API_KEY",
  "HUNYUAN_BASE_URL",
  "MOONSHOT_API_KEY",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "OPENROUTER_API_KEY",
  "QIANFAN_API_KEY",
  "QIANFAN_BASE_URL",
  "ZAI_API_KEY",
  "ZAI_BASE_URL",
] as const;
const originalEnvironment = new Map(
  environmentVariables.map((name) => [name, process.env[name]]),
);

const chineseProviderCases = [
  {
    apiKeyEnv: "QIANFAN_API_KEY",
    baseUrlEnv: "QIANFAN_BASE_URL",
    defaultBaseUrl: "https://qianfan.baidubce.com/v2",
    provider: "baidu",
  },
  {
    apiKeyEnv: "ARK_API_KEY",
    baseUrlEnv: "ARK_BASE_URL",
    defaultBaseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    provider: "bytedance-seed",
  },
  {
    apiKeyEnv: "DASHSCOPE_API_KEY",
    baseUrlEnv: "DASHSCOPE_BASE_URL",
    defaultBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    provider: "qwen",
  },
  {
    apiKeyEnv: "HUNYUAN_API_KEY",
    baseUrlEnv: "HUNYUAN_BASE_URL",
    defaultBaseUrl: "https://tokenhub-intl.tencentmaas.com/v1",
    provider: "tencent",
  },
  {
    apiKeyEnv: "ZAI_API_KEY",
    baseUrlEnv: "ZAI_BASE_URL",
    defaultBaseUrl: "https://api.z.ai/api/paas/v4",
    provider: "z-ai",
  },
] as const;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  proxyMocks.fetch.mockReset();

  for (const name of environmentVariables) {
    const originalValue = originalEnvironment.get(name);
    if (originalValue === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = originalValue;
    }
  }
});

describe("provider runtime preflight", () => {
  it.each(chineseProviderCases)(
    "preflights $provider with its default base and Bearer credential",
    async ({ apiKeyEnv, baseUrlEnv, defaultBaseUrl, provider }) => {
      const apiKey = `test-${provider}-key`;
      process.env[apiKeyEnv] = apiKey;
      delete process.env[baseUrlEnv];
      const fetchMock = vi.fn(
        async (_input: RequestInfo | URL, _init?: RequestInit) =>
          Response.json({ data: [] }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const result = await createProviderRuntimePreflight({
        modelId: "provider/test-model",
        provider,
      });

      expect(fetchMock).toHaveBeenCalledOnce();
      const [requestUrl, requestInit] = fetchMock.mock.calls[0] ?? [];
      expect(requestUrl).toBe(`${defaultBaseUrl}/models`);
      expect(new Headers(requestInit?.headers).get("authorization")).toBe(
        `Bearer ${apiKey}`,
      );
      expect(result.providers[0]).toMatchObject({
        base_url_origin: new URL(defaultBaseUrl).origin,
        configured: true,
        provider,
        reachable: true,
        status: "ready",
        status_code: 200,
      });
    },
  );

  it.each(chineseProviderCases)(
    "honors the configured $provider base URL",
    async ({ apiKeyEnv, baseUrlEnv, provider }) => {
      process.env[apiKeyEnv] = `test-${provider}-key`;
      process.env[baseUrlEnv] = `https://${provider}.example.test/custom/v1/`;
      const fetchMock = vi.fn(async () => Response.json({ data: [] }));
      vi.stubGlobal("fetch", fetchMock);

      await createProviderRuntimePreflight({
        modelId: "provider/test-model",
        provider,
      });

      expect(fetchMock).toHaveBeenCalledWith(
        `https://${provider}.example.test/custom/v1/models`,
        expect.objectContaining({
          headers: { authorization: `Bearer test-${provider}-key` },
          method: "GET",
        }),
      );
    },
  );

  it.each(chineseProviderCases)(
    "reports $provider as not configured without its API key",
    async ({ apiKeyEnv, baseUrlEnv, provider }) => {
      delete process.env[apiKeyEnv];
      delete process.env[baseUrlEnv];
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      const result = await createProviderRuntimePreflight({
        modelId: "provider/test-model",
        provider,
      });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.providers[0]).toMatchObject({
        blocker_code: "provider_not_configured",
        configured: false,
        provider,
        status: "provider_not_configured",
      });
    },
  );

  it("accepts an OpenAI-compatible model catalog from the configured runtime", async () => {
    process.env.OPENAI_API_KEY = "controlled-openai-key";
    process.env.OPENAI_BASE_URL = "http://127.0.0.1:3011/v1";
    const fetchMock = vi.fn(async () =>
      Response.json({
        data: [
          {
            id: "gpt-4.1-mini",
            object: "model",
            owned_by: "openai",
          },
        ],
        object: "list",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createProviderRuntimePreflight({
      modelId: "openai/gpt-4.1-mini",
      provider: "openai",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:3011/v1/models",
      expect.objectContaining({
        headers: { authorization: "Bearer controlled-openai-key" },
        method: "GET",
      }),
    );
    expect(result.providers[0]).toMatchObject({
      blocker_code: null,
      configured: true,
      provider: "openai",
      reachable: true,
      status: "ready",
      status_code: 200,
    });
  });

  it("does not call a controlled fixture a real provider", async () => {
    process.env.OPENAI_API_KEY = "fixture-only-key";
    process.env.OPENAI_BASE_URL = "http://127.0.0.1:3011/v1";
    vi.stubGlobal("fetch", vi.fn(async () =>
      Response.json({ data: [{ id: "gpt-5.6-sol" }] }, {
        headers: { "x-wheelrouter-test-fixture": "controlled-openai-compatible" },
      }),
    ));

    const result = await createProviderRuntimePreflight({
      modelId: "openai/gpt-5.6-sol",
      provider: "openai",
    });
    expect(result.providers[0]).toMatchObject({
      blocker_code: "controlled_test_fixture",
      status: "controlled_test_fixture",
    });
    expect(result.summary.ready_count).toBe(0);
  });

  it("does not mark an absent selected OpenAI model ready because /models returned 200", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    process.env.OPENAI_BASE_URL = "https://api.openai.com/v1";
    vi.stubGlobal("fetch", vi.fn(async () =>
      Response.json({ data: [{ id: "gpt-4.1-mini", object: "model" }] }),
    ));

    const result = await createProviderRuntimePreflight({
      modelId: "openai/gpt-5.6-sol",
      provider: "openai",
    });
    expect(result.providers[0]).toMatchObject({
      blocker_code: "model_not_listed",
      status: "model_not_listed",
    });
    expect(result.summary.ready_count).toBe(0);
  });

  it("uses the configured HTTP proxy for remote preflight like real OpenAI dispatch", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    process.env.OPENAI_BASE_URL = "https://api.openai.com/v1";
    vi.stubEnv("HTTPS_PROXY", "http://127.0.0.1:3128");
    const directFetch = vi.fn();
    vi.stubGlobal("fetch", directFetch);
    proxyMocks.fetch.mockResolvedValue(Response.json({
      data: [{ id: "gpt-4.1-mini", object: "model" }],
    }));

    const result = await createProviderRuntimePreflight({
      modelId: "openai/gpt-4.1-mini",
      provider: "openai",
    });

    expect(directFetch).not.toHaveBeenCalled();
    expect(proxyMocks.fetch).toHaveBeenCalledWith(
      "https://api.openai.com/v1/models",
      expect.objectContaining({ dispatcher: expect.anything() }),
    );
    expect(result.providers[0]?.status).toBe("ready");
  });

  it("uses the Gemini OpenAI-compatible models endpoint and Bearer auth", async () => {
    process.env.GEMINI_API_KEY = "gemini-platform-key";
    delete process.env.GEMINI_BASE_URL;
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        Response.json({ models: [] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createProviderRuntimePreflight({
      modelId: "gemini/gemini-2.5-flash",
      provider: "gemini",
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [requestUrl, requestInit] = fetchMock.mock.calls[0] ?? [];
    const requestHeaders = new Headers(requestInit?.headers);
    expect(requestUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai/models",
    );
    expect(requestHeaders.get("authorization")).toBe(
      "Bearer gemini-platform-key",
    );
    expect(requestHeaders.get("x-goog-api-key")).toBeNull();
    expect(result.providers[0]).toMatchObject({
      blocker_code: null,
      configured: true,
      provider: "gemini",
      reachable: true,
      status: "ready",
      status_code: 200,
    });
  });

  it("preserves actionable Gemini regional failures as upstream unhealthy", async () => {
    process.env.GEMINI_API_KEY = "gemini-platform-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: 400,
              message: "User location is not supported for API use.",
              status: "FAILED_PRECONDITION",
            },
          },
          { status: 400 },
        ),
      ),
    );

    const result = await createProviderRuntimePreflight({
      modelId: "gemini/gemini-2.5-flash",
      provider: "gemini",
    });

    expect(result.providers[0]).toMatchObject({
      blocker_code: "upstream_unhealthy",
      configured: true,
      provider: "gemini",
      reachable: false,
      status: "upstream_unhealthy",
      status_code: 400,
    });
    expect(result.providers[0]?.message).toContain(
      "User location is not supported for API use.",
    );
    expect(result.providers[0]?.message).not.toBe(
      "gemini provider returned HTTP 400 during preflight.",
    );
  });

  it("recognizes a user BYOK credential without claiming upstream reachability", async () => {
    delete process.env.MOONSHOT_API_KEY;

    const result = await createProviderRuntimePreflight({
      configuredByokProviders: ["moonshotai"],
      modelId: "moonshotai/kimi-k2.7-code",
      provider: "moonshotai",
    });

    expect(result.providers[0]).toMatchObject({
      blocker_code: null,
      configured: true,
      provider: "moonshotai",
      reachable: false,
      status: "checking_skipped",
    });
    expect(result.summary).toMatchObject({
      blocked_count: 0,
      provider_not_configured_count: 0,
      ready_count: 1,
    });
    expect(result.next_best_action.reason).toBe("provider_runtime_ready");
  });

  it("preserves an exact runtime OpenRouter model id for BYOK recovery", async () => {
    process.env.OPENROUTER_API_KEY = "platform-key-must-not-be-used";

    const result = await createProviderRuntimePreflight({
      configuredByokProviders: ["openrouter"],
      modelId: "vendor/runtime-model-305",
      provider: "openrouter",
    });

    expect(result.providers[0]).toMatchObject({
      configured: true,
      model: "vendor/runtime-model-305",
      provider: "openrouter",
      status: "checking_skipped",
    });
    expect(result.model).toBe("vendor/runtime-model-305");
    expect(result.providers[0]?.recovery_actions).toContainEqual({
      href: "/playground?model=vendor%2Fruntime-model-305",
      label: "Run request",
    });
  });
});
