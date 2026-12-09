import { describe, expect, it } from "vitest";

import {
  createGatewayCliBillingProductionPreflight,
  inspectGatewayCliBillingProductionPreflight,
} from "./gateway-cli-billing-production-preflight";

const acceptanceRef =
  "stripe:acceptance:test:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz";
const stripeKey = "sk_test_private_preflight_key_2026";
const liveStripeKey = "sk_live_private_preflight_key_2026";

const managedCore = {
  SUB2API_MANAGED_ADMIN_KEY: "private-managed-admin-key",
  SUB2API_MANAGED_API_BASE_URL: "http://127.0.0.1:8091/api/v1",
  SUB2API_MANAGED_ENABLED: "true",
  SUB2API_MANAGED_ENVIRONMENT: "test",
  SUB2API_MANAGED_GROUP_ID: "2",
  SUB2API_MANAGED_INSTANCE_ID: "sandbox-billing-preflight",
  SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: "1000000",
  SUB2API_MANAGED_SANDBOX: "isolated",
  SUB2API_MANAGED_SECRET: "private-encryption-secret-at-least-32-characters",
};

const enabledEnvironment = {
  ...managedCore,
  BILLING_ENVIRONMENT: "test",
  MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF:
    "stripe:acceptance:test:native-checkout:v1:bcdefghijklmnopqrstuvwxyza",
  MANAGED_NATIVE_CHECKOUT_ENABLED: "true",
  MANAGED_SAVED_CARD_ACCEPTANCE_REF: acceptanceRef,
  OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF: acceptanceRef,
  OFF_SESSION_AUTO_TOP_UP_ENABLED: "true",
  OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: "test",
  STRIPE_SECRET_KEY: stripeKey,
};

