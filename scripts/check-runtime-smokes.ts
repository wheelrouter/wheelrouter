import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

type RuntimeCheck = {
  args?: Array<string>;
  command: string;
  forwardsNoArtifacts?: boolean;
  label: string;
  requiresBaseUrl?: boolean;
  runtimeRequirement: string;
  slug?: string;
};

type CheckResult = {
  blocker_reason?: string;
  command: string;
  label: string;
  runtime_requirement: string;
  status: "blocked" | "failed" | "passed" | "skipped";
};

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const baseUrl = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
const cliArgs = process.argv.slice(2);
const requirePass = cliArgs.includes("--require-pass");
const listChecks = cliArgs.includes("--list");
const writeArtifacts = !cliArgs.includes("--no-artifacts");
const onlyFilters = readOnlyFilters(cliArgs);
const envReadiness = readEnvReadiness();
const jsonArtifactPath =
  ".artifacts/automation/openrouter-runtime-smokes-check.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-runtime-smokes-check.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-runtime-smokes-check.csv";

const runtimeChecks: Array<RuntimeCheck> = [
  {
    args: ["--json"],
    command: "scripts/smoke/support-closeout-reconciliation.ts",
    label: "Support closeout reconciliation smoke",
    runtimeRequirement: "DATABASE_URL and support closeout seed data",
  },
  {
    args: ["--json"],
    command: "scripts/smoke/support-closeout-http.ts",
    label: "Support closeout HTTP smoke",
    runtimeRequirement: "reachable SMOKE_BASE_URL and DATABASE_URL",
  },
  {
    args: ["--json"],
    command: "scripts/smoke/support-closeout-browser.mjs",
    label: "Support closeout browser smoke",
    runtimeRequirement: "reachable SMOKE_BASE_URL and support closeout HTTP artifact",
  },
  {
    args: ["--json", "--allow-runtime-blockers"],
    command: "scripts/smoke/personal-first-success.ts",
    label: "Personal first-success smoke",
    runtimeRequirement: "reachable SMOKE_BASE_URL, session auth, DB, and provider runtime",
  },
  {
    args: ["--production-app"],
    command: "scripts/smoke/personal-first-success-controlled-provider.ts",
    forwardsNoArtifacts: true,
    label: "Personal first-success controlled provider fixture",
    requiresBaseUrl: false,
    runtimeRequirement: "self-managed app server, session auth, DB, and fake provider fixture",
    slug: "personal-first-success-controlled-provider",
  },
  {
    command: "scripts/smoke/activity-generation-feedback-ssr.ts",
    label: "Activity generation detail and feedback SSR runtime",
    requiresBaseUrl: false,
    runtimeRequirement:
      "self-managed local app server, DB migrations, Better Auth session, and generation feedback facts",
    slug: "generation-detail-feedback-runtime",
  },
  {
    args: ["--workspace-members-runtime", "--production-app"],
    command: "scripts/smoke/personal-first-success-controlled-provider.ts",
    forwardsNoArtifacts: true,
    label: "Workspace members runtime smoke",
    requiresBaseUrl: false,
    runtimeRequirement:
      "self-managed app server, session auth, DB migrations, and workspace management key",
    slug: "workspace-members-runtime",
  },
  {
    args: ["--openrouter-runtime-catalog", "--production-app"],
    command: "scripts/smoke/personal-first-success-controlled-provider.ts",
    forwardsNoArtifacts: true,
    label: "OpenRouter runtime catalog DB/session/BYOK smoke",
    requiresBaseUrl: false,
    runtimeRequirement:
      "self-managed app server, session auth, DB migrations, and controlled OpenRouter catalog/provider",
    slug: "openrouter-runtime-catalog",
  },
  {
    command: "scripts/check-first-success-server-facts-fixture.ts",
    label: "First success server facts fixture",
    requiresBaseUrl: false,
    runtimeRequirement:
      "backend generation metadata, activity aggregate, billing ledger, and API key status facts",
  },
  {
    args: ["--json"],
    command: "scripts/check-auth-key-code-exchange-fixture.ts",
    label: "Auth key code exchange DB fixture",
    runtimeRequirement: "DATABASE_URL and auth-code workspace fixture tables",
  },
  {
    command: "scripts/check-first-success-page-evidence-contract.ts",
    label: "First success page evidence contract",
    runtimeRequirement: "fresh personal first-success artifact with verified provider request",
  },
  {
    args: ["--json"],
    command: "scripts/smoke/chat-support-evidence.ts",
    label: "Chat support evidence smoke",
    runtimeRequirement: "reachable SMOKE_BASE_URL, session auth, and DB",
  },
  {
    command: "scripts/smoke/chat-support-evidence-session.ts",
    label: "Chat support evidence session ownership smoke",
    requiresBaseUrl: false,
    runtimeRequirement:
      "self-managed local app server, dual Better Auth sessions, DB generation facts, and support action log",
    slug: "chat-support-evidence-session",
  },
  {
    args: ["--json"],
    command: "scripts/smoke/chat-rooms-sync.ts",
    label: "Chat rooms sync smoke",
    runtimeRequirement: "reachable SMOKE_BASE_URL, session auth, DB, and chat rooms migration",
  },
  {
    args: ["--json"],
    command: "scripts/smoke/dashboard-provider-runtime.ts",
    label: "Dashboard provider runtime browser smoke",
    runtimeRequirement: "reachable SMOKE_BASE_URL, session auth, DB, and provider runtime settings",
  },
  {
    command: "scripts/smoke/model-endpoint-observability-browser.mjs",
    label: "Model endpoint observability truth browser smoke",
    runtimeRequirement:
      "reachable SMOKE_BASE_URL, system Chrome, and public model endpoint routes",
    slug: "model-endpoint-observability",
  },
  {
    command: "scripts/smoke/model-pricing-units-browser.mjs",
    label: "Model pricing units truth browser smoke",
    runtimeRequirement:
      "reachable SMOKE_BASE_URL, system Chrome, and public model detail routes",
    slug: "model-pricing-units",
  },
  {
    command: "scripts/smoke/model-provider-source-browser.mjs",
    label: "Model provider source truth browser smoke",
    runtimeRequirement:
      "reachable SMOKE_BASE_URL, system Chrome, and public model detail routes",
    slug: "model-provider-source",
  },
  {
    command: "scripts/smoke/public-model-insights-db.ts",
    label: "Public model insights DB truth smoke",
    requiresBaseUrl: false,
    runtimeRequirement:
      "local DATABASE_URL with current developer_app and usage_event migrations",
    slug: "public-model-insights-db",
  },
  {
    command: "scripts/smoke/model-public-insights-browser.mjs",
    label: "Public model insights browser smoke",
    runtimeRequirement:
      "reachable SMOKE_BASE_URL, local database, system Chrome, and public model detail route",
    slug: "model-public-insights-browser",
  },
];

