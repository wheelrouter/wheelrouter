import { describe, expect, it } from "vitest";

import {
  GatewayCliPresetVersionsArgumentsError,
  buildGatewayCliPresetVersionsPath,
  parseGatewayCliPresetVersionsArguments,
  parseGatewayCliPresetVersionsResponse,
} from "./gateway-cli-preset-versions";

const safeVersion = {
  config: { temperature: 0.2, api_key: "secret" },
  created_at: "2026-09-25T01:00:00.000Z",
  creator_id: "user_private",
  id: "version_1",
  preset_id: "preset_private",
  system_prompt: "private instructions",
  updated_at: "2026-09-25T01:01:00Z",
  version: 1,
  raw_error: "private error",
  unknown: "private unknown",
};

function query() {
  return parseGatewayCliPresetVersionsArguments([
    "--slug", "release.v1", "--limit", "2", "--offset", "1",
  ]);
}

describe("gateway CLI preset versions arguments", () => {
  it("requires a safe API-compatible slug and applies pagination defaults", () => {
    expect(parseGatewayCliPresetVersionsArguments(["--slug", "release-v1"])).toEqual({
      limit: 50,
      offset: 0,
      slug: "release-v1",
    });
  });

  it("accepts bounded pagination in any order and builds an encoded path", () => {
    const parsed = parseGatewayCliPresetVersionsArguments([
      "--offset", "100000", "--slug", "release_v1", "--limit", "100",
    ]);
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(buildGatewayCliPresetVersionsPath(parsed)).toBe(
      "/presets/release_v1/versions?limit=100&offset=100000",
    );
  });

  it.each([
    [], ["--slug"], ["--slug", ""], ["--slug", "-bad"],
    ["--slug", "bad/slug"], ["--slug", "x".repeat(129)],
    ["--slug", "good", "--slug", "good"],
    ["--slug", "good", "--limit", "0"],
    ["--slug", "good", "--limit", "101"],
    ["--slug", "good", "--limit", "1.5"],
    ["--slug", "good", "--offset", "100001"],
    ["--slug", "good", "--offset", "-1"],
    ["--slug", "good", "--unknown", "1"],
  ].map((tokens) => [tokens] as const))(
    "rejects missing, duplicate, unknown, or invalid arguments %#",
    (tokens) => {
    expect(() => parseGatewayCliPresetVersionsArguments(tokens)).toThrow(
      GatewayCliPresetVersionsArgumentsError,
    );
    },
  );

  it("rejects proxied, sparse, accessor-backed, and oversized token arrays", () => {
    const accessor = ["--slug", "good"];
    Object.defineProperty(accessor, 1, { get: () => "good" });
    const sparse = new Array(2) as string[];
    for (const tokens of [new Proxy(["--slug", "good"], {}), accessor, sparse,
      ["--slug", "good", "--limit", "1", "--offset", "0", "extra", "x"]]) {
      expect(() => parseGatewayCliPresetVersionsArguments(tokens)).toThrow(
        GatewayCliPresetVersionsArgumentsError,
      );
    }
  });

  it("revalidates manually constructed queries", () => {
    expect(() => buildGatewayCliPresetVersionsPath({ slug: "bad/slug", limit: 50, offset: 0 }))
      .toThrow(GatewayCliPresetVersionsArgumentsError);
    expect(() => buildGatewayCliPresetVersionsPath(new Proxy(query(), {})))
      .toThrow(GatewayCliPresetVersionsArgumentsError);
  });
});

describe("gateway CLI preset versions response", () => {
  it("returns only a deeply frozen safe history projection", () => {
    const result = parseGatewayCliPresetVersionsResponse({
      data: [safeVersion],
      total_count: 2,
      secret: "envelope secret",
      unknown: "private",
    }, query());

    expect(result).toEqual({
      data: [{
        created_at: "2026-09-25T01:00:00.000Z",
        id: "version_1",
        updated_at: "2026-09-25T01:01:00Z",
        version: 1,
      }],
      limit: 2,
      offset: 1,
      total_count: 2,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /creator|preset_id|system_prompt|config|secret|raw_error|unknown|private/i,
    );
  });

  it("accepts an empty terminal page", () => {
    expect(parseGatewayCliPresetVersionsResponse({ data: [], total_count: 1 }, query()).data)
      .toEqual([]);
  });

  it.each([
    null, [], {}, { data: [], total_count: -1 },
    { data: [], total_count: 100001 },
    { data: [safeVersion], total_count: 0 },
    { data: [{ ...safeVersion, version: 0 }], total_count: 2 },
    { data: [{ ...safeVersion, id: "" }], total_count: 2 },
    { data: [{ ...safeVersion, created_at: "2026-02-30T00:00:00Z" }], total_count: 2 },
    { data: [{ ...safeVersion, updated_at: "not-a-date" }], total_count: 2 },
  ])("rejects malformed or inconsistent responses %#", (input) => {
    expect(() => parseGatewayCliPresetVersionsResponse(input, query()))
      .toThrow("Invalid preset versions response");
  });

  it("rejects oversized, sparse, proxied, and accessor-backed values", () => {
    const sparse = new Array(2);
    const accessor = Object.defineProperty({}, "data", { get: () => [] });
    const rowAccessor = Object.defineProperty({ ...safeVersion }, "id", {
      get: () => "version_1",
    });
    for (const input of [
      { data: new Array(3).fill(safeVersion), total_count: 3 },
      { data: sparse, total_count: 2 },
      { data: new Proxy([], {}), total_count: 1 },
      accessor,
      { data: [rowAccessor], total_count: 2 },
      new Proxy({ data: [], total_count: 1 }, {}),
    ]) {
      expect(() => parseGatewayCliPresetVersionsResponse(input, query()))
        .toThrow("Invalid preset versions response");
    }
  });
});
