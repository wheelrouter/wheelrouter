import { describe, expect, it } from "vitest";

import {
  evaluateManagedRecoveryRemoteAuthorization,
  MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS,
  MANAGED_RECOVERY_REMOTE_AUTHORIZATION_VALUE,
} from "./managed-recovery-remote-authorization";

const credentials = "recovery-user:do-not-disclose";

function evaluate(
  overrides: Partial<Parameters<typeof evaluateManagedRecoveryRemoteAuthorization>[0]> = {},
) {
  return evaluateManagedRecoveryRemoteAuthorization({
    databaseUrl: `postgresql://${credentials}@recovery.example.com:5432/gateway`,
    expectedRemoteHost: "recovery.example.com",
    remoteAuthorization: MANAGED_RECOVERY_REMOTE_AUTHORIZATION_VALUE,
    ...overrides,
  });
}

describe("evaluateManagedRecoveryRemoteAuthorization", () => {
  it.each([undefined, null, "", "   "])("fails closed for a missing DATABASE_URL: %s", databaseUrl => {
    const result = evaluate({ databaseUrl });

    expect(result).toEqual({
      allowed: false,
      blocker: MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS.databaseUrlMissing,
      hostname: null,
      target: "invalid",
    });
  });

  it.each([
    "not a url",
    "https://recovery.example.com/gateway",
    "postgresql:///gateway",
  ])("fails closed for a malformed or non-PostgreSQL DATABASE_URL: %s", databaseUrl => {
    const result = evaluate({ databaseUrl });

    expect(result.blocker).toBe(
      MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS.databaseUrlInvalid,
    );
    expect(result).toMatchObject({ allowed: false, hostname: null, target: "invalid" });
  });

  it.each([
    ["localhost", "localhost"],
    ["127.0.0.1", "127.0.0.1"],
    ["[::1]", "[::1]"],
  ])("allows loopback host %s without remote authorization", (urlHost, hostname) => {
    const result = evaluate({
      databaseUrl: `postgresql://${credentials}@${urlHost}:5432/gateway`,
      expectedRemoteHost: undefined,
      remoteAuthorization: undefined,
    });

    expect(result).toEqual({ allowed: true, blocker: null, hostname, target: "loopback" });
  });

  it.each([undefined, null, "", "wrong", " apply-approved-managed-recovery "])(
    "blocks a remote target without the exact authorization token: %s",
    remoteAuthorization => {
      const result = evaluate({ remoteAuthorization });

      expect(result.blocker).toBe(
        MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS.remoteAuthorizationRequired,
      );
      expect(result.allowed).toBe(false);
    },
  );

  it.each([undefined, null, "", "other.example.com"])(
    "blocks a remote target when the expected host is missing or different: %s",
    expectedRemoteHost => {
      const result = evaluate({ expectedRemoteHost });

      expect(result.blocker).toBe(
        MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS.expectedRemoteHostMismatch,
      );
      expect(result.allowed).toBe(false);
    },
  );

  it("normalizes remote hostname case and trims the expected host", () => {
    const result = evaluate({
      databaseUrl: `postgresql://${credentials}@Recovery.Example.COM:5432/gateway`,
      expectedRemoteHost: "  RECOVERY.EXAMPLE.COM  ",
    });

    expect(result).toEqual({
      allowed: true,
      blocker: null,
      hostname: "recovery.example.com",
      target: "remote",
    });
  });

  it("returns frozen results and fixed frozen blocker objects", () => {
    const allowed = evaluate();
    const blocked = evaluate({ remoteAuthorization: undefined });

    expect(Object.isFrozen(allowed)).toBe(true);
    expect(Object.isFrozen(blocked)).toBe(true);
    expect(Object.isFrozen(blocked.blocker)).toBe(true);
  });

  it("never returns the URL, username, or password", () => {
    const serializedResults = [
      evaluate(),
      evaluate({ expectedRemoteHost: "wrong.example.com" }),
      evaluate({ databaseUrl: "not a url" }),
    ].map(result => JSON.stringify(result));

    for (const serialized of serializedResults) {
      expect(serialized).not.toContain("recovery-user");
      expect(serialized).not.toContain("do-not-disclose");
      expect(serialized).not.toContain("postgresql://");
    }
  });
});
