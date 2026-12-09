import { readManagedCommercialPolicyConfig } from "../src/lib/managed-commercial-policy";
import { readManagedCoreConfig } from "../src/lib/sub2api-managed-client.server";

const billingEnvironment =
  process.env.BILLING_ENVIRONMENT === "live" ? "live" : "test";
const enabled = process.env.MANAGED_COMMERCIAL_POLICY_ENABLED === "true";

function main() {
  if (!enabled) {
    writeBlocked("managed_commercial_policy_disabled");
    return;
  }

  try {
    const core = readManagedCoreConfig();
    if (!core) throw new Error("managed_core_disabled");
    const config = readManagedCommercialPolicyConfig({
      billingEnvironment,
      managedEnvironment: core.environment,
      managedInstanceId: core.instanceId,
    });
    if (!config.enabled) throw new Error("managed_commercial_policy_disabled");

    process.stdout.write(
      `${JSON.stringify(
        {
          object: "managed_commercial_policy_readiness",
          enabled: true,
          ready: true,
          mode: "read_only_preflight",
          billing_environment: config.policy.billingEnvironment,
          managed_environment: config.policy.managed.environment,
          managed_instance_id: config.policy.managed.instanceId,
          tier: config.policy.tier,
          pricing_kind: config.policy.pricing.kind,
          pricing_basis_points: config.policy.pricing.basisPoints,
          credit_currency: config.policy.credits.currency,
          payment_method_count: config.policy.paymentMethods.length,
          tax_handling: config.policy.tax.handling,
          tax_declaration_recorded: true,
          side_effects: {
            exposes_secret_values: false,
            accesses_network: false,
            accesses_database: false,
            calls_payment_provider: false,
            calls_inference_provider: false,
            mutates_state: false,
          },
        },
        null,
        2,
      )}\n`,
    );
  } catch (error) {
    const reason =
      error instanceof Error && /^[a-zA-Z0-9 _-]{1,240}$/.test(error.message)
        ? error.message
        : "managed_commercial_policy_invalid";
    writeBlocked(reason);
  }
}

function writeBlocked(reason: string) {
  process.stdout.write(
    `${JSON.stringify(
      {
        object: "managed_commercial_policy_readiness",
        enabled,
        ready: false,
        mode: "read_only_preflight",
        blocker: reason,
        billing_environment: billingEnvironment,
        side_effects: {
          exposes_secret_values: false,
          accesses_network: false,
          accesses_database: false,
          calls_payment_provider: false,
          calls_inference_provider: false,
          mutates_state: false,
        },
      },
      null,
      2,
    )}\n`,
  );
  process.exitCode = 1;
}

main();
