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
  ".artifacts/automation/openrouter-workspace-control-plane-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-workspace-control-plane-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-workspace-control-plane-contract.csv";

const source = {
  byokSmoke: readFileSync("scripts/smoke/byok.ts", "utf8"),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  dashboardRoute: readFileSync("src/routes/dashboard.tsx", "utf8"),
  dashboardSmoke: readFileSync("scripts/smoke/dashboard.ts", "utf8"),
  docsRoute: readFileSync("src/routes/docs.tsx", "utf8"),
  guardrailsSmoke: readFileSync("scripts/smoke/guardrails.ts", "utf8"),
  generationContentPolicySmoke: readFileSync(
    "scripts/smoke/generation-content-policy.ts",
    "utf8",
  ),
  heartbeatContract: readFileSync(
    "scripts/check-automation-heartbeat-contract.ts",
    "utf8",
  ),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  observabilitySmoke: readFileSync("scripts/smoke/observability.ts", "utf8"),
  observabilityDeliverySmoke: readFileSync(
    "scripts/smoke/observability-webhook-delivery.ts",
    "utf8",
  ),
  openapiContract: readFileSync("src/lib/openapi-contract.server.ts", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
  smoke: readFileSync("scripts/smoke.ts", "utf8"),
  observabilityEgressTests: readFileSync("src/lib/observability-webhook-egress.server.test.ts", "utf8"),
  observabilityBackgroundTests: readFileSync("src/lib/observability-background.server.test.ts", "utf8"),
};

const assertions: Array<Assertion> = [];

record(
  "byok_helper_exercises_management_lifecycle",
  includesAll(source.byokSmoke, [
    "export async function smokeByokManagementApi",
    "expectStatus('/byok', 403, bearerToken)",
    "POST returned",
    "provider=openai&limit=1&offset=0",
    "/byok/{id} PATCH",
    "/byok/{id} DELETE",
    "masked OpenRouter-compatible credential",
  ]),
  pick(source.byokSmoke, "smokeByokManagementApi"),
);

record(
  "guardrails_helper_exercises_policy_and_assignments",
  includesAll(source.guardrailsSmoke, [
    "export async function smokeGuardrailManagementApi",
    "/guardrails POST",
    "/guardrails/{id} PATCH",
    "/assignments/keys",
    "/assignments/keys/remove",
    "/assignments/members",
    "/assignments/members/remove",
  ]),
  pick(source.guardrailsSmoke, "smokeGuardrailManagementApi"),
);

record(
  "observability_helper_exercises_destination_lifecycle",
  includesAll(source.observabilitySmoke, [
    "export async function smokeObservabilityDestinationManagementApi",
    "/observability/destinations POST",
    "/observability/destinations/{id} GET",
    "/observability/destinations/{id} PATCH",
    "did not mask secret-like config fields",
  ]),
  pick(source.observabilitySmoke, "smokeObservabilityDestinationManagementApi"),
);

record(
  "observability_delivery_smoke_exercises_runtime_gates",
  includesAll(source.observabilityDeliverySmoke, [
    "workspace_broadcast_toggle_blocks_delivery",
    "api_key_filter_blocks_unscoped_delivery",
    "private_endpoint_create_rejected_",
    "private_endpoint_update_rejected_",
    "public_https_endpoint_control_plane_accepted",
    "privacy_mode_payload_omits_key_and_content",
    "no_external_network_delivery_attempted",
    "fixture_rows_are_removed",
  ]) &&
    includesAll(source.observabilityEgressTests, [
      "pins a validated IP and strips connection override headers",
      // Match the rejection and single-send assertions, not a renamed title.
      "code: 'http_rejected'",
      "expect(deps.post).toHaveBeenCalledTimes(1)",
      "rejects mixed public/private DNS answers without sending",
      "expect(deps.post).toHaveBeenCalledWith",
    ]) &&
    includesAll(source.observabilityBackgroundTests, [
      "returns while webhook is pending and registers its lifetime with the Worker",
      "expect(result.attempted).toBe(1)",
      "contains failures without leaking the destination or token",
      "resolves.toBeUndefined()",
    ]) &&
    source.packageJson.includes('"smoke:observability-webhook-delivery"'),
  pick(source.observabilityDeliverySmoke, "workspace_broadcast_toggle_blocks_delivery"),
);

record(
  "generation_content_smoke_exercises_workspace_policy",
  includesAll(source.generationContentPolicySmoke, [
    "workspace_disabled_blocks_content_retention",
    "api_key_scope_blocks_unmatched_content",
    "invalid_sampling_policy_fails_closed",
    "sampling_policy_blocks_excluded_content",
    "enabled_scoped_policy_persists_content",
    "only_matching_generation_is_stored",
    "fixture_rows_are_removed",
  ]) && source.packageJson.includes('"smoke:generation-content-policy"'),
  pick(source.generationContentPolicySmoke, "workspace_disabled_blocks_content_retention"),
);

record(
  "authenticated_dashboard_smoke_runs_control_plane_helpers",
  includesAll(source.dashboardSmoke, [
    "import { smokeByokManagementApi }",
    "import { smokeGuardrailManagementApi }",
    "import { smokeObservabilityDestinationManagementApi }",
    "await smokeByokManagementApi(managementKey)",
    "await smokeGuardrailManagementApi(managementKey)",
    "await smokeObservabilityDestinationManagementApi(managementKey)",
    "await smokeWorkspaceManagementApi(managementKey)",
  ]),
  pick(source.dashboardSmoke, "await smokeByokManagementApi(managementKey)"),
);

record(
  "hosted_smoke_keeps_byok_management_gate",
  includesAll(source.smoke, [
    "import { smokeByokManagementApi }",
    'name: "openrouter BYOK management lifecycle"',
    "run: () => smokeByokManagementApi(apiKey)",
  ]),
  pick(source.smoke, "openrouter BYOK management lifecycle"),
);

record(
  "openapi_documents_control_plane_surfaces",
  includesAll(source.openapiContract, [
    '"/byok"',
    '"/byok/{id}"',
    '"/guardrails"',
    '"/guardrails/{id}"',
    '"/guardrails/{id}/assignments/keys"',
    '"/guardrails/{id}/assignments/members"',
    '"/observability/destinations"',
    '"/observability/destinations/{id}"',
  ]),
  pick(source.openapiContract, '"/observability/destinations"'),
);

record(
  "dashboard_workspaces_expose_control_plane_anchors",
  includesAll(source.dashboardRoute, [
    'const section = hashSectionMap[target]',
    'if (section) setActiveSectionState(section)',
    'guardrails: "guardrails"',
    'byok: "byok"',
    'observability: "observability"',
    'activeSection === "byok"',
    'activeSection === "guardrails"',
    'activeSection === "observability"',
  ]),
  pick(source.dashboardRoute, 'guardrails: "guardrails"'),
);

record(
  "dashboard_plugins_panel_links_to_honest_request_level_contract",
  includesAll(source.dashboardRoute, [
    'data-dashboard-plugins-panel="true"',
    'data-dashboard-plugins-contract-status="request-level-contract"',
    'data-dashboard-plugins-docs-link="true"',
    'data-dashboard-plugins-api-reference-link="true"',
    'hash="plugins"',
    'to="/api-reference"',
    'data-dashboard-plugin-row="web-search"',
    'data-dashboard-plugin-row="pdf-inputs"',
    'data-dashboard-plugin-row="response-healing"',
    'data-dashboard-plugin-row="pareto-router"',
    'plugin.contractStatusBody',
  ]),
  pick(source.dashboardRoute, 'data-dashboard-plugins-panel="true"'),
);

record(
  "openapi_documents_pareto_router_price_source_contract",
  includesAll(source.openapiContract, [
    "const paretoRouterPluginSchema",
    "price_source",
    'enum: ["prompt", "weighted_avg"]',
    '"x-speakeasy-unknown-values": "allow"',
  ]),
  pick(source.openapiContract, "price_source"),
);

record(
  "dashboard_plugins_copy_marks_workspace_defaults_as_planned",
  includesAll(source.i18n, [
    "Request-level plugin contract",
    "Workspace-level default persistence",
    "remain planned",
    "请求级插件契约",
    "工作区默认插件持久化",
    "仍是计划中能力",
  ]),
  pick(source.i18n, "Workspace-level default persistence"),
);

record(
  "docs_expose_plugins_request_schema_guide",
  includesAll(source.docsRoute, [
    'id="plugins"',
    'data-docs-plugins-guide="true"',
    '"plugins"',
    "web-search",
    "response-healing",
    "fusion",
  ]),
  pick(source.docsRoute, 'data-docs-plugins-guide="true"'),
);

record(
  "package_exposes_workspace_control_plane_contract",
  includesAll(source.packageJson, [
    '"workspace-control-plane:check"',
    "scripts/check-workspace-control-plane-contract.ts --json",
  ]),
  pick(source.packageJson, "workspace-control-plane:check"),
);

record(
  "contract_aggregator_runs_workspace_control_plane_contract",
  includesAll(source.checkContracts, [
    "Workspace control-plane contract",
    "scripts/check-workspace-control-plane-contract.ts",
  ]),
  pick(source.checkContracts, "Workspace control-plane contract"),
);

record(
  "runtime_preflight_runs_workspace_control_plane_contract",
  includesAll(source.runtimePreflight, [
    "workspaceControlPlaneContract",
    "checkWorkspaceControlPlaneContract",
    "workspace_control_plane_contract",
  ]),
  pick(source.runtimePreflight, "workspace_control_plane_contract"),
);

record(
  "heartbeat_tracks_workspace_control_plane_contract",
  includesAll(source.heartbeatContract, [
    "workspaceControlPlaneContract",
    "workspace_control_plane_contract",
    "Workspace control-plane contract",
  ]),
  pick(source.heartbeatContract, "workspaceControlPlaneContract"),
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
    "/dashboard#byok",
    "/dashboard#guardrails",
    "/dashboard#observability",
    "/dashboard#plugins",
    "/byok",
    "/guardrails",
    "/observability/destinations",
  ],
  object: "workspace_control_plane_contract",
  openrouter_surface: "Workspaces",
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
    `workspace-control-plane contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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
    "# Workspace Control Plane Contract",
    "",
    `- Status: ${value.status}`,
    `- Checked at: ${value.checked_at}`,
    `- Assertions: ${value.summary.passed_assertions}/${value.summary.total_assertions}`,
    "",
    "| Assertion | Passed |",
    "| --- | --- |",
    ...value.assertions.map(
      (assertion) => `| ${assertion.name} | ${assertion.passed ? "yes" : "no"} |`,
    ),
    "",
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join("\n")}\n`);
}

function writeCsv(path: string, value: Array<Assertion>) {
  const rows = [
    ["assertion", "passed", "value"],
    ...value.map((assertion) => [
      assertion.name,
      assertion.passed ? "true" : "false",
      assertion.value === undefined ? "" : JSON.stringify(assertion.value),
    ]),
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${rows.map(toCsvRow).join("\n")}\n`);
}

function toCsvRow(row: Array<string>) {
  return row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",");
}
