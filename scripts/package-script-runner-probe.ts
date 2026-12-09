import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const [mode, ...args] = process.argv.slice(2);

if (mode === "echo") {
  console.log(`PACKAGE_SCRIPT_RUNNER_PROBE ${JSON.stringify(args)}`);
  process.exit(0);
}

if (mode === "recurse") {
  const depth = Number(
    process.env.AI_GATEWAY_PACKAGE_SCRIPT_PROBE_DEPTH ?? "0",
  );
  if (!Number.isInteger(depth) || depth >= 3) {
    console.error("Package script recursion probe exceeded its depth limit.");
    process.exit(97);
  }

  const runnerPath = fileURLToPath(
    new URL("./run-package-script.mjs", import.meta.url),
  );
  const result = spawnSync(
    process.execPath,
    [runnerPath, "package-script-runner:probe", "--", "recurse"],
    {
      env: {
        ...process.env,
        AI_GATEWAY_PACKAGE_SCRIPT_PROBE_DEPTH: String(depth + 1),
      },
      stdio: "inherit",
      timeout: 10_000,
    },
  );

  if (result.error) console.error(result.error.message);
  process.exit(result.status ?? 1);
}

console.error(
  `Unknown package script runner probe mode: ${mode ?? "(missing)"}`,
);
process.exit(2);
