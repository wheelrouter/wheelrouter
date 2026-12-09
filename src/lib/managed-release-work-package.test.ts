import { describe, expect, it } from "vitest";

import type { ManagedReleaseReadiness } from "./managed-release-readiness";
import { buildManagedReleaseWorkPackage } from "./managed-release-work-package";

const gateIds = [
  "managed_core",
  "native_policy_evidence",
  "native_checkout",
  "commercial_policy",
  "off_session_auto_top_up",
  "recovery_scheduler",
  "sandbox_acceptance",
  "authenticated_acceptance",
  "image_acceptance",
];

describe("managed release work package", () => {
  it("blocks every downstream command by default until managed core is ready", () => {
    const report = readiness(false);
    const result = buildManagedReleaseWorkPackage(report);

    expect(result.ready).toBe(false);
    expect(result.source.blockers).toEqual(report.blockers);
    expect(result.work_items.map((item) => item.order)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(new Set(result.work_items.map((item) => item.category))).toEqual(
      new Set([
        "automated_preflight",
        "operator_acceptance",
        "external_configuration",
      ]),
    );
    expect(result.work_items[0]).toMatchObject({
      gate_id: "managed_core",
      category: "external_configuration",
      status: "ready",
      depends_on: [],
      blocked_by: [],
      source_blockers: ["managed_core_disabled"],
      command: null,
      command_executable: false,
    });
    expect(result.sequencing).toEqual({
      dependency_order_enforced: true,
      blocked_commands_suppressed: true,
      ready_items: 1,
      blocked_items: 9,
    });
    for (const item of result.work_items.slice(1)) {
      expect(item.status).toBe("blocked");
      expect(item.blocked_by.length).toBeGreaterThan(0);
      expect(item.command).toBeNull();
      expect(item.command_executable).toBe(false);
    }
    expect(result.work_items[1]).toMatchObject({
      id: "native_policy_evidence.capture_native_policy_evidence",
      depends_on: ["managed_core.configure_managed_core_target"],
      blocked_by: ["managed_core.configure_managed_core_target"],
      planned_command: "pnpm managed-native-policy-evidence:check",
      command: null,
    });
    expect(
      result.work_items.filter((item) => item.gate_id === "sandbox_acceptance"),
    ).toMatchObject([
      {
        category: "automated_preflight",
        requires_acceptance_evidence: false,
        status: "blocked",
      },
      {
        category: "operator_acceptance",
        requires_acceptance_evidence: true,
        status: "blocked",
      },
    ]);
    expect(result.safety).toMatchObject({
      source_blockers_preserved: true,
      readiness_overridden: false,
      acceptance_evidence_synthesized: false,
      blocked_commands_executable: false,
      mutates_state: false,
    });
  });

  it("only exposes commands whose dependencies are satisfied in a partial rollout", () => {
    const result = buildManagedReleaseWorkPackage(
      readinessWithReadyGates(["managed_core"]),
    );

    expect(result.work_items.map((item) => [item.id, item.status])).toEqual([
      ["native_policy_evidence.capture_native_policy_evidence", "ready"],
      ["native_checkout.complete_native_checkout_acceptance", "ready"],
      ["commercial_policy.approve_and_configure_commercial_policy", "blocked"],
      ["off_session_auto_top_up.complete_off_session_auto_top_up_acceptance", "blocked"],
      ["recovery_scheduler.configure_recovery_scheduler", "ready"],
      ["sandbox_acceptance.run_managed_sandbox_preflight", "blocked"],
      ["sandbox_acceptance.complete_managed_sandbox_acceptance", "blocked"],
      ["authenticated_acceptance.complete_authenticated_managed_acceptance", "blocked"],
      ["image_acceptance.complete_managed_image_acceptance", "blocked"],
    ]);
    expect(
      result.work_items
        .filter((item) => item.status === "ready")
        .map((item) => item.command),
    ).toEqual([
      "pnpm managed-native-policy-evidence:check",
      "pnpm managed-native-checkout:check",
      "pnpm managed-recovery-scheduler:check",
    ]);
    expect(
      result.work_items
        .filter((item) => item.status === "blocked")
        .every((item) => item.command === null && !item.command_executable),
    ).toBe(true);
  });

  it("unblocks sandbox preflight only after every prerequisite gate is ready", () => {
    const result = buildManagedReleaseWorkPackage(
      readinessWithReadyGates([
        "managed_core",
        "native_policy_evidence",
        "native_checkout",
        "commercial_policy",
        "off_session_auto_top_up",
        "recovery_scheduler",
      ]),
    );
    expect(result.work_items[0]).toMatchObject({
      id: "sandbox_acceptance.run_managed_sandbox_preflight",
      status: "ready",
      blocked_by: [],
      command: "pnpm managed-sandbox:readiness",
      command_executable: true,
    });
    expect(result.work_items[1]).toMatchObject({
      id: "sandbox_acceptance.complete_managed_sandbox_acceptance",
      status: "blocked",
      blocked_by: ["sandbox_acceptance.run_managed_sandbox_preflight"],
      command: null,
    });
  });

  it("emits no work or invented evidence when every source gate is ready", () => {
    const result = buildManagedReleaseWorkPackage(readiness(true));
    expect(result.ready).toBe(true);
    expect(result.work_items).toEqual([]);
    expect(result.sequencing).toMatchObject({ ready_items: 0, blocked_items: 0 });
    expect(result.source.blockers).toEqual([]);
    expect(result.safety.acceptance_evidence_synthesized).toBe(false);
  });

  it("is deterministic even when source gates arrive in another order", () => {
    const first = readiness(false);
    const second = { ...first, gates: [...first.gates].reverse() };
    expect(buildManagedReleaseWorkPackage(second)).toEqual(
      buildManagedReleaseWorkPackage(first),
    );
  });

  it("fails closed on missing, unknown, duplicated, or inconsistent source state", () => {
    const valid = readiness(false);
    for (const invalid of [
      { ...valid, gates: valid.gates.slice(1) },
      {
        ...valid,
        gates: [...valid.gates.slice(0, -1), gate("unknown", false)],
      },
      { ...valid, gates: [...valid.gates, valid.gates[0]] },
      { ...valid, ready: true },
      { ...valid, blockers: [] },
      {
        ...valid,
        side_effects: { ...valid.side_effects, accesses_network: true },
      },
      { ...valid, gates: null },
      { ...valid, blockers: [42] },
      { ...valid, billing_environment: "production" },
      { ...valid, side_effects: null },
      {
        ...valid,
        gates: [
          { ...valid.gates[0], blockers: [null] },
          ...valid.gates.slice(1),
        ],
      },
    ]) {
      expect(() =>
        buildManagedReleaseWorkPackage(invalid as ManagedReleaseReadiness),
      ).toThrow("managed_release_work_package_source_invalid");
    }
  });

  it("does not serialize secret configuration values", () => {
    const serialized = JSON.stringify(
      buildManagedReleaseWorkPackage(readiness(false)),
    );
    expect(serialized).not.toContain("admin-secret");
    expect(serialized).not.toContain("recovery-secret");
    expect(serialized).not.toContain("cookie");
    expect(serialized).toContain('"exposes_secret_values":false');
  });
});

function readiness(ready: boolean): ManagedReleaseReadiness {
  const gates = gateIds.map((id) => gate(id, ready));
  const blockers = gates.flatMap((item) =>
    item.blockers.map((blocker) => `${item.id}:${blocker}`),
  );
  return {
    object: "managed_release_readiness",
    ready,
    mode: "read_only_preflight",
    billing_environment: "test",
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

function readinessWithReadyGates(readyIds: readonly string[]) {
  const ready = new Set(readyIds);
  const gates = gateIds.map((id) => gate(id, ready.has(id)));
  const blockers = gates.flatMap((item) =>
    item.blockers.map((blocker) => `${item.id}:${blocker}`),
  );
  return {
    ...readiness(false),
    ready: blockers.length === 0,
    gates,
    blockers,
  };
}

function gate(id: string, ready: boolean) {
  return {
    id,
    ready,
    enabled: ready,
    blockers: ready ? [] : [`${id}_disabled`],
  };
}
