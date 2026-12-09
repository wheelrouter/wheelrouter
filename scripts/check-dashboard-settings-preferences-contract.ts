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
  ".artifacts/automation/openrouter-dashboard-settings-preferences-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-dashboard-settings-preferences-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-dashboard-settings-preferences-contract.csv";

const source = {
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  dashboardRoute: readFileSync("src/routes/dashboard.tsx", "utf8"),
  dataPolicy: readFileSync("src/lib/data-policy.ts", "utf8"),
  dataPolicyServer: readFileSync("src/lib/data-policy.server.ts", "utf8"),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  preferences: readFileSync("src/lib/preferences.ts", "utf8"),
  preferencesServer: readFileSync("src/lib/preferences.server.ts", "utf8"),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
  styles: readFileSync("src/styles.css", "utf8"),
  workspaces: readFileSync("src/lib/workspaces.ts", "utf8"),
  workspacesServer: readFileSync("src/lib/workspaces.server.ts", "utf8"),
};

const assertions: Array<Assertion> = [];

record(
  "dashboard_routes_settings_privacy_preferences_to_real_panels",
  includesAll(source.dashboardRoute, [
    'settings: "settings"',
    'privacy: "privacy"',
    'preferences: "preferences"',
    'data-dashboard-settings-panel="true"',
    'data-dashboard-privacy-panel="true"',
    'data-dashboard-preferences-panel="true"',
    'id="settings"',
    'id="privacy"',
    'id="preferences"',
  ]),
  pick(source.dashboardRoute, "data-dashboard-settings-panel"),
);

record(
  "workspace_settings_persist_name_and_discount_controls",
  includesAll(source.dashboardRoute, [
    "wsSettingsName",
    "onSaveWorkspaceSettings",
    "updateWorkspace",
    "persistWorkspaceFlag",
    "is_data_discount_logging_enabled",
    "section.settingsDiscountHint",
    "section.settingsSaved",
  ]) &&
    includesAll(source.workspaces, [
      "updateWorkspace",
      "createServerFn",
      "is_data_discount_logging_enabled",
    ]) &&
    includesAll(source.workspacesServer, [
      "is_data_discount_logging_enabled",
      "updateOpenRouterWorkspaceForUser",
      "isDataDiscountLoggingEnabled",
    ]),
  pick(source.dashboardRoute, "onSaveWorkspaceSettings"),
);

record(
  "privacy_controls_load_and_persist_account_data_policy",
  includesAll(source.dashboardRoute, [
    "getDataPolicy",
    "updateDataPolicy",
    "privacyToggles",
    "togglePrivacy",
    "updateProviderList",
    "persistAllowlist",
    "EligibilityPreview",
    "zdrOpenAI",
    "paidTrain",
    "freePublish",
    "data-chat-provider-add",
    "data-chat-allowlist-input",
  ]) &&
    includesAll(source.dataPolicy, [
      "getDataPolicy",
      "updateDataPolicy",
      "createServerFn",
      "getDataPolicyForCurrentUser",
      "updateDataPolicyForCurrentUser",
    ]) &&
    includesAll(source.dataPolicyServer, [
      "promptInjectionAllowlist",
      "allowedProviders",
      "ignoredProviders",
    ]),
  pick(source.dashboardRoute, "privacyToggles"),
);

record(
  "preferences_controls_load_and_persist_user_preferences",
  includesAll(source.dashboardRoute, [
    "getPreferences",
    "updatePreferences",
    "prefToggles",
    "togglePref",
    "persistDateFormat",
    "analyticsCookies",
    "lowBalanceAlerts",
    "chatCompletionNotifications",
    "data-pref-date-format",
  ]) &&
    includesAll(source.preferences, [
      "getPreferences",
      "updatePreferences",
      "createServerFn",
      "getPreferencesForCurrentUser",
      "updatePreferencesForCurrentUser",
    ]) &&
    includesAll(source.preferencesServer, [
      "analyticsCookies",
      "lowBalanceAlerts",
      "chatCompletionNotifications",
      "dateFormat",
    ]),
  pick(source.dashboardRoute, "prefToggles"),
);

record(
  "settings_preferences_copy_is_bilingual_and_openrouter_aligned",
  includesAll(source.i18n, [
    "dashboard.settings",
    "dashboard.privacy",
    "dashboard.preferences",
    "section.privacyDataPolicies",
    "Zero Data Retention",
    "section.privacyAllowedProviders",
    "section.allowlistTitle",
    "section.prefDateFormat",
    "section.prefAnalytics",
    "section.prefLowBalance",
    "设置",
    "隐私",
    "偏好设置",
  ]),
  pick(source.i18n, "section.privacyDataPolicies"),
);

record(
  "settings_preferences_panels_use_existing_responsive_dashboard_layout",
  includesAll(source.styles, [
    ".or-settings-block",
    ".or-settings-row",
    ".or-routing-block",
    ".or-routing-label-col",
    ".or-routing-content-col",
    ".or-toggle-row",
    ".or-provider-picker",
    ".or-provider-chip",
    "@media (max-width: 900px)",
  ]),
  pick(source.styles, ".or-settings-block"),
);

record(
  "package_exposes_settings_preferences_contract",
  source.packageJson.includes(
    '"dashboard-settings-preferences:check": "tsx scripts/check-dashboard-settings-preferences-contract.ts --json"',
  ),
  pick(source.packageJson, "dashboard-settings-preferences:check"),
);

record(
  "contract_aggregator_runs_settings_preferences_contract",
  includesAll(source.checkContracts, [
    "Dashboard settings preferences contract",
    "scripts/check-dashboard-settings-preferences-contract.ts",
  ]),
  pick(source.checkContracts, "Dashboard settings preferences contract"),
);

record(
  "runtime_preflight_runs_settings_preferences_contract",
  includesAll(source.runtimePreflight, [
    "dashboardSettingsPreferencesContract",
    "scripts/check-dashboard-settings-preferences-contract.ts",
    "dashboard_settings_preferences_contract",
  ]),
  pick(source.runtimePreflight, "dashboard_settings_preferences_contract"),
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
    "/dashboard#settings",
    "/dashboard#privacy",
    "/dashboard#preferences",
    "server-fn:getDataPolicy",
    "server-fn:updateDataPolicy",
    "server-fn:getPreferences",
    "server-fn:updatePreferences",
  ],
  object: "dashboard_settings_preferences_contract",
  openrouter_surface: "Settings / Preferences",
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
    `dashboard-settings-preferences contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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
    "# Dashboard Settings Preferences Contract",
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
