import { describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  type ActivityListResponse,
  type CreditsResponse,
  type ModelCountResponse,
  type OpenApiOperations,
  type ProviderListResponse,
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

type GeneratedModelCountResponse =
  OpenApiOperations["countModelsOpenAiAlias"]["response"];
type GeneratedProviderListResponse =
  OpenApiOperations["listProvidersOpenAiAlias"]["response"];
type GeneratedCreditsResponse =
  OpenApiOperations["getCreditsOpenAiAlias"]["response"];
type GeneratedActivityListResponse =
  OpenApiOperations["listKeyActivityOpenAiAlias"]["response"];

type ClientModelCountResponse = Awaited<
  ReturnType<WheelRouter["models"]["count"]>
>;
type ClientProviderListResponse = Awaited<
  ReturnType<WheelRouter["providers"]["list"]>
>;
type ClientCreditsResponse = Awaited<ReturnType<WheelRouter["credits"]["get"]>>;
type ClientActivityListResponse = Awaited<
  ReturnType<WheelRouter["activity"]["list"]>
>;

type _ModelCountAliasMatchesGeneratedResponse = Assert<
  Equal<ModelCountResponse, GeneratedModelCountResponse>
>;
type _ProviderListAliasMatchesGeneratedResponse = Assert<
  Equal<ProviderListResponse, GeneratedProviderListResponse>
>;
type _CreditsAliasMatchesGeneratedResponse = Assert<
  Equal<CreditsResponse, GeneratedCreditsResponse>
>;
type _ActivityListAliasMatchesGeneratedResponse = Assert<
  Equal<ActivityListResponse, GeneratedActivityListResponse>
>;
type _ModelCountMethodMatchesGeneratedResponse = Assert<
  Equal<ClientModelCountResponse, GeneratedModelCountResponse>
>;
type _ProviderListMethodMatchesGeneratedResponse = Assert<
  Equal<ClientProviderListResponse, GeneratedProviderListResponse>
>;
type _CreditsMethodMatchesGeneratedResponse = Assert<
  Equal<ClientCreditsResponse, GeneratedCreditsResponse>
>;
type _ActivityListMethodMatchesGeneratedResponse = Assert<
  Equal<ClientActivityListResponse, GeneratedActivityListResponse>
>;

function compileResponseCalls(client: WheelRouter): void {
  void client.models.count();
  void client.providers.list();
  void client.credits.get();
  void client.activity.list();
}

describe("OpenAPI response type adoption", () => {
  it("matches public aliases and client results to generated response types", () => {
    expectTypeOf<ModelCountResponse>().toEqualTypeOf<GeneratedModelCountResponse>();
    expectTypeOf<ProviderListResponse>().toEqualTypeOf<GeneratedProviderListResponse>();
    expectTypeOf<CreditsResponse>().toEqualTypeOf<GeneratedCreditsResponse>();
    expectTypeOf<ActivityListResponse>().toEqualTypeOf<GeneratedActivityListResponse>();
    expectTypeOf<ClientModelCountResponse>().toEqualTypeOf<GeneratedModelCountResponse>();
    expectTypeOf<ClientProviderListResponse>().toEqualTypeOf<GeneratedProviderListResponse>();
    expectTypeOf<ClientCreditsResponse>().toEqualTypeOf<GeneratedCreditsResponse>();
    expectTypeOf<ClientActivityListResponse>().toEqualTypeOf<GeneratedActivityListResponse>();
  });

  it("keeps method checks compile-only without executing fetch", () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = new WheelRouter({ apiKey: "test-key", fetch });

    expect(compileResponseCalls).toBeTypeOf("function");
    expect(client).toBeInstanceOf(WheelRouter);
    expect(fetch).not.toHaveBeenCalled();
  });
});
