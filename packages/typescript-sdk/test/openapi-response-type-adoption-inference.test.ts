import { describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  type ChatCompletionEvent,
  type ChatCompletionRequest,
  type ChatCompletionResponse,
  type ChatCompletionStreamRequest,
  type OpenApiOperations,
  type RequestOptions,
  WheelRouter,
} from "../src/index.js";

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <
    Value,
  >() => Value extends Right ? 1 : 2
    ? (<Value>() => Value extends Right ? 1 : 2) extends <
        Value,
      >() => Value extends Left ? 1 : 2
      ? true
      : false
    : false;

type Assert<Condition extends true> = Condition;

type GeneratedChatCompletionResponse =
  OpenApiOperations["createChatCompletionOpenAiAlias"]["response"];
type ClientChatCompletionResponse = Awaited<
  ReturnType<WheelRouter["chat"]["completions"]["create"]>
>;

type ExpectedChatCreate = {
  (
    body: ChatCompletionStreamRequest,
    options?: RequestOptions,
  ): Promise<AsyncIterable<ChatCompletionEvent>>;
  (
    body: ChatCompletionRequest,
    options?: RequestOptions,
  ): Promise<GeneratedChatCompletionResponse>;
};

type _ChatAliasMatchesGeneratedResponse = Assert<
  Equal<ChatCompletionResponse, GeneratedChatCompletionResponse>
>;
type _ChatMethodNonStreamResultMatchesGeneratedResponse = Assert<
  Equal<ClientChatCompletionResponse, GeneratedChatCompletionResponse>
>;
type _ChatCreatePreservesGeneratedNonStreamAndEventStreamOverloads = Assert<
  Equal<WheelRouter["chat"]["completions"]["create"], ExpectedChatCreate>
>;
type _ChatEventIsNotTheNonStreamResponse = Assert<
  Equal<ChatCompletionEvent, GeneratedChatCompletionResponse> extends false
    ? true
    : false
>;
type _ChatStreamIsNotTheNonStreamResponse = Assert<
  Equal<
    AsyncIterable<ChatCompletionEvent>,
    GeneratedChatCompletionResponse
  > extends false
    ? true
    : false
>;

const compileChatCalls = vi.fn((client: WheelRouter): void => {
  const body = {
    messages: [{ content: "compile only", role: "user" }],
    model: "openai/gpt-test",
  } satisfies ChatCompletionRequest;

  expectTypeOf(
    client.chat.completions.create(body),
  ).toEqualTypeOf<Promise<GeneratedChatCompletionResponse>>();
  expectTypeOf(
    client.chat.completions.create({ ...body, stream: true }),
  ).toEqualTypeOf<Promise<AsyncIterable<ChatCompletionEvent>>>();
});

describe("Chat OpenAPI response type adoption", () => {
  it("matches the public alias and non-stream client result to the generated response", () => {
    expectTypeOf<ChatCompletionResponse>().toEqualTypeOf<GeneratedChatCompletionResponse>();
    expectTypeOf<ClientChatCompletionResponse>().toEqualTypeOf<GeneratedChatCompletionResponse>();
  });

  it("keeps stream inference event-based without issuing a request", () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = new WheelRouter({ apiKey: "test-key", fetch });

    expect(client).toBeInstanceOf(WheelRouter);
    expect(compileChatCalls).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
