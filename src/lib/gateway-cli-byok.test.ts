import { describe, expect, it } from "vitest";

import {
  GatewayCliByokQueryError,
  buildGatewayCliByokPath,
  parseGatewayCliByokQuery,
  parseGatewayCliByokResponse,
} from "./gateway-cli-byok";

const credential = {
  allowed_api_key_hashes: ["hash_1", "hash_2"],
  allowed_models: ["openai/gpt-5"],
  allowed_user_ids: null,
  created_at: "2026-09-25T01:00:00.000Z",
  disabled: false,
  id: "credential-private-id",
  is_fallback: true,
  key: "must-not-leak",
  label: "masked-private-label",
  name: "private credential name",
  provider: "openai",
  sort_order: 10,
  workspace_id: "workspace-private-id",
  unknown: "private metadata",
} as const;

function validResponse(overrides: Record<string, unknown> = {}) {
  return {
    data: [credential],
    has_more: false,
    limit: 20,
    offset: 0,
    total_count: 1,
    private_metadata: "must-not-leak",
    ...overrides,
  };
}

describe("gateway CLI BYOK query", () => {
  it.each([
    [[], { limit: 20, offset: 0 }, "/byok?limit=20&offset=0"],
    [
      [
        "--workspace-id",
        "workspace_1",
        "--provider",
        "openai-compatible",
        "--offset",
        "10000",
        "--limit",
        "1",
      ],
      {
        limit: 1,
        offset: 10_000,
        provider: "openai-compatible",
        workspaceId: "workspace_1",
      },
      "/byok?limit=1&offset=10000&provider=openai-compatible&workspace_id=workspace_1",
    ],
  ] as const)("parses %j in any order and builds a safe path", (tokens, expected, path) => {
    const query = parseGatewayCliByokQuery(tokens);
    expect(query).toEqual(expected);
    expect(Object.isFrozen(query)).toBe(true);
    expect(buildGatewayCliByokPath(query)).toBe(path);
  });

  it.each([
    ["--limit"],
    ["--limit", "0"],
    ["--limit", "101"],
    ["--limit", "1.5"],
    ["--offset", "-1"],
    ["--offset", "10001"],
    ["--provider", "../openai"],
    ["--provider", "openai/path"],
    ["--provider", "OpenAI"],
    ["--provider", `openai\nprivate`],
    ["--provider", "x".repeat(121)],
    ["--workspace-id", "../workspace"],
    ["--workspace-id", "workspace/other"],
    ["--workspace-id", "workspace\\other"],
    ["--workspace-id", "%2e%2e"],
    ["--workspace-id", "x".repeat(201)],
    ["--limit", "1", "--limit", "2"],
    ["--provider", "openai", "--provider", "anthropic"],
    ["--secret", "must-not-reflect"],
  ].map((tokens) => ({ tokens })))(
    "rejects malformed, duplicate, unknown, or unsafe arguments: $tokens",
    ({ tokens }) => {
      expect(() => parseGatewayCliByokQuery(tokens)).toThrow(
        GatewayCliByokQueryError,
      );
      try {
        parseGatewayCliByokQuery(tokens);
      } catch (error) {
        expect(error).toMatchObject({ code: "invalid_arguments" });
        expect(String(error)).not.toContain(tokens.join(" "));
      }
    },
  );

  it("rejects proxied and accessor-backed argument arrays without invoking them", () => {
    let trapCalls = 0;
    const proxied = new Proxy(["--limit", "20"], {
      ownKeys() {
        trapCalls += 1;
        return [];
      },
    });
    expect(() => parseGatewayCliByokQuery(proxied)).toThrow(
      GatewayCliByokQueryError,
    );
    expect(trapCalls).toBe(0);

    let getterCalls = 0;
    const tokens = ["--provider", "openai"];
    Object.defineProperty(tokens, "1", {
      get() {
        getterCalls += 1;
        return "openai";
      },
    });
    expect(() => parseGatewayCliByokQuery(tokens)).toThrow(
      GatewayCliByokQueryError,
    );
    expect(getterCalls).toBe(0);
  });

  it("revalidates programmatic path-builder input", () => {
    expect(() =>
      buildGatewayCliByokPath(new Proxy({ limit: 20, offset: 0 }, {})),
    ).toThrow(GatewayCliByokQueryError);
    expect(() =>
      buildGatewayCliByokPath({
        limit: 20,
        offset: 0,
        workspaceId: "../admin",
      }),
    ).toThrow(GatewayCliByokQueryError);
    expect(() =>
      buildGatewayCliByokPath({
        limit: 20,
        offset: 0,
        private: "unexpected",
      } as unknown as { limit: number; offset: number }),
    ).toThrow(GatewayCliByokQueryError);
  });
});

