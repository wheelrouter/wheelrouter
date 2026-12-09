import { describe, expect, it, vi } from "vitest";

import {
  GatewayCliCacheAnalyticsQueryError,
  GatewayCliCacheAnalyticsRequestError,
  buildGatewayCliCacheAnalyticsPath,
  formatGatewayCliCacheAnalytics,
  formatGatewayCliCacheAnalyticsJson,
  formatGatewayCliCacheAnalyticsText,
  parseGatewayCliCacheAnalyticsQuery,
  parseGatewayCliCacheAnalyticsResponse,
  queryGatewayCliCacheAnalytics,
} from "./gateway-cli-cache-analytics";

function response(overrides: Record<string, unknown> = {}) {
  return {
    active_entries: 7,
    cache_hit_rate_30d: 0.2,
    cache_hits_30d: 2,
    cache_write_tokens_30d: 8_000,
    cached_tokens_30d: 42_000,
    object: "response_cache.analytics",
    requests_30d: 10,
    savings_30d: 0.021,
    savings_micro_usd_30d: 21_000,
    stored_entries: 9,
    total_stored_hits: 12,
    ...overrides,
  };
}

describe("gateway CLI cache analytics query", () => {
  it("accepts the endpoint's real empty query and builds its fixed path", () => {
    const query = parseGatewayCliCacheAnalyticsQuery([]);
    expect(query).toEqual({});
    expect(Object.isFrozen(query)).toBe(true);
    expect(buildGatewayCliCacheAnalyticsPath(query)).toBe(
      "/api/v1/cache/analytics",
    );
    expect(buildGatewayCliCacheAnalyticsPath()).toBe("/api/v1/cache/analytics");
  });

  it("rejects invented, accessor-backed, and proxied query input", () => {
    expect(() =>
      parseGatewayCliCacheAnalyticsQuery(["--user-id", "private"]),
    ).toThrow(GatewayCliCacheAnalyticsQueryError);
    expect(() =>
      buildGatewayCliCacheAnalyticsPath({ userId: "private" } as never),
    ).toThrow(GatewayCliCacheAnalyticsQueryError);

    let calls = 0;
    const tokens = ["--key"];
    Object.defineProperty(tokens, "0", {
      get() {
        calls += 1;
        return "--key";
      },
    });
    expect(() => parseGatewayCliCacheAnalyticsQuery(tokens)).toThrow(
      GatewayCliCacheAnalyticsQueryError,
    );
    expect(() => buildGatewayCliCacheAnalyticsPath(new Proxy({}, {}))).toThrow(
      GatewayCliCacheAnalyticsQueryError,
    );
    expect(calls).toBe(0);
  });
});

describe("gateway CLI cache analytics response", () => {
  it("returns only a deeply frozen aggregate projection", () => {
    const result = parseGatewayCliCacheAnalyticsResponse(
      response({
        api_key_id: "key-private",
        cache_key: "cache-private",
        generation_id: "generation-private",
        key: "sk-private",
        model: "private/model",
        prompt: "private prompt",
        raw_error: "private error",
        response: "private response",
        user: { id: "user-private" },
      }),
    );

    expect(result).toEqual(response());
    expect(Object.isFrozen(result)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /private|api_key|cache_key|generation|model|prompt|raw_error|"response":|user/i,
    );
  });

  it("accepts the all-zero aggregate boundary", () => {
    expect(
      parseGatewayCliCacheAnalyticsResponse(
        response({
          active_entries: 0,
          cache_hit_rate_30d: 0,
          cache_hits_30d: 0,
          cache_write_tokens_30d: 0,
          cached_tokens_30d: 0,
          requests_30d: 0,
          savings_30d: 0,
          savings_micro_usd_30d: 0,
          stored_entries: 0,
          total_stored_hits: 0,
        }),
      ),
    ).toMatchObject({ cache_hits_30d: 0, requests_30d: 0 });
  });

  it.each([
    null,
    [],
    {},
    response({ object: "list" }),
    response({ active_entries: -1 }),
    response({ cache_hits_30d: 1.5 }),
    response({ cached_tokens_30d: Number.MAX_VALUE }),
    response({ cache_write_tokens_30d: Number.NaN }),
    response({ requests_30d: "10" }),
    response({ savings_micro_usd_30d: -1 }),
    response({ savings_30d: Number.POSITIVE_INFINITY }),
    response({ cache_hit_rate_30d: 1.01 }),
  ])("rejects malformed or unbounded aggregate responses", (input) => {
    expect(() => parseGatewayCliCacheAnalyticsResponse(input)).toThrow(
      "Invalid cache analytics response",
    );
  });

  it("rejects inconsistent aggregate relationships", () => {
    for (const input of [
      response({ active_entries: 10 }),
      response({ cache_hits_30d: 11 }),
      response({ cache_hit_rate_30d: 0.21 }),
      response({ savings_30d: 0.02 }),
    ]) {
      expect(() => parseGatewayCliCacheAnalyticsResponse(input)).toThrow(
        "Invalid cache analytics response",
      );
    }
  });

  it("rejects proxies and accessors without invoking hostile code", () => {
    let calls = 0;
    const target = response();
    const proxy = new Proxy(target, {
      ownKeys() {
        calls += 1;
        return Reflect.ownKeys(target);
      },
    });
    expect(() => parseGatewayCliCacheAnalyticsResponse(proxy)).toThrow(
      "Invalid cache analytics response",
    );

    const accessor = response();
    Object.defineProperty(accessor, "raw_error", {
      get() {
        calls += 1;
        return "private";
      },
    });
    expect(() => parseGatewayCliCacheAnalyticsResponse(accessor)).toThrow(
      "Invalid cache analytics response",
    );
    expect(calls).toBe(0);
  });

  it("uses a fixed error that cannot reflect hostile values", () => {
    expect(() =>
      parseGatewayCliCacheAnalyticsResponse(
        response({ object: "private-hostile-value" }),
      ),
    ).toThrowError(new TypeError("Invalid cache analytics response"));
  });
});

