import { describe, expect, it } from "vitest";
import { readManagedRecoveryConfig } from "./managed-recovery-config";

const secret = "scheduler-secret-with-more-than-32-characters";

describe("managed recovery scheduler configuration", () => {
  it("is disabled by default and does not trust an example secret", () => {
    expect(readManagedRecoveryConfig({})).toEqual({ enabled: false });
    expect(
      readManagedRecoveryConfig({
        MANAGED_RECOVERY_ENABLED: "false",
        MANAGED_RECOVERY_SECRET: "replace-with-an-example-secret-long-enough",
      }),
    ).toEqual({ enabled: false });
  });

  it("requires managed core and a non-placeholder secret when enabled", () => {
    expect(() =>
      readManagedRecoveryConfig({
        MANAGED_RECOVERY_ENABLED: "true",
        MANAGED_RECOVERY_SECRET: secret,
      }),
    ).toThrow("SUB2API_MANAGED_ENABLED=true");

    expect(() =>
      readManagedRecoveryConfig({
        MANAGED_RECOVERY_ENABLED: "true",
        SUB2API_MANAGED_ENABLED: "true",
        MANAGED_RECOVERY_SECRET:
          "replace-with-a-production-secret-that-is-long",
      }),
    ).toThrow("non-placeholder secret");
  });

  it("returns only a bounded batch for a valid enabled configuration", () => {
    expect(
      readManagedRecoveryConfig({
        MANAGED_RECOVERY_ENABLED: "true",
        SUB2API_MANAGED_ENABLED: "true",
        MANAGED_RECOVERY_SECRET: secret,
        MANAGED_RECOVERY_BATCH_LIMIT: "12",
      }),
    ).toEqual({ enabled: true, secret, batchLimit: 12 });
  });

  it.each(["0", "51", "1.5", "all"])(
    "rejects unsafe batch limit %s",
    (batchLimit) => {
      expect(() =>
        readManagedRecoveryConfig({
          MANAGED_RECOVERY_ENABLED: "true",
          SUB2API_MANAGED_ENABLED: "true",
          MANAGED_RECOVERY_SECRET: secret,
          MANAGED_RECOVERY_BATCH_LIMIT: batchLimit,
        }),
      ).toThrow("MANAGED_RECOVERY_BATCH_LIMIT");
    },
  );

  it.each(["yes", "1", "enabled"])(
    "rejects ambiguous enable value %s",
    (enabled) => {
      expect(() =>
        readManagedRecoveryConfig({ MANAGED_RECOVERY_ENABLED: enabled }),
      ).toThrow("MANAGED_RECOVERY_ENABLED must be true or false");
    },
  );
});
