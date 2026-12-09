import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { inspectTypescriptSdkPublishReadiness } from "../src/lib/typescript-sdk-publish-readiness";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultManifestPath = resolve(
  repositoryRoot,
  "packages/typescript-sdk/package.json",
);

export type TypescriptSdkPublishReadinessCliOptions = {
  manifestPath: string;
  requirePublishable: boolean;
};

export function parseTypescriptSdkPublishReadinessArgs(
  args: string[],
): TypescriptSdkPublishReadinessCliOptions {
  let manifestPath = defaultManifestPath;
  let requirePublishable = false;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--require-publishable") {
      requirePublishable = true;
      continue;
    }
    if (argument === "--manifest") {
      const path = args[index + 1];
      if (!path) throw new Error("missing_manifest_path");
      manifestPath = resolve(path);
      index += 1;
      continue;
    }
    throw new Error("unsupported_argument");
  }

  return { manifestPath, requirePublishable };
}

export function runTypescriptSdkPublishReadiness(
  options: TypescriptSdkPublishReadinessCliOptions,
): { exitCode: number; output: string } {
  let manifest: unknown;
  try {
    manifest = JSON.parse(readFileSync(options.manifestPath, "utf8")) as unknown;
  } catch {
    const output = JSON.stringify(
      { issues: ["unreadable_manifest"], ready: false },
      null,
      2,
    );
    return { exitCode: options.requirePublishable ? 1 : 0, output };
  }

  const report = inspectTypescriptSdkPublishReadiness(manifest);
  return {
    exitCode: options.requirePublishable && !report.ready ? 1 : 0,
    output: JSON.stringify(report, null, 2),
  };
}

function main(): void {
  try {
    const options = parseTypescriptSdkPublishReadinessArgs(process.argv.slice(2));
    const result = runTypescriptSdkPublishReadiness(options);
    process.stdout.write(`${result.output}\n`);
    process.exitCode = result.exitCode;
  } catch (error) {
    const code =
      error instanceof Error &&
      (error.message === "missing_manifest_path" ||
        error.message === "unsupported_argument")
        ? error.message
        : "readiness_check_failed";
    process.stderr.write(`${JSON.stringify({ error: code })}\n`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
