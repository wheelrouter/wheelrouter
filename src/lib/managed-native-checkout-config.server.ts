import {
  readManagedCoreConfig,
  type ManagedCoreConfig,
} from "./sub2api-managed-client.server";
import { readCompletedStripeAcceptanceRef } from "./stripe-acceptance-evidence";

type Environment = Readonly<Record<string, string | undefined>>;

export type ManagedNativeCheckoutConfig =
  | { enabled: false }
  | {
      enabled: true;
      core: ManagedCoreConfig;
      nativeCheckoutAcceptanceRef: string;
      savedCardAcceptanceRef: string;
    };


/**
 * Managed inference and managed payment ownership are separate release
 * capabilities. A configured native core must never silently redirect a
 * normal Stripe Checkout order away from the WheelRouter ledger.
 */
export function readManagedNativeCheckoutConfig(
  billingEnvironment: "test" | "live",
  environment: Environment = process.env,
): ManagedNativeCheckoutConfig {
  const enabled = readBoolean(
    environment.MANAGED_NATIVE_CHECKOUT_ENABLED,
    "MANAGED_NATIVE_CHECKOUT_ENABLED",
  );
  if (!enabled) return { enabled: false };

  const core = readManagedCoreConfig(environment);
  if (!core) {
    throw new Error(
      "MANAGED_NATIVE_CHECKOUT_ENABLED requires SUB2API_MANAGED_ENABLED=true",
    );
  }
  if (core.environment !== billingEnvironment) {
    throw new Error(
      "managed native Checkout billing and core environments must match",
    );
  }

  const nativeCheckoutAcceptanceRef = readCompletedStripeAcceptanceRef(
    environment.MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF,
    "MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF",
    billingEnvironment,
    "native-checkout",
  );
  const savedCardAcceptanceRef = readCompletedStripeAcceptanceRef(
    environment.MANAGED_SAVED_CARD_ACCEPTANCE_REF,
    "MANAGED_SAVED_CARD_ACCEPTANCE_REF",
    billingEnvironment,
    "saved-card-off-session",
  );
  if (nativeCheckoutAcceptanceRef === savedCardAcceptanceRef) {
    throw new Error(
      "managed native Checkout requires two distinct acceptance references",
    );
  }

  return {
    enabled: true,
    core,
    nativeCheckoutAcceptanceRef,
    savedCardAcceptanceRef,
  };
}

function readBoolean(value: string | undefined, name: string) {
  const normalized = value?.trim().toLowerCase();
  if (normalized === undefined || normalized === "" || normalized === "false") {
    return false;
  }
  if (normalized === "true") return true;
  throw new Error(`${name} must be true or false`);
}
