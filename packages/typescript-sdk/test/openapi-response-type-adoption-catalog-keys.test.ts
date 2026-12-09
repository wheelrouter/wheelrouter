import { describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  type ManagedKeyCreateResponse,
  type ManagedKeyListResponse,
  type ManagedKeyResponse,
  type ManagedKeyRevokeResponse,
  type ModelEndpointsResponse,
  type OpenApiOperations,
  WheelRouter,
  type ZdrEndpointListResponse,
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

type GeneratedModelEndpointsResponse =
  OpenApiOperations["listModelEndpointsOpenAiAlias"]["response"];
type GeneratedZdrEndpointListResponse =
  OpenApiOperations["listZdrEndpointsOpenAiAlias"]["response"];
type GeneratedManagedKeyListResponse =
  OpenApiOperations["listManagedKeysOpenAiAlias"]["response"];
type GeneratedManagedKeyCreateResponse =
  OpenApiOperations["createManagedKeyOpenAiAlias"]["response"];
type GeneratedManagedKeyResponse =
  OpenApiOperations["getManagedKeyOpenAiAlias"]["response"];
type GeneratedManagedKeyRevokeResponse =
  OpenApiOperations["revokeManagedKeyOpenAiAlias"]["response"];

type ClientModelEndpointsResponse = Awaited<
  ReturnType<WheelRouter["models"]["endpoints"]["list"]>
>;
type ClientZdrEndpointListResponse = Awaited<
  ReturnType<WheelRouter["endpoints"]["zdr"]["list"]>
>;
type ClientManagedKeyListResponse = Awaited<
  ReturnType<WheelRouter["keys"]["list"]>
>;
type ClientManagedKeyCreateResponse = Awaited<
  ReturnType<WheelRouter["keys"]["create"]>
>;
type ClientManagedKeyResponse = Awaited<ReturnType<WheelRouter["keys"]["get"]>>;
type ClientManagedKeyRevokeResponse = Awaited<
  ReturnType<WheelRouter["keys"]["revoke"]>
>;

type _ModelEndpointsAliasMatchesGeneratedResponse = Assert<
  Equal<ModelEndpointsResponse, GeneratedModelEndpointsResponse>
>;
type _ZdrEndpointListAliasMatchesGeneratedResponse = Assert<
  Equal<ZdrEndpointListResponse, GeneratedZdrEndpointListResponse>
>;
type _ManagedKeyListAliasMatchesGeneratedResponse = Assert<
  Equal<ManagedKeyListResponse, GeneratedManagedKeyListResponse>
>;
type _ManagedKeyCreateAliasMatchesGeneratedResponse = Assert<
  Equal<ManagedKeyCreateResponse, GeneratedManagedKeyCreateResponse>
>;
type _ManagedKeyAliasMatchesGeneratedResponse = Assert<
  Equal<ManagedKeyResponse, GeneratedManagedKeyResponse>
>;
type _ManagedKeyRevokeAliasMatchesGeneratedResponse = Assert<
  Equal<ManagedKeyRevokeResponse, GeneratedManagedKeyRevokeResponse>
>;
type _ModelEndpointsMethodMatchesGeneratedResponse = Assert<
  Equal<ClientModelEndpointsResponse, GeneratedModelEndpointsResponse>
>;
type _ZdrEndpointListMethodMatchesGeneratedResponse = Assert<
  Equal<ClientZdrEndpointListResponse, GeneratedZdrEndpointListResponse>
>;
type _ManagedKeyListMethodMatchesGeneratedResponse = Assert<
  Equal<ClientManagedKeyListResponse, GeneratedManagedKeyListResponse>
>;
type _ManagedKeyCreateMethodMatchesGeneratedResponse = Assert<
  Equal<ClientManagedKeyCreateResponse, GeneratedManagedKeyCreateResponse>
>;
type _ManagedKeyMethodMatchesGeneratedResponse = Assert<
  Equal<ClientManagedKeyResponse, GeneratedManagedKeyResponse>
>;
type _ManagedKeyRevokeMethodMatchesGeneratedResponse = Assert<
  Equal<ClientManagedKeyRevokeResponse, GeneratedManagedKeyRevokeResponse>
>;

function compileCatalogAndKeyCalls(client: WheelRouter): void {
  void client.models.endpoints.list("openai", "gpt-5");
  void client.endpoints.zdr.list();
  void client.keys.list();
  void client.keys.get("compile-only-key-id");
  void client.keys.create({ name: "compile-only key" });
  void client.keys.revoke("compile-only-key-id");
}

describe("catalog and managed-key OpenAPI response type adoption", () => {
  it("matches public aliases and resolved client results to generated responses", () => {
    expectTypeOf<ModelEndpointsResponse>().toEqualTypeOf<GeneratedModelEndpointsResponse>();
    expectTypeOf<ZdrEndpointListResponse>().toEqualTypeOf<GeneratedZdrEndpointListResponse>();
    expectTypeOf<ManagedKeyListResponse>().toEqualTypeOf<GeneratedManagedKeyListResponse>();
    expectTypeOf<ManagedKeyCreateResponse>().toEqualTypeOf<GeneratedManagedKeyCreateResponse>();
    expectTypeOf<ManagedKeyResponse>().toEqualTypeOf<GeneratedManagedKeyResponse>();
    expectTypeOf<ManagedKeyRevokeResponse>().toEqualTypeOf<GeneratedManagedKeyRevokeResponse>();
    expectTypeOf<ClientModelEndpointsResponse>().toEqualTypeOf<GeneratedModelEndpointsResponse>();
    expectTypeOf<ClientZdrEndpointListResponse>().toEqualTypeOf<GeneratedZdrEndpointListResponse>();
    expectTypeOf<ClientManagedKeyListResponse>().toEqualTypeOf<GeneratedManagedKeyListResponse>();
    expectTypeOf<ClientManagedKeyCreateResponse>().toEqualTypeOf<GeneratedManagedKeyCreateResponse>();
    expectTypeOf<ClientManagedKeyResponse>().toEqualTypeOf<GeneratedManagedKeyResponse>();
    expectTypeOf<ClientManagedKeyRevokeResponse>().toEqualTypeOf<GeneratedManagedKeyRevokeResponse>();
  });

  it("keeps catalog reads and key creation compile-only", () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = new WheelRouter({ apiKey: "test-key", fetch });

    expect(compileCatalogAndKeyCalls).toBeTypeOf("function");
    expect(client).toBeInstanceOf(WheelRouter);
    expect(fetch).not.toHaveBeenCalled();
  });
});
