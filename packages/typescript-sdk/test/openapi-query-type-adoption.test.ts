import { describe, expect, expectTypeOf, it } from "vitest";

import {
  type ActivityListRequest,
  type ManagedKeyListRequest,
  type ModelCountRequest,
  type ModelEndpointsRequest,
  type OpenApiOperations,
  type WheelRouter,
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

type GeneratedModelCountQuery =
  OpenApiOperations["countModelsOpenAiAlias"]["queryParameters"];
type GeneratedActivityListQuery =
  OpenApiOperations["listKeyActivityOpenAiAlias"]["queryParameters"];
type GeneratedModelEndpointsQuery =
  OpenApiOperations["listModelEndpointsOpenAiAlias"]["queryParameters"];
type GeneratedManagedKeyListQuery =
  OpenApiOperations["listManagedKeysOpenAiAlias"]["queryParameters"];
type ClientModelCountQuery = NonNullable<
  Parameters<WheelRouter["models"]["count"]>[0]
>;
type ClientActivityListQuery = NonNullable<
  Parameters<WheelRouter["activity"]["list"]>[0]
>;
type ClientModelEndpointsQuery = NonNullable<
  Parameters<WheelRouter["models"]["endpoints"]["list"]>[2]
>;
type ClientManagedKeyListQuery = NonNullable<
  Parameters<WheelRouter["keys"]["list"]>[0]
>;

type _ModelCountAliasUsesGeneratedQuery = Assert<
  Equal<ModelCountRequest, GeneratedModelCountQuery>
>;
type _ActivityListAliasUsesGeneratedQuery = Assert<
  Equal<ActivityListRequest, GeneratedActivityListQuery>
>;
type _ModelCountMethodUsesGeneratedQuery = Assert<
  Equal<ClientModelCountQuery, GeneratedModelCountQuery>
>;
type _ActivityListMethodUsesGeneratedQuery = Assert<
  Equal<ClientActivityListQuery, GeneratedActivityListQuery>
>;
type _ModelEndpointsAliasUsesGeneratedQuery = Assert<
  Equal<ModelEndpointsRequest, GeneratedModelEndpointsQuery>
>;
type _ManagedKeyListAliasUsesGeneratedQuery = Assert<
  Equal<ManagedKeyListRequest, GeneratedManagedKeyListQuery>
>;
type _ModelEndpointsMethodUsesGeneratedQuery = Assert<
  Equal<ClientModelEndpointsQuery, GeneratedModelEndpointsQuery>
>;
type _ManagedKeyListMethodUsesGeneratedQuery = Assert<
  Equal<ClientManagedKeyListQuery, GeneratedManagedKeyListQuery>
>;

const advancedModelCountQuery = {
  category: "programming",
  input_modalities: "text,image",
  max_input_price: 0.000_005,
  max_output_price: 0.000_015,
  min_context: 128_000,
  output_modalities: "text",
  provider: "openai,anthropic",
  q: "reasoning",
  search: "tool use",
  supported_parameters: "tools,response_format",
} satisfies GeneratedModelCountQuery;

const advancedActivityListQuery = {
  api_key_hash: "sha256:key-fingerprint",
  date: "2026-09-25",
  endpoint: "chat/completions",
  limit: "100",
  page: "3",
  user_id: "user_advanced_filters",
} satisfies GeneratedActivityListQuery;

const advancedModelEndpointsQuery = {
  byok: true,
  data_policy: "zero-data-retention",
  provider: "openai",
  shared_credits: false,
  status: "available",
  zdr: true,
} satisfies GeneratedModelEndpointsQuery;

const advancedManagedKeyListQuery = {
  include_disabled: true,
  limit: 100,
  offset: 20,
  status: "all",
  workspace_id: "550e8400-e29b-41d4-a716-446655440000",
} satisfies GeneratedManagedKeyListQuery;

function compileModelCountCall(client: WheelRouter): void {
  void client.models.count(advancedModelCountQuery);
}

function compileActivityListCall(client: WheelRouter): void {
  void client.activity.list(advancedActivityListQuery);
}

function compileModelEndpointsCall(client: WheelRouter): void {
  void client.models.endpoints.list(
    "openai",
    "gpt-5",
    advancedModelEndpointsQuery,
  );
}

function compileManagedKeyListCall(client: WheelRouter): void {
  void client.keys.list(advancedManagedKeyListQuery);
}

describe("OpenAPI query type adoption", () => {
  it("sources public aliases and client parameters from generated query types", () => {
    expectTypeOf<ModelCountRequest>().toEqualTypeOf<GeneratedModelCountQuery>();
    expectTypeOf<ActivityListRequest>().toEqualTypeOf<GeneratedActivityListQuery>();
    expectTypeOf<ClientModelCountQuery>().toEqualTypeOf<GeneratedModelCountQuery>();
    expectTypeOf<ClientActivityListQuery>().toEqualTypeOf<GeneratedActivityListQuery>();
    expectTypeOf<ModelEndpointsRequest>().toEqualTypeOf<GeneratedModelEndpointsQuery>();
    expectTypeOf<ManagedKeyListRequest>().toEqualTypeOf<GeneratedManagedKeyListQuery>();
    expectTypeOf<ClientModelEndpointsQuery>().toEqualTypeOf<GeneratedModelEndpointsQuery>();
    expectTypeOf<ClientManagedKeyListQuery>().toEqualTypeOf<GeneratedManagedKeyListQuery>();
  });

  it("accepts advanced generated filters without executing fetch", () => {
    expectTypeOf(
      advancedModelCountQuery,
    ).toMatchTypeOf<ClientModelCountQuery>();
    expectTypeOf(
      advancedActivityListQuery,
    ).toMatchTypeOf<ClientActivityListQuery>();
    expectTypeOf(
      advancedModelEndpointsQuery,
    ).toMatchTypeOf<ClientModelEndpointsQuery>();
    expectTypeOf(
      advancedManagedKeyListQuery,
    ).toMatchTypeOf<ClientManagedKeyListQuery>();
    expect(compileModelCountCall).toBeTypeOf("function");
    expect(compileActivityListCall).toBeTypeOf("function");
    expect(compileModelEndpointsCall).toBeTypeOf("function");
    expect(compileManagedKeyListCall).toBeTypeOf("function");
  });
});
