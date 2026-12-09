import { createHash } from "node:crypto";

import type {
  ManagedReleaseGate,
  ManagedReleaseReadiness,
} from "./managed-release-readiness";

export const MANAGED_RELEASE_WORK_PACKAGE_SCHEMA =
  "wheelrouter.managed-release-work-package.v2";

export type ManagedReleaseWorkCategory =
  | "automated_preflight"
  | "operator_acceptance"
  | "external_configuration";

type WorkSpec = {
  category: ManagedReleaseWorkCategory;
  action: string;
  command: string | null;
  completionRule: string;
  requiresAcceptanceEvidence: boolean;
  dependsOn: readonly string[];
};

export type ManagedReleaseWorkStatus = "ready" | "blocked";

const workId = (gateId: string, action: string) => `${gateId}.${action}`;

const CORE = workId("managed_core", "configure_managed_core_target");
const POLICY_EVIDENCE = workId(
  "native_policy_evidence",
  "capture_native_policy_evidence",
);
const CHECKOUT = workId(
  "native_checkout",
  "complete_native_checkout_acceptance",
);
const COMMERCIAL_POLICY = workId(
  "commercial_policy",
  "approve_and_configure_commercial_policy",
);
const AUTO_TOP_UP = workId(
  "off_session_auto_top_up",
  "complete_off_session_auto_top_up_acceptance",
);
const RECOVERY = workId(
  "recovery_scheduler",
  "configure_recovery_scheduler",
);
const SANDBOX_PREFLIGHT = workId(
  "sandbox_acceptance",
  "run_managed_sandbox_preflight",
);
const SANDBOX_ACCEPTANCE = workId(
  "sandbox_acceptance",
  "complete_managed_sandbox_acceptance",
);

const GATE_WORK: ReadonlyArray<{
  gateId: string;
  work: readonly WorkSpec[];
}> = [
  {
    gateId: "managed_core",
    work: [
      external("configure_managed_core_target", "managed_core_gate_ready", null),
    ],
  },
  {
    gateId: "native_policy_evidence",
    work: [
      acceptance(
        "capture_native_policy_evidence",
        "pnpm managed-native-policy-evidence:check",
        "native_policy_evidence_gate_ready",
        [CORE],
      ),
    ],
  },
  {
    gateId: "native_checkout",
    work: [
      acceptance(
        "complete_native_checkout_acceptance",
        "pnpm managed-native-checkout:check",
        "native_checkout_gate_ready",
        [CORE],
      ),
    ],
  },
  {
    gateId: "commercial_policy",
    work: [
      external(
        "approve_and_configure_commercial_policy",
        "commercial_policy_gate_ready",
        "pnpm managed-commercial-policy:check",
        [CORE, POLICY_EVIDENCE],
      ),
    ],
  },
  {
    gateId: "off_session_auto_top_up",
    work: [
      acceptance(
        "complete_off_session_auto_top_up_acceptance",
        "pnpm off-session-auto-top-up:check",
        "off_session_auto_top_up_gate_ready",
        [CHECKOUT, COMMERCIAL_POLICY],
      ),
    ],
  },
  {
    gateId: "recovery_scheduler",
    work: [
      external(
        "configure_recovery_scheduler",
        "recovery_scheduler_gate_ready",
        "pnpm managed-recovery-scheduler:check",
        [CORE],
      ),
    ],
  },
  {
    gateId: "sandbox_acceptance",
    work: [
      preflight(
        "run_managed_sandbox_preflight",
        "pnpm managed-sandbox:readiness",
        "managed_sandbox_preflight_passed",
        [
          CORE,
          POLICY_EVIDENCE,
          CHECKOUT,
          COMMERCIAL_POLICY,
          AUTO_TOP_UP,
          RECOVERY,
        ],
      ),
      acceptance(
        "complete_managed_sandbox_acceptance",
        "pnpm managed-sandbox:acceptance",
        "sandbox_acceptance_gate_ready",
        [SANDBOX_PREFLIGHT],
      ),
    ],
  },
  {
    gateId: "authenticated_acceptance",
    work: [
      acceptance(
        "complete_authenticated_managed_acceptance",
        "pnpm managed-sandbox:authenticated-acceptance",
        "authenticated_acceptance_gate_ready",
        [SANDBOX_ACCEPTANCE],
      ),
    ],
  },
  {
    gateId: "image_acceptance",
    work: [
      acceptance(
        "complete_managed_image_acceptance",
        "pnpm managed-sandbox:acceptance",
        "image_acceptance_gate_ready",
        [SANDBOX_ACCEPTANCE],
      ),
    ],
  },
] as const;

