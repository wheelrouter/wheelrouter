import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const REQUEST_KEY_MARKER = "completions-request-key-marker";
const REQUEST_SECRET_MARKER = "completions-request-secret-marker";
const RESPONSE_SECRET_MARKER = "completions-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: REQUEST_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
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

function chunkedStream(
  text: string,
  cutPoints: number[],
  cancel?: (reason?: unknown) => void,
  close = true,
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
      if (close) controller.close();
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

function expectNoMarkers(error: unknown): void {
  const rendered = renderedError(error);
  expect(rendered).not.toContain(REQUEST_KEY_MARKER);
  expect(rendered).not.toContain(REQUEST_SECRET_MARKER);
  expect(rendered).not.toContain(RESPONSE_SECRET_MARKER);
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("Global fetch must not be used by Completions SDK tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WheelRouter text completions JSON protocol", () => {
  it("posts the request as JSON and returns the validated response without mutating the request", async () => {
    const body = {
      model: "openai/gpt-test",
      prompt: ["Complete this", REQUEST_SECRET_MARKER],
      max_tokens: 32,
      temperature: 0.25,
    };
    const originalBody = structuredClone(body);
    const completion = {
      id: "cmpl_test_json",
      object: "text_completion",
      created: 1_800_000_200,
      model: "openai/gpt-test",
      choices: [
        {
          index: 0,
          text: "Synthetic completion",
          logprobs: null,
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
    };
    const fetch = responseFetch(Response.json(completion));
    const signal = new AbortController().signal;
    const client = createClient(fetch);

    await expect(client.completions.create(body, { signal })).resolves.toEqual(
      completion,
    );

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/completions");
    expect(request.init.method).toBe("POST");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBe(JSON.stringify(originalBody));
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${REQUEST_KEY_MARKER}`);
    expect(headers.get("content-type")).toBe("application/json");
    expect(body).toEqual(originalBody);
  });
});

describe("WheelRouter text completions SSE protocol", () => {
  it("parses events across byte boundaries and stops at [DONE]", async () => {
    const first = {
      id: "cmpl_test_stream",
      object: "text_completion",
      created: 1_800_000_201,
      model: "openai/gpt-test",
      choices: [{ index: 0, text: "你", logprobs: null, finish_reason: null }],
    };
    const second = {
      ...first,
      choices: [
        { index: 0, text: "好", logprobs: null, finish_reason: "stop" },
      ],
    };
    const sse = [
      ": keep-alive\r\n\r\n",
      `data: ${JSON.stringify(first)}\r\n\r\n`,
      `data: ${JSON.stringify(second)}\n\n`,
      "data: [DONE]\r\n\r\n",
      `data: {"ignored":"${RESPONSE_SECRET_MARKER}"}\r\n\r\n`,
    ].join("");
    const multibyteOffset = new TextEncoder().encode(
      sse.slice(0, sse.indexOf("你")),
    ).length;
    const cancel = vi.fn();
    const fetch = responseFetch(
      new Response(
        chunkedStream(
          sse,
          [1, 7, 31, 79, 143, multibyteOffset + 1],
          cancel,
          false,
        ),
        { headers: { "content-type": "text/event-stream" } },
      ),
    );
    const client = createClient(fetch);

    const events = await client.completions.create({
      model: "openai/gpt-test",
      prompt: "Complete this",
      stream: true,
    });
    const received = [];
    for await (const event of events) received.push(event);

    expect(received).toEqual([first, second]);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("passes through the caller signal and cancels the body when iteration ends early", async () => {
    const event = {
      id: "cmpl_test_cancel",
      object: "text_completion",
      created: 1_800_000_202,
      model: "openai/gpt-test",
      choices: [
        { index: 0, text: "partial", logprobs: null, finish_reason: null },
      ],
    };
    const cancel = vi.fn();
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
    const signal = new AbortController().signal;
    const client = createClient(fetch);
    const events = await client.completions.create(
      { model: "openai/gpt-test", prompt: "Continue", stream: true },
      { signal },
    );
    const iterator = events[Symbol.asyncIterator]();

    await expect(iterator.next()).resolves.toEqual({
      done: false,
      value: event,
    });
    await iterator.return?.();

    expect(requestFrom(fetch).init.signal).toBe(signal);
    expect(cancel).toHaveBeenCalledOnce();
  });
});

describe("WheelRouter text completions safe failures", () => {
  it("returns a fixed typed error for malformed JSON without leaking secrets", async () => {
    const fetch = responseFetch(
      new Response(`{"text":"${RESPONSE_SECRET_MARKER}"`, {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = createClient(fetch);

    const error = await caughtError(() =>
      client.completions.create({
        model: "openai/gpt-test",
        prompt: REQUEST_SECRET_MARKER,
      }),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_body",
      message: "Response body is not valid JSON",
    });
    expectNoMarkers(error);
  });

  it("returns a fixed error for malformed SSE JSON without leaking secrets", async () => {
    const malformed = `data: {"private":"${RESPONSE_SECRET_MARKER}"\n\n`;
    const cancel = vi.fn();
    const fetch = responseFetch(
      new Response(chunkedStream(malformed, [2, 11, 29], cancel, false), {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const client = createClient(fetch);
    const events = await client.completions.create({
      model: "openai/gpt-test",
      prompt: REQUEST_SECRET_MARKER,
      stream: true,
    });

    const error = await caughtError(() =>
      events[Symbol.asyncIterator]().next(),
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ message: "Invalid SSE event data" });
    expectNoMarkers(error);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("returns a fixed error for a malformed SSE event shape without leaking secrets", async () => {
    const malformedEvent = {
      id: "cmpl_bad_shape",
      object: "text_completion",
      created: 1_800_000_203,
      model: "openai/gpt-test",
      choices: [{ index: 0, text: RESPONSE_SECRET_MARKER }],
    };
    const cancel = vi.fn();
    const fetch = responseFetch(
      new Response(
        chunkedStream(
          `data: ${JSON.stringify(malformedEvent)}\n\n`,
          [3, 17],
          cancel,
          false,
        ),
        { headers: { "content-type": "text/event-stream" } },
      ),
    );
    const client = createClient(fetch);
    const events = await client.completions.create({
      model: "openai/gpt-test",
      prompt: REQUEST_SECRET_MARKER,
      stream: true,
    });

    const error = await caughtError(() =>
      events[Symbol.asyncIterator]().next(),
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      message: "SSE event does not match the expected schema",
    });
    expectNoMarkers(error);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("returns a safe typed error when a successful stream has no body", async () => {
    const fetch = responseFetch(new Response(null, { status: 200 }));
    const client = createClient(fetch);

    const error = await caughtError(() =>
      client.completions.create({
        model: "openai/gpt-test",
        prompt: REQUEST_SECRET_MARKER,
        stream: true,
      }),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "missing_response_body",
      message: "Streaming response has no body",
    });
    expectNoMarkers(error);
  });
});
