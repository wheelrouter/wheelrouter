import { describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  type ChatCompletionEvent,
  type ChatCompletionRequest,
  type ChatCompletionRequestBase,
  type ChatCompletionResponse,
  type ChatCompletionStreamRequest,
  type OpenApiOperations,
  type RequestOptions,
  type ResponseEvent,
  type ResponseObject,
  type ResponseRequest,
  type ResponseRequestBase,
  type ResponseStreamRequest,
  type TextCompletionEvent,
  type TextCompletionRequest,
  type TextCompletionRequestBase,
  type TextCompletionResponse,
  type TextCompletionStreamRequest,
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

type GeneratedChatRequest =
  OpenApiOperations["createChatCompletionOpenAiAlias"]["requestBody"];
type GeneratedTextRequest =
  OpenApiOperations["createTextCompletionOpenAiAlias"]["requestBody"];
type GeneratedResponseRequest =
  OpenApiOperations["createResponsesOpenAiAlias"]["requestBody"];

type GeneratedChatRequestBase = Omit<GeneratedChatRequest, "stream">;
type GeneratedTextRequestBase = Omit<GeneratedTextRequest, "stream">;
type GeneratedResponseRequestBase = Omit<GeneratedResponseRequest, "stream">;

type _ChatBaseMatchesGeneratedBodyWithoutStream = Assert<
  Equal<ChatCompletionRequestBase, GeneratedChatRequestBase>
>;
type _TextBaseMatchesGeneratedBodyWithoutStream = Assert<
  Equal<TextCompletionRequestBase, GeneratedTextRequestBase>
>;
type _ResponseBaseMatchesGeneratedBodyWithoutStream = Assert<
  Equal<ResponseRequestBase, GeneratedResponseRequestBase>
>;

type _ChatNonStreamDiscriminator = Assert<
  Equal<ChatCompletionRequest, ChatCompletionRequestBase & { stream?: false }>
>;
type _ChatStreamDiscriminator = Assert<
  Equal<
    ChatCompletionStreamRequest,
    ChatCompletionRequestBase & { stream: true }
  >
>;
type _TextNonStreamDiscriminator = Assert<
  Equal<TextCompletionRequest, TextCompletionRequestBase & { stream?: false }>
>;
type _TextStreamDiscriminator = Assert<
  Equal<
    TextCompletionStreamRequest,
    TextCompletionRequestBase & { stream: true }
  >
>;
type _ResponseNonStreamDiscriminator = Assert<
  Equal<ResponseRequest, ResponseRequestBase & { stream?: false }>
>;
type _ResponseStreamDiscriminator = Assert<
  Equal<ResponseStreamRequest, ResponseRequestBase & { stream: true }>
>;

type ExpectedChatCreate = {
  (
    body: ChatCompletionStreamRequest,
    options?: RequestOptions,
  ): Promise<AsyncIterable<ChatCompletionEvent>>;
  (
    body: ChatCompletionRequest,
    options?: RequestOptions,
  ): Promise<ChatCompletionResponse>;
};
type ExpectedTextCreate = {
  (
    body: TextCompletionStreamRequest,
    options?: RequestOptions,
  ): Promise<AsyncIterable<TextCompletionEvent>>;
  (
    body: TextCompletionRequest,
    options?: RequestOptions,
  ): Promise<TextCompletionResponse>;
};
type ExpectedResponseCreate = {
  (
    body: ResponseStreamRequest,
    options?: RequestOptions,
  ): Promise<AsyncIterable<ResponseEvent>>;
  (body: ResponseRequest, options?: RequestOptions): Promise<ResponseObject>;
};

type _ChatCreateOverloadsPreserveDiscriminator = Assert<
  Equal<WheelRouter["chat"]["completions"]["create"], ExpectedChatCreate>
>;
type _TextCreateOverloadsPreserveDiscriminator = Assert<
  Equal<WheelRouter["completions"]["create"], ExpectedTextCreate>
>;
type _ResponseCreateOverloadsPreserveDiscriminator = Assert<
  Equal<WheelRouter["responses"]["create"], ExpectedResponseCreate>
>;

const compileAdvancedChatCalls = vi.fn((client: WheelRouter): void => {
  const body = {
    messages: [{ content: "compile only", role: "user" }],
    model: "openai/gpt-test",
    plugins: [{ id: "web", engine: "native", max_results: 3 }],
    provider: { allow_fallbacks: false, order: ["OpenAI"] },
    reasoning_effort: "high",
  } satisfies ChatCompletionRequestBase;

  expectTypeOf(
    client.chat.completions.create({ ...body, stream: false }),
  ).toEqualTypeOf<Promise<ChatCompletionResponse>>();
  expectTypeOf(
    client.chat.completions.create({ ...body, stream: true }),
  ).toEqualTypeOf<Promise<AsyncIterable<ChatCompletionEvent>>>();
});

const compileAdvancedTextCalls = vi.fn((client: WheelRouter): void => {
  const body = {
    max_tokens: 128,
    model: "openai/gpt-test",
    prompt: ["first", "second"],
  } satisfies TextCompletionRequestBase;

  expectTypeOf(
    client.completions.create({ ...body, stream: false }),
  ).toEqualTypeOf<Promise<TextCompletionResponse>>();
  expectTypeOf(
    client.completions.create({ ...body, stream: true }),
  ).toEqualTypeOf<Promise<AsyncIterable<TextCompletionEvent>>>();
});

const compileAdvancedResponseCalls = vi.fn((client: WheelRouter): void => {
  const body = {
    input: "compile only",
    model: "openai/gpt-test",
    prompt_cache_options: { max_cacheable_tokens: 4096 },
    provider: { allow_fallbacks: false, order: ["OpenAI"] },
    tools: [
      {
        description: "Compile-only function",
        name: "lookup",
        parameters: { type: "object" },
        strict: true,
        type: "function",
      },
    ],
  } satisfies ResponseRequestBase;

  expectTypeOf(
    client.responses.create({ ...body, stream: false }),
  ).toEqualTypeOf<Promise<ResponseObject>>();
  expectTypeOf(
    client.responses.create({ ...body, stream: true }),
  ).toEqualTypeOf<Promise<AsyncIterable<ResponseEvent>>>();
});

describe("OpenAPI streaming request type adoption", () => {
  it("matches generated request bodies while retaining stream discriminators", () => {
    expectTypeOf<ChatCompletionRequestBase>().toEqualTypeOf<GeneratedChatRequestBase>();
    expectTypeOf<TextCompletionRequestBase>().toEqualTypeOf<GeneratedTextRequestBase>();
    expectTypeOf<ResponseRequestBase>().toEqualTypeOf<GeneratedResponseRequestBase>();
  });

  it("keeps compile helpers inert and fetch untouched", () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = new WheelRouter({ apiKey: "test-key", fetch });

    expect(client).toBeInstanceOf(WheelRouter);
    expect(compileAdvancedChatCalls).not.toHaveBeenCalled();
    expect(compileAdvancedTextCalls).not.toHaveBeenCalled();
    expect(compileAdvancedResponseCalls).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
