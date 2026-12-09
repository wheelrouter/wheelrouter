import { readFileSync } from "node:fs";

const packageJson = read("package.json");
const viteConfig = read("vite.config.ts");
const controlledSmoke = read(
  "scripts/smoke/personal-first-success-controlled-provider.ts",
);
const personalSmoke = read("scripts/smoke/personal-first-success.ts");

const checks = [
  {
    name: "dev_script_uses_stable_host_port",
    passed: packageJson.includes(
      '"dev": "vite dev --port 3000 --strictPort --host 127.0.0.1"',
    ),
  },
  {
    name: "tanstack_nitro_plugin_order_matches_official_runtime",
    passed:
      viteConfig.indexOf("tanstackStart()") < viteConfig.indexOf("nitro(") &&
      viteConfig.indexOf("nitro(") < viteConfig.indexOf("viteReact()"),
  },
  {
    name: "controlled_smoke_waits_for_real_auth_runtime",
    passed: includesAll(controlledSmoke, [
      "waitForHttp(`${appBaseUrl}/api/auth/get-session`, app)",
      'bodyText.trim() === "null"',
      "readReadyTimeoutMs",
      "180_000",
      "appOutput",
    ]),
  },
  {
    name: "managed_smoke_waits_for_real_auth_runtime",
    passed: includesAll(personalSmoke, [
      'const managedViteProbePath = "/api/auth/get-session"',
      '"--strictPort"',
      "Date.now() + 180_000",
      'body.trim() === "null"',
    ]),
  },
  {
    name: "managed_smoke_does_not_treat_vite_client_as_runtime_ready",
    passed: !personalSmoke.includes(
      'const managedViteProbePath = "/@vite/client"',
    ),
  },
];

const failed = checks.filter((check) => !check.passed);
process.stdout.write(
  `${JSON.stringify(
    {
      checks,
      object: "dev_runtime_readiness_contract",
      status: failed.length === 0 ? "passed" : "failed",
      summary: {
        failed_checks: failed.length,
        passed_checks: checks.length - failed.length,
        total_checks: checks.length,
      },
    },
    null,
    2,
  )}\n`,
);

if (failed.length > 0) process.exitCode = 1;

function read(path: string) {
  return readFileSync(path, "utf8");
}

function includesAll(source: string, values: Array<string>) {
  return values.every((value) => source.includes(value));
}