describe("Gateway CLI billing production preflight", () => {
  it("reports default-off billing features as safely disabled without requiring Stripe", () => {
    expect(createGatewayCliBillingProductionPreflight({})).toEqual({
      blocker_codes: [],
      managed_native_checkout_enabled: false,
      off_session_auto_top_up_enabled: false,
      status: "safe-disabled",
      stripe_operations_performed: false,
    });
  });

  it("composes both existing readers for a fully configured offline report", () => {
    const report = inspectGatewayCliBillingProductionPreflight(
      enabledEnvironment,
    );

    expect(report).toEqual({
      blocker_codes: [],
      managed_native_checkout_enabled: true,
      off_session_auto_top_up_enabled: true,
      status: "ready",
      stripe_operations_performed: false,
    });
    expect(Object.isFrozen(report)).toBe(true);
    expect(Object.isFrozen(report.blocker_codes)).toBe(true);
  });

  it("blocks enabled flows when Stripe is unavailable without attempting Stripe", () => {
    const { STRIPE_SECRET_KEY: _, ...withoutStripe } = enabledEnvironment;

    expect(createGatewayCliBillingProductionPreflight(withoutStripe)).toEqual({
      blocker_codes: ["stripe_secret_key_missing"],
      managed_native_checkout_enabled: true,
      off_session_auto_top_up_enabled: true,
      status: "blocked",
      stripe_operations_performed: false,
    });
  });

  it("accepts an enabled live flow only with a bounded live Stripe key", () => {
    const report = createGatewayCliBillingProductionPreflight({
      ...enabledEnvironment,
      BILLING_ENVIRONMENT: "live",
      MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF:
        "stripe:acceptance:live:native-checkout:v1:bcdefghijklmnopqrstuvwxyza",
      MANAGED_SAVED_CARD_ACCEPTANCE_REF:
        "stripe:acceptance:live:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
      OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF:
        "stripe:acceptance:live:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
      OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: "live",
      OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED: "true",
      STRIPE_SECRET_KEY: liveStripeKey,
      SUB2API_MANAGED_ENVIRONMENT: "live",
    });

    expect(report).toEqual({
      blocker_codes: [],
      managed_native_checkout_enabled: true,
      off_session_auto_top_up_enabled: true,
      status: "ready",
      stripe_operations_performed: false,
    });
  });

  it.each([
    ["wrong environment test key", liveStripeKey],
    ["leading whitespace", ` ${stripeKey}`],
    ["embedded whitespace", "sk_test_private preflight key"],
    ["control character", `${stripeKey}\u0000`],
    ["placeholder", "sk_test_replace_with_real_key_2026"],
    ["unsupported prefix", "rk_test_private_preflight_key_2026"],
    ["too short", "sk_test_short"],
    ["too long", `sk_test_${"a".repeat(249)}`],
  ])("blocks an enabled test flow for %s without reflecting the key", (_, key) => {
    const report = createGatewayCliBillingProductionPreflight({
      ...enabledEnvironment,
      STRIPE_SECRET_KEY: key,
    });

    expect(report).toEqual({
      blocker_codes: ["stripe_secret_key_invalid"],
      managed_native_checkout_enabled: true,
      off_session_auto_top_up_enabled: true,
      status: "blocked",
      stripe_operations_performed: false,
    });
    expect(JSON.stringify(report)).not.toContain(key);
  });

  it("rejects a test Stripe key for an enabled live flow without reflecting it", () => {
    const report = createGatewayCliBillingProductionPreflight({
      ...enabledEnvironment,
      BILLING_ENVIRONMENT: "live",
      MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF:
        "stripe:acceptance:live:native-checkout:v1:bcdefghijklmnopqrstuvwxyza",
      MANAGED_SAVED_CARD_ACCEPTANCE_REF:
        "stripe:acceptance:live:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
      OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF:
        "stripe:acceptance:live:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
      OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: "live",
      OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED: "true",
      STRIPE_SECRET_KEY: stripeKey,
      SUB2API_MANAGED_ENVIRONMENT: "live",
    });

    expect(report.blocker_codes).toEqual(["stripe_secret_key_invalid"]);
    expect(report.status).toBe("blocked");
    expect(JSON.stringify(report)).not.toContain(stripeKey);
  });

  it("maps reader failures to fixed blocker codes without reflecting values", () => {
    const privateInvalidValue = "private-invalid\nenvironment-value";
    const report = createGatewayCliBillingProductionPreflight({
      ...enabledEnvironment,
      MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF: privateInvalidValue,
      OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF: privateInvalidValue,
      STRIPE_SECRET_KEY: stripeKey,
    });
    const serialized = JSON.stringify(report);

    expect(report).toEqual({
      blocker_codes: [
        "managed_native_checkout_invalid",
        "off_session_auto_top_up_invalid",
      ],
      managed_native_checkout_enabled: true,
      off_session_auto_top_up_enabled: true,
      status: "blocked",
      stripe_operations_performed: false,
    });
    for (const secret of [
      privateInvalidValue,
      acceptanceRef,
      stripeKey,
      managedCore.SUB2API_MANAGED_ADMIN_KEY,
      managedCore.SUB2API_MANAGED_SECRET,
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("uses a fixed blocker for an invalid billing environment", () => {
    const report = createGatewayCliBillingProductionPreflight({
      BILLING_ENVIRONMENT: "private-invalid-billing-environment",
    });

    expect(report).toEqual({
      blocker_codes: ["invalid_billing_environment"],
      managed_native_checkout_enabled: false,
      off_session_auto_top_up_enabled: false,
      status: "blocked",
      stripe_operations_performed: false,
    });
    expect(JSON.stringify(report)).not.toContain("private-invalid");
  });

  it("keeps disabled sibling placeholders out of the enabled flow", () => {
    expect(
      createGatewayCliBillingProductionPreflight({
        MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF: "private-placeholder",
        OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF: "private-placeholder",
      }),
    ).toMatchObject({
      blocker_codes: [],
      status: "safe-disabled",
      stripe_operations_performed: false,
    });
  });

  it("ignores a disabled sibling placeholder while validating the enabled flow", () => {
    expect(
      createGatewayCliBillingProductionPreflight({
        ...enabledEnvironment,
        MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF: "private-placeholder",
        MANAGED_NATIVE_CHECKOUT_ENABLED: "false",
      }),
    ).toEqual({
      blocker_codes: [],
      managed_native_checkout_enabled: false,
      off_session_auto_top_up_enabled: true,
      status: "ready",
      stripe_operations_performed: false,
    });
  });

  it("ignores a placeholder Stripe key while every billing flow is disabled", () => {
    expect(
      createGatewayCliBillingProductionPreflight({
        STRIPE_SECRET_KEY: "sk_live_placeholder-do-not-use",
      }),
    ).toEqual({
      blocker_codes: [],
      managed_native_checkout_enabled: false,
      off_session_auto_top_up_enabled: false,
      status: "safe-disabled",
      stripe_operations_performed: false,
    });
  });
});
