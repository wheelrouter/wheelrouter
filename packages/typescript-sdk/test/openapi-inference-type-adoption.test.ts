import { describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  type EmbeddingRequest,
  type EmbeddingResponse,
  type OpenApiOperations,
  type TextCompletionEvent,
  type TextCompletionResponse,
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

type GeneratedEmbeddingRequest =
  OpenApiOperations["createEmbeddingsOpenAiAlias"]["requestBody"];
type GeneratedEmbeddingResponse =
  OpenApiOperations["createEmbeddingsOpenAiAlias"]["response"];
type GeneratedTextCompletionResponse =
  OpenApiOperations["createTextCompletionOpenAiAlias"]["response"];

type ClientEmbeddingRequest = Parameters<
  WheelRouter["embeddings"]["create"]
>[0];
type ClientEmbeddingResponse = Awaited<
  ReturnType<WheelRouter["embeddings"]["create"]>
>;
type ClientNonStreamTextCompletionResponse = Awaited<
  ReturnType<WheelRouter["completions"]["create"]>
>;

type _EmbeddingRequestAliasMatchesGeneratedBody = Assert<
  Equal<EmbeddingRequest, GeneratedEmbeddingRequest>
>;
type _EmbeddingResponseAliasMatchesGeneratedResponse = Assert<
  Equal<EmbeddingResponse, GeneratedEmbeddingResponse>
>;
type _TextCompletionResponseAliasMatchesGeneratedResponse = Assert<
  Equal<TextCompletionResponse, GeneratedTextCompletionResponse>
>;
type _EmbeddingMethodInputMatchesGeneratedBody = Assert<
  Equal<ClientEmbeddingRequest, GeneratedEmbeddingRequest>
>;
type _EmbeddingMethodResultMatchesGeneratedResponse = Assert<
  Equal<ClientEmbeddingResponse, GeneratedEmbeddingResponse>
>;
type _NonStreamCompletionResultMatchesGeneratedResponse = Assert<
  Equal<ClientNonStreamTextCompletionResponse, GeneratedTextCompletionResponse>
>;

const compileEmbeddingCall = vi.fn((client: WheelRouter): void => {
  const result = client.embeddings.create({
    input: "compile-only input",
    model: "openai/text-embedding-3-small",
  });

  expectTypeOf(result).toEqualTypeOf<Promise<GeneratedEmbeddingResponse>>();
});

const compileTextCompletionCalls = vi.fn((client: WheelRouter): void => {
  const nonStreamResult = client.completions.create({
    model: "openai/gpt-3.5-turbo-instruct",
    prompt: "compile-only prompt",
    stream: false,
  });
  const streamResult = client.completions.create({
    model: "openai/gpt-3.5-turbo-instruct",
    prompt: "compile-only prompt",
    stream: true,
  });

  expectTypeOf(nonStreamResult).toEqualTypeOf<
    Promise<GeneratedTextCompletionResponse>
  >();
  expectTypeOf(streamResult).toEqualTypeOf<
    Promise<AsyncIterable<TextCompletionEvent>>
  >();
});

describe("OpenAPI inference type adoption", () => {
  it("matches public aliases and client inference types to generated operations", () => {
    expectTypeOf<EmbeddingRequest>().toEqualTypeOf<GeneratedEmbeddingRequest>();
    expectTypeOf<EmbeddingResponse>().toEqualTypeOf<GeneratedEmbeddingResponse>();
    expectTypeOf<TextCompletionResponse>().toEqualTypeOf<GeneratedTextCompletionResponse>();
    expectTypeOf<ClientEmbeddingRequest>().toEqualTypeOf<GeneratedEmbeddingRequest>();
    expectTypeOf<ClientEmbeddingResponse>().toEqualTypeOf<GeneratedEmbeddingResponse>();
    expectTypeOf<ClientNonStreamTextCompletionResponse>().toEqualTypeOf<GeneratedTextCompletionResponse>();
  });

  it("keeps compile helpers inert and preserves stream discrimination", () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = new WheelRouter({ apiKey: "test-key", fetch });

    expect(client).toBeInstanceOf(WheelRouter);
    expect(compileEmbeddingCall).not.toHaveBeenCalled();
    expect(compileTextCompletionCalls).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
