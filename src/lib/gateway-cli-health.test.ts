import { describe, expect, it } from "vitest";

import {
  buildGatewayCliHealthPath,
  parseGatewayCliHealthResponse,
} from "./gateway-cli-health";

const checkedAt = "2026-09-25T01:05:26.631Z";
const commit = "0123456789abcdef0123456789abcdef01234567";

function response(overrides: Record<string, unknown> = {}) {
  return {
    checked_at: checkedAt,
    commit,
    object: "deployment_liveness",
    status: "ok",
    ...overrides,
  };
}

describe("gateway CLI health", () => {
  it("targets the public liveness endpoint without query parameters", () => {
    expect(buildGatewayCliHealthPath()).toBe("/api/health");
  });

  it("parses and freezes the actual liveness contract", () => {
    const result = parseGatewayCliHealthResponse(response());

    expect(result).toEqual({
      checked_at: checkedAt,
      commit,
      object: "deployment_liveness",
      status: "ok",
    });
    expect(Object.isFrozen(result)).toBe(true);
  });

  it("accepts a missing deployment commit", () => {
    expect(parseGatewayCliHealthResponse(response({ commit: null }))).toEqual({
      checked_at: checkedAt,
      commit: null,
      object: "deployment_liveness",
      status: "ok",
    });
  });

  it("returns only allowlisted fields and excludes private diagnostics", () => {
    const result = parseGatewayCliHealthResponse(
      response({
        config: { database_url: "postgres://user:password@private/db" },
        database_url: "postgres://user:password@private/db",
        raw_error: "connection failed for private.internal",
        secret: "private-token",
        unknown: { nested: "private" },
      }),
    );

    expect(result).toEqual({
      checked_at: checkedAt,
      commit,
      object: "deployment_liveness",
      status: "ok",
    });
    expect(JSON.stringify(result)).not.toMatch(
      /config|database|error|password|private|secret|unknown/i,
    );
  });

  it.each([
    null,
    [],
    {},
    response({ object: "deployment_readiness" }),
    response({ status: "ready" }),
    response({ checked_at: "2026-02-30T01:05:26.631Z" }),
    response({ checked_at: "2026-09-25T01:05:26Z" }),
    response({ commit: "main" }),
    response({ commit: "a".repeat(65) }),
  ])("rejects invalid or unknown response structures", (input) => {
    expect(() => parseGatewayCliHealthResponse(input)).toThrow(
      "Invalid health response",
    );
  });

  it("rejects accessors without executing them", () => {
    let getterCalls = 0;
    const hostile = response();
    Object.defineProperty(hostile, "raw_error", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private failure";
      },
    });

    expect(() => parseGatewayCliHealthResponse(hostile)).toThrow(
      "Invalid health response",
    );
    expect(getterCalls).toBe(0);
  });

  it("rejects proxies without invoking their traps", () => {
    let trapCalls = 0;
    const target = response();
    const hostile = new Proxy(target, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(target);
      },
    });

    expect(() => parseGatewayCliHealthResponse(hostile)).toThrow(
      "Invalid health response",
    );
    expect(trapCalls).toBe(0);
  });
});
