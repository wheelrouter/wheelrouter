import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

type RedirectCase = {
  expectedLocation: string;
  name: string;
  path: string;
};

type RedirectCheck = RedirectCase & {
  location: string | null;
  passed: boolean;
  status: number | null;
};

const args = new Set(process.argv.slice(2));
const emitJson = args.has("--json");
const baseUrl = process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000";
const viteDevCommand = [
  process.execPath,
  "node_modules/vite/bin/vite.js",
] as const;
const jsonArtifactPath =
  ".artifacts/automation/openrouter-dashboard-settings-redirects.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-dashboard-settings-redirects.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-dashboard-settings-redirects.csv";

const redirects: Array<RedirectCase> = [
  {
    expectedLocation: "/dashboard#settings",
    name: "settings_root_redirects_to_dashboard_settings",
    path: "/settings",
  },
  {
    expectedLocation: "/dashboard#api-keys",
    name: "settings_keys_redirects_to_dashboard_api_keys",
    path: "/settings/keys",
  },
  {
    expectedLocation: "/dashboard#billing",
    name: "settings_credits_redirects_to_dashboard_billing",
    path: "/settings/credits",
  },
  {
    expectedLocation: "/dashboard#preferences",
    name: "settings_preferences_redirects_to_dashboard_preferences",
    path: "/settings/preferences",
  },
  {
    expectedLocation: "/dashboard#privacy",
    name: "settings_privacy_redirects_to_dashboard_privacy",
    path: "/settings/privacy",
  },
];

let managedViteServer: ChildProcess | null = null;

try {
  managedViteServer = await ensureLocalViteDevServer();
  const checks = await Promise.all(redirects.map(checkRedirect));
  const failed = checks.filter((check) => !check.passed);
  const artifact = {
    artifact_paths: {
      csv: csvArtifactPath,
      json: jsonArtifactPath,
      markdown: markdownArtifactPath,
    },
    automation_id: "openrouter",
    base_url: baseUrl,
    checked_at: new Date().toISOString(),
    checks,
    object: "dashboard_settings_redirects_smoke",
    openrouter_surface: "Settings / Workspaces",
    ready: failed.length === 0,
    status: failed.length === 0 ? "passed" : "failed",
    summary: {
      failed_checks: failed.length,
      passed_checks: checks.length - failed.length,
      total_checks: checks.length,
    },
  };

  writeArtifacts(artifact);

  if (emitJson) {
    process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`);
  } else {
    process.stdout.write(
      `dashboard-settings-redirects ${artifact.status}: ${artifact.summary.passed_checks}/${artifact.summary.total_checks} checks passed\n`,
    );
  }

  if (!artifact.ready) {
    process.exitCode = 1;
  }
} finally {
  await stopChild(managedViteServer);
}

async function checkRedirect(input: RedirectCase): Promise<RedirectCheck> {
  try {
    const response = await fetch(new URL(input.path, baseUrl), {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    const location = normalizeLocation(response.headers.get("location"));
    return {
      ...input,
      location,
      passed:
        [301, 302, 303, 307, 308].includes(response.status) &&
        location === input.expectedLocation,
      status: response.status,
    };
  } catch {
    return {
      ...input,
      location: null,
      passed: false,
      status: null,
    };
  }
}

async function ensureLocalViteDevServer() {
  if (!isLocalSmokeTarget(baseUrl)) {
    return null;
  }

  const existing = await probePath("/settings", 1_000);
  if (existing.ok) {
    return null;
  }

  const url = new URL(baseUrl);
  const port = url.port || "3000";
  const child = spawn(
    viteDevCommand[0],
    [viteDevCommand[1], "dev", "--port", port, "--host", "127.0.0.1"],
    {
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  let exitCode: number | null = null;

  const appendOutput = (chunk: Buffer | string) => {
    output += String(chunk);
    if (output.length > 6000) {
      output = output.slice(-6000);
    }
  };

  child.stdout.on("data", appendOutput);
  child.stderr.on("data", appendOutput);
  child.on("exit", (code) => {
    exitCode = code;
  });

  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    const probe = await probePath("/settings", 1_500);
    if (probe.ok) {
      return child;
    }

    if (exitCode !== null) {
      break;
    }

    await delay(500);
  }

  child.kill("SIGTERM");
  throw new Error(
    `managed vite dev server did not become ready for ${baseUrl}: ${output.trim()}`,
  );
}

async function probePath(path: string, timeoutMs: number) {
  try {
    const response = await fetch(new URL(path, baseUrl), {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });

    return { ok: response.status < 500 };
  } catch {
    return { ok: false };
  }
}

async function stopChild(child: ChildProcess | null) {
  if (!child || child.killed) return;

  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5_000);
    child.once("close", () => {
      clearTimeout(timeout);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

function normalizeLocation(value: string | null) {
  if (!value) return null;

  try {
    const url = new URL(value, baseUrl);
    return `${url.pathname}${url.hash}`;
  } catch {
    return value;
  }
}

function isLocalSmokeTarget(target: string) {
  try {
    const url = new URL(target);
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

function writeArtifacts(value: {
  artifact_paths: { csv: string; json: string; markdown: string };
  base_url: string;
  checked_at: string;
  checks: Array<RedirectCheck>;
  status: string;
  summary: {
    failed_checks: number;
    passed_checks: number;
    total_checks: number;
  };
}) {
  writeJson(jsonArtifactPath, value);
  writeMarkdown(markdownArtifactPath, value);
  writeCsv(csvArtifactPath, value.checks);
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeMarkdown(path: string, value: Parameters<typeof writeArtifacts>[0]) {
  const lines = [
    "# Dashboard Settings Redirects Smoke",
    "",
    `- Status: ${value.status}`,
    `- Base URL: \`${value.base_url}\``,
    `- Checked at: ${value.checked_at}`,
    `- Checks: ${value.summary.passed_checks}/${value.summary.total_checks}`,
    "",
    "| Check | Path | Expected location | Actual location | Status | Passed |",
    "| --- | --- | --- | --- | --- | --- |",
    ...value.checks.map(
      (check) =>
        `| ${check.name} | ${check.path} | ${check.expectedLocation} | ${
          check.location ?? "n/a"
        } | ${check.status ?? "error"} | ${check.passed ? "yes" : "no"} |`,
    ),
    "",
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join("\n")}\n`);
}

function writeCsv(path: string, value: Array<RedirectCheck>) {
  const rows = [
    "check,path,expected_location,actual_location,status_code,passed",
    ...value.map((check) =>
      [
        csv(check.name),
        csv(check.path),
        csv(check.expectedLocation),
        csv(check.location ?? ""),
        check.status ?? "",
        check.passed,
      ].join(","),
    ),
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${rows.join("\n")}\n`);
}

function csv(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}
