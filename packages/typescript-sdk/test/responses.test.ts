import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const REQUEST_KEY_MARKER = "responses-request-key-marker";
const REQUEST_SECRET_MARKER = "responses-request-secret-marker";
const RESPONSE_SECRET_MARKER = "responses-response-secret-marker";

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

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("Global fetch must not be used by Responses SDK tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WheelRouter Responses JSON protocol", () => {
  it("posts an input-item request and returns the JSON response without mutating the request", async () => {
    const body = {
      model: "openai/gpt-test",
      input: [
        {
          role: "user",
          content: [{ type: "input_text", text: "Explain the result" }],
        },
      ],
      instructions: "Answer concisely",
      max_output_tokens: 128,
      tools: [
        {
          type: "function",
          name: "lookup_result",
          description: "Looks up a synthetic result",
          parameters: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
          },
        },
      ],
      tool_choice: { type: "function", name: "lookup_result" },
    };
    const originalBody = structuredClone(body);
    const response = {
      id: "resp_test_json",
      object: "response",
      created_at: 1_800_000_100,
      model: "openai/gpt-test",
      status: "completed",
      output_text: "Synthetic result",
      output: [
        {
          id: "msg_test_json",
          type: "message",
          role: "assistant",
          content: [{ type: "output_text", text: "Synthetic result" }],
        },
      ],
      usage: { input_tokens: 8, output_tokens: 2, total_tokens: 10 },
    };
    const fetch = responseFetch(Response.json(response));
    const client = createClient(fetch);

    await expect(client.responses.create(body)).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/responses");
    expect(request.init.method).toBe("POST");
    expect(request.init.signal).toBeUndefined();
    expect(request.init.body).toBe(JSON.stringify(originalBody));
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${REQUEST_KEY_MARKER}`);
    expect(headers.get("content-type")).toBe("application/json");
    expect(body).toEqual(originalBody);
  });

  it("treats an explicit stream false request with string input as JSON", async () => {
    const body = {
      model: "openai/gpt-test",
      input: "Say hello",
      stream: false as const,
    };
    const originalBody = structuredClone(body);
    const response = {
      id: "resp_test_nonstream",
      object: "response",
      created_at: 1_800_000_101,
      model: "openai/gpt-test",
      status: "completed",
      output_text: "",
      output: [],
    };
    const fetch = responseFetch(Response.json(response));
    const client = createClient(fetch);

    await expect(client.responses.create(body)).resolves.toEqual(response);

    expect(requestFrom(fetch).init.body).toBe(JSON.stringify(originalBody));
    expect(body).toEqual(originalBody);
  });

  it("forwards the caller AbortSignal to the injected fetch", async () => {
    const fetch = responseFetch(
      Response.json({
        id: "resp_test_signal",
        object: "response",
        created_at: 1_800_000_102,
        model: "openai/gpt-test",
        status: "completed",
        output_text: "",
        output: [],
      }),
    );
    const signal = new AbortController().signal;
    const client = createClient(fetch);

    await client.responses.create(
      { model: "openai/gpt-test", input: "hello" },
      { signal },
    );

    expect(requestFrom(fetch).init.signal).toBe(signal);
  });
});

describe("WheelRouter Responses SSE protocol", () => {
  it("parses event payloads across byte boundaries and stops at [DONE]", async () => {
    const created = {
      type: "response.created",
      sequence_number: 0,
      response: {
        id: "resp_test_stream",
        object: "response",
        created_at: 1_800_000_103,
        model: "openai/gpt-test",
        status: "in_progress",
        output: [],
      },
    };
    const delta = {
      type: "response.output_text.delta",
      sequence_number: 1,
      item_id: "msg_test_stream",
      output_index: 0,
      content_index: 0,
      delta: "你好",
    };
    const sse = [
      ": keep-alive\r\n\r\n",
      `event: response.created\r\ndata: ${JSON.stringify(created)}\r\n\r\n`,
      `event: response.output_text.delta\ndata: ${JSON.stringify(delta)}\n\n`,
      "data: [DONE]\r\n\r\n",
      `data: {\"ignored\":\"${RESPONSE_SECRET_MARKER}\"}\r\n\r\n`,
    ].join("");
    const multibyteOffset = new TextEncoder().encode(
      sse.slice(0, sse.indexOf("你")),
    ).length;
    const cancel = vi.fn();
    const fetch = responseFetch(
      new Response(
        chunkedStream(
          sse,
          [1, 4, 17, 61, 119, 173, 227, 281, multibyteOffset + 1],
          cancel,
          false,
        ),
        { headers: { "content-type": "text/event-stream" } },
      ),
    );
    const client = createClient(fetch);

    const events = await client.responses.create({
      model: "openai/gpt-test",
      input: "Stream a greeting",
      stream: true,
    });
    const received = [];
    for await (const event of events) received.push(event);

    expect(received).toEqual([created, delta]);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("cancels the response body when the consumer ends iteration early", async () => {
    const event = {
      type: "response.output_text.delta",
      sequence_number: 0,
      item_id: "msg_test_cancel",
      output_index: 0,
      content_index: 0,
      delta: "partial",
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
    const client = createClient(fetch);
    const events = await client.responses.create({
      model: "openai/gpt-test",
      input: "Stream indefinitely",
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
});

describe("WheelRouter Responses safe failures", () => {
  it("returns a fixed typed error for malformed JSON without leaking request or response secrets", async () => {
    const body = {
      model: "openai/gpt-test",
      input: REQUEST_SECRET_MARKER,
    };
    const fetch = responseFetch(
      new Response(`{\"output\":\"${RESPONSE_SECRET_MARKER}\"`, {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = createClient(fetch);

    const error = await caughtError(() => client.responses.create(body));

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_body",
      message: "Response body is not valid JSON",
    });
    expect(renderedError(error)).not.toContain(REQUEST_KEY_MARKER);
    expect(renderedError(error)).not.toContain(REQUEST_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
  });

  it("returns a fixed error for malformed SSE without leaking request or response secrets", async () => {
    const malformed = `data: {\"private\":\"${RESPONSE_SECRET_MARKER}\"\n\n`;
    const cancel = vi.fn();
    const fetch = responseFetch(
      new Response(chunkedStream(malformed, [2, 9, 21], cancel, false), {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const client = createClient(fetch);
    const events = await client.responses.create({
      model: "openai/gpt-test",
      input: REQUEST_SECRET_MARKER,
      stream: true,
    });

    const error = await caughtError(() =>
      events[Symbol.asyncIterator]().next(),
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ message: "Invalid SSE event data" });
    expect(renderedError(error)).not.toContain(REQUEST_KEY_MARKER);
    expect(renderedError(error)).not.toContain(REQUEST_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(cancel).toHaveBeenCalledOnce();
  });
});
