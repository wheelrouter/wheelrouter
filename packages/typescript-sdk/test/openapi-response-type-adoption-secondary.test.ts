import { describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  type CurrentKeyResponse,
  type GenerationResponse,
  type ModelListResponse,
  type OpenApiOperations,
  type ResponseCacheAnalyticsResponse,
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

type GeneratedModelListResponse =
  OpenApiOperations["listModelsOpenAiAlias"]["response"];
type GeneratedCurrentKeyResponse =
  OpenApiOperations["getCurrentKeyOpenAiAlias"]["response"];
type GeneratedGenerationResponse =
  OpenApiOperations["getGenerationOpenAiAlias"]["response"];
type GeneratedResponseCacheAnalyticsResponse =
  OpenApiOperations["getResponseCacheAnalyticsOpenAiAlias"]["response"];

type ClientModelListResponse = Awaited<
  ReturnType<WheelRouter["models"]["list"]>
>;
type ClientCurrentKeyResponse = Awaited<ReturnType<WheelRouter["key"]["get"]>>;
type ClientGenerationResponse = Awaited<
  ReturnType<WheelRouter["generations"]["get"]>
>;
type ClientResponseCacheAnalyticsResponse = Awaited<
  ReturnType<WheelRouter["cache"]["analytics"]["get"]>
>;

type _ModelListAliasMatchesGeneratedResponse = Assert<
  Equal<ModelListResponse, GeneratedModelListResponse>
>;
type _CurrentKeyAliasMatchesGeneratedResponse = Assert<
  Equal<CurrentKeyResponse, GeneratedCurrentKeyResponse>
>;
type _GenerationAliasMatchesGeneratedResponse = Assert<
  Equal<GenerationResponse, GeneratedGenerationResponse>
>;
type _ResponseCacheAnalyticsAliasMatchesGeneratedResponse = Assert<
  Equal<ResponseCacheAnalyticsResponse, GeneratedResponseCacheAnalyticsResponse>
>;
type _ModelListMethodMatchesGeneratedResponse = Assert<
  Equal<ClientModelListResponse, GeneratedModelListResponse>
>;
type _CurrentKeyMethodMatchesGeneratedResponse = Assert<
  Equal<ClientCurrentKeyResponse, GeneratedCurrentKeyResponse>
>;
type _GenerationMethodMatchesGeneratedResponse = Assert<
  Equal<ClientGenerationResponse, GeneratedGenerationResponse>
>;
type _ResponseCacheAnalyticsMethodMatchesGeneratedResponse = Assert<
  Equal<
    ClientResponseCacheAnalyticsResponse,
    GeneratedResponseCacheAnalyticsResponse
  >
>;

function compileResponseCalls(client: WheelRouter): void {
  void client.models.list();
  void client.key.get();
  void client.generations.get("generation-id");
  void client.cache.analytics.get();
}

describe("secondary OpenAPI response type adoption", () => {
  it("matches public aliases and client results to generated response types", () => {
    expectTypeOf<ModelListResponse>().toEqualTypeOf<GeneratedModelListResponse>();
    expectTypeOf<CurrentKeyResponse>().toEqualTypeOf<GeneratedCurrentKeyResponse>();
    expectTypeOf<GenerationResponse>().toEqualTypeOf<GeneratedGenerationResponse>();
    expectTypeOf<ResponseCacheAnalyticsResponse>().toEqualTypeOf<GeneratedResponseCacheAnalyticsResponse>();
    expectTypeOf<ClientModelListResponse>().toEqualTypeOf<GeneratedModelListResponse>();
    expectTypeOf<ClientCurrentKeyResponse>().toEqualTypeOf<GeneratedCurrentKeyResponse>();
    expectTypeOf<ClientGenerationResponse>().toEqualTypeOf<GeneratedGenerationResponse>();
    expectTypeOf<ClientResponseCacheAnalyticsResponse>().toEqualTypeOf<GeneratedResponseCacheAnalyticsResponse>();
  });

  it("keeps method checks compile-only without executing fetch", () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = new WheelRouter({ apiKey: "test-key", fetch });

    expect(compileResponseCalls).toBeTypeOf("function");
    expect(client).toBeInstanceOf(WheelRouter);
    expect(fetch).not.toHaveBeenCalled();
  });
});
