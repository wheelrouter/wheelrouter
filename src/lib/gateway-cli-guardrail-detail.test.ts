import { describe, expect, it } from "vitest";

import {
  GatewayCliGuardrailDetailArgumentsError,
  buildGatewayCliGuardrailDetailPath,
  parseGatewayCliGuardrailDetailArguments,
  parseGatewayCliGuardrailDetailResponse,
} from "./gateway-cli-guardrail-detail";

const id = "123e4567-e89b-12d3-a456-426614174000";
const data = {
  id,
  name: "Production defaults",
  created_at: "2026-09-25T00:00:00.000Z",
  updated_at: "2026-09-25T00:01:00Z",
  limit_usd: 25.5,
  reset_interval: "monthly",
  allowed_models: ["private/model"],
  allowed_providers: ["private-provider", "other-private-provider"],
  ignored_models: null,
  ignored_providers: ["ignored-private-provider"],
  content_filters: [{ pattern: "private-pattern", action: "block" }],
  content_filter_builtins: [{ id: "private-filter", action: "flag" }],
  enforce_zdr_anthropic: true,
  enforce_zdr_google: false,
  enforce_zdr_openai: null,
  enforce_zdr_other: true,
  enforce_zdr_xai: null,
  description: "private description",
  workspace_id: "private-workspace",
  unknown: { secret: "private" },
};

describe("gateway CLI guardrail detail arguments", () => {
  it("requires exactly one UUID id and builds the encoded detail path", () => {
    const parsed = parseGatewayCliGuardrailDetailArguments(["--id", id]);

    expect(parsed).toEqual({ id });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(buildGatewayCliGuardrailDetailPath(parsed)).toBe(`/guardrails/${id}`);
  });

  it.each([
    { tokens: [] },
    { tokens: ["--id"] },
    { tokens: ["--id", ""] },
    { tokens: ["--id", "not-a-uuid"] },
    { tokens: ["--id", "123e4567-e89b-02d3-a456-426614174000"] },
    { tokens: ["--id", "123e4567-e89b-12d3-7456-426614174000"] },
    { tokens: ["--id", `${id}/../private`] },
    { tokens: ["--id", "%2fprivate"] },
    { tokens: ["--id", "x".repeat(10_000)] },
    { tokens: ["--slug", id] },
    { tokens: ["--id", id, "--id", id] },
    { tokens: ["--id", id, "--unknown", "value"] },
  ])("rejects malformed, duplicate, unknown, or injected arguments %#", ({ tokens }) => {
    expect(() => parseGatewayCliGuardrailDetailArguments(tokens)).toThrow(
      GatewayCliGuardrailDetailArgumentsError,
    );
  });

  it("rejects proxied, accessor-backed, sparse, and decorated token arrays", () => {
    expect(() =>
      parseGatewayCliGuardrailDetailArguments(new Proxy(["--id", id], {})),
    ).toThrow(GatewayCliGuardrailDetailArgumentsError);

    const accessorTokens = ["--id", id];
    Object.defineProperty(accessorTokens, "1", { get: () => id });
    expect(() => parseGatewayCliGuardrailDetailArguments(accessorTokens)).toThrow(
      GatewayCliGuardrailDetailArgumentsError,
    );

    expect(() => parseGatewayCliGuardrailDetailArguments(new Array(2))).toThrow(
      GatewayCliGuardrailDetailArgumentsError,
    );

    const decorated = ["--id", id];
    Object.defineProperty(decorated, "extra", { value: "private", enumerable: true });
    expect(() => parseGatewayCliGuardrailDetailArguments(decorated)).toThrow(
      GatewayCliGuardrailDetailArgumentsError,
    );
  });

  it("revalidates the path input and rejects extra fields", () => {
    expect(() =>
      buildGatewayCliGuardrailDetailPath(new Proxy({ id }, {})),
    ).toThrow(GatewayCliGuardrailDetailArgumentsError);
    expect(() =>
      buildGatewayCliGuardrailDetailPath({ id: `${id}/private` }),
    ).toThrow(GatewayCliGuardrailDetailArgumentsError);
    expect(() =>
      buildGatewayCliGuardrailDetailPath({ id, extra: true } as { id: string }),
    ).toThrow(GatewayCliGuardrailDetailArgumentsError);
  });
});

