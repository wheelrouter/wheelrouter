import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const REQUEST_KEY_MARKER = "test-request-key-marker";
const RESPONSE_SECRET_MARKER = "test-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(
  fetch: typeof globalThis.fetch,
  options: Record<string, unknown> = {},
) {
  return new WheelRouter({
    apiKey: REQUEST_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    ...options,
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

function chunkedStream(
  text: string,
  cutPoints: number[],
  cancel?: (reason?: unknown) => void,
): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  const boundaries = [
    0,
    ...cutPoints.filter((point) => point > 0 && point < bytes.length),
    bytes.length,
  ];

  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (let index = 0; index < boundaries.length - 1; index += 1) {
        controller.enqueue(
          bytes.slice(boundaries[index], boundaries[index + 1]),
        );
      }
      controller.close();
    },
    cancel,
  });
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
      throw new Error("Global fetch must not be used by SDK tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WheelRouter constructor", () => {
  it.each([
    ["empty", ""],
    ["leading whitespace", ` ${REQUEST_KEY_MARKER}`],
    ["trailing whitespace", `${REQUEST_KEY_MARKER} `],
    ["control characters", `${REQUEST_KEY_MARKER}\n`],
    ["more than 4096 characters", "k".repeat(4_097)],
  ])("rejects an API key with %s without echoing it", (_case, apiKey) => {
    const fetch = responseFetch(Response.json({}));

    expect(() => new WheelRouter({ apiKey, fetch })).toThrow(TypeError);

    try {
      new WheelRouter({ apiKey, fetch });
    } catch (error) {
      if (apiKey.length > 0) expect(renderedError(error)).not.toContain(apiKey);
    }
  });

  it.each([
    "not a URL",
    "ftp://gateway.example/v1",
    "https://user:test-url-password-marker@gateway.example/v1",
    "https://gateway.example/api/v1",
    "https://gateway.example/v1?test-url-query-marker=1",
    "https://gateway.example/v1#test-url-fragment-marker",
  ])("rejects unsafe base URL %s without exposing URL details", (baseURL) => {
    const fetch = responseFetch(Response.json({}));
    const error = caughtError(
      async () =>
        new WheelRouter({ apiKey: REQUEST_KEY_MARKER, baseURL, fetch }),
    );

    return expect(error).resolves.toSatisfy((caught: unknown) => {
      const rendered = renderedError(caught);
      return (
        caught instanceof TypeError &&
        !rendered.includes(REQUEST_KEY_MARKER) &&
        !rendered.includes("test-url-password-marker") &&
        !rendered.includes("test-url-query-marker") &&
        !rendered.includes("test-url-fragment-marker")
      );
    });
  });

  it.each(["authorization", "Authorization", "content-type", "Content-Type"])(
    "rejects the reserved default header %s",
    (name) => {
      const fetch = responseFetch(Response.json({}));
      expect(
        () =>
          new WheelRouter({
            apiKey: REQUEST_KEY_MARKER,
            fetch,
            defaultHeaders: { [name]: RESPONSE_SECRET_MARKER },
          }),
      ).toThrow(TypeError);

      try {
        new WheelRouter({
          apiKey: REQUEST_KEY_MARKER,
          fetch,
          defaultHeaders: { [name]: RESPONSE_SECRET_MARKER },
        });
      } catch (error) {
        expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
        expect(renderedError(error)).not.toContain(REQUEST_KEY_MARKER);
      }
    },
  );

  it("rejects malformed default headers", () => {
    const fetch = responseFetch(Response.json({}));
    expect(
      () =>
        new WheelRouter({
          apiKey: REQUEST_KEY_MARKER,
          fetch,
          defaultHeaders: { "x-client-title": "invalid\r\nheader" },
        }),
    ).toThrow(TypeError);
  });

  it("does not expose the API key through enumerable client state", () => {
    const client = createClient(responseFetch(Response.json({})));

    expect(JSON.stringify(client)).not.toContain(REQUEST_KEY_MARKER);
    expect(Object.values(client)).not.toContain(REQUEST_KEY_MARKER);
  });
});

