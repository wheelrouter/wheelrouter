import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  inspectProviderChannelRecoveryReadiness,
} from "./check-provider-channel-recovery-config";
import {
  inspectProviderChannelSecretStoreConfig,
  parseProviderChannelSecretStoreArguments,
  parseProviderChannelSecretStoreJsonc,
  type ProviderChannelSecretStoreReadinessResult,
} from "./check-provider-channel-secret-store-config";
import {
  checkProviderChannelRetryEvidenceContract,
} from "./check-provider-channel-retry-evidence-contract";
import {
  defaultProviderChannelZeroCostCertificationRegistry,
} from "../src/lib/provider-channel-zero-cost-adapter-certification.server";

export type ProviderChannelProductionReadinessOptions = Readonly<{
  environment: string | null;
  requireMultiAttempts: boolean;
  requireRecovery: boolean;
  requireSingleDispatch: boolean;
}>;

export type ProviderChannelProductionReadinessReport = Readonly<{
  blockers: ReadonlyArray<
    | "recovery_not_configured"
    | "recovery_invalid_configuration"
    | "retry_policy_contract_failed"
    | "secret_store_not_configured"
    | "secret_store_invalid_configuration"
    | "trusted_adapter_zero_cost_evidence_missing"
    | "live_multi_attempt_acceptance_missing"
  >;
  database_operations: 0;
  mode: "offline_configuration_only";
  multiple_attempts: "blocked";
  network_operations: 0;
  object: "provider_channel_production_readiness";
  provider_operations: 0;
  recovery: "blocked" | "ready";
  retry_policy_contract: "blocked" | "ready";
  secret_store: "blocked" | "ready";
  single_dispatch: "blocked" | "ready";
  status: "blocked";
  zero_cost_adapter_registrations: number;
}>;

export function createProviderChannelProductionReadiness(input: Readonly<{
  recoveryStatus: "disabled" | "invalid" | "ready";
  retryPolicyContractPassed: boolean;
  secretStore: ProviderChannelSecretStoreReadinessResult;
  zeroCostAdapterRegistrationCount: number;
}>): ProviderChannelProductionReadinessReport {
  const blockers: ProviderChannelProductionReadinessReport["blockers"][number][] = [];
  const secretStoreReady = input.secretStore.status === "ready";
  const recoveryReady = input.recoveryStatus === "ready";
  const zeroCostAdapterRegistrationCount =
    Number.isSafeInteger(input.zeroCostAdapterRegistrationCount) &&
    input.zeroCostAdapterRegistrationCount >= 0 &&
    input.zeroCostAdapterRegistrationCount <= 64
      ? input.zeroCostAdapterRegistrationCount
      : 0;
  if (input.secretStore.status === "invalid") {
    blockers.push("secret_store_invalid_configuration");
  } else if (!secretStoreReady) {
    blockers.push("secret_store_not_configured");
  }
  if (input.recoveryStatus === "invalid") {
    blockers.push("recovery_invalid_configuration");
  } else if (!recoveryReady) {
    blockers.push("recovery_not_configured");
  }
  if (!input.retryPolicyContractPassed) {
    blockers.push("retry_policy_contract_failed");
  }
  if (zeroCostAdapterRegistrationCount === 0) {
    blockers.push("trusted_adapter_zero_cost_evidence_missing");
  } else {
    // Registration is necessary but never substitutes for separately
    // authorized durable/live acceptance.
    blockers.push("live_multi_attempt_acceptance_missing");
  }

  return Object.freeze({
    blockers: Object.freeze(blockers),
    database_operations: 0,
    mode: "offline_configuration_only",
    multiple_attempts: "blocked",
    network_operations: 0,
    object: "provider_channel_production_readiness",
    provider_operations: 0,
    recovery: recoveryReady ? "ready" : "blocked",
    retry_policy_contract: input.retryPolicyContractPassed
      ? "ready"
      : "blocked",
    secret_store: secretStoreReady ? "ready" : "blocked",
    single_dispatch: secretStoreReady ? "ready" : "blocked",
    status: "blocked",
    zero_cost_adapter_registrations: zeroCostAdapterRegistrationCount,
  });
}

export function parseProviderChannelProductionReadinessArgs(
  args: ReadonlyArray<string>,
): ProviderChannelProductionReadinessOptions {
  let environment: string | null = null;
  let requireMultiAttempts = false;
  let requireRecovery = false;
  let requireSingleDispatch = false;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--environment") {
      if (environment !== null) throw new Error("invalid_arguments");
      const value = args[index + 1];
      if (!value) throw new Error("invalid_arguments");
      // Reuse the stricter environment-name parser used by the component check.
      environment = parseProviderChannelSecretStoreArguments([
        "--environment",
        value,
      ]).environment;
      index += 1;
      continue;
    }
    if (argument === "--require-single-dispatch") {
      if (requireSingleDispatch) throw new Error("invalid_arguments");
      requireSingleDispatch = true;
      continue;
    }
    if (argument === "--require-recovery") {
      if (requireRecovery) throw new Error("invalid_arguments");
      requireRecovery = true;
      continue;
    }
    if (argument === "--require-multi-attempts") {
      if (requireMultiAttempts) throw new Error("invalid_arguments");
      requireMultiAttempts = true;
      continue;
    }
    throw new Error("invalid_arguments");
  }

  return Object.freeze({
    environment,
    requireMultiAttempts,
    requireRecovery,
    requireSingleDispatch,
  });
}

export function shouldFailProviderChannelProductionReadiness(
  report: ProviderChannelProductionReadinessReport,
  options: ProviderChannelProductionReadinessOptions,
): boolean {
  return (
    report.retry_policy_contract === "blocked" ||
    (options.requireSingleDispatch && report.single_dispatch === "blocked") ||
    (options.requireRecovery && report.recovery === "blocked") ||
    (options.requireMultiAttempts && report.multiple_attempts === "blocked")
  );
}

function main(): void {
  try {
    const options = parseProviderChannelProductionReadinessArgs(
      process.argv.slice(2),
    );
    const secretOptions = parseProviderChannelSecretStoreArguments([
      ...(options.environment ? ["--environment", options.environment] : []),
      "--require-configured",
    ]);
    const secretStore = inspectProviderChannelSecretStoreConfig(
      {
        environmentBindingMap: process.env.PROVIDER_CHANNEL_SECRET_BINDINGS,
        wranglerConfiguration: parseProviderChannelSecretStoreJsonc(
          readFileSync(resolve(process.cwd(), "wrangler.jsonc"), "utf8"),
        ),
      },
      secretOptions,
    );
    const recovery = inspectProviderChannelRecoveryReadiness(process.env, {
      requireConfigured: true,
    });
    const retryContract = checkProviderChannelRetryEvidenceContract();
    const report = createProviderChannelProductionReadiness({
      recoveryStatus: recovery.status,
      retryPolicyContractPassed: retryContract.passed,
      secretStore,
      zeroCostAdapterRegistrationCount:
        defaultProviderChannelZeroCostCertificationRegistry.registrationCount,
    });

    process.stdout.write(`${JSON.stringify(report)}\n`);
    if (shouldFailProviderChannelProductionReadiness(report, options)) {
      process.exitCode = 1;
    }
  } catch {
    process.stdout.write(
      `${JSON.stringify({
        blockers: ["invalid_configuration"],
        database_operations: 0,
        mode: "offline_configuration_only",
        network_operations: 0,
        object: "provider_channel_production_readiness",
        provider_operations: 0,
        status: "blocked",
      })}\n`,
    );
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