if (listChecks) {
  for (const check of runtimeChecks) {
    console.log(
      `${check.slug ?? slugify(check.label)}\t${check.label}\t${check.command}`,
    );
  }
  process.exit(0);
}

const selectedRuntimeChecks =
  onlyFilters.length === 0
    ? runtimeChecks
    : runtimeChecks.filter((check) =>
        onlyFilters.some((filter) => matchesRuntimeCheck(check, filter)),
      );

if (selectedRuntimeChecks.length === 0) {
  console.error(
    `No runtime smoke checks matched --only ${onlyFilters.join(", ")}. Run --list to see valid checks.`,
  );
  process.exit(1);
}

const baseUrlReachable = await canReachBaseUrl();
const results: Array<CheckResult> = [];

if (!baseUrlReachable) {
  for (const check of selectedRuntimeChecks) {
    if (check.requiresBaseUrl === false) {
      console.log(`\n> ${check.label}`);
      const result = spawnRuntimeCheck(check);
      results.push({
        command: renderCommand(check),
        label: check.label,
        runtime_requirement: check.runtimeRequirement,
        status: result.status === 0 ? "passed" : "failed",
      });
    } else {
      results.push({
        blocker_reason: "base_url_unreachable",
        command: renderCommand(check),
        label: check.label,
        runtime_requirement: check.runtimeRequirement,
        status: "blocked",
      });
    }
  }
} else {
  for (const check of selectedRuntimeChecks) {
    console.log(`\n> ${check.label}`);
    const result = spawnRuntimeCheck(check);
    results.push({
      command: renderCommand(check),
      label: check.label,
      runtime_requirement: check.runtimeRequirement,
      status: result.status === 0 ? "passed" : "failed",
    });
  }
}

