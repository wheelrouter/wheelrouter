import { describe, expect, it } from "vitest";

import {
  buildGatewayCliModelCountPath,
  parseGatewayCliModelCountResponse,
} from "./gateway-cli-model-count";

describe("gateway CLI model-count", () => {
  it("uses the public endpoint whose bearer authentication is optional", () => {
    expect(buildGatewayCliModelCountPath()).toBe("/api/v1/models/count");
  });

  it("projects and freezes only the bounded count contract", () => {
    const result = parseGatewayCliModelCountResponse({
      data: {
        aliases: 12,
        count: 8,
        filtered: true,
        providers: 3,
        total: 24,
        callable: 8,
        discovery_only: 16,
        provider_coverage: ["private-provider"],
      },
      key: { allowed_models: ["private/model"] },
      unknown: "not emitted",
    });

    expect(result).toEqual({
      data: {
        aliases: 12,
        count: 8,
        filtered: true,
        providers: 3,
        total: 24,
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
  });

  it.each([
    ["missing data", {}],
    ["non-object data", { data: [] }],
    ["missing field", { data: { aliases: 1, count: 1, filtered: false, providers: 1 } }],
    ["negative count", { data: { aliases: 1, count: -1, filtered: false, providers: 0, total: 1 } }],
    ["fractional total", { data: { aliases: 1, count: 1, filtered: false, providers: 1, total: 1.5 } }],
    ["oversized aliases", { data: { aliases: 1_000_001, count: 1, filtered: false, providers: 1, total: 1 } }],
    ["invalid filtered", { data: { aliases: 1, count: 1, filtered: "false", providers: 1, total: 1 } }],
    ["count above total", { data: { aliases: 1, count: 2, filtered: true, providers: 1, total: 1 } }],
    ["providers above count", { data: { aliases: 1, count: 1, filtered: true, providers: 2, total: 2 } }],
  ])("rejects %s with a fixed error", (_label, input) => {
    expect(() => parseGatewayCliModelCountResponse(input)).toThrow(
      "Invalid model-count response",
    );
  });

  it("rejects accessors without executing them", () => {
    let reads = 0;
    const data = {
      aliases: 1,
      count: 1,
      filtered: false,
      providers: 1,
      total: 1,
    };
    Object.defineProperty(data, "secret", {
      enumerable: true,
      get() {
        reads += 1;
        return "do-not-read";
      },
    });

    expect(() => parseGatewayCliModelCountResponse({ data })).toThrow(
      "Invalid model-count response",
    );
    expect(reads).toBe(0);
  });

  it("rejects proxies without invoking their traps", () => {
    let trapCalls = 0;
    const proxy = new Proxy(
      {
        aliases: 1,
        count: 1,
        filtered: false,
        providers: 1,
        total: 1,
      },
      {
        ownKeys() {
          trapCalls += 1;
          return [];
        },
      },
    );

    expect(() => parseGatewayCliModelCountResponse({ data: proxy })).toThrow(
      "Invalid model-count response",
    );
    expect(trapCalls).toBe(0);
  });
});
