import { describe, expect, it } from "vitest";

import {
  buildGatewayCliGuardrailsPath,
  GatewayCliGuardrailsQueryError,
  parseGatewayCliGuardrailsQuery,
} from "./gateway-cli-guardrails-query";

describe("gateway CLI guardrails query", () => {
  it.each([
    [[], { limit: 50, offset: 0 }, "guardrails?limit=50&offset=0"],
    [
      ["--limit", "1", "--offset", "10000"],
      { limit: 1, offset: 10_000 },
      "guardrails?limit=1&offset=10000",
    ],
    [
      ["--workspace-id", "workspace:production", "--limit", "100"],
      { limit: 100, offset: 0, workspaceId: "workspace:production" },
      "guardrails?limit=100&offset=0&workspace_id=workspace%3Aproduction",
    ],
  ] as const)(
    "parses %j and builds a deterministic path",
    (tokens, expected, path) => {
      const query = parseGatewayCliGuardrailsQuery(tokens);
      expect(query).toEqual(expected);
      expect(Object.isFrozen(query)).toBe(true);
      expect(buildGatewayCliGuardrailsPath(query)).toBe(path);
    },
  );

  it("encodes workspace ids rather than interpolating them", () => {
    expect(
      buildGatewayCliGuardrailsPath({
        limit: 10,
        offset: 2,
        workspaceId: "workspace&limit=100",
      }),
    ).toBe("guardrails?limit=10&offset=2&workspace_id=workspace%26limit%3D100");
  });

  it.each([
    ["missing value", ["--limit"]],
    ["unknown flag", ["--status", "active"]],
    ["positional argument", ["private-value"]],
    ["duplicate limit", ["--limit", "1", "--limit", "2"]],
    ["duplicate offset", ["--offset", "1", "--offset", "2"]],
    [
      "duplicate workspace",
      ["--workspace-id", "first", "--workspace-id", "second"],
    ],
    ["zero limit", ["--limit", "0"]],
    ["oversized limit", ["--limit", "101"]],
    ["negative offset", ["--offset", "-1"]],
    ["oversized offset", ["--offset", "10001"]],
    ["fractional number", ["--limit", "1.5"]],
    ["signed number", ["--offset", "+1"]],
    ["empty workspace", ["--workspace-id", ""]],
    ["invalid workspace", ["--workspace-id", "private workspace"]],
    ["oversized workspace", ["--workspace-id", "a".repeat(161)]],
    ["control character", ["--workspace-id", "workspace\u0000private"]],
  ])("rejects %s with a fixed non-reflective error", (_label, tokens) => {
    const reflected = tokens.join(" ");
    try {
      parseGatewayCliGuardrailsQuery(tokens);
      throw new Error("Expected guardrails query parsing to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(GatewayCliGuardrailsQueryError);
      expect((error as GatewayCliGuardrailsQueryError).code).toBe(
        "invalid_arguments",
      );
      expect((error as Error).message).toBe("Invalid guardrails arguments.");
      expect((error as Error).message).not.toContain(reflected);
    }
  });
});
