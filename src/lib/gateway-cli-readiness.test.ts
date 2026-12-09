import { describe, expect, it } from "vitest";

import {
  buildGatewayCliReadinessPath,
  parseGatewayCliReadinessResponse,
} from "./gateway-cli-readiness";

describe("gateway CLI readiness", () => {
  it("targets the public deployment readiness endpoint", () => {
    expect(buildGatewayCliReadinessPath()).toBe("/api/readiness");
  });

  it("parses and freezes a ready response", () => {
    const response = parseGatewayCliReadinessResponse({
      checked_at: "2026-09-25T01:00:00.000Z",
      checks: { database: "ready", server: "ready" },
      commit: "0123456789abcdef0123456789abcdef01234567",
      object: "deployment_readiness",
      status: "ready",
    });

    expect(response).toEqual({
      checked_at: "2026-09-25T01:00:00.000Z",
      checks: { database: "ready", server: "ready" },
      commit: "0123456789abcdef0123456789abcdef01234567",
      object: "deployment_readiness",
      status: "ready",
    });
    expect(Object.isFrozen(response)).toBe(true);
    expect(Object.isFrozen(response.checks)).toBe(true);
  });

  it("accepts the bounded unavailable response and a missing deployment commit", () => {
    expect(
      parseGatewayCliReadinessResponse({
        checked_at: "2026-09-25T01:00:00+00:00",
        checks: { database: "unavailable", server: "ready" },
        commit: null,
        object: "deployment_readiness",
        status: "unavailable",
      }),
    ).toMatchObject({
      checks: { database: "unavailable", server: "ready" },
      commit: null,
      status: "unavailable",
    });
  });

  it("keeps only the documented safe fields", () => {
    const response = parseGatewayCliReadinessResponse({
      checked_at: "2026-09-25T01:00:00.000Z",
      checks: {
        database: "ready",
        server: "ready",
        connection_string: "postgres://user:password@internal/database",
        internal_error: "password leaked",
      },
      commit: null,
      credentials: { token: "secret" },
      internal_error: "database host is private",
      object: "deployment_readiness",
      status: "ready",
      unknown: "not returned",
    });

    expect(response).toEqual({
      checked_at: "2026-09-25T01:00:00.000Z",
      checks: { database: "ready", server: "ready" },
      commit: null,
      object: "deployment_readiness",
      status: "ready",
    });
    expect(JSON.stringify(response)).not.toMatch(
      /connection|credential|error|password|secret|unknown/i,
    );
  });

  it.each([
    null,
    [],
    {},
    {
      checked_at: "not-a-date",
      checks: { database: "ready", server: "ready" },
      commit: null,
      object: "deployment_readiness",
      status: "ready",
    },
    {
      checked_at: "2026-09-25T01:00:00.000Z",
      checks: { database: "ready", server: "ready" },
      commit: "https://internal.example/secret",
      object: "deployment_readiness",
      status: "ready",
    },
    {
      checked_at: "2026-09-25T01:00:00.000Z",
      checks: { database: "unavailable", server: "ready" },
      commit: null,
      object: "deployment_readiness",
      status: "ready",
    },
    {
      checked_at: "2026-09-25T01:00:00.000Z",
      checks: { database: "ready", server: "starting" },
      commit: null,
      object: "deployment_readiness",
      status: "ready",
    },
  ])("rejects an invalid or inconsistent response", (input) => {
    expect(() => parseGatewayCliReadinessResponse(input)).toThrow(
      "Gateway returned an invalid readiness response.",
    );
  });

  it("rejects accessors and proxies without invoking them", () => {
    let getterCalls = 0;
    const accessor = Object.defineProperty({}, "object", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "deployment_readiness";
      },
    });

    expect(() => parseGatewayCliReadinessResponse(accessor)).toThrow();
    expect(getterCalls).toBe(0);
    expect(() => parseGatewayCliReadinessResponse(new Proxy({}, {}))).toThrow();
  });
});
