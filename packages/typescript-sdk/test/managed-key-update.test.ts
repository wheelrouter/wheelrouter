import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const API_KEY_MARKER = "managed-key-update-api-credential-marker";
const REQUEST_BODY_MARKER = "managed-key-update-request-body-marker";
const RESPONSE_SECRET_MARKER = "managed-key-update-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

const representativeRequest = {
  name: REQUEST_BODY_MARKER,
  allowedModels: ["openai/gpt-4.1-mini"],
  canManageKeys: false,
  disabled: false,
  expires_at: "2026-12-31T23:59:59.000Z",
  expiresAt: null,
  includeByokUsageInLimits: true,
  include_byok_in_limit: false,
  limit: 25,
  limit_reset: "monthly" as const,
  monthlyBudgetUsd: 30,
  requestsPerMinute: 60,
  tokensPerMinute: 10_000,
  workspace_id: "123e4567-e89b-12d3-a456-426614174000",
};

function validResponse() {
  return {
    data: {
      hash: "hash_updated_123",
      name: "Updated key",
      label: "Updated key",
      disabled: false,
      limit: 25,
      limit_remaining: 24.5,
      limit_reset: "monthly" as const,
      status: "active" as const,
      include_byok_in_limit: false,
      usage: 0.5,
      usage_daily: 0.5,
      usage_weekly: 0.5,
      usage_monthly: 0.5,
      byok_usage: 0,
      byok_usage_daily: 0,
      byok_usage_weekly: 0,
      byok_usage_monthly: 0,
      created_at: "2026-09-26T00:00:00.000Z",
      updated_at: "2026-09-26T01:00:00.000Z",
      creator_user_id: "user_123",
      workspace_id: "123e4567-e89b-12d3-a456-426614174000",
      expires_at: "2026-12-31T23:59:59.000Z",
      additive_key_field: { preserved: true },
    },
    additive_top_level_field: "preserved",
  };
}

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Managed key update contract test" },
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
      throw new Error("Global fetch must not be used by managed-key tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("keys.update", () => {
  it("encodes a bounded id and sends an authenticated PATCH with JSON and the caller signal", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;

    await expect(
      createClient(fetch).keys.update("key /?&✓", representativeRequest, {
        signal,
      }),
    ).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe(
      "https://gateway.example/v1/keys/key%20%2F%3F%26%E2%9C%93",
    );
    expect(request.init.method).toBe("PATCH");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBe(JSON.stringify(representativeRequest));
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("x-client-title")).toBe(
      "Managed key update contract test",
    );
  });

  it("accepts an id at the 256-character boundary", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));
    const id = "k".repeat(256);

    await expect(
      createClient(fetch).keys.update(id, representativeRequest),
    ).resolves.toEqual(response);
    expect(requestFrom(fetch).input).toBe(
      `https://gateway.example/v1/keys/${id}`,
    );
  });

  it.each([
    ["blank", ""],
    ["whitespace-only", "   "],
    ["surrounding whitespace", " key_123 "],
    ["control character", "key\nsecret"],
    ["overlong", "k".repeat(257)],
    ["unencodable", "\ud800"],
  ])("rejects a %s id before fetching", async (_case, id) => {
    const fetch = responseFetch(Response.json(validResponse()));

    await expect(
      createClient(fetch).keys.update(id, representativeRequest),
    ).rejects.toThrow(new TypeError("Invalid managed key id"));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("forwards representative internal fields and OpenRouter aliases exactly", async () => {
    const fetch = responseFetch(Response.json(validResponse()));

    await createClient(fetch).keys.update(
      "hash_updated_123",
      representativeRequest,
    );

    expect(JSON.parse(String(requestFrom(fetch).init.body))).toStrictEqual(
      representativeRequest,
    );
  });

  it("accepts additive fields in a valid update response", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));

    await expect(
      createClient(fetch).keys.update(
        "hash_updated_123",
        representativeRequest,
      ),
    ).resolves.toEqual(response);
  });

  it("rejects a malformed response with a fixed safe error", async () => {
    const malformed = {
      ...validResponse(),
      data: { ...validResponse().data, disabled: REQUEST_BODY_MARKER },
      response_secret: RESPONSE_SECRET_MARKER,
    };
    const fetch = responseFetch(Response.json(malformed));
    const error = await caughtError(() =>
      createClient(fetch).keys.update(
        "hash_updated_123",
        representativeRequest,
      ),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_shape",
      message: "Response body does not match the expected schema",
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(REQUEST_BODY_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });

  it("does not read or expose a non-2xx response body", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            JSON.stringify({ detail: REQUEST_BODY_MARKER }),
          ),
        );
      },
      cancel,
    });
    const fetch = responseFetch(
      new Response(body, {
        status: 403,
        headers: { "x-request-id": "req_managed_key_update_denied" },
      }),
    );

    const error = await caughtError(() =>
      createClient(fetch).keys.update(
        "hash_updated_123",
        representativeRequest,
      ),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 403,
      code: "http_403",
      requestId: "req_managed_key_update_denied",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(renderedError(error)).not.toContain(REQUEST_BODY_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });

  it("propagates cancellation through the injected fetch", async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (signal?.aborted) {
            reject(signal.reason);
            return;
          }
          signal?.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        }),
    );

    const request = createClient(fetch).keys.update(
      "hash_updated_123",
      representativeRequest,
      { signal: controller.signal },
    );
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(requestFrom(fetch).init.signal).toBe(controller.signal);
  });
});
