import { readManagedNativeCheckoutConfig } from "./managed-native-checkout-config.server";
import { readManagedRecoveryConfig } from "./managed-recovery-config";
import { readOffSessionAutoTopUpConfig } from "./off-session-auto-top-up-config.server";
import { readManagedCoreConfig } from "./sub2api-managed-client.server";
import { readManagedNativePolicyEvidence } from "./sub2api-managed-native-policy-evidence";
import { readManagedImageModels } from "./sub2api-managed-image-config";
import { readManagedAcceptanceEvidenceManifest } from "./managed-acceptance-evidence";
import { readManagedCommercialPolicyConfig } from "./managed-commercial-policy";

type Environment = Readonly<Record<string, string | undefined>>;

export type ManagedReleaseGate = {
  id: string;
  ready: boolean;
  enabled: boolean;
  blockers: string[];
  evidence?: Record<string, boolean | number | string | null>;
};

export type ManagedReleaseReadiness = {
  object: "managed_release_readiness";
  ready: boolean;
  mode: "read_only_preflight";
  billing_environment: "test" | "live";
  gates: ManagedReleaseGate[];
  blockers: string[];
  side_effects: {
    exposes_secret_values: boolean;
    accesses_network: boolean;
    accesses_database: boolean;
    calls_payment_provider: boolean;
    calls_inference_provider: boolean;
    mutates_state: boolean;
  };
};

/**
 * Aggregates every gate required for a managed commercial release. A valid or
 * enabled child capability is not sufficient: every gate must be ready.
 * Configuration readers validate secrets where required, but this report only
 * emits booleans and non-secret evidence metadata.
 */
