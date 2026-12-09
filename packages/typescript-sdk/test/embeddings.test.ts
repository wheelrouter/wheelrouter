import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";
import type { EmbeddingRequest, EmbeddingResponse } from "../src/index.js";

const API_KEY_MARKER = "test-embeddings-request-key";
const RESPONSE_SECRET_MARKER = "test-embeddings-response-secret";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch) {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    defaultHeaders: { "x-client-title": "Embeddings protocol test" },
    fetch,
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
      throw new Error("Global fetch must not be used by embeddings tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WheelRouter embeddings", () => {
  it.each([
    ["string", "hello"],
    ["string array", ["hello", "world"]],
    ["token array", [101, 202, 303]],
    [
      "token array batch",
      [
        [101, 202],
        [303, 404],
      ],
    ],
  ] as const)(
    "posts a %s input with auth, JSON headers, and the caller signal",
    async (_name, input) => {
      const response = {
        object: "list",
        data: [{ object: "embedding", index: 0, embedding: [0.125, -0.25] }],
        model: "openai/text-embedding-test",
        usage: { prompt_tokens: 2, total_tokens: 2 },
      } satisfies EmbeddingResponse;
      const fetch = responseFetch(Response.json(response));
      const signal = new AbortController().signal;
      const client = createClient(fetch);
      const body = {
        model: "openai/text-embedding-test",
        input,
        encoding_format: "float",
        dimensions: 256,
        user: "sdk-test-user",
      } satisfies EmbeddingRequest;

      await expect(client.embeddings.create(body, { signal })).resolves.toEqual(
        response,
      );

      const request = requestFrom(fetch);
      expect(request.input).toBe("https://gateway.example/v1/embeddings");
      expect(request.init.method).toBe("POST");
      expect(request.init.signal).toBe(signal);
      expect(request.init.body).toBe(JSON.stringify(body));
      const headers = new Headers(request.init.headers);
      expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
      expect(headers.get("content-type")).toBe("application/json");
      expect(headers.get("x-client-title")).toBe("Embeddings protocol test");
    },
  );

  it("passes through a representative base64 embedding response", async () => {
    const response = {
      object: "list",
      data: [{ object: "embedding", index: 0, embedding: "AACAPwAAAMA=" }],
      model: "openai/text-embedding-test",
      usage: { prompt_tokens: 1, total_tokens: 1 },
      provider: "synthetic",
    } satisfies EmbeddingResponse;
    const fetch = responseFetch(Response.json(response));
    const client = createClient(fetch);

    await expect(
      client.embeddings.create({
        model: "openai/text-embedding-test",
        input: "encode this",
        encoding_format: "base64",
      }),
    ).resolves.toEqual(response);
  });

  it("does not mutate the caller's request object", async () => {
    const input = Object.freeze([
      Object.freeze([101, 202]),
      Object.freeze([303, 404]),
    ]);
    const body = Object.freeze({
      model: "openai/text-embedding-test",
      input,
      encoding_format: "float" as const,
      dimensions: 128,
      user: "immutable-user",
    }) satisfies EmbeddingRequest;
    const before = JSON.stringify(body);
    const fetch = responseFetch(
      Response.json({
        object: "list",
        data: [{ object: "embedding", index: 0, embedding: [0.5] }],
        model: "openai/text-embedding-test",
      } satisfies EmbeddingResponse),
    );
    const client = createClient(fetch);

    await client.embeddings.create(body);

    expect(JSON.stringify(body)).toBe(before);
    expect(body.input).toBe(input);
    expect(requestFrom(fetch).init.body).toBe(before);
  });

  it("rejects malformed successful JSON with a fixed safe error", async () => {
    const fetch = responseFetch(
      new Response(`{\"embedding\":\"${RESPONSE_SECRET_MARKER}\"`, {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = createClient(fetch);

    const error = await caughtError(() =>
      client.embeddings.create({
        model: "openai/text-embedding-test",
        input: "hello",
      }),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_body",
      message: "Response body is not valid JSON",
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });

  it("returns a bounded safe error for a non-2xx response without reading its body", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            JSON.stringify({
              error: RESPONSE_SECRET_MARKER,
              detail: "x".repeat(20_000),
            }),
          ),
        );
      },
      cancel,
    });
    const fetch = responseFetch(
      new Response(body, {
        status: 429,
        headers: { "x-request-id": "req_embeddings_123" },
      }),
    );
    const client = createClient(fetch);

    const error = await caughtError(() =>
      client.embeddings.create({
        model: "openai/text-embedding-test",
        input: [101, 202],
      }),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 429,
      code: "http_429",
      requestId: "req_embeddings_123",
      message: "Request failed with status 429",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });
});
