import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const API_KEY_MARKER = "runtime-validation-api-key-marker";
const PRIVATE_KEY_MARKER = "runtime_validation_private_key_marker";
const PRIVATE_VALUE_MARKER = "runtime-validation-private-value-marker";
const INVALID_JSON_MESSAGE = "Response body does not match the expected schema";
const INVALID_SSE_MESSAGE = "SSE event does not match the expected schema";

function createClient(response: Response): WheelRouter {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => response);
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1",
    fetch,
  });
}

function sseResponse(events: unknown[]): Response {
  const wire = events
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");
  return new Response(wire, {
    headers: { "content-type": "text/event-stream" },
  });
}

function responsePayloadWithSecret(value: unknown): unknown {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? { ...value, [PRIVATE_KEY_MARKER]: PRIVATE_VALUE_MARKER }
    : value;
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
  return `${String(error)}\n${stack}\n${JSON.stringify(error)}`;
}

function expectSafeJsonShapeError(error: unknown): void {
  expect(error).toBeInstanceOf(WheelRouterError);
  expect(error).toMatchObject({
    status: 200,
    code: "invalid_response_shape",
    message: INVALID_JSON_MESSAGE,
  });
  const rendered = renderedError(error);
  expect(rendered).not.toContain(API_KEY_MARKER);
  expect(rendered).not.toContain(PRIVATE_KEY_MARKER);
  expect(rendered).not.toContain(PRIVATE_VALUE_MARKER);
}

function expectSafeSseShapeError(error: unknown): void {
  expect(error).toBeInstanceOf(Error);
  expect(error).toMatchObject({ message: INVALID_SSE_MESSAGE });
  const rendered = renderedError(error);
  expect(rendered).not.toContain(API_KEY_MARKER);
  expect(rendered).not.toContain(PRIVATE_KEY_MARKER);
  expect(rendered).not.toContain(PRIVATE_VALUE_MARKER);
}

const validChatCompletion = {
  id: "chatcmpl_runtime_validation",
  object: "chat.completion",
  created: 1_800_000_200,
  model: "openai/gpt-test",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content: null, provider_extension: true },
      finish_reason: null,
      provider_choice_extension: "allowed",
    },
  ],
  provider_response_extension: { retained: true },
};

const validResponse = {
  id: "resp_runtime_validation",
  object: "response",
  created_at: 1_800_000_201,
  model: "openai/gpt-test",
  output: [{ type: "message", provider_item_extension: true }],
  output_text: "hello",
  status: "completed",
  provider_response_extension: { retained: true },
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error(
        "Global fetch must not be used by runtime-validation tests",
      );
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Chat Completions JSON runtime validation", () => {
  it("returns a shallow-valid response with extension fields unchanged", async () => {
    const client = createClient(Response.json(validChatCompletion));

    await expect(
      client.chat.completions.create({
        model: "openai/gpt-test",
        messages: [{ role: "user", content: "hello" }],
      }),
    ).resolves.toEqual(validChatCompletion);
  });

  it.each([
    ["a non-object response", PRIVATE_VALUE_MARKER],
    ["a missing id", { ...validChatCompletion, id: undefined }],
    ["a non-string object", { ...validChatCompletion, object: 1 }],
    [
      "a non-number created timestamp",
      { ...validChatCompletion, created: "now" },
    ],
    ["a non-string model", { ...validChatCompletion, model: null }],
    ["non-array choices", { ...validChatCompletion, choices: {} }],
    [
      "a non-integer choice index",
      {
        ...validChatCompletion,
        choices: [{ ...validChatCompletion.choices[0], index: "0" }],
      },
    ],
    [
      "a non-object choice message",
      {
        ...validChatCompletion,
        choices: [{ ...validChatCompletion.choices[0], message: null }],
      },
    ],
    [
      "a non-string message role",
      {
        ...validChatCompletion,
        choices: [
          {
            ...validChatCompletion.choices[0],
            message: { role: null, content: "hello" },
          },
        ],
      },
    ],
    [
      "message content other than string or null",
      {
        ...validChatCompletion,
        choices: [
          {
            ...validChatCompletion.choices[0],
            message: { role: "assistant", content: 7 },
          },
        ],
      },
    ],
    [
      "finish_reason other than string or null",
      {
        ...validChatCompletion,
        choices: [{ ...validChatCompletion.choices[0], finish_reason: false }],
      },
    ],
  ])("fails closed for %s", async (_case, invalidResponse) => {
    const client = createClient(
      Response.json(responsePayloadWithSecret(invalidResponse)),
    );

    const error = await caughtError(() =>
      client.chat.completions.create({
        model: "openai/gpt-test",
        messages: [{ role: "user", content: "hello" }],
      }),
    );

    expectSafeJsonShapeError(error);
  });
});