describe("gateway CLI BYOK response", () => {
  it("returns only the deeply frozen safe credential inventory", () => {
    const parsed = parseGatewayCliByokResponse(validResponse());

    expect(parsed).toEqual({
      data: [
        {
          allowed_api_key_hashes_count: 2,
          allowed_models_count: 1,
          allowed_user_ids_count: 0,
          created_at: credential.created_at,
          disabled: false,
          is_fallback: true,
          provider: "openai",
          sort_order: 10,
        },
      ],
      has_more: false,
      limit: 20,
      object: "byok_credential_list",
      offset: 0,
      total_count: 1,
    });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.data)).toBe(true);
    expect(Object.isFrozen(parsed.data[0])).toBe(true);
    expect(JSON.stringify(parsed)).not.toMatch(
      /credential-private-id|masked-private-label|private credential name|workspace-private-id|must-not-leak|unknown|allowed_models":|allowed_api_key_hashes":|allowed_user_ids":/,
    );
  });

  it("counts bounded arrays without retaining their contents", () => {
    const parsed = parseGatewayCliByokResponse(
      validResponse({
        data: [
          {
            ...credential,
            allowed_api_key_hashes: [],
            allowed_models: new Array(100).fill("provider/model"),
            allowed_user_ids: ["user_1"],
          },
        ],
      }),
    );

    expect(parsed.data[0]).toMatchObject({
      allowed_api_key_hashes_count: 0,
      allowed_models_count: 100,
      allowed_user_ids_count: 1,
    });
  });

  it("validates pagination metadata, consistency, and an optional request query", () => {
    for (const overrides of [
      { limit: 0 },
      { limit: 101 },
      { offset: -1 },
      { offset: 10_001 },
      { total_count: -1 },
      { total_count: 0 },
      { has_more: true },
      { data: new Array(21).fill(credential), total_count: 21 },
    ]) {
      expect(() => parseGatewayCliByokResponse(validResponse(overrides))).toThrow(
        "Invalid BYOK response.",
      );
    }

    expect(
      parseGatewayCliByokResponse(
        validResponse({ has_more: true, total_count: 2 }),
      ).has_more,
    ).toBe(true);
    expect(() =>
      parseGatewayCliByokResponse(validResponse(), { limit: 10, offset: 0 }),
    ).toThrow("Invalid BYOK response.");
  });

  it("rejects missing, malformed, or oversized required row fields", () => {
    for (const candidate of [
      { ...credential, provider: "OpenAI" },
      { ...credential, provider: "openai/path" },
      { ...credential, disabled: 0 },
      { ...credential, is_fallback: null },
      { ...credential, sort_order: -1 },
      { ...credential, sort_order: 1.5 },
      { ...credential, created_at: "2026-02-30T00:00:00.000Z" },
      { ...credential, created_at: "2026-09-25T01:00:00Z" },
      { ...credential, allowed_models: new Array(101).fill("model") },
      { ...credential, allowed_models: [""] },
      { ...credential, allowed_models: [" model"] },
      { ...credential, allowed_models: ["x".repeat(257)] },
      { ...credential, allowed_user_ids: undefined },
      { ...credential, id: undefined },
      { ...credential, label: "bad\nlabel" },
      { ...credential, name: "x".repeat(201) },
      { ...credential, workspace_id: "../workspace" },
    ]) {
      expect(() =>
        parseGatewayCliByokResponse(validResponse({ data: [candidate] })),
      ).toThrow("Invalid BYOK response.");
    }
  });

  it("rejects sparse arrays, proxies, and getters without invoking them", () => {
    expect(() =>
      parseGatewayCliByokResponse(
        validResponse({ data: new Array(1), total_count: 1 }),
      ),
    ).toThrow("Invalid BYOK response.");

    let trapCalls = 0;
    const proxied = new Proxy(credential, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(credential);
      },
    });
    expect(() =>
      parseGatewayCliByokResponse(validResponse({ data: [proxied] })),
    ).toThrow("Invalid BYOK response.");
    expect(trapCalls).toBe(0);

    let getterCalls = 0;
    const hostile = { ...credential };
    Object.defineProperty(hostile, "key", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "must-not-leak";
      },
    });
    expect(() =>
      parseGatewayCliByokResponse(validResponse({ data: [hostile] })),
    ).toThrow("Invalid BYOK response.");
    expect(getterCalls).toBe(0);
  });
});