const failed = results.filter((result) => result.status === "failed");
const blocked = results.filter((result) => result.status === "blocked");
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  automation_id: "openrouter",
  base_url: baseUrl,
  checked_at: new Date().toISOString(),
  dev_server: {
    reachable: baseUrlReachable,
    start_command:
      `${process.execPath} node_modules/vite/bin/vite.js dev --port 3000`,
  },
  environment_readiness: envReadiness,
  object: "runtime_smokes_check",
  results,
  selection: {
    filters: onlyFilters,
    selected: selectedRuntimeChecks.map((check) => ({
      command: check.command,
      label: check.label,
      slug: check.slug ?? slugify(check.label),
    })),
    selected_count: selectedRuntimeChecks.length,
    total_available: runtimeChecks.length,
  },
  status:
    failed.length > 0
      ? "failed"
      : blocked.length > 0
        ? "blocked"
        : "passed",
  summary: {
    blocked: blocked.length,
    blocker_reasons: Array.from(
      new Set(
        results
          .map((result) => result.blocker_reason)
          .filter((reason): reason is string => Boolean(reason)),
      ),
    ),
    failed: failed.length,
    passed: results.filter((result) => result.status === "passed").length,
    total: results.length,
  },
};

if (writeArtifacts) {
  writeJson(jsonArtifactPath, artifact);
  writeText(markdownArtifactPath, renderMarkdown());
  writeText(csvArtifactPath, renderCsv());
}

if (artifact.status === "blocked") {
  console.log(
    `Runtime smoke gate blocked: ${baseUrl} is not reachable. Start dev server or set SMOKE_BASE_URL, then rerun with --require-pass if needed.`,
  );
} else if (artifact.status === "failed") {
  console.error("Runtime smoke gate failed:");
  for (const result of failed) {
    console.error(`- ${result.label}`);
  }
}

if (failed.length > 0 || (requirePass && blocked.length > 0)) {
  process.exit(1);
}

function spawnRuntimeCheck(check: RuntimeCheck) {
  const args = runtimeArgs(check);
  if (check.command.endsWith(".mjs")) {
    return spawnSync(process.execPath, [check.command, ...args], {
      cwd: rootDir,
      stdio: "inherit",
    });
  }

  return spawnSync(process.execPath, ["--import", "tsx", check.command, ...args], {
    cwd: rootDir,
    stdio: "inherit",
  });
}

async function canReachBaseUrl() {
  try {
    const response = await fetch(baseUrl, {
      method: "HEAD",
      signal: AbortSignal.timeout(3_000),
    });
    return response.status < 500;
  } catch {
    return false;
  }
}

function renderCommand(check: RuntimeCheck) {
  const args = runtimeArgs(check);
  if (check.command.endsWith(".mjs")) {
    return [process.execPath, check.command, ...args].join(" ");
  }

  return [process.execPath, "--import", "tsx", check.command, ...args].join(" ");
}

function runtimeArgs(check: RuntimeCheck) {
  const args = [...(check.args ?? [])];
  if (
    !writeArtifacts &&
    check.forwardsNoArtifacts &&
    !args.includes("--no-artifacts")
  ) {
    args.push("--no-artifacts");
  }
  return args;
}

function readOnlyFilters(args: Array<string>) {
  const filters: Array<string> = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--only") {
      const value = args[index + 1];
      if (value) {
        filters.push(...splitOnlyFilter(value));
        index += 1;
      }
      continue;
    }

    if (arg.startsWith("--only=")) {
      filters.push(...splitOnlyFilter(arg.slice("--only=".length)));
    }
  }

  return filters.map((filter) => filter.trim()).filter(Boolean);
}

