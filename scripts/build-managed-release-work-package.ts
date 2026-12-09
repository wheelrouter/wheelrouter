import { buildManagedReleaseReadiness } from "#/lib/managed-release-readiness";
import { buildManagedReleaseWorkPackage } from "#/lib/managed-release-work-package";
import {
  serializeManagedReleaseWorkPackage,
  type ManagedReleaseWorkPackageFormat,
} from "#/lib/managed-release-work-package-artifact";

try {
  const format = readFormat(process.argv.slice(2));
  const workPackage = buildManagedReleaseWorkPackage(
    buildManagedReleaseReadiness(),
  );
  process.stdout.write(serializeManagedReleaseWorkPackage(workPackage, format));
  if (!workPackage.ready) process.exitCode = 1;
} catch {
  process.stdout.write(
    `${JSON.stringify({
      object: "managed_release_work_package_check",
      valid: false,
      blocker: "managed_release_work_package_blocked",
    })}\n`,
  );
  process.exitCode = 1;
}

function readFormat(args: readonly string[]): ManagedReleaseWorkPackageFormat {
  if (args.length === 0) return "json";
  if (args.length !== 1 || !args[0]?.startsWith("--format=")) {
    throw new Error("managed_release_work_package_format_invalid");
  }
  const format = args[0].slice("--format=".length);
  if (format !== "json" && format !== "markdown") {
    throw new Error("managed_release_work_package_format_invalid");
  }
  return format;
}