describe("gateway CLI cache analytics request", () => {
  it("uses the injected fetch with private authentication and validates output", async () => {
    const apiKey = "sk-private-cache-analytics";
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        expect(url).toBe("https://gateway.example/api/v1/cache/analytics");
        expect(init?.headers).toEqual({ authorization: `Bearer ${apiKey}` });
        expect(init?.redirect).toBe("error");
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        return Response.json(
          response({
            api_key_id: "key-private",
            prompt: "private prompt",
          }),
        );
      },
    ) as unknown as typeof fetch;

    const result = await queryGatewayCliCacheAnalytics({
      environment: {
        AI_GATEWAY_API_KEY: apiKey,
        AI_GATEWAY_BASE_URL: "https://gateway.example/v1",
      },
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(result).toEqual(response());
    expect(JSON.stringify(result)).not.toMatch(/private|api_key|prompt/i);
  });

  it("does not read or reflect an unsuccessful response body", async () => {
    const text = vi.fn(async () => "upstream-private-body");
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 503,
      text,
    })) as unknown as typeof fetch;

    const promise = queryGatewayCliCacheAnalytics({
      environment: {
        AI_GATEWAY_API_KEY: "sk-private-cache-key",
        AI_GATEWAY_BASE_URL: "https://gateway.example/v1",
      },
      fetchImpl,
    });

    await expect(promise).rejects.toMatchObject({
      code: "cache_analytics_response_error",
      message: "Cache analytics endpoint returned an error.",
    });
    expect(text).not.toHaveBeenCalled();
    await expect(promise).rejects.not.toThrow(/private|503/i);
  });

  it.each([
    ["transport", vi.fn(async () => Promise.reject(new Error("private")))],
    ["invalid JSON", vi.fn(async () => new Response("not-json-private"))],
    [
      "invalid payload",
      vi.fn(async () =>
        Response.json({
          object: "response_cache.analytics",
          secret: "private",
        }),
      ),
    ],
  ])(
    "returns a fixed safe error for %s failures",
    async (_label, fetchMock) => {
      const promise = queryGatewayCliCacheAnalytics({
        environment: {
          AI_GATEWAY_API_KEY: "sk-private-cache-key",
          AI_GATEWAY_BASE_URL: "https://gateway.example/v1",
        },
        fetchImpl: fetchMock as unknown as typeof fetch,
      });

      await expect(promise).rejects.toBeInstanceOf(
        GatewayCliCacheAnalyticsRequestError,
      );
      await expect(promise).rejects.not.toThrow(/private|not-json/i);
    },
  );

  it("rejects oversized response bodies before parsing", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(response(), {
        headers: { "content-length": "65537" },
      }),
    ) as unknown as typeof fetch;

    await expect(
      queryGatewayCliCacheAnalytics({
        environment: {
          AI_GATEWAY_API_KEY: "sk-private-cache-key",
          AI_GATEWAY_BASE_URL: "https://gateway.example/v1",
        },
        fetchImpl,
      }),
    ).rejects.toMatchObject({ code: "cache_analytics_response_too_large" });
  });
});

describe("gateway CLI cache analytics formatter", () => {
  it("formats a useful deterministic text summary", () => {
    expect(formatGatewayCliCacheAnalyticsText(response())).toBe(
      [
        "Cache analytics (30 days)",
        "Requests: 10",
        "Cache hits: 2 (20.00%)",
        "Cached tokens: 42,000",
        "Cache-write tokens: 8,000",
        "Stored entries: 9 (7 active)",
        "Lifetime stored hits: 12",
        "Estimated savings: $0.021000 (21,000 micro-USD)",
      ].join("\n"),
    );
    expect(formatGatewayCliCacheAnalytics(response())).toBe(
      formatGatewayCliCacheAnalyticsText(response()),
    );
  });

  it("formats only the validated allowlisted projection as JSON", () => {
    const input = response({
      api_key: "sk-private",
      prompt: "private prompt",
      raw_error: "private error",
    });
    const output = formatGatewayCliCacheAnalyticsJson(input);

    expect(JSON.parse(output)).toEqual(response());
    expect(output).not.toMatch(/private|api_key|prompt|raw_error/i);
    expect(formatGatewayCliCacheAnalytics(input, "json")).toBe(output);
  });

  it("validates input before either format is produced", () => {
    expect(() =>
      formatGatewayCliCacheAnalyticsText({ secret: "private" }),
    ).toThrow("Invalid cache analytics response");
    expect(() =>
      formatGatewayCliCacheAnalyticsJson({ secret: "private" }),
    ).toThrow("Invalid cache analytics response");
  });
});
