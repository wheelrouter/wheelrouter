import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const API_KEY_MARKER = "managed-key-revoke-api-credential-marker";
const RESPONSE_BODY_MARKER = "managed-key-revoke-response-body-marker";
const RESPONSE_SECRET_MARKER = "managed-key-revoke-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Managed key revoke contract test" },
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

describe("keys.revoke", () => {
  it("encodes a bounded id and sends an authenticated DELETE with the caller signal and no body", async () => {
    const response = { deleted: true, additive_field: "preserved" } as const;
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;

    await expect(
      createClient(fetch).keys.revoke("key /?&✓", { signal }),
    ).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe(
      "https://gateway.example/v1/keys/key%20%2F%3F%26%E2%9C%93",
    );
    expect(request.init.method).toBe("DELETE");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe(
      "Managed key revoke contract test",
    );
    expect(headers.has("content-type")).toBe(false);
  });

  it("accepts an id at the 256-character boundary", async () => {
    const fetch = responseFetch(Response.json({ deleted: true }));
    const id = "k".repeat(256);

    await expect(createClient(fetch).keys.revoke(id)).resolves.toEqual({
      deleted: true,
    });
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
    const fetch = responseFetch(Response.json({ deleted: true }));

    await expect(createClient(fetch).keys.revoke(id)).rejects.toThrow(
      new TypeError("Invalid managed key id"),
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts additive fields with deleted true", async () => {
    const response = {
      deleted: true,
      additive_top_level_field: { preserved: true },
    } as const;
    const fetch = responseFetch(Response.json(response));

    await expect(
      createClient(fetch).keys.revoke("hash_revoke_123"),
    ).resolves.toEqual(response);
  });

  it.each([
    ["deleted false", { deleted: false, secret: RESPONSE_SECRET_MARKER }],
    ["missing deleted", { detail: RESPONSE_BODY_MARKER }],
    ["wrong deleted type", { deleted: RESPONSE_BODY_MARKER }],
    ["null", null],
  ])("rejects %s with a fixed safe error", async (_case, response) => {
    const fetch = responseFetch(Response.json(response));
    const error = await caughtError(() =>
      createClient(fetch).keys.revoke("hash_revoke_123"),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_shape",
      message: "Response body does not match the expected schema",
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(RESPONSE_BODY_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });

  it("does not read or expose a non-2xx response body", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            JSON.stringify({
              detail: RESPONSE_BODY_MARKER,
              secret: RESPONSE_SECRET_MARKER,
            }),
          ),
        );
      },
      cancel,
    });
    const fetch = responseFetch(
      new Response(body, {
        status: 403,
        headers: { "x-request-id": "req_managed_key_revoke_denied" },
      }),
    );

    const error = await caughtError(() =>
      createClient(fetch).keys.revoke("hash_revoke_123"),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 403,
      code: "http_403",
      requestId: "req_managed_key_revoke_denied",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(renderedError(error)).not.toContain(RESPONSE_BODY_MARKER);
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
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

    const request = createClient(fetch).keys.revoke("hash_revoke_123", {
      signal: controller.signal,
    });
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(requestFrom(fetch).init.signal).toBe(controller.signal);
  });
});
