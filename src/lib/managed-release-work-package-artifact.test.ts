import { describe, expect, it } from "vitest";

import type { ManagedReleaseReadiness } from "./managed-release-readiness";
import { buildManagedReleaseWorkPackage } from "./managed-release-work-package";
import {
  parseManagedReleaseWorkPackageArtifact,
  serializeManagedReleaseWorkPackage,
} from "./managed-release-work-package-artifact";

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

describe("managed release work package artifact", () => {
  it("round trips stable JSON and human-readable Markdown", () => {
    const workPackage = buildManagedReleaseWorkPackage(readiness(false));
    const json = serializeManagedReleaseWorkPackage(workPackage, "json");
    const markdown = serializeManagedReleaseWorkPackage(workPackage, "markdown");

    expect(parseManagedReleaseWorkPackageArtifact(json)).toEqual(workPackage);
    expect(parseManagedReleaseWorkPackageArtifact(markdown)).toEqual(workPackage);
    expect(markdown).toContain("# Managed release work package");
    expect(markdown).toContain("| 1 | ready | managed_core |");
    expect(markdown).toContain("| 2 | blocked | native_policy_evidence |");
    expect(markdown).toContain("| suppressed |");
    expect(markdown).toContain(`Source SHA-256: \`${workPackage.source_sha256}\``);
  });

  it.each([
    ["source SHA", (value: any) => { value.source_sha256 = "0".repeat(64); }],
    ["DAG", (value: any) => { value.work_items[1].depends_on = []; }],
    ["status", (value: any) => { value.work_items[1].status = "ready"; }],
    ["blocked command", (value: any) => {
      value.work_items[1].command = value.work_items[1].planned_command;
      value.work_items[1].command_executable = true;
    }],
    ["safety", (value: any) => { value.safety.accesses_network = true; }],
  ])("rejects a modified %s", (_label, mutate) => {
    const workPackage = buildManagedReleaseWorkPackage(readiness(false));
    const value = JSON.parse(JSON.stringify(workPackage));
    mutate(value);
    expect(() =>
      parseManagedReleaseWorkPackageArtifact(JSON.stringify(value)),
    ).toThrow("managed_release_work_package_artifact_invalid");
  });

  it("rejects secret-shaped source blocker values and noncanonical Markdown", () => {
    const workPackage = buildManagedReleaseWorkPackage(readiness(false));
    const value = JSON.parse(JSON.stringify(workPackage));
    value.source.gates[0].blockers = ["secret=value"];
    value.source.blockers[0] = "managed_core:secret=value";
    expect(() =>
      parseManagedReleaseWorkPackageArtifact(JSON.stringify(value)),
    ).toThrow("managed_release_work_package_artifact_invalid");

    const markdown = serializeManagedReleaseWorkPackage(workPackage, "markdown");
    expect(() =>
      parseManagedReleaseWorkPackageArtifact(markdown.replace("Release ready: **no**", "Release ready: **yes**")),
    ).toThrow("managed_release_work_package_artifact_invalid");
  });

  it("accepts a completed package with no invented work", () => {
    const workPackage = buildManagedReleaseWorkPackage(readiness(true));
    const parsed = parseManagedReleaseWorkPackageArtifact(
      serializeManagedReleaseWorkPackage(workPackage, "markdown"),
    );
    expect(parsed.ready).toBe(true);
    expect(parsed.work_items).toEqual([]);
  });
});

function readiness(ready: boolean): ManagedReleaseReadiness {
  const gates = gateIds.map((id) => ({
    id,
    ready,
    enabled: ready,
    blockers: ready ? [] : [`${id}_disabled`],
  }));
  const blockers = gates.flatMap((gate) =>
    gate.blockers.map((blocker) => `${gate.id}:${blocker}`),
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
