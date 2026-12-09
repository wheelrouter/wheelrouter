import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";
import type { ResponseCacheAnalyticsResponse } from "../src/index.js";

const API_KEY_MARKER = "cache-analytics-request-key-marker";
const RESPONSE_SECRET_MARKER = "cache-analytics-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Cache analytics contract test" },
  });
}

function requestFrom(fetch: FetchMock): {
  input: RequestInfo | URL;
  init: RequestInit;
} {
  expect(fetch).toHaveBeenCalledOnce();
  const call = fetch.mock.calls[0];
  expect(call).toBeDefined();
  const [input, init] = call!;
  expect(init).toBeDefined();
  return { input, init: init! };
}

function validResponse(): ResponseCacheAnalyticsResponse {
  return {
    object: "response_cache.analytics",
    cache_hits_30d: 2,
    cache_hit_rate_30d: 0.2,
    cached_tokens_30d: 42_000,
    cache_write_tokens_30d: 8_000,
    savings_micro_usd_30d: 21_000,
    active_entries: 7,
    requests_30d: 10,
    savings_30d: 0.021,
    stored_entries: 9,
    total_stored_hits: 12,
    additive_field: { retained: true },
  };
}

async function caughtError(
  operation: () => Promise<unknown>,
): Promise<unknown> {
  try {
    await operation();
  } catch (error) {
    return error;
  }
  throw new Error("Expected operation to reject");
}

function renderedError(error: unknown): string {
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  let serialized = "";
  try {
    serialized = JSON.stringify(error);
  } catch {
    serialized = "<unserializable>";
  }
  return `${String(error)}\n${stack}\n${serialized}`;
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("Global fetch must not be used by cache analytics tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cache.analytics.get", () => {
  it("uses the exact cache analytics path and sends an authenticated GET", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;

    await expect(
      createClient(fetch).cache.analytics.get({ signal }),
    ).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/cache/analytics");
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("Cache analytics contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it("accepts required fields without optional fields", async () => {
    const response = validResponse();
    delete response.requests_30d;
    delete response.savings_30d;
    delete response.stored_entries;
    delete response.total_stored_hits;
    const fetch = responseFetch(Response.json(response));

    await expect(createClient(fetch).cache.analytics.get()).resolves.toEqual(
      response,
    );
  });

  it.each([
    ["envelope", { data: validResponse() }],
    ["wrong object marker", { ...validResponse(), object: "list" }],
    [
      "missing required field",
      (() => {
        const { cache_hits_30d: _cacheHits, ...response } = validResponse();
        return response;
      })(),
    ],
    [
      "invalid required field",
      { ...validResponse(), cached_tokens_30d: "42000" },
    ],
    [
      "invalid required finite number",
      { ...validResponse(), cache_hit_rate_30d: Number.NaN },
    ],
  ])("rejects a malformed %s with a fixed safe error", async (_case, body) => {
    const fetch = responseFetch(
      Response.json({
        ...body,
        response_secret: RESPONSE_SECRET_MARKER,
      }),
    );
    const error = await caughtError(() =>
      createClient(fetch).cache.analytics.get(),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_shape",
      message: "Response body does not match the expected schema",
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });

  it.each([
    ["requests_30d", "10"],
    ["savings_30d", "0.021"],
    ["stored_entries", null],
    ["total_stored_hits", 1.5],
  ])("rejects an invalid optional %s field safely", async (field, value) => {
    const fetch = responseFetch(
      Response.json({
        ...validResponse(),
        [field]: value,
        response_secret: RESPONSE_SECRET_MARKER,
      }),
    );
    const error = await caughtError(() =>
      createClient(fetch).cache.analytics.get(),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_shape",
      message: "Response body does not match the expected schema",
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });
});
