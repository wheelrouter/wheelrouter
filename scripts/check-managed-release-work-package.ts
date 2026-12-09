import { readFile, stat } from "node:fs/promises";

import { parseManagedReleaseWorkPackageArtifact } from "#/lib/managed-release-work-package-artifact";

const MAX_ARTIFACT_BYTES = 256 * 1024;

try {
  const file = readFileArgument(process.argv.slice(2));
  const fileStat = await stat(file);
  if (!fileStat.isFile() || fileStat.size <= 0 || fileStat.size > MAX_ARTIFACT_BYTES) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
  const workPackage = parseManagedReleaseWorkPackageArtifact(
    await readFile(file, "utf8"),
  );
  process.stdout.write(`${JSON.stringify({
    object: "managed_release_work_package_artifact_check",
    valid: true,
    ready: workPackage.ready,
    mode: "read_only_file_check",
    schema: workPackage.schema,
    source_sha256: workPackage.source_sha256,
    ready_items: workPackage.sequencing.ready_items,
    blocked_items: workPackage.sequencing.blocked_items,
    safety: workPackage.safety,
  }, null, 2)}\n`);
  if (!workPackage.ready) process.exitCode = 1;
} catch {
  process.stdout.write(`${JSON.stringify({
    object: "managed_release_work_package_artifact_check",
    valid: false,
    ready: false,
    mode: "read_only_file_check",
    blocker: "managed_release_work_package_artifact_invalid",
    safety: {
      exposes_secret_values: false,
      accesses_network: false,
      accesses_database: false,
      calls_payment_provider: false,
      calls_inference_provider: false,
      mutates_state: false,
    },
  }, null, 2)}\n`);
  process.exitCode = 1;
}

function readFileArgument(args: readonly string[]) {
  if (args.length !== 2 || args[0] !== "--file" || !args[1]?.trim()) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
  return args[1];
}