export function buildManagedReleaseReadiness(
  environment: Environment = process.env,
  now = new Date(),
): ManagedReleaseReadiness {
  const billingEnvironment =
    environment.BILLING_ENVIRONMENT === "live" ? "live" : "test";
  const gates: ManagedReleaseGate[] = [];

  let core: ReturnType<typeof readManagedCoreConfig> = null;
  try {
    core = readManagedCoreConfig(environment);
    gates.push(
      core
        ? gate("managed_core", true, true, [], {
            instance_id: core.instanceId,
            environment: core.environment,
            group_id: core.groupId,
          })
        : gate("managed_core", false, false, ["managed_core_disabled"]),
    );
  } catch (error) {
    gates.push(
      gate("managed_core", false, true, [
        safeError(error, "managed_core_not_configured"),
      ]),
    );
  }

  if (!core) {
    gates.push(
      gate("native_policy_evidence", false, false, [
        "managed_core_dependency_not_ready",
      ]),
    );
  } else {
    try {
      const evidence = readManagedNativePolicyEvidence(core, environment, now);
      gates.push(
        gate("native_policy_evidence", true, true, [], {
          evidence_ref: evidence.evidenceRef,
          model_count: evidence.models.size,
          observed_at: evidence.observedAt.toISOString(),
          expires_at: evidence.expiresAt.toISOString(),
          checksum_verified: true,
        }),
      );
    } catch (error) {
      gates.push(
        gate(
          "native_policy_evidence",
          false,
          environment.SUB2API_MANAGED_NATIVE_POLICY_EVIDENCE_ENABLED === "true",
          [safeError(error, "managed_core_native_policy_evidence_invalid")],
        ),
      );
    }
  }

  try {
    const checkout = readManagedNativeCheckoutConfig(
      billingEnvironment,
      environment,
    );
    gates.push(
      checkout.enabled
        ? gate("native_checkout", true, true, [], {
            native_environment: checkout.core.environment,
            native_checkout_acceptance_recorded: true,
            saved_card_acceptance_recorded: true,
          })
        : gate("native_checkout", false, false, [
            "managed_native_checkout_disabled",
          ]),
    );
  } catch (error) {
    gates.push(
      gate("native_checkout", false, true, [
        safeError(error, "managed_native_checkout_invalid"),
      ]),
    );
  }

  if (!core) {
    gates.push(
      gate("commercial_policy", false, false, [
        "managed_core_dependency_not_ready",
      ]),
    );
  } else {
    try {
      const commercial = readManagedCommercialPolicyConfig(
        {
          billingEnvironment,
          managedEnvironment: core.environment,
          managedInstanceId: core.instanceId,
        },
        environment,
      );
      gates.push(
        commercial.enabled
          ? gate("commercial_policy", true, true, [], {
              billing_environment: commercial.policy.billingEnvironment,
              credit_currency: commercial.policy.credits.currency,
              managed_environment: commercial.policy.managed.environment,
              managed_instance_id: commercial.policy.managed.instanceId,
              payment_method_count: commercial.policy.paymentMethods.length,
              pricing_basis_points: commercial.policy.pricing.basisPoints,
              pricing_kind: commercial.policy.pricing.kind,
              tax_declaration_recorded: true,
              tax_handling: commercial.policy.tax.handling,
              tier: commercial.policy.tier,
            })
          : gate("commercial_policy", false, false, [
              "managed_commercial_policy_disabled",
            ]),
      );
    } catch (error) {
      gates.push(
        gate("commercial_policy", false, true, [
          safeError(error, "managed_commercial_policy_invalid"),
        ]),
      );
    }
  }

  try {
    const autoTopUp = readOffSessionAutoTopUpConfig(
      billingEnvironment,
      environment,
    );
    gates.push(
      autoTopUp.enabled
        ? gate("off_session_auto_top_up", true, true, [], {
            billing_environment: autoTopUp.billingEnvironment,
            acceptance_recorded: true,
            managed_native_checkout_consistent:
              autoTopUp.managedNativeCheckout.enabled,
          })
        : gate("off_session_auto_top_up", false, false, [
            "off_session_auto_top_up_disabled",
          ]),
    );
  } catch (error) {
    gates.push(
      gate("off_session_auto_top_up", false, true, [
        safeError(error, "off_session_auto_top_up_invalid"),
      ]),
    );
  }

  try {
    const recovery = readManagedRecoveryConfig(
      environment as NodeJS.ProcessEnv,
    );
    gates.push(
      recovery.enabled
        ? gate("recovery_scheduler", true, true, [], {
            batch_limit: recovery.batchLimit,
            secret_configured: true,
          })
        : gate("recovery_scheduler", false, false, [
            "managed_recovery_disabled",
          ]),
    );
  } catch (error) {
    gates.push(
      gate("recovery_scheduler", false, true, [
        safeError(error, "managed_recovery_invalid"),
      ]),
    );
  }

  if (!core) {
    gates.push(
      gate("sandbox_acceptance", false, false, [
        "managed_core_dependency_not_ready",
      ]),
    );
    gates.push(
      gate("authenticated_acceptance", false, false, [
        "managed_core_dependency_not_ready",
      ]),
    );
    gates.push(
      gate("image_acceptance", false, false, [
        "managed_core_dependency_not_ready",
      ]),
    );
  } else {
    let manifest: ReturnType<
      typeof readManagedAcceptanceEvidenceManifest
    > | null = null;
    try {
      manifest = readManagedAcceptanceEvidenceManifest(core, environment, now);
    } catch (error) {
      const blocker = safeError(error, "managed_acceptance_evidence_invalid");
      gates.push(gate("sandbox_acceptance", false, true, [blocker]));
      gates.push(gate("authenticated_acceptance", false, true, [blocker]));
      gates.push(gate("image_acceptance", false, true, [blocker]));
    }
    if (manifest) {
      const sandbox = manifest.evidence.get("sandbox")!;
      gates.push(
        gate("sandbox_acceptance", true, true, [], {
          acceptance_recorded: true,
          completed_at: sandbox.completedAt.toISOString(),
          content_checksum_verified: true,
          manifest_expires_at: manifest.expiresAt.toISOString(),
          subject_checksum_verified: true,
        }),
      );
      const authenticated = manifest.evidence.get("authenticated")!;
      gates.push(
        gate("authenticated_acceptance", true, true, [], {
          acceptance_recorded: true,
          completed_at: authenticated.completedAt.toISOString(),
          content_checksum_verified: true,
          manifest_expires_at: manifest.expiresAt.toISOString(),
          subject_checksum_verified: true,
        }),
      );
      gates.push(
        imageAcceptanceGate(
          environment,
          manifest.evidence.get("image")!,
          manifest.expiresAt,
        ),
      );
    }
  }

  const blockers = gates.flatMap((item) =>
    item.blockers.map((reason) => `${item.id}:${reason}`),
  );
  return {
    object: "managed_release_readiness",
    ready: blockers.length === 0,
    mode: "read_only_preflight",
    billing_environment: billingEnvironment,
    gates,
    blockers,
    side_effects: {
      exposes_secret_values: false,
      accesses_network: false,
      accesses_database: false,
      calls_payment_provider: false,
      calls_inference_provider: false,
      mutates_state: false,
    },
  };
}

function gate(
  id: string,
  ready: boolean,
  enabled: boolean,
  blockers: string[],
  evidence?: Record<string, boolean | number | string | null>,
): ManagedReleaseGate {
  return { id, ready, enabled, blockers, ...(evidence ? { evidence } : {}) };
}

function imageAcceptanceGate(
  environment: Environment,
  evidence: { completedAt: Date },
  manifestExpiresAt: Date,
) {
  try {
    const models = readManagedImageModels(environment);
    return models.length
      ? gate("image_acceptance", true, true, [], {
          acceptance_recorded: true,
          completed_at: evidence.completedAt.toISOString(),
          content_checksum_verified: true,
          manifest_expires_at: manifestExpiresAt.toISOString(),
          model_count: models.length,
          subject_checksum_verified: true,
        })
      : gate("image_acceptance", false, false, [
          "managed_image_models_not_configured",
        ]);
  } catch (error) {
    return gate("image_acceptance", false, true, [
      safeError(error, "managed_core_image_models_invalid"),
    ]);
  }
}

function safeError(error: unknown, fallback: string) {
  return error instanceof Error && /^[a-zA-Z0-9 _-]{1,240}$/.test(error.message)
    ? error.message
    : fallback;
}
