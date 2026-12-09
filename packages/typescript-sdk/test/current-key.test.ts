import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";
import type { CurrentKeyResponse } from "../src/index.js";

const API_KEY_MARKER = "test-current-key-request-key";
const RESPONSE_SECRET_MARKER = "test-current-key-response-secret";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Current key contract test" },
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

function validResponse(): CurrentKeyResponse {
  return {
    data: {
      label: "Development key",
      creator_user_id: null,
      disabled: false,
      expires_at: null,
      usage: 1.25,
      usage_daily: 0.25,
      usage_weekly: 0.75,
      usage_monthly: 1.25,
      limit: 10,
      limit_remaining: 8.75,
      limit_reset: "monthly",
      is_free_tier: false,
      is_management_key: false,
      is_provisioning_key: false,
      include_byok_in_limit: true,
      byok_usage: 0.5,
      byok_usage_daily: 0.1,
      byok_usage_weekly: 0.3,
      byok_usage_monthly: 0.5,
      rate_limit: {
        interval: "minute",
        requests: 60,
        remaining: 59,
      },
      additive_nested_field: { enabled: true },
    },
    disabled: false,
    expires_at: null,
    limit: 10,
    limit_remaining: 8.75,
    limit_reset: "monthly",
    include_byok_in_limit: true,
    byok_usage: 0.5,
    byok_usage_daily: 0.1,
    byok_usage_weekly: 0.3,
    byok_usage_monthly: 0.5,
    additive_top_level_field: "preserved",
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
      throw new Error("Global fetch must not be used by current-key tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WheelRouter current key", () => {
  it("gets the exact key path with auth, custom headers, and the caller signal", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;

    await expect(createClient(fetch).key.get({ signal })).resolves.toEqual(
      response,
    );

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/key");
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("Current key contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it.each([
    [
      "nested",
      {
        ...validResponse(),
        data: { ...validResponse().data, rate_limit: null },
      },
    ],
    ["top-level", { ...validResponse(), limit_remaining: "8.75" }],
  ])(
    "rejects a malformed %s response with a fixed safe error",
    async (_scope, body) => {
      const fetch = responseFetch(
        Response.json({ ...body, response_secret: RESPONSE_SECRET_MARKER }),
      );
      const error = await caughtError(() => createClient(fetch).key.get());

      expect(error).toBeInstanceOf(WheelRouterError);
      expect(error).toMatchObject({
        status: 200,
        code: "invalid_response_shape",
        message: "Response body does not match the expected schema",
      });
      expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
      expect(renderedError(error)).not.toContain(API_KEY_MARKER);
    },
  );

  it("does not read or expose a non-2xx response body", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            JSON.stringify({ detail: RESPONSE_SECRET_MARKER }),
          ),
        );
      },
      cancel,
    });
    const fetch = responseFetch(
      new Response(body, {
        status: 403,
        headers: {
          "content-type": "application/json",
          "x-request-id": "req_current_key_denied",
        },
      }),
    );

    const error = await caughtError(() => createClient(fetch).key.get());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 403,
      code: "http_403",
      requestId: "req_current_key_denied",
      message: "Request failed with status 403",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });
});