describe("gateway CLI guardrail detail response", () => {
  it("projects only safe metadata, counts, and per-provider ZDR states", () => {
    const parsed = parseGatewayCliGuardrailDetailResponse({
      data,
      raw_error: "private error",
    });

    expect(parsed).toEqual({
      data: {
        id,
        name: "Production defaults",
        created_at: "2026-09-25T00:00:00.000Z",
        updated_at: "2026-09-25T00:01:00Z",
        limit_usd: 25.5,
        reset_interval: "monthly",
        enforce_zdr_anthropic: true,
        enforce_zdr_google: false,
        enforce_zdr_openai: null,
        enforce_zdr_other: true,
        enforce_zdr_xai: null,
        policy_counts: {
          allowed_models: 1,
          allowed_providers: 2,
          ignored_models: 0,
          ignored_providers: 1,
          content_filters: 1,
          content_filter_builtins: 1,
        },
      },
    });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.data)).toBe(true);
    expect(Object.isFrozen(parsed.data.policy_counts)).toBe(true);
    expect(JSON.stringify(parsed)).not.toMatch(
      /description|workspace|private-model|private-provider|private-pattern|private-filter|unknown|raw_error|secret/,
    );
  });

  it("accepts nullable policies, money, interval, timestamp, and ZDR states", () => {
    const parsed = parseGatewayCliGuardrailDetailResponse({
      data: {
        ...data,
        updated_at: null,
        limit_usd: null,
        reset_interval: null,
        allowed_models: null,
        allowed_providers: null,
        ignored_models: null,
        ignored_providers: null,
        content_filters: null,
        content_filter_builtins: null,
        enforce_zdr_anthropic: null,
        enforce_zdr_google: null,
        enforce_zdr_openai: null,
        enforce_zdr_other: null,
        enforce_zdr_xai: null,
      },
    });

    expect(parsed.data).toMatchObject({
      updated_at: null,
      limit_usd: null,
      reset_interval: null,
      enforce_zdr_anthropic: null,
      enforce_zdr_google: null,
      enforce_zdr_openai: null,
      enforce_zdr_other: null,
      enforce_zdr_xai: null,
      policy_counts: {
        allowed_models: 0,
        allowed_providers: 0,
        ignored_models: 0,
        ignored_providers: 0,
        content_filters: 0,
        content_filter_builtins: 0,
      },
    });
  });

  it.each([
    null,
    [],
    {},
    { data: null },
    { data: { ...data, id: "not-a-uuid" } },
    { data: { ...data, name: "" } },
    { data: { ...data, name: "x".repeat(201) } },
    { data: { ...data, name: "bad\nname" } },
    { data: { ...data, created_at: "2026-02-30T00:00:00Z" } },
    { data: { ...data, updated_at: "2026-09-25T24:00:00Z" } },
    { data: { ...data, limit_usd: -1 } },
    { data: { ...data, limit_usd: Number.MAX_SAFE_INTEGER + 1 } },
    { data: { ...data, reset_interval: "yearly" } },
    { data: { ...data, enforce_zdr_openai: "yes" } },
    { data: { ...data, allowed_models: new Array(201).fill("private") } },
    { data: { ...data, content_filters: new Array(51).fill({}) } },
    {
      data: Object.fromEntries(
        Array.from({ length: 65 }, (_, index) => [`field_${index}`, index]),
      ),
    },
  ])("rejects malformed and unbounded payloads %#", (payload) => {
    expect(() => parseGatewayCliGuardrailDetailResponse(payload)).toThrowError(
      new TypeError("Invalid guardrail detail response."),
    );
  });

  it("rejects proxies and accessors without evaluating hostile values", () => {
    expect(() =>
      parseGatewayCliGuardrailDetailResponse(new Proxy({ data }, {})),
    ).toThrow(TypeError);
    expect(() =>
      parseGatewayCliGuardrailDetailResponse({ data: new Proxy(data, {}) }),
    ).toThrow(TypeError);
    expect(() =>
      parseGatewayCliGuardrailDetailResponse({
        data: { ...data, allowed_models: new Proxy(["private"], {}) },
      }),
    ).toThrow(TypeError);

    let reads = 0;
    const accessorData = { ...data };
    Object.defineProperty(accessorData, "description", {
      enumerable: true,
      get() {
        reads += 1;
        return "private";
      },
    });
    expect(() => parseGatewayCliGuardrailDetailResponse({ data: accessorData })).toThrow(
      TypeError,
    );
    expect(reads).toBe(0);
  });

  it("rejects sparse and decorated arrays", () => {
    expect(() =>
      parseGatewayCliGuardrailDetailResponse({
        data: { ...data, allowed_models: new Array(1) },
      }),
    ).toThrow(TypeError);

    const decorated = ["private"];
    Object.defineProperty(decorated, "extra", { value: true, enumerable: true });
    expect(() =>
      parseGatewayCliGuardrailDetailResponse({
        data: { ...data, allowed_models: decorated },
      }),
    ).toThrow(TypeError);
  });
});
