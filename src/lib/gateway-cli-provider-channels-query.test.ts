import { describe, expect, it } from "vitest";

import {
  buildGatewayCliProviderChannelsPath,
  GatewayCliProviderChannelsQueryError,
  parseGatewayCliProviderChannelsQuery,
} from "./gateway-cli-provider-channels-query";

describe("gateway CLI provider-channels query", () => {
  it("accepts the endpoint's queryless contract and builds its absolute API path", () => {
    const query = parseGatewayCliProviderChannelsQuery([]);

    expect(query).toEqual({});
    expect(Object.isFrozen(query)).toBe(true);
    expect(buildGatewayCliProviderChannelsPath(query)).toBe(
      "/api/v1/provider-channels",
    );
  });

  it.each([
    ["unknown filter", ["--status", "enabled"]],
    ["unsupported pagination", ["--limit", "10"]],
    ["positional input", ["openai"]],
    ["control character", ["--provider\u0000private"]],
  ])("rejects %s with a fixed non-reflective error", (_label, tokens) => {
    const reflected = tokens.join(" ");
    try {
      parseGatewayCliProviderChannelsQuery(tokens);
      throw new Error("Expected provider-channels query parsing to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(GatewayCliProviderChannelsQueryError);
      expect((error as GatewayCliProviderChannelsQueryError).code).toBe(
        "invalid_arguments",
      );
      expect((error as Error).message).toBe(
        "Invalid provider-channels arguments.",
      );
      expect((error as Error).message).not.toContain(reflected);
    }
  });
});
