import { describe, expect, it } from "vitest";

import {
  GatewayCliPresetVersionDetailArgumentsError,
  buildGatewayCliPresetVersionDetailPath,
  parseGatewayCliPresetVersionDetailArguments,
  parseGatewayCliPresetVersionDetailResponse,
} from "./gateway-cli-preset-version-detail";

const versionResponse = {
  data: {
    config: { model: "private-model", api_key: "secret" },
    created_at: "2026-09-25T01:00:00.000Z",
    creator_id: "user_private",
    id: "version_7",
    preset_id: "preset_private",
    system_prompt: "private instructions",
    updated_at: "2026-09-25T01:05:00+00:00",
    version: 7,
    unknown: "private unknown",
  },
  raw_error: "private failure",
  unknown: true,
};

describe("gateway CLI preset version detail arguments", () => {
  it("accepts each required argument once in either order", () => {
    const parsed = parseGatewayCliPresetVersionDetailArguments([
      "--version",
      "7",
      "--slug",
      "release.v1",
    ]);

    expect(parsed).toEqual({ slug: "release.v1", version: 7 });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(buildGatewayCliPresetVersionDetailPath(parsed)).toBe(
      "/presets/release.v1/versions/7",
    );
  });

  it.each(
    [
      [],
      ["--slug", "release-v1"],
      ["--version", "1"],
      ["--slug", "", "--version", "1"],
      ["--slug", "-bad", "--version", "1"],
      ["--slug", "../private", "--version", "1"],
      ["--slug", "bad%2fslug", "--version", "1"],
      ["--slug", "bad\nslug", "--version", "1"],
      ["--slug", "x".repeat(129), "--version", "1"],
      ["--slug", "good", "--version", "0"],
      ["--slug", "good", "--version", "-1"],
      ["--slug", "good", "--version", "01"],
      ["--slug", "good", "--version", "1.0"],
      ["--slug", "good", "--version", "2147483648"],
      ["--slug", "good", "--version", "9".repeat(1_000)],
      ["--slug", "good", "--slug", "other"],
      ["--version", "1", "--version", "2"],
      ["--slug", "good", "--unknown", "1"],
      ["--slug", "good", "--version", "1", "--extra", "x"],
    ].map((tokens) => [tokens] as const),
  )(
    "rejects missing, duplicate, unknown, injected, or invalid arguments %#",
    (tokens) => {
      expect(() => parseGatewayCliPresetVersionDetailArguments(tokens)).toThrow(
        GatewayCliPresetVersionDetailArgumentsError,
      );
    },
  );

  it("rejects proxied, sparse, accessor-backed, and decorated token arrays", () => {
    const accessor = ["--slug", "good", "--version", "1"];
    Object.defineProperty(accessor, "3", { get: () => "1" });
    const sparse = new Array(4) as string[];
    const decorated = ["--slug", "good", "--version", "1"];
    Object.defineProperty(decorated, "extra", { value: "unexpected" });

    for (const tokens of [
      new Proxy(["--slug", "good", "--version", "1"], {}),
      accessor,
      sparse,
      decorated,
    ]) {
      expect(() => parseGatewayCliPresetVersionDetailArguments(tokens)).toThrow(
        GatewayCliPresetVersionDetailArgumentsError,
      );
    }
  });

  it("revalidates path-builder input without invoking accessors", () => {
    const nullPrototype = Object.create(null) as {
      slug: string;
      version: number;
    };
    nullPrototype.slug = "release_v1";
    nullPrototype.version = 2_147_483_647;
    expect(buildGatewayCliPresetVersionDetailPath(nullPrototype)).toBe(
      "/presets/release_v1/versions/2147483647",
    );

    const getter = Object.defineProperty({ version: 1 }, "slug", {
      enumerable: true,
      get: () => {
        throw new Error("must not execute");
      },
    }) as { slug: string; version: number };

    for (const input of [
      new Proxy({ slug: "good", version: 1 }, {}),
      { slug: "bad/slug", version: 1 },
      { slug: "good", version: 0 },
      { slug: "good", version: 1, unknown: true },
      getter,
    ]) {
      expect(() => buildGatewayCliPresetVersionDetailPath(input)).toThrow(
        GatewayCliPresetVersionDetailArgumentsError,
      );
    }
  });
});

describe("gateway CLI preset version detail response", () => {
  it("returns only the deeply frozen safe version projection", () => {
    const parsed = parseGatewayCliPresetVersionDetailResponse(versionResponse);

    expect(parsed).toEqual({
      data: {
        created_at: "2026-09-25T01:00:00.000Z",
        id: "version_7",
        updated_at: "2026-09-25T01:05:00+00:00",
        version: 7,
      },
    });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.data)).toBe(true);
    expect(Object.keys(parsed.data)).toEqual([
      "created_at",
      "id",
      "updated_at",
      "version",
    ]);
    expect(JSON.stringify(parsed)).not.toMatch(
      /creator_id|preset_id|system_prompt|config|secret|raw_error|unknown|private/i,
    );
  });

  it.each([
    null,
    [],
    {},
    { data: null },
    { data: { ...versionResponse.data, id: "" } },
    { data: { ...versionResponse.data, id: " version_7" } },
    { data: { ...versionResponse.data, id: "x".repeat(201) } },
    { data: { ...versionResponse.data, version: 0 } },
    { data: { ...versionResponse.data, version: 1.5 } },
    { data: { ...versionResponse.data, version: 2_147_483_648 } },
    {
      data: {
        ...versionResponse.data,
        created_at: "2026-02-30T00:00:00Z",
      },
    },
    { data: { ...versionResponse.data, updated_at: "not-a-date" } },
    {
      data: Object.fromEntries(
        Array.from({ length: 33 }, (_, index) => [`field_${index}`, index]),
      ),
    },
  ])("rejects malformed or oversized responses %#", (input) => {
    expect(() => parseGatewayCliPresetVersionDetailResponse(input)).toThrow(
      "Invalid preset version detail response.",
    );
  });

  it("rejects proxied and accessor-backed payloads before reading values", () => {
    const accessor = { ...versionResponse.data };
    Object.defineProperty(accessor, "system_prompt", {
      enumerable: true,
      get: () => {
        throw new Error("must not execute");
      },
    });

    for (const input of [
      new Proxy(versionResponse, {}),
      { data: new Proxy(versionResponse.data, {}) },
      { data: accessor },
    ]) {
      expect(() => parseGatewayCliPresetVersionDetailResponse(input)).toThrow(
        "Invalid preset version detail response.",
      );
    }
  });
});
