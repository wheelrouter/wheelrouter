import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

type Assertion = {
  name: string;
  passed: boolean;
  value?: unknown;
};

const args = new Set(process.argv.slice(2));
const emitJson = args.has("--json");
const checkedAt = new Date().toISOString();
const jsonArtifactPath =
  ".artifacts/automation/openrouter-dashboard-provider-runtime-settings-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-dashboard-provider-runtime-settings-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-dashboard-provider-runtime-settings-contract.csv";

const source = {
  chatFailureRecovery: readFileSync(
    "scripts/check-chat-failure-recovery-contract.ts",
    "utf8",
  ),
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
  useChatCompletion: readFileSync("src/lib/chat/use-chat-completion.ts", "utf8"),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  runtimeSmokes: readFileSync("scripts/check-runtime-smokes.ts", "utf8"),
  dashboardRoute: readFileSync("src/routes/dashboard.tsx", "utf8"),
  dashboardProviderRuntimeBrowserSmoke: readFileSync(
    "scripts/smoke/dashboard-provider-runtime.ts",
    "utf8",
  ),
  heartbeatContract: readFileSync(
    "scripts/check-automation-heartbeat-contract.ts",
    "utf8",
  ),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  providerPreflightRoute: readFileSync(
    "src/routes/api/providers/preflight.ts",
    "utf8",
  ),
  providerRuntimePreflight: readFileSync(
    "src/lib/provider-runtime-preflight.server.ts",
    "utf8",
  ),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
  styles: readFileSync("src/styles.css", "utf8"),
};

const assertions: Array<Assertion> = [];

record(
  "dashboard_models_provider_runtime_env_without_secret_reads",
  includesAll(source.dashboardRoute, [
    "const dashboardProviderRuntimeEnv",
    "OPENAI_API_KEY",
    "OPENAI_BASE_URL",
    "ANTHROPIC_API_KEY",
    "GEMINI_API_KEY",
    "MISTRAL_API_KEY",
    "DEEPSEEK_API_KEY",
    "MOONSHOT_API_KEY",
    "XAI_API_KEY",
    "GROQ_API_KEY",
    "TOGETHER_API_KEY",
    "defaultBaseUrl",
    "providerRuntimeOrigin",
  ]),
  pick(source.dashboardRoute, "const dashboardProviderRuntimeEnv"),
);

record(
  "dashboard_builds_runtime_settings_from_catalog_health_and_byok",
  includesAll(source.dashboardRoute, [
    "function buildDashboardProviderRuntimeSettings",
    "credentials: byokCredentials",
    "health: providerHealth",
    "models: gatewayModels",
    "activeCredentialCount",
    "providerModels.length",
    "health?.status ?? \"verify\"",
  ]),
  pick(source.dashboardRoute, "function buildDashboardProviderRuntimeSettings"),
);

record(
  "dashboard_renders_provider_runtime_settings_anchor",
  includesAll(source.dashboardRoute, [
    "id=\"providers\"",
    "data-dashboard-provider-runtime-settings=\"ready\"",
    "data-dashboard-provider-runtime-summary=\"true\"",
    "data-dashboard-provider-runtime-checklist=\"true\"",
    "dashboard.providerRuntimeSettingsBody",
  ]),
  pick(source.dashboardRoute, "data-dashboard-provider-runtime-settings"),
);

record(
  "dashboard_surfaces_operator_repair_checklist",
  includesAll(source.dashboardRoute, [
    "dashboard.providerRuntimeChecklistTitle",
    "dashboard.providerRuntimeChecklistEnv",
    "dashboard.providerRuntimeChecklistPreflight",
    "dashboard.providerRuntimeChecklistRetry",
  ]),
  pick(source.dashboardRoute, "dashboard.providerRuntimeChecklistTitle"),
);

record(
  "dashboard_lists_each_provider_with_runtime_status_and_evidence",
  includesAll(source.dashboardRoute, [
    "data-dashboard-provider-runtime-row={provider.provider}",
    "data-dashboard-provider-runtime-status={",
    "provider.status",
    "dashboard.providerRuntimeKeyEnv",
    "dashboard.providerRuntimeBaseUrl",
    "dashboard.providerRuntimeByokVault",
    "dashboard.providerRuntimeSampleModel",
    "provider.activeCredentialCount",
    "provider.credentialCount",
    "provider.errorRate",
    "provider.avgLatencyMs",
  ]),
  pick(source.dashboardRoute, "data-dashboard-provider-runtime-row"),
);

