import { describe, expect, it } from "vitest";

import {
  assertOffSessionAutoTopUpWalletBounds,
  readOffSessionAutoTopUpConfig,
} from "./off-session-auto-top-up-config.server";

const acceptedTest = {
  OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF:
    "stripe:acceptance:test:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
  OFF_SESSION_AUTO_TOP_UP_ENABLED: "true",
  OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: "test",
};

describe("off-session auto top-up release configuration", () => {
  it("is independently disabled by default", () => {
    expect(readOffSessionAutoTopUpConfig("test", {})).toEqual({ enabled: false });
  });

  it("requires explicit environment-bound saved-card acceptance", () => {
    expect(() =>
      readOffSessionAutoTopUpConfig("test", {
        OFF_SESSION_AUTO_TOP_UP_ENABLED: "true",
      }),
    ).toThrow("OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT");
    expect(() =>
      readOffSessionAutoTopUpConfig("test", {
        ...acceptedTest,
        OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF: "pending",
      }),
    ).toThrow("completed acceptance evidence");
    expect(() =>
      readOffSessionAutoTopUpConfig("live", acceptedTest),
    ).toThrow("environments must match");
  });

  it("requires a second explicit live activation", () => {
    expect(() =>
      readOffSessionAutoTopUpConfig("live", {
        ...acceptedTest,
        OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: "live",
      }),
    ).toThrow("OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED=true");
  });

  it("accepts a fully evidenced test activation without secrets", () => {
    expect(readOffSessionAutoTopUpConfig("test", acceptedTest)).toMatchObject({
      acceptanceRef:
        "stripe:acceptance:test:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
      billingEnvironment: "test",
      enabled: true,
      managedNativeCheckout: { enabled: false },
    });
  });

  it.each([
    "offline/saved-card-off-session-2026-09-26",
    "acceptance/FIXTURE/saved-card-2026-09-26",
    "acceptance-simulation-saved-card-2026-09-26",
    "acceptance.synthetic.saved-card.2026-09-26",
    "accepted_offline/saved-card-2026-09-26",
    "acceptance/Accepted-Offline/saved-card-2026-09-26",
    "stripe:test:prepared:saved-card-off-session:v1:0123456789abcdef0123456789abcdef",
    "stripe-test-bootstrap:saved-card-2026-09-26",
  ])("rejects non-runtime acceptance evidence %s", (acceptanceRef) => {
    expect(() =>
      readOffSessionAutoTopUpConfig("test", {
        ...acceptedTest,
        OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF: acceptanceRef,
      }),
    ).toThrow("completed acceptance evidence");
  });

  it.each([
    "stripe:acceptance:test:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
    "stripe:acceptance:live:saved-card-off-session:v1:bcdefghijklmnopqrstuvwxyza",
  ])("preserves valid real acceptance reference %s", (acceptanceRef) => {
    const billingEnvironment = acceptanceRef.includes(":live:")
      ? "live"
      : "test";
    expect(
      readOffSessionAutoTopUpConfig(billingEnvironment, {
        ...acceptedTest,
        OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF: acceptanceRef,
        OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: billingEnvironment,
        OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED:
          billingEnvironment === "live" ? "true" : undefined,
      }),
    ).toMatchObject({ acceptanceRef, billingEnvironment, enabled: true });
  });

  it("binds managed native Checkout to the same saved-card evidence", () => {
    const managed = {
      ...acceptedTest,
      MANAGED_NATIVE_CHECKOUT_ENABLED: "true",
      MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF:
        "stripe:acceptance:test:native-checkout:v1:bcdefghijklmnopqrstuvwxyza",
      MANAGED_SAVED_CARD_ACCEPTANCE_REF:
        "stripe:acceptance:test:saved-card-off-session:v1:cdefghijklmnopqrstuvwxyzab",
      SUB2API_MANAGED_ADMIN_KEY: "fixture-admin",
      SUB2API_MANAGED_API_BASE_URL: "http://127.0.0.1:8091/api/v1",
      SUB2API_MANAGED_ENABLED: "true",
      SUB2API_MANAGED_ENVIRONMENT: "test",
      SUB2API_MANAGED_GROUP_ID: "2",
      SUB2API_MANAGED_INSTANCE_ID: "sandbox-checkout",
      SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: "1000000",
      SUB2API_MANAGED_SANDBOX: "isolated",
      SUB2API_MANAGED_SECRET:
        "fixture-encryption-secret-at-least-32-characters",
    };
    expect(() => readOffSessionAutoTopUpConfig("test", managed)).toThrow(
      "same saved-card acceptance",
    );
    expect(
      readOffSessionAutoTopUpConfig("test", {
        ...managed,
        MANAGED_SAVED_CARD_ACCEPTANCE_REF:
          acceptedTest.OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF,
      }),
    ).toMatchObject({
      enabled: true,
      managedNativeCheckout: { enabled: true },
    });
  });

  it("rejects unsafe wallet amount and threshold boundaries", () => {
    expect(() =>
      assertOffSessionAutoTopUpWalletBounds({
        amountMicroUsd: 999_999,
        lowBalanceAlertMicroUsd: 0,
      }),
    ).toThrow("auto top-up amount");
    expect(() =>
      assertOffSessionAutoTopUpWalletBounds({
        amountMicroUsd: 1_000_001,
        lowBalanceAlertMicroUsd: 0,
      }),
    ).toThrow("exact USD-cent");
    expect(() =>
      assertOffSessionAutoTopUpWalletBounds({
        amountMicroUsd: 1_000_000,
        lowBalanceAlertMicroUsd: 10_000_000_001,
      }),
    ).toThrow("low-balance threshold");
    expect(() =>
      assertOffSessionAutoTopUpWalletBounds({
        amountMicroUsd: 1_000_000,
        lowBalanceAlertMicroUsd: 0,
      }),
    ).not.toThrow();
  });
});
