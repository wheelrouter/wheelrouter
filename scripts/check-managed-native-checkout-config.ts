import { pathToFileURL } from "node:url";

import { readManagedNativeCheckoutConfig } from "../src/lib/managed-native-checkout-config.server";

type Environment = Readonly<Record<string, string | undefined>>;
type EnvironmentClassification = "invalid" | "live" | "test";
type NativeEnvironmentClassification = EnvironmentClassification | "not_configured";
type Blocker =
  | "invalid_arguments"
  | "invalid_billing_environment"
  | "invalid_configuration"
  | "not_enabled";

export type ManagedNativeCheckoutReadiness = Readonly<{
  status: "disabled" | "invalid" | "ready";
  blocker: Blocker | null;
  strict: boolean;
  enabled: boolean;
  ready: boolean;
  billingEnvironment: EnvironmentClassification;
  nativeEnvironment: NativeEnvironmentClassification;
  managedCoreConfigured: boolean;
  nativeCheckoutAcceptanceRecorded: boolean;
  savedCardAcceptanceRecorded: boolean;
}>;

export function inspectManagedNativeCheckoutReadiness(
  environment: Environment,
  options: { requireEnabled?: boolean } = {},
): ManagedNativeCheckoutReadiness {
  const strict = options.requireEnabled ?? false;
  const billingEnvironment = classifyBillingEnvironment(environment.BILLING_ENVIRONMENT);
  if (billingEnvironment === "invalid") {
    return invalidResult({ blocker: "invalid_billing_environment", billingEnvironment, strict });
  }

  try {
    const config = readManagedNativeCheckoutConfig(billingEnvironment, environment);
    if (!config.enabled) {
      return {
        status: "disabled",
        blocker: strict ? "not_enabled" : null,
        strict,
        enabled: false,
        ready: false,
        billingEnvironment,
        nativeEnvironment: "not_configured",
        managedCoreConfigured: false,
        nativeCheckoutAcceptanceRecorded: false,
        savedCardAcceptanceRecorded: false,
      };
    }

    return {
      status: "ready",
      blocker: null,
      strict,
      enabled: true,
      ready: true,
      billingEnvironment,
      nativeEnvironment: config.core.environment,
      managedCoreConfigured: true,
      nativeCheckoutAcceptanceRecorded: true,
      savedCardAcceptanceRecorded: true,
    };
  } catch {
    return invalidResult({ blocker: "invalid_configuration", billingEnvironment, strict });
  }
}

export function serializeManagedNativeCheckoutReadiness(result: ManagedNativeCheckoutReadiness) {
  return {
    object: "managed_native_checkout_readiness" as const,
    status: result.status,
    blocker: result.blocker,
    strict: result.strict,
    enabled: result.enabled,
    ready: result.ready,
    billing_environment: result.billingEnvironment,
    native_environment: result.nativeEnvironment,
    managed_core_configured: result.managedCoreConfigured,
    native_checkout_acceptance_recorded: result.nativeCheckoutAcceptanceRecorded,
    saved_card_acceptance_recorded: result.savedCardAcceptanceRecorded,
    database_accessed: false,
    network_accessed: false,
    stripe_accessed: false,
  };
}

export function parseManagedNativeCheckoutReadinessArgs(args: string[]) {
  if (args.length === 0) return { requireEnabled: false } as const;
  if (args.length === 1 && (args[0] === "--strict" || args[0] === "--require-enabled")) {
    return { requireEnabled: true } as const;
  }
  return null;
}

export function shouldFailManagedNativeCheckoutReadiness(result: ManagedNativeCheckoutReadiness) {
  return result.status === "invalid" || (result.strict && !result.ready);
}

export function runManagedNativeCheckoutReadiness(args: string[], environment: Environment) {
  const options = parseManagedNativeCheckoutReadinessArgs(args);
  if (!options) {
    return invalidResult({
      blocker: "invalid_arguments",
      billingEnvironment: classifyBillingEnvironment(environment.BILLING_ENVIRONMENT),
      strict: false,
    });
  }
  return inspectManagedNativeCheckoutReadiness(environment, options);
}

function classifyBillingEnvironment(value: string | undefined): EnvironmentClassification {
  if (value === undefined || value === "") return "test";
  if (value === "test" || value === "live") return value;
  return "invalid";
}

function invalidResult(input: {
  blocker: Extract<Blocker, `invalid_${string}`>;
  billingEnvironment: EnvironmentClassification;
  strict: boolean;
}): ManagedNativeCheckoutReadiness {
  return {
    status: "invalid",
    blocker: input.blocker,
    strict: input.strict,
    enabled: false,
    ready: false,
    billingEnvironment: input.billingEnvironment,
    nativeEnvironment: "not_configured",
    managedCoreConfigured: false,
    nativeCheckoutAcceptanceRecorded: false,
    savedCardAcceptanceRecorded: false,
  };
}

export function main(
  args: string[] = process.argv.slice(2),
  environment: Environment = process.env,
) {
  const result = runManagedNativeCheckoutReadiness(args, environment);
  process.stdout.write(`${JSON.stringify(serializeManagedNativeCheckoutReadiness(result))}\n`);
  if (shouldFailManagedNativeCheckoutReadiness(result)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
