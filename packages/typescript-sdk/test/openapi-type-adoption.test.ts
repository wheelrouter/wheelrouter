import { describe, expect, expectTypeOf, it } from "vitest";

import {
  type ManagedKeyCreateRequest,
  type ManagedKeyUpdateRequest,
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

type GeneratedCreateRequest =
  OpenApiOperations["createManagedKeyOpenAiAlias"]["requestBody"];
type GeneratedUpdateRequest =
  OpenApiOperations["updateManagedKeyByPathOpenAiAlias"]["requestBody"];
type ClientCreateRequest = Parameters<WheelRouter["keys"]["create"]>[0];
type ClientUpdateRequest = Parameters<WheelRouter["keys"]["update"]>[1];

type _CreateAliasUsesGeneratedRequest = Assert<
  Equal<ManagedKeyCreateRequest, GeneratedCreateRequest>
>;
type _UpdateAliasUsesGeneratedRequest = Assert<
  Equal<ManagedKeyUpdateRequest, GeneratedUpdateRequest>
>;
type _CreateMethodUsesGeneratedRequest = Assert<
  Equal<ClientCreateRequest, GeneratedCreateRequest>
>;
type _UpdateMethodUsesGeneratedRequest = Assert<
  Equal<ClientUpdateRequest, GeneratedUpdateRequest>
>;

const advancedCreateRequest = {
  name: "automation key",
  allowedModels: ["openai/gpt-4.1-mini", "anthropic/claude-sonnet-4"],
  canManageKeys: true,
  creator_user_id: "user_123",
  expires_at: "2027-01-01T00:00:00.000Z",
  include_byok_in_limit: true,
  include_byok_usage_in_limits: true,
  limit: 125.5,
  limit_reset: "monthly",
  monthlyBudgetUsd: 250,
  requestsPerMinute: 120,
  tokensPerMinute: 50_000,
  workspace_id: "123e4567-e89b-12d3-a456-426614174000",
} satisfies GeneratedCreateRequest;

const advancedUpdateRequest = {
  allowedModels: ["google/gemini-2.5-pro"],
  canManageKeys: false,
  disabled: false,
  expiresAt: "2027-06-01T00:00:00.000Z",
  expires_at: null,
  includeByokUsageInLimits: true,
  include_byok_in_limit: false,
  limit: 75,
  limit_reset: "weekly",
  monthlyBudgetUsd: 100,
  name: "restricted automation key",
  requestsPerMinute: 30,
  tokensPerMinute: 20_000,
  workspace_id: null,
} satisfies GeneratedUpdateRequest;

function compileCreateCall(client: WheelRouter): void {
  void client.keys.create(advancedCreateRequest);
}

function compileUpdateCall(client: WheelRouter): void {
  void client.keys.update("managed-key-id", advancedUpdateRequest);
}

describe("OpenAPI managed-key request type adoption", () => {
  it("sources the public aliases and client parameters from generated types", () => {
    expectTypeOf<ManagedKeyCreateRequest>().toEqualTypeOf<GeneratedCreateRequest>();
    expectTypeOf<ManagedKeyUpdateRequest>().toEqualTypeOf<GeneratedUpdateRequest>();
    expectTypeOf<ClientCreateRequest>().toEqualTypeOf<GeneratedCreateRequest>();
    expectTypeOf<ClientUpdateRequest>().toEqualTypeOf<GeneratedUpdateRequest>();
  });

  it("accepts advanced generated fields without issuing a request", () => {
    expectTypeOf(advancedCreateRequest).toMatchTypeOf<ClientCreateRequest>();
    expectTypeOf(advancedUpdateRequest).toMatchTypeOf<ClientUpdateRequest>();
    expect(compileCreateCall).toBeTypeOf("function");
    expect(compileUpdateCall).toBeTypeOf("function");
  });
});
