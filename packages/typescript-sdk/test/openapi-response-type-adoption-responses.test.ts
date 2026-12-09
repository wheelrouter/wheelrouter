import { describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  type OpenApiOperations,
  type ResponseEvent,
  type ResponseObject,
  type ResponseRequest,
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

type GeneratedResponseObject =
  OpenApiOperations["createResponsesOpenAiAlias"]["response"];
type ClientNonStreamResponse = Awaited<
  ReturnType<WheelRouter["responses"]["create"]>
>;

type _ResponseObjectMatchesGeneratedResponse = Assert<
  Equal<ResponseObject, GeneratedResponseObject>
>;
type _ClientNonStreamResultMatchesGeneratedResponse = Assert<
  Equal<ClientNonStreamResponse, GeneratedResponseObject>
>;
type _ResponseEventIsNotTheGeneratedNonStreamResponse = Assert<
  Equal<ResponseEvent, GeneratedResponseObject> extends false ? true : false
>;
type _ResponseStreamIsNotTheGeneratedNonStreamResponse = Assert<
  Equal<
    AsyncIterable<ResponseEvent>,
    GeneratedResponseObject
  > extends false
    ? true
    : false
>;

const compileResponseCalls = vi.fn((client: WheelRouter): void => {
  const body = {
    input: "compile only",
    model: "openai/gpt-test",
  } satisfies ResponseRequest;

  expectTypeOf(
    client.responses.create(body),
  ).toEqualTypeOf<Promise<GeneratedResponseObject>>();
  expectTypeOf(
    client.responses.create({ ...body, stream: true }),
  ).toEqualTypeOf<Promise<AsyncIterable<ResponseEvent>>>();
});

describe("Responses OpenAPI response type adoption", () => {
  it("matches the public alias and non-stream client result to the generated response", () => {
    expectTypeOf<ResponseObject>().toEqualTypeOf<GeneratedResponseObject>();
    expectTypeOf<ClientNonStreamResponse>().toEqualTypeOf<GeneratedResponseObject>();
  });

  it("keeps stream inference event-based without issuing a request", () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = new WheelRouter({ apiKey: "test-key", fetch });

    expect(client).toBeInstanceOf(WheelRouter);
    expect(compileResponseCalls).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
