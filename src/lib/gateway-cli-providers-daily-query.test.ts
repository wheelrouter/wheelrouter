import { describe, expect, it } from "vitest";

import {
  buildGatewayCliProvidersDailyPath,
  GatewayCliProvidersDailyQueryError,
  parseGatewayCliProvidersDailyQuery,
} from "./gateway-cli-providers-daily-query";

describe("gateway CLI providers daily query", () => {
  it.each([
    [[], { limit: 20 }, "/datasets/providers-daily?limit=20"],
    [["--limit", "1"], { limit: 1 }, "/datasets/providers-daily?limit=1"],
    [
      ["--start-date", "2026-09-01", "--end-date", "2026-09-30"],
      { limit: 20, startDate: "2026-09-01", endDate: "2026-09-30" },
      "/datasets/providers-daily?limit=20&start_date=2026-09-01&end_date=2026-09-30",
    ],
    [
      ["--end-date", "2026-09-24", "--limit", "100"],
      { limit: 100, endDate: "2026-09-24" },
      "/datasets/providers-daily?limit=100&end_date=2026-09-24",
    ],
  ] as const)(
    "parses %j and builds a deterministic path",
    (tokens, expected, path) => {
      const query = parseGatewayCliProvidersDailyQuery(tokens);
      expect(query).toEqual(expected);
      expect(Object.isFrozen(query)).toBe(true);
      expect(buildGatewayCliProvidersDailyPath(query)).toBe(path);
    },
  );

  it("uses URLSearchParams for every optional value", () => {
    expect(
      buildGatewayCliProvidersDailyPath({
        limit: 3,
        startDate: "2026-09-01&private=true",
        endDate: "2026-09-02",
      }),
    ).toBe(
      "/datasets/providers-daily?limit=3&start_date=2026-09-01%26private%3Dtrue&end_date=2026-09-02",
    );
  });

  it.each([
    ["missing value", ["--limit"]],
    ["unknown flag", ["--format", "csv"]],
    ["position argument", ["private-value"]],
    ["duplicate limit", ["--limit", "1", "--limit", "2"]],
    [
      "duplicate start",
      ["--start-date", "2026-09-01", "--start-date", "2026-09-02"],
    ],
    ["duplicate end", ["--end-date", "2026-09-01", "--end-date", "2026-09-02"]],
    ["zero limit", ["--limit", "0"]],
    ["oversized limit", ["--limit", "101"]],
    ["fractional limit", ["--limit", "1.5"]],
    ["signed limit", ["--limit", "+1"]],
    ["invalid date", ["--start-date", "2026-02-30"]],
    ["pre-dataset date", ["--end-date", "2024-12-31"]],
    [
      "reverse window",
      ["--start-date", "2026-09-02", "--end-date", "2026-09-01"],
    ],
    [
      "31-day window",
      ["--start-date", "2026-09-01", "--end-date", "2026-10-01"],
    ],
    ["control character", ["--end-date", "2026-09-24\u0000private"]],
  ])("rejects %s with a fixed non-reflective error", (_label, tokens) => {
    const reflected = tokens.join(" ");
    try {
      parseGatewayCliProvidersDailyQuery(tokens);
      throw new Error("Expected providers daily query parsing to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(GatewayCliProvidersDailyQueryError);
      expect((error as GatewayCliProvidersDailyQueryError).code).toBe(
        "invalid_arguments",
      );
      expect((error as Error).message).toBe(
        "Invalid providers daily arguments.",
      );
      expect((error as Error).message).not.toContain(reflected);
    }
  });
});