record(
  "dashboard_links_provider_runtime_preflight_and_playground",
  includesAll(source.dashboardRoute, [
    "preflightHref",
    "/api/providers/preflight?provider=${encodeURIComponent(",
    "provider,",
    "model=${encodeURIComponent(sampleModel)}",
    "data-dashboard-provider-runtime-preflight=\"true\"",
    "dashboard.providerRuntimeOpenPreflight",
    "dashboard.providerRuntimeOpenPlayground",
    "model: provider.sampleModel",
  ]),
  pick(source.dashboardRoute, "data-dashboard-provider-runtime-preflight"),
);

record(
  "dashboard_provider_runtime_copy_is_bilingual_and_prevents_raw_key_confusion",
  includesAll(source.i18n, [
    "dashboard.providerRuntimeSettingsBody",
    "Provider runtime setup checklist",
    "Chat uses WheelRouter platform keys in the browser",
    "Raw OpenAI or provider tokens belong in provider runtime configuration",
    "服务商运行时",
    "真实 OpenAI 或服务商 token 应配置在运行时环境里",
    "dashboard.providerRuntimeOpenPreflight",
  ]),
  pick(source.i18n, "dashboard.providerRuntimeSettingsBody"),
);

record(
  "dashboard_provider_runtime_css_is_responsive_and_scannable",
  includesAll(source.styles, [
    ".dashboard-provider-runtime-settings",
    ".dashboard-provider-runtime-summary",
    ".dashboard-provider-runtime-checklist",
    ".dashboard-provider-runtime-row",
    ".dashboard-provider-runtime-actions",
    "[data-dashboard-provider-runtime-status=\"degraded\"]",
    "@media (max-width: 900px)",
  ]),
  pick(source.styles, ".dashboard-provider-runtime-settings"),
);

record(
  "chat_failure_repair_links_to_dashboard_provider_settings",
  // UI data attributes rendered in chat route
  includesAll(source.chatRoute, [
    "data-chat-provider-runtime-repair",
    "data-chat-provider-runtime-repair-primary",
    "href={lastFailure.provider_runtime_repair.href}",
    "chat.providerRuntimeRepairConfigure",
  ]) &&
    // /dashboard#providers href moved to use-chat-completion.ts after chat refactor
    includesAll(source.useChatCompletion, [
      "/dashboard#providers",
      "chat.providerRuntimeRepairConfigure",
    ]) &&
    source.chatFailureRecovery.includes("data-chat-provider-runtime-repair") &&
    source.chatFailureRecovery.includes("/dashboard#providers"),
  pick(source.chatRoute, "data-chat-provider-runtime-repair-primary"),
);

record(
  "provider_preflight_api_remains_the_runtime_truth_source",
  includesAll(source.providerRuntimePreflight, [
    "createProviderRuntimePreflight",
    "providerEnvironment",
    "configured",
    "blocker_code",
    "modelsPath",
    "keyEnv",
    "baseUrlEnv",
  ]) &&
    includesAll(source.providerPreflightRoute, [
      "createProviderRuntimePreflight",
      "modelId: url.searchParams.get('model')",
      "provider: url.searchParams.get('provider')",
      "Response.json",
    ]),
  pick(source.providerRuntimePreflight, "createProviderRuntimePreflight"),
);

record(
  "package_exposes_dashboard_provider_runtime_contract",
  includesAll(source.packageJson, [
    "\"dashboard-provider-runtime-settings:check\"",
    "scripts/check-dashboard-provider-runtime-settings-contract.ts --json",
    "\"smoke:dashboard-provider-runtime\"",
    "scripts/smoke/dashboard-provider-runtime.ts --json",
  ]),
  pick(source.packageJson, "dashboard-provider-runtime-settings:check"),
);

record(
  "contract_and_runtime_aggregators_run_dashboard_provider_runtime_gates",
  includesAll(source.checkContracts, [
    "Dashboard provider runtime settings contract",
    "scripts/check-dashboard-provider-runtime-settings-contract.ts",
  ]) &&
    !source.checkContracts.includes("Dashboard provider runtime browser smoke") &&
    includesAll(source.runtimeSmokes, [
    "Dashboard provider runtime browser smoke",
    "scripts/smoke/dashboard-provider-runtime.ts",
  ]),
  {
    contract: pick(source.checkContracts, "Dashboard provider runtime settings contract"),
    runtime: pick(source.runtimeSmokes, "Dashboard provider runtime browser smoke"),
  },
);

