import { describe, expect, it } from "vitest";
import { readManagedNativeCheckoutConfig } from "./managed-native-checkout-config.server";

const managed = {
  SUB2API_MANAGED_ENABLED: "true",
  SUB2API_MANAGED_ENVIRONMENT: "test",
  SUB2API_MANAGED_INSTANCE_ID: "sandbox-checkout",
  SUB2API_MANAGED_API_BASE_URL: "http://127.0.0.1:8091/api/v1",
  SUB2API_MANAGED_ADMIN_KEY: "fixture-admin",
  SUB2API_MANAGED_SECRET: "fixture-encryption-secret-at-least-32-characters",
  SUB2API_MANAGED_GROUP_ID: "2",
  SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: "1000000",
  SUB2API_MANAGED_SANDBOX: "isolated",
};

const accepted = {
  ...managed,
  MANAGED_NATIVE_CHECKOUT_ENABLED: "true",
  MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF:
    "stripe:acceptance:test:native-checkout:v1:bcdefghijklmnopqrstuvwxyza",
  MANAGED_SAVED_CARD_ACCEPTANCE_REF:
    "stripe:acceptance:test:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
};

describe("managed native Checkout release configuration", () => {
  it("keeps ordinary Checkout on WheelRouter when only managed inference is enabled", () => {
    expect(readManagedNativeCheckoutConfig("test", managed)).toEqual({
      enabled: false,
    });
  });

  it("stays disabled by default without parsing acceptance placeholders", () => {
    expect(
      readManagedNativeCheckoutConfig("test", {
        MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF: "replace-with-evidence",
        MANAGED_SAVED_CARD_ACCEPTANCE_REF: "replace-with-evidence",
      }),
    ).toEqual({ enabled: false });
  });

  it("requires managed core plus both completed acceptance references", () => {
    expect(() =>
      readManagedNativeCheckoutConfig("test", {
        MANAGED_NATIVE_CHECKOUT_ENABLED: "true",
      }),
    ).toThrow("SUB2API_MANAGED_ENABLED=true");

    for (const missing of [
      "MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF",
      "MANAGED_SAVED_CARD_ACCEPTANCE_REF",
    ] as const) {
      const environment = { ...accepted };
      delete environment[missing];
      expect(() => readManagedNativeCheckoutConfig("test", environment)).toThrow(
        missing,
      );
    }
  });

  it.each([
    "pending",
    "replace-with-evidence",
    "too short",
    "proof\nforged",
    "stripe:test:prepared:saved-card-off-session:v1:0123456789abcdef0123456789abcdef",
    "stripe-test-bootstrap:saved-card-2026-09-26",
  ])(
    "rejects invalid acceptance evidence %j",
    (reference) => {
      expect(() =>
        readManagedNativeCheckoutConfig("test", {
          ...accepted,
          MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF: reference,
        }),
      ).toThrow("completed acceptance evidence");
    },
  );

  it("requires Stripe billing and native ledger environments to match", () => {
    expect(() => readManagedNativeCheckoutConfig("live", accepted)).toThrow(
      "environments must match",
    );
  });

  it("does not accept one artifact as proof of both release gates", () => {
    expect(() =>
      readManagedNativeCheckoutConfig("test", {
        ...accepted,
        MANAGED_SAVED_CARD_ACCEPTANCE_REF:
          accepted.MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF,
      }),
    ).toThrow("saved-card-off-session");
  });

  it("returns the immutable native target only after every gate passes", () => {
    const config = readManagedNativeCheckoutConfig("test", accepted);
    expect(config).toMatchObject({
      enabled: true,
      nativeCheckoutAcceptanceRef:
        "stripe:acceptance:test:native-checkout:v1:bcdefghijklmnopqrstuvwxyza",
      savedCardAcceptanceRef:
        "stripe:acceptance:test:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
      core: { instanceId: "sandbox-checkout", environment: "test" },
    });
  });

  it.each(["1", "yes", "enabled"])(
    "rejects ambiguous activation value %s",
    (enabled) => {
      expect(() =>
        readManagedNativeCheckoutConfig("test", {
          MANAGED_NATIVE_CHECKOUT_ENABLED: enabled,
        }),
      ).toThrow("must be true or false");
    },
  );
});
