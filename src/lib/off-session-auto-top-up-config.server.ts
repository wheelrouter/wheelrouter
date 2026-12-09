import {
  readManagedNativeCheckoutConfig,
  type ManagedNativeCheckoutConfig,
} from "./managed-native-checkout-config.server";
import { readCompletedStripeAcceptanceRef } from "./stripe-acceptance-evidence";

type Environment = Readonly<Record<string, string | undefined>>;

export const AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD = 1_000_000;
export const AUTO_TOP_UP_MAX_AMOUNT_MICRO_USD = 1_000_000_000;
export const AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD = 0;
export const AUTO_TOP_UP_MAX_LOW_BALANCE_MICRO_USD = 10_000_000_000;

export type OffSessionAutoTopUpConfig =
  | { enabled: false }
  | {
      acceptanceRef: string;
      billingEnvironment: "test" | "live";
      enabled: true;
      managedNativeCheckout: ManagedNativeCheckoutConfig;
    };


/**
 * Off-session charging is a separate release capability from saved wallet
 * preferences and ordinary Checkout. It therefore needs its own default-off
 * switch and acceptance evidence before any PaymentIntent may be created.
 */
export function readOffSessionAutoTopUpConfig(
  billingEnvironment: "test" | "live",
  environment: Environment = process.env,
): OffSessionAutoTopUpConfig {
  const enabled = readBoolean(
    environment.OFF_SESSION_AUTO_TOP_UP_ENABLED,
    "OFF_SESSION_AUTO_TOP_UP_ENABLED",
  );
  if (!enabled) return { enabled: false };

  const configuredEnvironment = environment.OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT?.trim();
  if (configuredEnvironment !== "test" && configuredEnvironment !== "live") {
    throw new Error(
      "OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT must be test or live",
    );
  }
  if (configuredEnvironment !== billingEnvironment) {
    throw new Error(
      "off-session auto top-up and Stripe billing environments must match",
    );
  }
  if (
    billingEnvironment === "live" &&
    !readBoolean(
      environment.OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED,
      "OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED",
    )
  ) {
    throw new Error(
      "live off-session auto top-up requires OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED=true",
    );
  }

  const acceptanceRef = readCompletedStripeAcceptanceRef(
    environment.OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF,
    "OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF",
    billingEnvironment,
    "saved-card-off-session",
  );
  const managedNativeCheckout = readManagedNativeCheckoutConfig(
    billingEnvironment,
    environment,
  );
  if (
    managedNativeCheckout.enabled &&
    managedNativeCheckout.savedCardAcceptanceRef !== acceptanceRef
  ) {
    throw new Error(
      "managed native Checkout and off-session auto top-up must reference the same saved-card acceptance",
    );
  }

  return {
    acceptanceRef,
    billingEnvironment: configuredEnvironment,
    enabled: true,
    managedNativeCheckout,
  };
}

export function assertOffSessionAutoTopUpWalletBounds(input: {
  amountMicroUsd: number;
  lowBalanceAlertMicroUsd: number;
}) {
  if (
    !Number.isSafeInteger(input.amountMicroUsd) ||
    input.amountMicroUsd < AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD ||
    input.amountMicroUsd > AUTO_TOP_UP_MAX_AMOUNT_MICRO_USD ||
    input.amountMicroUsd % 10_000 !== 0
  ) {
    throw new Error(
      `auto top-up amount must be an exact USD-cent value from ${AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD} through ${AUTO_TOP_UP_MAX_AMOUNT_MICRO_USD} micro-USD`,
    );
  }
  if (
    !Number.isSafeInteger(input.lowBalanceAlertMicroUsd) ||
    input.lowBalanceAlertMicroUsd < AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD ||
    input.lowBalanceAlertMicroUsd > AUTO_TOP_UP_MAX_LOW_BALANCE_MICRO_USD
  ) {
    throw new Error(
      `low-balance threshold must be from ${AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD} through ${AUTO_TOP_UP_MAX_LOW_BALANCE_MICRO_USD} micro-USD`,
    );
  }
}

function readBoolean(value: string | undefined, name: string) {
  const normalized = value?.trim().toLowerCase();
  if (normalized === undefined || normalized === "" || normalized === "false") {
    return false;
  }
  if (normalized === "true") return true;
  throw new Error(`${name} must be true or false`);
}