record(
  "dashboard_provider_runtime_browser_smoke_verifies_real_page_and_preflight",
  includesAll(source.dashboardProviderRuntimeBrowserSmoke, [
    "dashboard_provider_runtime_browser_smoke",
    "getAuthCookie",
    "data-dashboard-provider-runtime-settings",
    "data-dashboard-provider-runtime-row",
    "data-dashboard-provider-runtime-preflight",
    "/api/providers/preflight?provider=openai",
    "dashboard_provider_runtime_no_secret_like_values",
    "dashboard_provider_runtime_css_mobile_guardrails",
  ]),
  pick(source.dashboardProviderRuntimeBrowserSmoke, "dashboard_provider_runtime_browser_smoke"),
);

record(
  "heartbeat_tracks_dashboard_provider_runtime_contract",
  includesAll(source.heartbeatContract, [
    "dashboardProviderRuntimeSettingsContract",
    "dashboardProviderRuntimeBrowserSmoke",
    "dashboard_provider_runtime_settings_contract",
    "dashboard_provider_runtime_browser_smoke",
    "Dashboard provider runtime settings",
  ]),
  pick(source.heartbeatContract, "dashboardProviderRuntimeSettingsContract"),
);

record(
  "runtime_preflight_runs_dashboard_provider_runtime_contract",
  includesAll(source.runtimePreflight, [
    "dashboardProviderRuntimeSettingsContract",
    "dashboardProviderRuntimeBrowserSmoke",
    "checkDashboardProviderRuntimeSettingsContract",
    "checkDashboardProviderRuntimeBrowserSmoke",
    "dashboard_provider_runtime_settings_contract",
    "dashboard_provider_runtime_browser_smoke",
    "rootCommands.dashboardProviderRuntimeSettingsContract",
    "rootCommands.dashboardProviderRuntimeBrowserSmoke",
  ]),
  pick(source.runtimePreflight, "dashboard_provider_runtime_settings_contract"),
);

const failedAssertions = assertions.filter((assertion) => !assertion.passed);
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  automation_id: "openrouter",
  checked_at: checkedAt,
  entry_urls: [
    "/dashboard#providers",
    "/api/providers/preflight?provider=openai&model=openai%2Fgpt-4.1-mini",
    "/chat",
  ],
  object: "dashboard_provider_runtime_settings_contract",
  ready: failedAssertions.length === 0,
  status: failedAssertions.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
};

writeArtifacts(artifact);

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`);
} else {
  process.stdout.write(
    `dashboard-provider-runtime-settings contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  );
}

if (!artifact.ready) {
  process.exitCode = 1;
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function includesAll(sourceText: string, needles: Array<string>) {
  return needles.every((needle) => sourceText.includes(needle));
}

function pick(sourceText: string, needle: string) {
  const index = sourceText.indexOf(needle);

  if (index === -1) {
    return null;
  }

  return sourceText.slice(Math.max(0, index - 80), index + needle.length + 160);
}

function writeArtifacts(value: typeof artifact) {
  writeJson(jsonArtifactPath, value);
  writeMarkdown(markdownArtifactPath, value);
  writeCsv(csvArtifactPath, value.assertions);
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeMarkdown(path: string, value: typeof artifact) {
  const lines = [
    "# Dashboard Provider Runtime Settings Contract",
    "",
    `- Status: ${value.status}`,
    `- Checked at: ${value.checked_at}`,
    `- Assertions: ${value.summary.passed_assertions}/${value.summary.total_assertions}`,
    "",
    "| Assertion | Passed |",
    "| --- | --- |",
    ...value.assertions.map(
      (assertion) =>
        `| ${assertion.name} | ${assertion.passed ? "yes" : "no"} |`,
    ),
    "",
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join("\n")}\n`);
}

function writeCsv(path: string, value: Array<Assertion>) {
  const rows = [
    "assertion,passed",
    ...value.map((assertion) => `${csv(assertion.name)},${assertion.passed}`),
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${rows.join("\n")}\n`);
}

function csv(value: string) {
  return `"${value.replaceAll("\"", "\"\"")}"`;
}