export function buildManagedReleaseWorkPackage(
  readiness: ManagedReleaseReadiness,
) {
  if (!isValidReadinessEnvelope(readiness)) {
    throw new Error("managed_release_work_package_source_invalid");
  }
  const gates = canonicalGates(readiness);
  const sourceBlockers = gates.flatMap((gate) =>
    gate.blockers.map((blocker) => `${gate.id}:${blocker}`),
  );
  if (
    readiness.object !== "managed_release_readiness" ||
    readiness.mode !== "read_only_preflight" ||
    readiness.ready !== (sourceBlockers.length === 0) ||
    JSON.stringify(readiness.blockers) !== JSON.stringify(sourceBlockers) ||
    Object.values(readiness.side_effects).some(Boolean)
  ) {
    throw new Error("managed_release_work_package_source_invalid");
  }

  const pendingWork = GATE_WORK.flatMap(({ gateId, work }) => {
    const gate = gates.find((candidate) => candidate.id === gateId)!;
    if (gate.ready) return [];
    return work.map((spec) => ({ gate, spec }));
  });
  const pendingIds = new Set(
    pendingWork.map(({ gate, spec }) => workId(gate.id, spec.action)),
  );
  const workItems = pendingWork.map(({ gate, spec }, index) => {
    const blockedBy = spec.dependsOn.filter((id) => pendingIds.has(id));
    const status: ManagedReleaseWorkStatus =
      blockedBy.length === 0 ? "ready" : "blocked";
    return {
      order: index + 1,
      id: workId(gate.id, spec.action),
      gate_id: gate.id,
      category: spec.category,
      action: spec.action,
      status,
      depends_on: [...spec.dependsOn],
      blocked_by: blockedBy,
      source_blockers: [...gate.blockers],
      planned_command: spec.command,
      command: status === "ready" ? spec.command : null,
      command_executable: status === "ready" && spec.command !== null,
      completion_rule: spec.completionRule,
      requires_acceptance_evidence: spec.requiresAcceptanceEvidence,
    };
  });

  const source = {
    object: readiness.object,
    ready: readiness.ready,
    billing_environment: readiness.billing_environment,
    gates: gates.map(({ id, ready, enabled, blockers }) => ({
      id,
      ready,
      enabled,
      blockers: [...blockers],
    })),
    blockers: sourceBlockers,
  };

  return {
    object: "managed_release_work_package" as const,
    schema: MANAGED_RELEASE_WORK_PACKAGE_SCHEMA,
    ready: readiness.ready,
    mode: "read_only_planning" as const,
    source,
    source_sha256: createHash("sha256")
      .update(JSON.stringify(source))
      .digest("hex"),
    work_items: workItems,
    sequencing: {
      dependency_order_enforced: true,
      blocked_commands_suppressed: true,
      ready_items: workItems.filter((item) => item.status === "ready").length,
      blocked_items: workItems.filter((item) => item.status === "blocked")
        .length,
    },
    safety: {
      source_blockers_preserved: true,
      readiness_overridden: false,
      acceptance_evidence_synthesized: false,
      blocked_commands_executable: false,
      exposes_secret_values: false,
      accesses_network: false,
      accesses_database: false,
      calls_payment_provider: false,
      calls_inference_provider: false,
      mutates_state: false,
    },
  };
}

function isValidReadinessEnvelope(
  readiness: ManagedReleaseReadiness,
): boolean {
  if (
    typeof readiness !== "object" ||
    readiness === null ||
    !Array.isArray(readiness.gates) ||
    !Array.isArray(readiness.blockers) ||
    readiness.blockers.some((blocker) => typeof blocker !== "string") ||
    (readiness.billing_environment !== "test" &&
      readiness.billing_environment !== "live") ||
    typeof readiness.side_effects !== "object" ||
    readiness.side_effects === null
  ) {
    return false;
  }
  const sideEffects = readiness.side_effects as Record<string, unknown>;
  return [
    "exposes_secret_values",
    "accesses_network",
    "accesses_database",
    "calls_payment_provider",
    "calls_inference_provider",
    "mutates_state",
  ].every((key) => typeof sideEffects[key] === "boolean");
}

function canonicalGates(readiness: ManagedReleaseReadiness) {
  const ids = GATE_WORK.map(({ gateId }) => gateId);
  const byId = new Map<string, ManagedReleaseGate>();
  for (const gate of readiness.gates) {
    if (
      typeof gate !== "object" ||
      gate === null ||
      typeof gate.id !== "string" ||
      typeof gate.ready !== "boolean" ||
      typeof gate.enabled !== "boolean" ||
      !Array.isArray(gate.blockers) ||
      gate.blockers.some((blocker) => typeof blocker !== "string") ||
      byId.has(gate.id) ||
      !ids.includes(gate.id) ||
      gate.ready !== (gate.blockers.length === 0)
    ) {
      throw new Error("managed_release_work_package_source_invalid");
    }
    byId.set(gate.id, gate);
  }
  if (byId.size !== ids.length) {
    throw new Error("managed_release_work_package_source_invalid");
  }
  return ids.map((id) => byId.get(id)!);
}

function preflight(
  action: string,
  command: string,
  completionRule: string,
  dependsOn: readonly string[] = [],
): WorkSpec {
  return {
    category: "automated_preflight",
    action,
    command,
    completionRule,
    requiresAcceptanceEvidence: false,
    dependsOn,
  };
}

function acceptance(
  action: string,
  command: string,
  completionRule: string,
  dependsOn: readonly string[] = [],
): WorkSpec {
  return {
    category: "operator_acceptance",
    action,
    command,
    completionRule,
    requiresAcceptanceEvidence: true,
    dependsOn,
  };
}

function external(
  action: string,
  completionRule: string,
  command: string | null = null,
  dependsOn: readonly string[] = [],
): WorkSpec {
  return {
    category: "external_configuration",
    action,
    command,
    completionRule,
    requiresAcceptanceEvidence: false,
    dependsOn,
  };
}
