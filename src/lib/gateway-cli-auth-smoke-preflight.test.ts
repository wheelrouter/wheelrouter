import { describe, expect, it } from "vitest";

import {
  createGatewayCliAuthSmokePreflight,
  formatGatewayCliAuthSmokePreflight,
  inspectGatewayCliAuthSmokePreflight,
} from "./gateway-cli-auth-smoke-preflight";

describe("gateway CLI auth smoke preflight", () => {
  it("reports ready for available invited-account credentials without retaining them", () => {
    const email = "invited.operator@company.test";
    const password = "private-smoke-credential-42";
    const report = createGatewayCliAuthSmokePreflight({
      SMOKE_AUTH_EMAIL: email,
      SMOKE_AUTH_PASSWORD: password,
    });

    expect(report).toEqual({
      account_creation_attempted: false,
      auth_method: "credentials",
      auth_bypass_used: false,
      invalid_variables: [],
      invited_account_required: true,
      missing_variables: [],
      object: "gateway_cli_auth_smoke_preflight",
      status: "ready",
    });
    expect(Object.isFrozen(report)).toBe(true);
    expect(Object.isFrozen(report.missing_variables)).toBe(true);
    expect(Object.isFrozen(report.invalid_variables)).toBe(true);
    expect(JSON.stringify(report)).not.toContain(email);
    expect(JSON.stringify(report)).not.toContain(password);
  });

  it("accepts a secure absolute storage-state path without reading or retaining it", () => {
    const storageStatePath = "/secure/runtime/auth/invited-user.json";
    const report = createGatewayCliAuthSmokePreflight({
      SMOKE_AUTH_STORAGE_STATE: storageStatePath,
    });

    expect(report).toEqual({
      account_creation_attempted: false,
      auth_bypass_used: false,
      auth_method: "storage_state",
      invalid_variables: [],
      invited_account_required: true,
      missing_variables: [],
      object: "gateway_cli_auth_smoke_preflight",
      status: "ready",
    });
    expect(JSON.stringify(report)).not.toContain(storageStatePath);
    expect(formatGatewayCliAuthSmokePreflight(report)).toContain(
      "Accepted auth method: storage_state",
    );
  });

  it("blocks with only fixed names for absent environment values", () => {
    expect(createGatewayCliAuthSmokePreflight({})).toMatchObject({
      invalid_variables: [],
      missing_variables: ["SMOKE_AUTH_EMAIL", "SMOKE_AUTH_PASSWORD"],
      status: "blocked",
    });
    expect(
      createGatewayCliAuthSmokePreflight({
        SMOKE_AUTH_EMAIL: "invited.operator@company.test",
      }),
    ).toMatchObject({
      missing_variables: ["SMOKE_AUTH_PASSWORD"],
      status: "blocked",
    });
  });

  it.each([
    ["relative/storage-state.json"],
    [" /secure/storage-state.json"],
    ["/secure/storage-state.json\n"],
    ["/secure/replace-me.json"],
    ["/path/to/storage-state.json"],
    ["/${SMOKE_AUTH_STORAGE_STATE}"],
    ["/secure/state\u0000.json"],
    ["/" + "a".repeat(4_096)],
    [42],
  ] as const)(
    "rejects an unsafe storage-state path without retaining it",
    (value) => {
      const report = createGatewayCliAuthSmokePreflight({
        SMOKE_AUTH_STORAGE_STATE: value,
      });

      expect(report).toMatchObject({
        auth_method: null,
        invalid_variables: ["SMOKE_AUTH_STORAGE_STATE"],
        missing_variables: [],
        status: "blocked",
      });
      expect(JSON.stringify(report)).not.toContain(String(value));
    },
  );

  it("does not silently fall back when an explicit storage-state path is invalid", () => {
    expect(createGatewayCliAuthSmokePreflight({
      SMOKE_AUTH_STORAGE_STATE: "relative/state.json",
      SMOKE_AUTH_EMAIL: "invited.operator@company.test",
      SMOKE_AUTH_PASSWORD: "private-smoke-credential-42",
    })).toMatchObject({
      auth_method: null,
      invalid_variables: ["SMOKE_AUTH_STORAGE_STATE"],
      missing_variables: [],
      status: "blocked",
    });
  });

  it.each([
    ["SMOKE_AUTH_EMAIL", " email@company.test"],
    ["SMOKE_AUTH_EMAIL", "email@company.test\n"],
    ["SMOKE_AUTH_EMAIL", "not-an-email"],
    ["SMOKE_AUTH_EMAIL", "email@example.com"],
    ["SMOKE_AUTH_EMAIL", "user@example.org"],
    ["SMOKE_AUTH_EMAIL", "<invited-email>"],
    ["SMOKE_AUTH_PASSWORD", "password"],
    ["SMOKE_AUTH_PASSWORD", "${SMOKE_AUTH_PASSWORD}"],
    ["SMOKE_AUTH_PASSWORD", "private\u0000credential"],
    ["SMOKE_AUTH_PASSWORD", 42],
  ] as const)("rejects unsafe or placeholder %s values", (variable, value) => {
    const environment = {
      SMOKE_AUTH_EMAIL: "invited.operator@company.test",
      SMOKE_AUTH_PASSWORD: "private-smoke-credential-42",
      [variable]: value,
    };

    const report = inspectGatewayCliAuthSmokePreflight(environment);
    expect(report).toMatchObject({
      invalid_variables: [variable],
      missing_variables: [],
      status: "blocked",
    });
    expect(JSON.stringify(report)).not.toContain(String(value));
  });

  it("formats only fixed readiness and safety fields", () => {
    const ready = createGatewayCliAuthSmokePreflight({
      SMOKE_AUTH_EMAIL: "invited.operator@company.test",
      SMOKE_AUTH_PASSWORD: "private-smoke-credential-42",
    });
    expect(formatGatewayCliAuthSmokePreflight(ready)).toBe(
      "Auth smoke preflight: READY\n" +
        "Accepted auth method: credentials\n" +
        "Missing variables: none\n" +
        "Invalid variables: none\n" +
        "Invited account required: yes\n" +
        "Auth bypass used: no\n" +
        "Account creation attempted: no",
    );

    const blocked = createGatewayCliAuthSmokePreflight({
      SMOKE_AUTH_EMAIL: "email@example.com",
    });
    expect(formatGatewayCliAuthSmokePreflight(blocked)).toBe(
      "Auth smoke preflight: BLOCKED\n" +
        "Accepted auth method: none\n" +
        "Missing variables: SMOKE_AUTH_PASSWORD\n" +
        "Invalid variables: SMOKE_AUTH_EMAIL\n" +
        "Invited account required: yes\n" +
        "Auth bypass used: no\n" +
        "Account creation attempted: no",
    );

    const credential = "must-never-be-formatted";
    expect(() =>
      formatGatewayCliAuthSmokePreflight({
        ...ready,
        status: credential,
      } as unknown as typeof ready),
    ).toThrow("Invalid auth smoke preflight report.");
  });
});
