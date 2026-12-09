import { describe, expect, it } from "vitest";

import { parseGatewayCliGuardrailsResponse } from "./gateway-cli-guardrails";

const guardrail = {
  allowed_models: ["openai/gpt-4.1-mini"],
  allowed_providers: ["openai", "anthropic"],
  content_filter_builtins: [
    { action: "block", label: "Email", slug: "email" },
  ],
  content_filters: [
    { action: "block", label: "Private rule", pattern: "secret-pattern" },
  ],
  created_at: "2026-09-25T00:00:00.000Z",
  description: "Internal operator notes",
  enforce_zdr: null,
  enforce_zdr_anthropic: true,
  enforce_zdr_google: false,
  enforce_zdr_openai: null,
  enforce_zdr_other: false,
  enforce_zdr_xai: null,
  id: "guardrail_123",
  ignored_models: null,
  ignored_providers: ["private-provider"],
  limit_usd: 25.5,
  name: "Production defaults",
  reset_interval: "monthly",
  updated_at: null,
  workspace_id: "workspace_private",
} as const;

function response(overrides: Record<string, unknown> = {}) {
  return {
    data: [guardrail],
    has_more: false,
    limit: 50,
    offset: 0,
    total_count: 1,
    ...overrides,
  };
}

describe("parseGatewayCliGuardrailsResponse", () => {
  it("returns a deeply frozen, bounded summary without policy internals", () => {
    const result = parseGatewayCliGuardrailsResponse(
      response({
        data: [
          {
            ...guardrail,
            api_key_hashes: ["private-key-hash"],
            member_user_ids: ["private-member-id"],
            raw_config: { secret: "private-secret" },
            raw_error: "private-error",
          },
        ],
        private_metadata: "private-envelope",
      }),
      50,
    );

    expect(result).toEqual({
      object: "list",
      data: [
        {
          id: "guardrail_123",
          name: "Production defaults",
          created_at: "2026-09-25T00:00:00.000Z",
          updated_at: null,
          limit_usd: 25.5,
          reset_interval: "monthly",
          enforces_zdr: true,
          policy_counts: {
            allowed_models: 1,
            ignored_models: 0,
            allowed_providers: 2,
            ignored_providers: 1,
            content_filters: 1,
            content_filter_builtins: 1,
          },
        },
      ],
      has_more: false,
      limit: 50,
      offset: 0,
      total_count: 1,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(Object.isFrozen(result.data[0]?.policy_counts)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /secret-pattern|workspace_private|private-key|private-member|raw_config|raw_error|description/,
    );
  });

  it("supports null policy settings and false ZDR summaries", () => {
    const result = parseGatewayCliGuardrailsResponse(
      response({
        data: [
          {
            ...guardrail,
            allowed_models: null,
            allowed_providers: null,
            content_filter_builtins: null,
            content_filters: null,
            enforce_zdr_anthropic: null,
            ignored_providers: null,
            limit_usd: null,
            reset_interval: null,
            updated_at: "2026-09-25T00:01:00.000Z",
          },
        ],
      }),
      50,
    );

    expect(result.data[0]).toMatchObject({
      enforces_zdr: false,
      limit_usd: null,
      reset_interval: null,
      updated_at: "2026-09-25T00:01:00.000Z",
      policy_counts: {
        allowed_models: 0,
        allowed_providers: 0,
        content_filter_builtins: 0,
        content_filters: 0,
        ignored_models: 0,
        ignored_providers: 0,
      },
    });
  });

  it.each([0, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid requested limit %s",
    (limit) => {
      expect(() => parseGatewayCliGuardrailsResponse(response(), limit)).toThrow(
        "Guardrails limit must be an integer from 1 to 100",
      );
    },
  );

  it("validates pagination metadata and relationships", () => {
    for (const input of [
      response({ limit: 49 }),
      response({ offset: -1 }),
      response({ total_count: -1 }),
      response({ has_more: true }),
      response({ data: [guardrail, guardrail], limit: 1, total_count: 2 }),
    ]) {
      expect(() => parseGatewayCliGuardrailsResponse(input, 50)).toThrow(
        "Invalid guardrails response",
      );
    }

    expect(
      parseGatewayCliGuardrailsResponse(
        response({ data: [], offset: 100, total_count: 1 }),
        50,
      ).offset,
    ).toBe(100);
  });

  it("rejects malformed summary fields", () => {
    for (const row of [
      { ...guardrail, id: "" },
      { ...guardrail, name: "x".repeat(201) },
      { ...guardrail, created_at: "not-a-date" },
      { ...guardrail, updated_at: "not-a-date" },
      { ...guardrail, limit_usd: -1 },
      { ...guardrail, reset_interval: "yearly" },
      { ...guardrail, enforce_zdr_openai: "yes" },
      { ...guardrail, allowed_models: "openai/gpt-4.1-mini" },
      { ...guardrail, content_filters: new Array(51).fill({}) },
    ]) {
      expect(() =>
        parseGatewayCliGuardrailsResponse(response({ data: [row] }), 50),
      ).toThrow("Invalid guardrails response");
    }
  });

  it("rejects sparse arrays, accessors, and proxies without evaluating them", () => {
    expect(() =>
      parseGatewayCliGuardrailsResponse(response({ data: new Array(1) }), 50),
    ).toThrow("Invalid guardrails response");

    let reads = 0;
    const row = { ...guardrail };
    Object.defineProperty(row, "raw_config", {
      enumerable: true,
      get() {
        reads += 1;
        return "private";
      },
    });
    expect(() =>
      parseGatewayCliGuardrailsResponse(response({ data: [row] }), 50),
    ).toThrow("Invalid guardrails response");
    expect(reads).toBe(0);

    let trapCalls = 0;
    const proxied = new Proxy(guardrail, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(guardrail);
      },
    });
    expect(() =>
      parseGatewayCliGuardrailsResponse(response({ data: [proxied] }), 50),
    ).toThrow("Invalid guardrails response");
    expect(trapCalls).toBe(0);
  });

  it("uses a fixed error that does not reflect hostile values", () => {
    expect(() =>
      parseGatewayCliGuardrailsResponse(
        response({ data: [{ ...guardrail, name: "private".repeat(100) }] }),
        50,
      ),
    ).toThrowError(new TypeError("Invalid guardrails response"));
  });
});
