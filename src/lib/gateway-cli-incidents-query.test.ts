import { describe, expect, it } from "vitest";

import {
  buildGatewayCliIncidentsPath,
  GatewayCliIncidentsQueryError,
  parseGatewayCliIncidentsQuery,
} from "./gateway-cli-incidents-query";

describe("gateway CLI incidents query", () => {
  it.each([
    [
      [],
      { limit: 50, offset: 0 },
      "/api/v1/status/incidents?limit=50&offset=0",
    ],
    [
      ["--limit", "1", "--offset", "10000"],
      { limit: 1, offset: 10_000 },
      "/api/v1/status/incidents?limit=1&offset=10000",
    ],
    [
      ["--provider", "openai", "--status", "active", "--limit", "100"],
      { limit: 100, offset: 0, provider: "openai", status: "active" },
      "/api/v1/status/incidents?limit=100&offset=0&provider=openai&status=active",
    ],
    [
      ["--status", "resolved", "--provider", "gateway"],
      { limit: 50, offset: 0, provider: "gateway", status: "resolved" },
      "/api/v1/status/incidents?limit=50&offset=0&provider=gateway&status=resolved",
    ],
  ] as const)(
    "parses %j and builds a deterministic path",
    (tokens, expected, path) => {
      const query = parseGatewayCliIncidentsQuery(tokens);
      expect(query).toEqual(expected);
      expect(Object.isFrozen(query)).toBe(true);
      expect(buildGatewayCliIncidentsPath(query)).toBe(path);
    },
  );

  it("encodes provider values rather than interpolating them", () => {
    expect(
      buildGatewayCliIncidentsPath({
        limit: 10,
        offset: 2,
        provider: "openai&status=resolved",
      }),
    ).toBe(
      "/api/v1/status/incidents?limit=10&offset=2&provider=openai%26status%3Dresolved",
    );
  });

  it.each([
    ["missing value", ["--limit"]],
    ["unknown flag", ["--severity", "slow"]],
    ["positional argument", ["private-value"]],
    ["duplicate limit", ["--limit", "1", "--limit", "2"]],
    ["duplicate offset", ["--offset", "1", "--offset", "2"]],
    ["duplicate provider", ["--provider", "openai", "--provider", "gateway"]],
    ["duplicate status", ["--status", "active", "--status", "resolved"]],
    ["zero limit", ["--limit", "0"]],
    ["oversized limit", ["--limit", "101"]],
    ["negative offset", ["--offset", "-1"]],
    ["oversized offset", ["--offset", "10001"]],
    ["fractional number", ["--limit", "1.5"]],
    ["signed number", ["--offset", "+1"]],
    ["empty provider", ["--provider", ""]],
    ["invalid provider slug", ["--provider", "Open AI"]],
    ["oversized provider slug", ["--provider", "a".repeat(121)]],
    ["invalid status", ["--status", "pending"]],
    ["control character", ["--provider", "openai\u0000private"]],
  ])("rejects %s with a fixed non-reflective error", (_label, tokens) => {
    const reflected = tokens.join(" ");
    try {
      parseGatewayCliIncidentsQuery(tokens);
      throw new Error("Expected incidents query parsing to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(GatewayCliIncidentsQueryError);
      expect((error as GatewayCliIncidentsQueryError).code).toBe(
        "invalid_arguments",
      );
      expect((error as Error).message).toBe("Invalid incidents arguments.");
      expect((error as Error).message).not.toContain(reflected);
    }
  });
});
