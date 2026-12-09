import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { ManagedReleaseReadiness } from "./managed-release-readiness";
import { buildManagedReleaseWorkPackage } from "./managed-release-work-package";
import {
  parseManagedReleaseWorkPackageArtifact,
  serializeManagedReleaseWorkPackage,
} from "./managed-release-work-package-artifact";

const directories: string[] = [];
const buildScript = "scripts/build-managed-release-work-package.ts";
const checkScript = "scripts/check-managed-release-work-package.ts";

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

describe("managed release work package CLI", () => {
  it("supports explicit JSON and Markdown output without executing commands", () => {
    const json = run(buildScript, "--format=json");
    const markdown = run(buildScript, "--format=markdown");

    expect(json.status).toBe(1);
    expect(markdown.status).toBe(1);
    expect(parseManagedReleaseWorkPackageArtifact(json.stdout).ready).toBe(false);
    expect(parseManagedReleaseWorkPackageArtifact(markdown.stdout).ready).toBe(false);
    expect(markdown.stdout).toContain("Mode: read-only planning");
    expect(markdown.stderr).toBe("");
  });

  it("fails closed for an unsupported format", () => {
    const result = run(buildScript, "--format=yaml");
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toEqual({
      object: "managed_release_work_package_check",
      valid: false,
      blocker: "managed_release_work_package_blocked",
    });
  });

  it("checks a saved JSON or Markdown artifact and returns safe metadata", () => {
    const workPackage = buildManagedReleaseWorkPackage(readiness(true));
    for (const format of ["json", "markdown"] as const) {
      const file = artifactFile(serializeManagedReleaseWorkPackage(workPackage, format));
      const result = run(checkScript, "--file", file);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({
        object: "managed_release_work_package_artifact_check",
        valid: true,
        ready: true,
        source_sha256: workPackage.source_sha256,
        ready_items: 0,
        blocked_items: 0,
      });
      expect(result.stdout).not.toContain(file);
    }
  });

  it("rejects a tampered artifact without echoing its path or content", () => {
    const secret = "never-print-this-secret";
    const file = artifactFile(JSON.stringify({ secret }));
    const result = run(checkScript, "--file", file);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      valid: false,
      ready: false,
      blocker: "managed_release_work_package_artifact_invalid",
    });
    expect(result.stdout).not.toContain(secret);
    expect(result.stdout).not.toContain(file);
  });

  it("requires an explicit file and stays fail-closed by default", () => {
    const result = run(checkScript);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({ valid: false, ready: false });
  });
});

function run(script: string, ...args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", script, ...args], {
    encoding: "utf8",
  });
}

function artifactFile(raw: string) {
  const directory = mkdtempSync(join(tmpdir(), "managed-work-package-"));
  directories.push(directory);
  const file = join(directory, "artifact.txt");
  writeFileSync(file, raw, { encoding: "utf8", mode: 0o600 });
  return file;
}

function readiness(ready: boolean): ManagedReleaseReadiness {
  const ids = [
    "managed_core", "native_policy_evidence", "native_checkout",
    "commercial_policy", "off_session_auto_top_up", "recovery_scheduler",
    "sandbox_acceptance", "authenticated_acceptance", "image_acceptance",
  ];
  const gates = ids.map((id) => ({
    id, ready, enabled: ready, blockers: ready ? [] : [`${id}_disabled`],
  }));
  return {
    object: "managed_release_readiness",
    ready,
    mode: "read_only_preflight",
    billing_environment: "test",
    gates,
    blockers: gates.flatMap((gate) =>
      gate.blockers.map((blocker) => `${gate.id}:${blocker}`),
    ),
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
