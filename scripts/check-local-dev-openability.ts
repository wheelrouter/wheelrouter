import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

type Check = {
  name: string;
  ok: boolean;
  expected_statuses: Array<number>;
  path: string;
  response_time_ms: number | null;
  status_code: number | null;
  details?: Record<string, unknown>;
};

const args = new Set(process.argv.slice(2));
const emitJson = args.has("--json");
const baseUrl = readArgValue("--base-url") ?? process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000";
const timeoutMs = readPositiveInteger(readArgValue("--timeout-ms")) ?? 15_000;
const slowThresholdMs = readPositiveInteger(readArgValue("--slow-threshold-ms")) ?? 12_000;
const checkedAt = new Date().toISOString();

const jsonArtifactPath = ".artifacts/automation/openrouter-local-dev-openability.json";
const markdownArtifactPath = ".artifacts/automation/openrouter-local-dev-openability.md";
const csvArtifactPath = ".artifacts/automation/openrouter-local-dev-openability.csv";

const checks = await Promise.all([
  checkHttp({
    expectedStatuses: [200],
    name: "homepage_ssr_reachable",
    path: "/",
  }),
  checkStatusApi(),
  checkHttp({
    expectedStatuses: [200, 302, 303, 307, 308],
    name: "dashboard_entry_reachable_or_auth_redirect",
    path: "/dashboard",
  }),
  checkHttp({
    expectedStatuses: [301, 302, 303, 307, 308],
    name: "workbench_legacy_redirect_reachable",
    path: "/workbench",
  }),
]);

const failedChecks = checks.filter((check) => !check.ok);
const slowChecks = checks.filter(
  (check) => check.response_time_ms !== null && check.response_time_ms > slowThresholdMs,
);
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  automation_id: "openrouter",
  base_url: baseUrl,
  checked_at: checkedAt,
  checks,
  object: "local_dev_openability",
  openrouter_surface: "Dashboard / API Keys local entry parity",
  ready: failedChecks.length === 0,
  slow_threshold_ms: slowThresholdMs,
  status: failedChecks.length === 0 ? "passed" : "failed",
  summary: {
    failed_checks: failedChecks.length,
    passed_checks: checks.length - failedChecks.length,
    slow_checks: slowChecks.length,
    total_checks: checks.length,
  },
  timeout_ms: timeoutMs,
};

writeArtifacts(artifact);

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`);
} else {
  process.stdout.write(
    `local-dev-openability ${artifact.status}: ${artifact.summary.passed_checks}/${artifact.summary.total_checks} checks passed for ${baseUrl}\n`,
  );
}

if (!artifact.ready) {
  process.exitCode = 1;
}

async function checkStatusApi(): Promise<Check> {
  const check = await checkHttp({
    expectedStatuses: [200],
    name: "status_api_reports_health",
    path: "/api/status",
  });

  if (!check.ok || check.status_code !== 200) {
    return check;
  }

  try {
    const response = await fetchWithTimeout("/api/status");
    const body = (await response.json()) as {
      object?: unknown;
      summary?: {
        systemStatus?: unknown;
      };
    };
    const systemStatus = body.summary?.systemStatus;
    return {
      ...check,
      details: {
        ...check.details,
        object: body.object ?? null,
        system_status: systemStatus ?? null,
      },
      ok: check.ok && body.object === "status" && systemStatus === "healthy",
    };
  } catch (error) {
    return {
      ...check,
      details: {
        ...check.details,
        parse_error: readErrorMessage(error),
      },
      ok: false,
    };
  }
}

async function checkHttp({
  expectedStatuses,
  name,
  path,
}: {
  expectedStatuses: Array<number>;
  name: string;
  path: string;
}): Promise<Check> {
  const startedAt = performance.now();

  try {
    const response = await fetchWithTimeout(path);
    const responseTimeMs = Math.round(performance.now() - startedAt);
    return {
      details: {
        location: response.headers.get("location"),
      },
      expected_statuses: expectedStatuses,
      name,
      ok: expectedStatuses.includes(response.status),
      path,
      response_time_ms: responseTimeMs,
      status_code: response.status,
    };
  } catch (error) {
    const responseTimeMs = Math.round(performance.now() - startedAt);
    return {
      details: {
        error: readErrorMessage(error),
      },
      expected_statuses: expectedStatuses,
      name,
      ok: false,
      path,
      response_time_ms: responseTimeMs,
      status_code: null,
    };
  }
}

async function fetchWithTimeout(path: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(new URL(path, baseUrl), {
      redirect: "manual",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function writeArtifacts(value: typeof artifact) {
  writeJson(jsonArtifactPath, value);
  writeMarkdown(markdownArtifactPath, value);
  writeCsv(csvArtifactPath, value.checks);
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeMarkdown(path: string, value: typeof artifact) {
  const lines = [
    "# Local Dev Openability",
    "",
    `- Status: ${value.status}`,
    `- Base URL: \`${value.base_url}\``,
    `- Checked at: ${value.checked_at}`,
    `- Checks: ${value.summary.passed_checks}/${value.summary.total_checks}`,
    `- Slow checks: ${value.summary.slow_checks}`,
    "",
    "| Check | Path | Status | Response time | Passed |",
    "| --- | --- | --- | --- | --- |",
    ...value.checks.map(
      (check) =>
        `| ${check.name} | ${check.path} | ${check.status_code ?? "error"} | ${check.response_time_ms ?? "n/a"}ms | ${
          check.ok ? "yes" : "no"
        } |`,
    ),
    "",
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join("\n")}\n`);
}

function writeCsv(path: string, value: Array<Check>) {
  const rows = [
    "check,path,status_code,response_time_ms,passed",
    ...value.map((check) =>
      [
        csv(check.name),
        csv(check.path),
        check.status_code ?? "",
        check.response_time_ms ?? "",
        check.ok,
      ].join(","),
    ),
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${rows.join("\n")}\n`);
}

function readArgValue(name: string) {
  const prefix = `${name}=`;
  const value = process.argv.find((arg) => arg.startsWith(prefix));
  return value?.slice(prefix.length);
}

function readPositiveInteger(value: string | undefined) {
  if (!value) {
    return null;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function readErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function csv(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}