describe("WheelRouter requests", () => {
  it("lists models with normalized URL, authorization, custom headers, and caller signal", async () => {
    const models = {
      object: "list",
      data: [{ id: "openai/gpt-test", object: "model", owned_by: "openai" }],
    };
    const fetch = responseFetch(Response.json(models));
    const signal = new AbortController().signal;
    const client = createClient(fetch, {
      defaultHeaders: { "x-client-title": "SDK contract test" },
    });

    await expect(client.models.list({ signal })).resolves.toEqual(models);

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/models");
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${REQUEST_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("SDK contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it("uses the local v1 URL by default", async () => {
    const fetch = responseFetch(Response.json({ object: "list", data: [] }));
    const client = new WheelRouter({ apiKey: REQUEST_KEY_MARKER, fetch });

    await client.models.list();

    expect(requestFrom(fetch).input).toBe("http://localhost:3000/v1/models");
  });

  it("posts the chat request as JSON and returns the JSON response", async () => {
    const body = {
      model: "openai/gpt-test",
      messages: [{ role: "user" as const, content: "hello" }],
      temperature: 0.25,
      routing: { provider: "synthetic" },
    };
    const completion = {
      id: "chatcmpl_test",
      object: "chat.completion",
      created: 1_800_000_000,
      model: "openai/gpt-test",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: "hello back" },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 2, completion_tokens: 2, total_tokens: 4 },
    };
    const fetch = responseFetch(Response.json(completion));
    const signal = new AbortController().signal;
    const client = createClient(fetch);

    await expect(
      client.chat.completions.create(body, { signal }),
    ).resolves.toEqual(completion);

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/chat/completions");
    expect(request.init.method).toBe("POST");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBe(JSON.stringify(body));
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${REQUEST_KEY_MARKER}`);
    expect(headers.get("content-type")).toBe("application/json");
  });
});

describe("WheelRouter streaming chat", () => {
  it("parses SSE across byte boundaries, CRLF, comments, and blank events until [DONE]", async () => {
    const first = {
      id: "chatcmpl_stream",
      object: "chat.completion.chunk",
      created: 1_800_000_001,
      model: "openai/gpt-test",
      choices: [
        {
          index: 0,
          delta: { role: "assistant", content: "你" },
          finish_reason: null,
        },
      ],
    };
    const second = {
      ...first,
      choices: [{ index: 0, delta: { content: "好" }, finish_reason: "stop" }],
    };
    const sse = [
      ": keep-alive\r\n",
      "\r\n",
      `event: message\r\ndata: ${JSON.stringify(first)}\r\n\r\n`,
      "\r\n",
      `data: ${JSON.stringify(second)}\r\n\r\n`,
      "data: [DONE]\r\n\r\n",
      `data: {\"ignored\":\"${RESPONSE_SECRET_MARKER}\"}\r\n\r\n`,
    ].join("");
    const fetch = responseFetch(
      new Response(chunkedStream(sse, [1, 2, 7, 19, 47, 83, 149, 211, 307]), {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const client = createClient(fetch);

    const events = await client.chat.completions.create({
      model: "openai/gpt-test",
      messages: [{ role: "user", content: "hello" }],
      stream: true,
    });

    expect(Symbol.asyncIterator in Object(events)).toBe(true);
    const received = [];
    for await (const event of events) received.push(event);
    expect(received).toEqual([first, second]);
  });

  it("cancels the response stream when the consumer stops iteration", async () => {
    const cancel = vi.fn();
    const event = {
      id: "chatcmpl_cancel",
      object: "chat.completion.chunk",
      created: 1_800_000_002,
      model: "openai/gpt-test",
      choices: [
        { index: 0, delta: { content: "partial" }, finish_reason: null },
      ],
    };
    const fetch = responseFetch(
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`),
            );
          },
          cancel,
        }),
        { headers: { "content-type": "text/event-stream" } },
      ),
    );
    const client = createClient(fetch);
    const events = await client.chat.completions.create({
      model: "openai/gpt-test",
      messages: [{ role: "user", content: "hello" }],
      stream: true,
    });
    const iterator = events[Symbol.asyncIterator]();

    await expect(iterator.next()).resolves.toEqual({
      done: false,
      value: event,
    });
    await iterator.return?.();

    expect(cancel).toHaveBeenCalledOnce();
  });

  it("cancels the response stream after the protocol [DONE] marker", async () => {
    const cancel = vi.fn();
    const fetch = responseFetch(
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
          },
          cancel,
        }),
        { headers: { "content-type": "text/event-stream" } },
      ),
    );
    const client = createClient(fetch);
    const events = await client.chat.completions.create({
      model: "openai/gpt-test",
      messages: [{ role: "user", content: "hello" }],
      stream: true,
    });

    const received = [];
    for await (const event of events) received.push(event);

    expect(received).toEqual([]);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("returns a safe typed error when a successful stream has no body", async () => {
    const fetch = responseFetch(new Response(null, { status: 200 }));
    const client = createClient(fetch);

    const error = await caughtError(() =>
      client.chat.completions.create({
        model: "openai/gpt-test",
        messages: [{ role: "user", content: "hello" }],
        stream: true,
      }),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({ status: 200, code: "missing_response_body" });
    expect(renderedError(error)).not.toContain(REQUEST_KEY_MARKER);
  });
});

describe("WheelRouter safe failures", () => {
  it("returns bounded non-2xx details and request ID without reading or exposing the response body", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            JSON.stringify({
              error: { code: "c".repeat(20_000), message: "m".repeat(20_000) },
              debug: RESPONSE_SECRET_MARKER,
            }),
          ),
        );
      },
      cancel,
    });
    const fetch = responseFetch(
      new Response(body, {
        status: 429,
        headers: { "x-request-id": "req_test_123" },
      }),
    );
    const client = createClient(fetch);

    const error = await caughtError(() => client.models.list());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 429,
      code: "http_429",
      requestId: "req_test_123",
      message: "Request failed with status 429",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(REQUEST_KEY_MARKER);
  });

  it("uses fixed fallback details for an unstructured non-2xx body", async () => {
    const fetch = responseFetch(
      new Response(`upstream details: ${RESPONSE_SECRET_MARKER}`, {
        status: 502,
        headers: { "x-request-id": "req_fallback_456" },
      }),
    );
    const client = createClient(fetch);

    const error = await caughtError(() => client.models.list());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 502,
      code: "http_502",
      requestId: "req_fallback_456",
      message: "Request failed with status 502",
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(REQUEST_KEY_MARKER);
  });

  it("omits an oversized request ID from non-2xx errors", async () => {
    const fetch = responseFetch(
      new Response(null, {
        status: 500,
        headers: { "x-request-id": "r".repeat(257) },
      }),
    );
    const client = createClient(fetch);

    const error = await caughtError(() => client.models.list());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 500,
      code: "http_500",
      requestId: undefined,
    });
  });

  it("rejects malformed success JSON without leaking request or response secrets", async () => {
    const fetch = responseFetch(
      new Response(`{\"models\":\"${RESPONSE_SECRET_MARKER}\"`, {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = createClient(fetch);

    const error = await caughtError(() => client.models.list());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({ status: 200, code: "invalid_response_body" });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(REQUEST_KEY_MARKER);
  });

  it("rejects malformed SSE without leaking request or response secrets", async () => {
    const malformed = `data: {\"private\":\"${RESPONSE_SECRET_MARKER}\"\n\n`;
    const fetch = responseFetch(
      new Response(chunkedStream(malformed, [3, 11, 23]), {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const client = createClient(fetch);
    const events = await client.chat.completions.create({
      model: "openai/gpt-test",
      messages: [{ role: "user", content: "hello" }],
      stream: true,
    });

    const error = await caughtError(() =>
      events[Symbol.asyncIterator]().next(),
    );

    expect(error).toBeInstanceOf(Error);
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(REQUEST_KEY_MARKER);
  });
});