function splitOnlyFilter(value: string) {
  return value.split(",").map((filter) => filter.trim());
}

function matchesRuntimeCheck(check: RuntimeCheck, filter: string) {
  const normalizedFilter = slugify(filter);
  const stableSlug = check.slug ?? slugify(check.label);

  if (stableSlug.includes(normalizedFilter)) return true;

  return (
    check.slug === undefined &&
    slugify(check.command).includes(normalizedFilter)
  );
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function readEnvReadiness() {
  const envFiles = [".env.local", ".env"].map((path) => {
    const contents = existsSync(path) ? readFileSync(path, "utf8") : "";
    return {
      has_anthropic_api_key: hasEnv(contents, "ANTHROPIC_API_KEY"),
      has_better_auth_secret: hasEnv(contents, "BETTER_AUTH_SECRET"),
      has_database_url: hasEnv(contents, "DATABASE_URL"),
      has_deepseek_api_key: hasEnv(contents, "DEEPSEEK_API_KEY"),
      has_google_client_id: hasEnv(contents, "GOOGLE_CLIENT_ID"),
      has_moonshot_api_key: hasEnv(contents, "MOONSHOT_API_KEY"),
      has_openai_api_key: hasEnv(contents, "OPENAI_API_KEY"),
      path,
      present: Boolean(contents),
    };
  });

  const anyEnv = (key: keyof (typeof envFiles)[number]) =>
    envFiles.some((file) => Boolean(file[key]));

  return {
    any_anthropic_api_key: anyEnv("has_anthropic_api_key"),
    any_better_auth_secret: anyEnv("has_better_auth_secret"),
    any_database_url: anyEnv("has_database_url"),
    any_deepseek_api_key: anyEnv("has_deepseek_api_key"),
    any_google_client_id: anyEnv("has_google_client_id"),
    any_moonshot_api_key: anyEnv("has_moonshot_api_key"),
    any_openai_api_key: anyEnv("has_openai_api_key"),
    env_files: envFiles,
    node_exec_path: process.execPath,
  };
}

function hasEnv(contents: string, key: string) {
  return new RegExp(`^${key}=`, "m").test(contents);
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}

function renderMarkdown() {
  return [
    "# Runtime Smokes Check",
    "",
    `- Status: ${artifact.status}`,
    `- Base URL: ${baseUrl}`,
    `- Dev server reachable: ${baseUrlReachable ? "yes" : "no"}`,
    `- DATABASE_URL present: ${envReadiness.any_database_url ? "yes" : "no"}`,
    `- Provider key present: ${
      envReadiness.any_openai_api_key ||
      envReadiness.any_anthropic_api_key ||
      envReadiness.any_deepseek_api_key ||
      envReadiness.any_moonshot_api_key
        ? "yes"
        : "no"
    }`,
    `- Passed: ${artifact.summary.passed}`,
    `- Blocked: ${artifact.summary.blocked}`,
    `- Failed: ${artifact.summary.failed}`,
    `- Selected checks: ${artifact.selection.selected_count}/${artifact.selection.total_available}`,
    `- Filters: ${artifact.selection.filters.join(", ") || "(none)"}`,
    "",
    "| Check | Status | Blocker | Requirement |",
    "| --- | --- | --- | --- |",
    ...results.map(
      (result) =>
        `| ${result.label} | ${result.status} | ${
          result.blocker_reason ?? ""
        } | ${result.runtime_requirement} |`,
    ),
    "",
  ].join("\n");
}

function renderCsv() {
  return [
    "label,status,blocker_reason,runtime_requirement,command",
    ...results.map(
      (result) =>
        `"${result.label}",${result.status},"${result.blocker_reason ?? ""}","${result.runtime_requirement}","${result.command.replaceAll(
          '"',
          '""',
        )}"`,
    ),
  ].join("\n");
}
