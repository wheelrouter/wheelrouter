import { describe, expect, it } from "vitest";

import {
  buildGatewayCliAppsPath,
  GatewayCliAppsQueryError,
  parseGatewayCliAppsQuery,
} from "./gateway-cli-apps-query";

describe("gateway CLI app rankings query", () => {
  it.each([
    [[], { limit: 20 }, "datasets/app-rankings?limit=20"],
    [["--limit", "1"], { limit: 1 }, "datasets/app-rankings?limit=1"],
    [
      [
        "--end-date",
        "2026-09-24",
        "--limit",
        "100",
        "--start-date",
        "2026-09-01",
      ],
      { limit: 100, startDate: "2026-09-01", endDate: "2026-09-24" },
      "datasets/app-rankings?limit=100&start_date=2026-09-01&end_date=2026-09-24",
    ],
    [["--start-date", "2024-12-31", "--end-date", "2025-01-01"], null, null],
  ] as const)(
    "parses %j and builds a deterministic path",
    (tokens, expected, path) => {
      if (expected === null) {
        expect(() => parseGatewayCliAppsQuery(tokens)).toThrow(
          GatewayCliAppsQueryError,
        );
        return;
      }

      const query = parseGatewayCliAppsQuery(tokens);
      expect(query).toEqual(expected);
      expect(Object.isFrozen(query)).toBe(true);
      expect(buildGatewayCliAppsPath(query)).toBe(path);
    },
  );

  it("accepts a 30-day inclusive UTC window", () => {
    const query = parseGatewayCliAppsQuery([
      "--start-date",
      "2026-01-01",
      "--end-date",
      "2026-01-30",
    ]);
    expect(buildGatewayCliAppsPath(query)).toBe(
      "datasets/app-rankings?limit=20&start_date=2026-01-01&end_date=2026-01-30",
    );
  });

  it.each([
    ["missing value", ["--limit"]],
    ["unknown flag", ["--sort", "popular"]],
    ["positional token", ["apps"]],
    ["duplicate limit", ["--limit", "2", "--limit", "3"]],
    [
      "duplicate start",
      ["--start-date", "2026-01-01", "--start-date", "2026-01-02"],
    ],
    ["zero limit", ["--limit", "0"]],
    ["oversized limit", ["--limit", "101"]],
    ["fractional limit", ["--limit", "1.5"]],
    ["signed limit", ["--limit", "+1"]],
    ["start only", ["--start-date", "2026-01-01"]],
    ["end only", ["--end-date", "2026-01-01"]],
    [
      "reversed window",
      ["--start-date", "2026-01-02", "--end-date", "2026-01-01"],
    ],
    [
      "31-day window",
      ["--start-date", "2026-01-01", "--end-date", "2026-01-31"],
    ],
    [
      "invalid date",
      ["--start-date", "2026-02-29", "--end-date", "2026-03-01"],
    ],
    [
      "invalid shape",
      ["--start-date", "2026-1-01", "--end-date", "2026-01-02"],
    ],
    ["control character", ["--limit", "1\nprivate"]],
  ])("rejects $0 with a fixed non-reflective error", (_label, tokens) => {
    const reflected = tokens.join(" ");
    try {
      parseGatewayCliAppsQuery(tokens);
      throw new Error("Expected query parsing to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(GatewayCliAppsQueryError);
      expect((error as GatewayCliAppsQueryError).code).toBe(
        "invalid_arguments",
      );
      expect((error as Error).message).toBe("Invalid app rankings arguments.");
      expect((error as Error).message).not.toContain(reflected);
    }
  });
});