describe("Chat Completions SSE runtime validation", () => {
  it("allows normal chunks and gateway terminal error chunks with extension fields", async () => {
    const normalChunk = {
      id: "chatcmpl_runtime_stream",
      object: "chat.completion.chunk",
      created: 1_800_000_202,
      model: "openai/gpt-test",
      choices: [{ index: 0, delta: { content: "hello" }, finish_reason: null }],
      provider_event_extension: true,
    };
    const terminalErrorChunk = {
      choices: [{ delta: { content: "" }, finish_reason: "error" }],
      error: { code: 502, message: "Provider disconnected" },
      provider_event_extension: true,
    };
    const client = createClient(sseResponse([normalChunk, terminalErrorChunk]));
    const stream = await client.chat.completions.create({
      model: "openai/gpt-test",
      messages: [{ role: "user", content: "hello" }],
      stream: true,
    });

    const received = [];
    for await (const event of stream) received.push(event);

    expect(received).toEqual([normalChunk, terminalErrorChunk]);
  });

  it("rejects an unrelated object with a fixed error and no payload leakage", async () => {
    const client = createClient(
      sseResponse([
        { unrelated: true, [PRIVATE_KEY_MARKER]: PRIVATE_VALUE_MARKER },
      ]),
    );
    const stream = await client.chat.completions.create({
      model: "openai/gpt-test",
      messages: [{ role: "user", content: "hello" }],
      stream: true,
    });

    const error = await caughtError(() =>
      stream[Symbol.asyncIterator]().next(),
    );

    expectSafeSseShapeError(error);
  });
});

describe("Responses JSON runtime validation", () => {
  it("returns a shallow-valid response with extension fields unchanged", async () => {
    const client = createClient(Response.json(validResponse));

    await expect(
      client.responses.create({ model: "openai/gpt-test", input: "hello" }),
    ).resolves.toEqual(validResponse);
  });

  it("accepts a response with a null model from the Responses adapter", async () => {
    const responseWithNullModel = { ...validResponse, model: null };
    const client = createClient(Response.json(responseWithNullModel));

    await expect(
      client.responses.create({ model: "openai/gpt-test", input: "hello" }),
    ).resolves.toEqual(responseWithNullModel);
  });

  it.each([
    ["a non-object response", PRIVATE_VALUE_MARKER],
    ["a missing id", { ...validResponse, id: undefined }],
    ["a non-string object", { ...validResponse, object: 1 }],
    [
      "a non-number created_at timestamp",
      { ...validResponse, created_at: "now" },
    ],
    ["a missing model", { ...validResponse, model: undefined }],
    ["a malformed model", { ...validResponse, model: 42 }],
    ["a non-array output", { ...validResponse, output: {} }],
    ["a missing output_text", { ...validResponse, output_text: undefined }],
    ["a malformed output_text", { ...validResponse, output_text: null }],
    ["a missing status", { ...validResponse, status: undefined }],
    ["a malformed status", { ...validResponse, status: 200 }],
  ])("fails closed for %s", async (_case, invalidResponse) => {
    const client = createClient(
      Response.json(responsePayloadWithSecret(invalidResponse)),
    );

    const error = await caughtError(() =>
      client.responses.create({ model: "openai/gpt-test", input: "hello" }),
    );

    expectSafeJsonShapeError(error);
  });
});

describe("Responses SSE runtime validation", () => {
  it("allows a non-empty event type and extension fields unchanged", async () => {
    const event = {
      type: "response.output_text.delta",
      delta: "hello",
      provider_event_extension: { retained: true },
    };
    const client = createClient(sseResponse([event]));
    const stream = await client.responses.create({
      model: "openai/gpt-test",
      input: "hello",
      stream: true,
    });

    const received = [];
    for await (const item of stream) received.push(item);

    expect(received).toEqual([event]);
  });

  it.each([
    ["an unrelated object", { unrelated: true }],
    ["an empty event type", { type: "" }],
    ["a non-string event type", { type: 1 }],
  ])(
    "rejects %s with a fixed error and no payload leakage",
    async (_case, invalidEvent) => {
      const client = createClient(
        sseResponse([
          { ...invalidEvent, [PRIVATE_KEY_MARKER]: PRIVATE_VALUE_MARKER },
        ]),
      );
      const stream = await client.responses.create({
        model: "openai/gpt-test",
        input: "hello",
        stream: true,
      });

      const error = await caughtError(() =>
        stream[Symbol.asyncIterator]().next(),
      );

      expectSafeSseShapeError(error);
    },
  );
});
