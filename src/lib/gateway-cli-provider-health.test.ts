import { describe, expect, it } from "vitest";

import {
  buildGatewayCliProviderHealthPath,
  parseGatewayCliProviderHealthResponse,
} from "./gateway-cli-provider-health";

function healthRow(overrides: Record<string, unknown> = {}) {
  return {
    avgLatencyMs: 842,
    errorRate: 0.1,
    errors: 1,
    lastSeenAt: "2026-09-25T00:00:00.000Z",
    provider: "openai",
    requests: 10,
    status: "healthy",
    ...overrides,
  };
}

describe("gateway CLI provider health", () => {
  it("builds the authenticated provider health path", () => {
    expect(buildGatewayCliProviderHealthPath()).toBe("/api/providers/health");
  });

  it("returns only a deeply frozen safe projection", () => {
    const result = parseGatewayCliProviderHealthResponse({
      data: [
        healthRow({
          userId: "user-private",
          email: "person@example.com",
          rawError: "upstream credential leaked",
          error: { stack: "private" },
          apiKeyId: "key-private",
        }),
      ],
      session: { user: { id: "private" } },
    });

    expect(result).toEqual({
      data: [
        {
          avgLatencyMs: 842,
          errorRate: 0.1,
          errors: 1,
          lastSeenAt: "2026-09-25T00:00:00.000Z",
          provider: "openai",
          requests: 10,
          status: "healthy",
        },
      ],
      object: "list",
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /user-private|person@example|credential|stack|key-private|session/,
    );
  });

  it("accepts each consistent health state", () => {
    const result = parseGatewayCliProviderHealthResponse({
      data: [
        healthRow(),
        healthRow({
          avgLatencyMs: 15_000,
          errors: 0,
          errorRate: 0,
          provider: "slow-provider",
          status: "slow",
        }),
        healthRow({
          errors: 2,
          errorRate: 0.2,
          provider: "degraded.provider",
          status: "degraded",
        }),
        healthRow({
          avgLatencyMs: null,
          errors: 0,
          errorRate: 0,
          provider: "new_provider",
          requests: 0,
          status: "unknown",
        }),
      ],
    });

    expect(result.data.map((row) => row.status)).toEqual([
      "healthy",
      "slow",
      "degraded",
      "unknown",
    ]);
  });

  it("requires a bounded dense data array and validates every row", () => {
    for (const input of [null, {}, { data: "nope" }, { data: new Array(1) }]) {
      expect(() => parseGatewayCliProviderHealthResponse(input)).toThrow(
        "Invalid provider health response",
      );
    }

    expect(() =>
      parseGatewayCliProviderHealthResponse({
        data: new Array(1_001).fill(healthRow()),
      }),
    ).toThrow("Invalid provider health response");
  });

  it("strictly validates provider slugs and timestamps", () => {
    for (const row of [
      healthRow({ provider: "OpenAI" }),
      healthRow({ provider: "open ai" }),
      healthRow({ provider: "-openai" }),
      healthRow({ provider: `a${"b".repeat(120)}` }),
      healthRow({ lastSeenAt: "2026-02-30T00:00:00Z" }),
      healthRow({ lastSeenAt: "2026-09-25 00:00:00Z" }),
      healthRow({ lastSeenAt: "2026-09-25T00:00:00+14:01" }),
    ]) {
      expect(() =>
        parseGatewayCliProviderHealthResponse({ data: [row] }),
      ).toThrow("Invalid provider health response");
    }
  });

  it("strictly validates numeric ranges and nullability", () => {
    for (const row of [
      healthRow({ requests: -1 }),
      healthRow({ requests: 1.5 }),
      healthRow({ requests: Number.MAX_VALUE }),
      healthRow({ errors: -1 }),
      healthRow({ avgLatencyMs: -1 }),
      healthRow({ avgLatencyMs: 1.5 }),
      healthRow({ avgLatencyMs: Number.POSITIVE_INFINITY }),
      healthRow({ errorRate: Number.NaN }),
      healthRow({ errorRate: 1.01 }),
      healthRow({ lastSeenAt: null }),
    ]) {
      expect(() =>
        parseGatewayCliProviderHealthResponse({ data: [row] }),
      ).toThrow("Invalid provider health response");
    }
  });

  it("rejects inconsistent errors, rates, and statuses", () => {
    for (const row of [
      healthRow({ errors: 11 }),
      healthRow({ errorRate: 0.11 }),
      healthRow({ errors: 0, errorRate: 0, requests: 0 }),
      healthRow({ status: "degraded" }),
      healthRow({
        avgLatencyMs: 15_000,
        errors: 0,
        errorRate: 0,
        status: "healthy",
      }),
      healthRow({ status: "ready" }),
    ]) {
      expect(() =>
        parseGatewayCliProviderHealthResponse({ data: [row] }),
      ).toThrow("Invalid provider health response");
    }
  });

  it("rejects proxies at every structured boundary without invoking traps", () => {
    let trapCalls = 0;
    const proxiedRow = new Proxy(healthRow(), {
      ownKeys() {
        trapCalls += 1;
        return [];
      },
    });

    for (const input of [
      new Proxy({ data: [] }, {}),
      { data: new Proxy([], {}) },
      { data: [proxiedRow] },
    ]) {
      expect(() => parseGatewayCliProviderHealthResponse(input)).toThrow(
        "Invalid provider health response",
      );
    }
    expect(trapCalls).toBe(0);
  });

  it("rejects string and symbol accessors without invoking getters", () => {
    for (const location of ["envelope", "array", "row"] as const) {
      let reads = 0;
      const input = { data: [healthRow()] };
      const target =
        location === "envelope"
          ? input
          : location === "array"
            ? input.data
            : input.data[0]!;
      Object.defineProperty(target, "hostile", {
        get() {
          reads += 1;
          return "private";
        },
      });

      expect(() => parseGatewayCliProviderHealthResponse(input)).toThrow(
        "Invalid provider health response",
      );
      expect(reads).toBe(0);
    }

    let symbolReads = 0;
    const input = { data: [healthRow()] };
    Object.defineProperty(input.data[0]!, Symbol("hostile"), {
      get() {
        symbolReads += 1;
        return "private";
      },
    });
    expect(() => parseGatewayCliProviderHealthResponse(input)).toThrow(
      "Invalid provider health response",
    );
    expect(symbolReads).toBe(0);
  });
});
