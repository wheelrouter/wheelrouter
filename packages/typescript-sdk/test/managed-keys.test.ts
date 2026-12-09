import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";
import type { ManagedKeyListResponse } from "../src/index.js";

const API_KEY_MARKER = "managed-keys-request-key-marker";
const RESPONSE_SECRET_MARKER = "managed-keys-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Managed keys contract test" },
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

function validResponse(): ManagedKeyListResponse {
  return {
    data: [
      {
        hash: "hash_abc123",
        name: "Development key",
        label: "Development key",
        disabled: false,
        limit: 10,
        limit_remaining: 8.75,
        limit_reset: "monthly",
        status: "active",
        include_byok_in_limit: true,
        usage: 1.25,
        usage_daily: 0.25,
        usage_weekly: 0.75,
        usage_monthly: 1.25,
        byok_usage: 0.5,
        byok_usage_daily: 0.1,
        byok_usage_weekly: 0.3,
        byok_usage_monthly: 0.5,
        created_at: "2026-09-25T00:00:00.000Z",
        updated_at: "2026-09-25T01:00:00.000Z",
        creator_user_id: "user_123",
        workspace_id: "workspace / alpha",
        expires_at: null,
        limit_micro_usd: 10_000_000,
        limit_remaining_micro_usd: 8_750_000,
        limit_exhausted: false,
        io_logging_id: null,
        additive_key_field: { preserved: true },
      },
    ],
    has_more: false,
    limit: 100,
    object: "list",
    offset: 0,
    status_filter: "all",
    total: 1,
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
      throw new Error("Global fetch must not be used by managed-keys tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("keys.list", () => {
  it("serializes allowlisted filters in stable order and sends an authenticated GET", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;
    const query = {
      workspace_id: "workspace / alpha",
      limit: 100,
      offset: 0,
      status: "all" as const,
      include_disabled: true,
    };

    await expect(
      createClient(fetch).keys.list(query, { signal }),
    ).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe(
      "https://gateway.example/v1/keys?include_disabled=true&status=all&offset=0&limit=100&workspace_id=workspace+%2F+alpha",
    );
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("Managed keys contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it("uses the exact path without a query string when filters are omitted", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));

    await expect(createClient(fetch).keys.list()).resolves.toEqual(response);

    expect(requestFrom(fetch).input).toBe("https://gateway.example/v1/keys");
  });

  it.each([
    [{ include_disabled: false }],
    [{ status: "active" }],
    [{ status: "disabled" }],
    [{ status: "expired" }],
    [{ status: "all" }],
    [{ offset: 0 }],
    [{ limit: 1 }],
    [{ limit: 100 }],
    [{ workspace_id: "w" }],
    [{ workspace_id: "w".repeat(256) }],
  ])("accepts valid query boundary %#", async (query) => {
    const fetch = responseFetch(Response.json(validResponse()));

    await expect(createClient(fetch).keys.list(query)).resolves.toEqual(
      validResponse(),
    );
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each([
    ["invalid include_disabled", { include_disabled: "true" }],
    ["invalid status", { status: "enabled" }],
    ["negative offset", { offset: -1 }],
    ["fractional offset", { offset: 0.5 }],
    ["zero limit", { limit: 0 }],
    ["limit above maximum", { limit: 101 }],
    ["fractional limit", { limit: 1.5 }],
    ["blank workspace", { workspace_id: "" }],
    ["whitespace workspace", { workspace_id: " workspace " }],
    ["control-character workspace", { workspace_id: "workspace\nsecret" }],
    ["overlong workspace", { workspace_id: "w".repeat(257) }],
  ])("rejects %s before fetching", async (_label, query) => {
    const fetch = responseFetch(Response.json(validResponse()));

    await expect(
      createClient(fetch).keys.list(
        query as Parameters<WheelRouter["keys"]["list"]>[0],
      ),
    ).rejects.toThrow(new TypeError("Invalid managed keys query"));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts additive fields in the response", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));

    await expect(createClient(fetch).keys.list()).resolves.toEqual(response);
  });

  it.each([
    { ...validResponse(), data: "not-an-array" },
    { ...validResponse(), object: "collection" },
    {
      ...validResponse(),
      data: [{ ...validResponse().data[0], disabled: "false" }],
    },
  ])("rejects malformed responses with a fixed safe error", async (body) => {
    const fetch = responseFetch(
      Response.json({ ...body, response_secret: RESPONSE_SECRET_MARKER }),
    );
    const error = await caughtError(() => createClient(fetch).keys.list());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_shape",
      message: "Response body does not match the expected schema",
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });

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
        headers: { "x-request-id": "req_managed_keys_denied" },
      }),
    );

    const error = await caughtError(() => createClient(fetch).keys.list());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 403,
      code: "http_403",
      requestId: "req_managed_keys_denied",
      message: "Request failed with status 403",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });
});
