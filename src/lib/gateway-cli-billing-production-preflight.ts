import { readManagedNativeCheckoutConfig } from "./managed-native-checkout-config.server";
import { readOffSessionAutoTopUpConfig } from "./off-session-auto-top-up-config.server";

type Environment = Readonly<Record<string, string | undefined>>;

export type GatewayCliBillingProductionPreflightBlocker =
  | "invalid_billing_environment"
  | "managed_native_checkout_invalid"
  | "off_session_auto_top_up_invalid"
  | "stripe_secret_key_invalid"
  | "stripe_secret_key_missing";

export type GatewayCliBillingProductionPreflight = Readonly<{
  blocker_codes: ReadonlyArray<GatewayCliBillingProductionPreflightBlocker>;
  managed_native_checkout_enabled: boolean;
  off_session_auto_top_up_enabled: boolean;
  status: "blocked" | "ready" | "safe-disabled";
  stripe_operations_performed: false;
}>;

/**
 * Validates the two production billing feature gates from caller-supplied
 * configuration. This function is intentionally offline: it does not create a
 * Stripe client or attempt Checkout, setup, or PaymentIntent operations.
 */
export function createGatewayCliBillingProductionPreflight(
  environment: Environment,
): GatewayCliBillingProductionPreflight {
  const managedNativeCheckoutEnabled = isExplicitlyEnabled(
    environment.MANAGED_NATIVE_CHECKOUT_ENABLED,
  );
  const offSessionAutoTopUpEnabled = isExplicitlyEnabled(
    environment.OFF_SESSION_AUTO_TOP_UP_ENABLED,
  );
  const blockerCodes: GatewayCliBillingProductionPreflightBlocker[] = [];
  const billingEnvironment = readBillingEnvironment(
    environment.BILLING_ENVIRONMENT,
  );

  if (billingEnvironment === null) {
    blockerCodes.push("invalid_billing_environment");
  } else {
    try {
      readManagedNativeCheckoutConfig(billingEnvironment, environment);
    } catch {
      blockerCodes.push("managed_native_checkout_invalid");
    }

    try {
      readOffSessionAutoTopUpConfig(billingEnvironment, environment);
    } catch {
      blockerCodes.push("off_session_auto_top_up_invalid");
    }
  }

  const hasEnabledBillingFlow =
    managedNativeCheckoutEnabled || offSessionAutoTopUpEnabled;
  if (hasEnabledBillingFlow && billingEnvironment !== null) {
    const stripeSecretKeyStatus = inspectStripeSecretKey(
      environment.STRIPE_SECRET_KEY,
      billingEnvironment,
    );
    if (stripeSecretKeyStatus === "missing") {
      blockerCodes.push("stripe_secret_key_missing");
    } else if (stripeSecretKeyStatus === "invalid") {
      blockerCodes.push("stripe_secret_key_invalid");
    }
  }

  const blocker_codes = Object.freeze(blockerCodes);
  const status =
    blocker_codes.length > 0
      ? ("blocked" as const)
      : hasEnabledBillingFlow
        ? ("ready" as const)
        : ("safe-disabled" as const);
  return Object.freeze({
    blocker_codes,
    managed_native_checkout_enabled: managedNativeCheckoutEnabled,
    off_session_auto_top_up_enabled: offSessionAutoTopUpEnabled,
    status,
    stripe_operations_performed: false as const,
  });
}

export const inspectGatewayCliBillingProductionPreflight =
  createGatewayCliBillingProductionPreflight;

function readBillingEnvironment(
  value: string | undefined,
): "test" | "live" | null {
  const normalized = value?.trim();
  if (normalized === undefined || normalized === "" || normalized === "test") {
    return "test";
  }
  return normalized === "live" ? "live" : null;
}

function isExplicitlyEnabled(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === "true";
}

const STRIPE_SECRET_KEY_MIN_LENGTH = 16;
const STRIPE_SECRET_KEY_MAX_LENGTH = 256;
const STRIPE_SECRET_KEY_PLACEHOLDER =
  /(?:change[-_]?me|dummy|example|fake|fixture|pending|placeholder|replace[-_](?:me|with)|todo|your[-_]?key)/i;

function inspectStripeSecretKey(
  value: string | undefined,
  billingEnvironment: "test" | "live",
): "invalid" | "missing" | null {
  if (value === undefined || value === "") return "missing";

  const expectedPrefix =
    billingEnvironment === "test" ? "sk_test_" : "sk_live_";
  if (
    value.length < STRIPE_SECRET_KEY_MIN_LENGTH ||
    value.length > STRIPE_SECRET_KEY_MAX_LENGTH ||
    !value.startsWith(expectedPrefix) ||
    !/^[A-Za-z0-9_]+$/.test(value) ||
    /[\s\p{Cc}]/u.test(value) ||
    STRIPE_SECRET_KEY_PLACEHOLDER.test(value)
  ) {
    return "invalid";
  }

  return null;
}
