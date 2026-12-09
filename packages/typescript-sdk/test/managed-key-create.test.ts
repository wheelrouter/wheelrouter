import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  WheelRouter,
  WheelRouterError,
  type ManagedKeyCreateRequest,
} from "../src/index.js";

const API_KEY_MARKER = "managed-key-create-api-credential-marker";
const REQUEST_BODY_MARKER = "managed-key-create-request-body-marker";
const ONE_TIME_KEY_MARKER = "managed-key-create-one-time-key-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

const representativeRequest = {
  name: REQUEST_BODY_MARKER,
  creator_user_id: "user_123",
  expires_at: "2026-12-31T23:59:59.000Z",
  include_byok_in_limit: true,
  limit: 25,
  limit_reset: "monthly",
  workspace_id: "123e4567-e89b-12d3-a456-426614174000",
} satisfies ManagedKeyCreateRequest;

function validResponse() {
  return {
    data: {
      hash: "hash_created_123",
      name: "Created key",
      label: "Created key",
      disabled: false,
      limit: 25,
      limit_remaining: 25,
      limit_reset: "monthly" as const,
      status: "active" as const,
      include_byok_in_limit: true,
      usage: 0,
      usage_daily: 0,
      usage_weekly: 0,
      usage_monthly: 0,
      byok_usage: 0,
      byok_usage_daily: 0,
      byok_usage_weekly: 0,
      byok_usage_monthly: 0,
      created_at: "2026-09-26T00:00:00.000Z",
      updated_at: "2026-09-26T00:00:00.000Z",
      creator_user_id: "user_123",
      workspace_id: "123e4567-e89b-12d3-a456-426614174000",
      expires_at: "2026-12-31T23:59:59.000Z",
      additive_key_field: { preserved: true },
    },
    key: ONE_TIME_KEY_MARKER,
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
    defaultHeaders: { "x-client-title": "Managed key create contract test" },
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

describe("keys.create", () => {
  it("posts the exact JSON request with authentication and caller signal", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response, { status: 201 }));
    const signal = new AbortController().signal;

    await expect(
      createClient(fetch).keys.create(representativeRequest, { signal }),
    ).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/keys");
    expect(request.init.method).toBe("POST");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBe(JSON.stringify(representativeRequest));
    expect(JSON.parse(String(request.init.body))).toEqual(
      representativeRequest,
    );
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("x-client-title")).toBe(
      "Managed key create contract test",
    );
  });

  it("forwards a representative request without dropping allowed fields", async () => {
    const fetch = responseFetch(
      Response.json(validResponse(), { status: 201 }),
    );

    await createClient(fetch).keys.create(representativeRequest);

    expect(JSON.parse(String(requestFrom(fetch).init.body))).toStrictEqual({
      name: REQUEST_BODY_MARKER,
      creator_user_id: "user_123",
      expires_at: "2026-12-31T23:59:59.000Z",
      include_byok_in_limit: true,
      limit: 25,
      limit_reset: "monthly",
      workspace_id: "123e4567-e89b-12d3-a456-426614174000",
    });
  });

  it("accepts additive fields in a valid create response", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response, { status: 201 }));

    await expect(
      createClient(fetch).keys.create(representativeRequest),
    ).resolves.toEqual(response);
  });

  it("rejects a malformed response with a fixed safe error", async () => {
    const malformed = {
      ...validResponse(),
      data: { ...validResponse().data, disabled: REQUEST_BODY_MARKER },
    };
    const fetch = responseFetch(Response.json(malformed, { status: 201 }));
    const error = await caughtError(() =>
      createClient(fetch).keys.create(representativeRequest),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 201,
      code: "invalid_response_shape",
      message: "Response body does not match the expected schema",
    });
    expect(renderedError(error)).not.toContain(ONE_TIME_KEY_MARKER);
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

    const request = createClient(fetch).keys.create(representativeRequest, {
      signal: controller.signal,
    });
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(requestFrom(fetch).init.signal).toBe(controller.signal);
  });
});
