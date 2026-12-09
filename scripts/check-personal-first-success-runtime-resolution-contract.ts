import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

type Check = {
  name: string;
  passed: boolean;
  value?: unknown;
};

const jsonArtifactPath =
  ".artifacts/automation/openrouter-personal-first-success-runtime-resolution-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-personal-first-success-runtime-resolution-contract.md";
const noArtifacts = process.argv.includes("--no-artifacts");
const checks: Array<Check> = [];

const smokeSource = read("scripts/smoke/personal-first-success.ts");
const readinessSource = read("src/lib/personal-onboarding-readiness.server.ts");
const dashboardSource = read("src/routes/dashboard.tsx");
const firstSuccessServerFactsFixtureSource = read(
  "scripts/check-first-success-server-facts-fixture.ts",
);
const controlledProviderOrchestratorSource = read(
  "scripts/smoke/personal-first-success-controlled-provider.ts",
);
const fakeOpenAIProviderSource = read("scripts/smoke/fake-openai-provider.ts");
const openAIProviderSource = read("src/lib/ai/providers/openai.server.ts");
const packageJson = read("package.json");
const runtimeSmokesSource = read("scripts/check-runtime-smokes.ts");
const viteConfigSource = read("vite.config.ts");
const automationPreflightSource = read(
  "scripts/check-automation-runtime-preflight.ts",
);
const contractsSource = read("scripts/check-contracts.ts");
const latestSmokeArtifact = readJson(
  ".artifacts/automation/openrouter-personal-first-success-smoke.json",
);

record(
  "smoke_exports_runtime_resolution_object",
  includesAll(smokeSource, [
    "runtime_resolution: buildRuntimeResolution()",
    "object: 'personal_first_success_runtime_resolution'",
    "provider_blocker: hasProviderBlocker",
    "auth_runtime_blocker: hasAuthRuntimeBlocker",
  ]),
);
record(
  "smoke_guides_quota_or_byok_recovery",
  includesAll(smokeSource, [
    "resolve_provider_quota_or_byok_before_live_first_success",
    "provider_recovery: providerRecovery",
    "start_database_and_verify_auth_session",
    "auth_session_runtime_unavailable",
    "object: 'personal_first_success_provider_recovery'",
    "server_preflight_evidence: buildServerPreflightEvidence()",
    "object: 'personal_first_success_server_preflight_evidence'",
    "chat_provider_blocker:",
    "models_probe:",
    "readiness:",
    "dashboard:",
    "blocker_code:",
    "blocker_status:",
    "dashboard_actions:",
    "support_packet:",
    "pre_provider_checks_passed:",
    "openrouter_reference:",
    "OpenRouter Authentication/API Keys",
    "https://openrouter.ai/docs/api-reference/authentication",
    "https://openrouter.ai/docs/api/reference/errors-and-debugging",
    "https://openrouter.ai/docs/api/reference/limits",
    "https://openrouter.ai/docs/guides/overview/auth/byok",
    "API requests authenticate with Bearer API keys.",
    "API keys can have credit limits",
    "402 means the account or API key has insufficient credits.",
    "429 means the request is rate limited and should honor Retry-After when present.",
    "BYOK lets a workspace route through provider keys",
    "related_urls:",
    "dashboard_entrypoints:",
    "recovery_action_count: 4",
    "check_billing_credits",
    "check_byok_provider_quota",
    "check_api_key_scope",
    "check_usage_evidence",
    "/dashboard#billing",
    "/dashboard#byok",
    "/dashboard#api-keys",
    "/dashboard#usage",
    "Open /dashboard#billing to check shared credits and ledger rows.",
    "Open /dashboard#byok to check BYOK credentials and upstream provider quota.",
  ]),
);
record(
  "latest_smoke_artifact_has_provider_recovery_dashboard_actions",
  latestSmokeArtifactHasProviderRecoveryActions(),
  pickLatestSmokeRuntimeResolution(),
);
record(
  "latest_smoke_artifact_keeps_provider_blocker_recoverable",
  latestSmokeArtifactKeepsProviderBlockerRecoverable(),
  pickLatestSmokeProviderRecovery(),
);
record(
  "latest_smoke_artifact_has_server_preflight_evidence",
  latestSmokeArtifactHasServerPreflightEvidence(),
  pickLatestSmokeServerPreflightEvidence(),
);
record(
  "smoke_keeps_runtime_blocker_out_of_hard_failures",
  includesAll(smokeSource, [
    "chat_completion_runtime_provider_blocker",
    "insufficient_quota",
    "smoke_base_url_unavailable",
    "auth_session_runtime_unavailable",
    "start_database_and_verify_auth_session",
    "start_local_server_or_set_smoke_base_url",
    "pre_provider_checks",
    "hasPassedAssertion",
    "hardFailures",
    "allowRuntimeBlockers",
  ]),
);
record(
  "smoke_supports_controlled_provider_fixture_mode",
  includesAll(smokeSource, [
    "--controlled-provider-fixture",
    "controlledProviderFixture",
    "controlled_provider_fixture",
    "ensureControlledProviderFixture",
    "buildManagedViteEnv",
    "parseFixtureReadyLine",
    "controlled_provider_fixture_ready",
    "buildControlledProviderFixtureMetadata",
    "controlled_provider_fixture_request_id",
    "controlled_management_key_provider_dispatch_unchanged",
    "controlled_platform_key_provider_dispatch_incremented",
    "readControlledProviderDispatches",
    "/__fixture/stats",
    "BETTER_AUTH_URL: baseUrl",
    "OPENAI_BASE_URL: fixtureOpenAiBaseUrl",
    "fixture-openai-",
    "provider_request_id",
  ]),
);
record(
  "controlled_provider_recovery_distinguishes_quota_and_rate_limits",
  includesAll(smokeSource, [
    "verifyControlledProviderRecoveryResponses",
    "verifyControlledProviderRecoveryResponse",
    "_recovery_classification",
    "provider_request_id:",
    "retry_after:",
    "retryable:",
    "kind: 'provider_quota'",
    "kind: 'rate_limit'",
    "wait_for_retry_window_then_retry_first_success",
  ]) &&
    includesAll(fakeOpenAIProviderSource, [
      "Trigger controlled provider quota failure.",
      "Trigger controlled provider rate limit.",
      "code: 'insufficient_quota'",
      "code: 'rate_limit_exceeded'",
      "response.setHeader('retry-after', '120')",
      "response.setHeader('retry-after', '3')",
    ]) &&
    includesAll(openAIProviderSource, [
      "upstream.headers.get('retry-after')",
      "headers.set('retry-after', retryAfter)",
    ]),
);
record(
  "controlled_first_success_reconciles_management_credits_and_ledger",
  includesAll(smokeSource, [
    "management_credits_summary_after_first_success_status",
    "management_credits_total_usage_reconciles_debit_ledger",
    "first_success_dashboard_usage_and_billing_hrefs_share_generation",
    "credits_total_usage_micro_usd",
    "credits_debit_total_micro_usd",
    "/api/v1/credits",
    "#usage",
    "#billing",
  ]),
);
record(
  "controlled_first_success_reconciles_exact_credit_delta",
  includesAll(smokeSource, [
    "management_credits_before_first_success_status",
    "management_credits_first_success_delta_matches_generation",
    "credits_balance_delta_micro_usd",
    "credits_total_usage_delta_micro_usd",
    "generation_debit_amount_micro_usd",
    "generation_debit_balance_after_micro_usd",
    "generation_debit_row_count",
    "generation_debit_type",
    "ledgerBody.generation_filter === input.generationId",
    "credits_delta_reconciled",
  ]),
);
record(
  "controlled_first_success_proves_deleted_bearers_are_revoked",
  includesAll(smokeSource, [
    "verifyRevokedApiKey",
    "cleanup_platform_key_bearer_revoked",
    "cleanup_management_key_bearer_revoked",
    'response.status === 401 && error.code === "invalid_api_key"',
  ]),
);
record(
  "controlled_provider_rejects_blocked_smoke_results",
  includesAll(controlledProviderOrchestratorSource, [
    'smokeResultStatus !== "passed"',
    "process.exitCode = 1",
  ]),
);
record(
  "fake_openai_provider_implements_minimal_chat_completion",
  includesAll(fakeOpenAIProviderSource, [
    "fake_openai_provider",
    "/v1/chat/completions",
    "object: 'chat.completion'",
    "completion_tokens",
    "prompt_tokens",
    "total_tokens",
    "fixture-openai-",
    "chat_completion_dispatches",
    "/__fixture/stats",
  ]),
);
record(
  "controlled_provider_orchestrator_starts_fixture_app_and_smoke",
  includesAll(controlledProviderOrchestratorSource, [
    "scripts/smoke/fake-openai-provider.ts",
    "OPENAI_BASE_URL",
    "OPENAI_API_KEY",
    "SMOKE_FAKE_PROVIDER_ORIGIN",
    "vite.js",
    "--controlled-provider-fixture",
    "SMOKE_BASE_URL",
    "waitForHttp",
    "stopChild",
  ]),
);
record(
  "controlled_provider_orchestrator_runs_page_evidence_gates",
  includesAll(controlledProviderOrchestratorSource, [
    "scripts/check-first-success-page-evidence-contract.ts",
    "scripts/smoke/playground-first-success-browser.ts",
  ]),
);
record(
  "server_facts_fixture_exports_openrouter_usage_and_dashboard_evidence",
  includesAll(firstSuccessServerFactsFixtureSource, [
    "openRouterStyleResponse",
    "object: 'chat.completion'",
    "postSuccessEvidence",
    "generation_metadata_href",
    "activity_href",
    "billing_ledger_href",
    "dashboard_usage_href",
    "usage_cost_micro_usd",
    "controlled_fixture",
    "openrouter_reference",
  ]),
);
record(
  "server_facts_fixture_writes_machine_readable_artifacts",
  includesAll(firstSuccessServerFactsFixtureSource, [
    "openrouter-first-success-server-facts-fixture.json",
    "openrouter-first-success-server-facts-fixture.md",
    "openrouter-first-success-server-facts-fixture.csv",
    "renderCsv",
  ]),
);
record(
  "markdown_surfaces_next_action",
  includesAll(smokeSource, [
    "payload.runtime_resolution.next_action",
    "- Next action:",
  ]),
);
record(
  "readiness_exposes_runtime_resolution_contract",
  includesAll(readinessSource, [
    "PersonalOnboardingFirstSuccessRuntimeResolutionContract",
    "runtime_resolution_contract",
    "object: 'personal_first_success_runtime_resolution_contract'",
    "recovery_matrix",
    "check_shared_credits",
    "check_byok_provider_quota",
    "check_key_scope",
    "check_usage_evidence",
    "Credit wallet balance and ledger rows",
    "BYOK vault rows and provider runtime preflight",
    "support_packet_contract",
    "object: 'personal_first_success_provider_recovery_support_packet_contract'",
    "support_packet.pre_provider_checks_passed",
    "support_packet.recovery_action_count",
    "support_packet.source",
    "resolve_provider_quota_or_byok_before_live_first_success",
    '[data-personal-onboarding-first-success-runtime-resolution="ready"]',
    '[data-personal-onboarding-first-success-runtime-resolution-support-packet="ready"]',
    '[data-dashboard-first-success-provider-recovery-billing="ready"]',
    "[data-dashboard-first-success-provider-recovery-billing-field]",
  ]),
);
record(
  "dashboard_renders_runtime_resolution_entrypoints",
  includesAll(dashboardSource, [
    "firstRunRuntimeResolutionContract",
    'data-personal-onboarding-first-success-runtime-resolution="ready"',
    'data-personal-onboarding-first-success-runtime-resolution-matrix="ready"',
    "data-personal-onboarding-first-success-runtime-resolution-action",
    'data-personal-onboarding-first-success-runtime-resolution-support-packet="ready"',
    "firstRunRuntimeResolutionContract.support_packet_contract.required_fields.map",
    "First-success provider recovery support packet fields",
    "firstRunRuntimeResolutionContract.recovery_matrix.map",
    "First-success runtime recovery entrypoints",
    "dashboard_entrypoints.map",
    'data-dashboard-first-success-provider-recovery-billing="ready"',
    'data-dashboard-first-success-provider-recovery-billing-copy="true"',
    "data-dashboard-first-success-provider-recovery-billing-field",
    "data-dashboard-first-success-provider-recovery-billing-action",
    "First-success billing recovery support packet",
    "onCopyFirstSuccessBillingRecoverySupportPacket",
    "dashboard_first_success_billing_provider_recovery_support_packet",
    "provider_token_included: false",
    "api_key_secret_included: false",
    ".required_selectors",
    "Billing recovery support packet copied.",
  ]),
);
record(
  "package_exposes_runtime_resolution_contract",
  includesAll(packageJson, [
    '"smoke:fake-openai-provider"',
    '"personal-first-success-runtime-resolution:check"',
    '"first-success-server-facts:check"',
    '"smoke:personal-first-success:fixture"',
    '"smoke:personal-first-success:fixture": "tsx scripts/smoke/personal-first-success-controlled-provider.ts --production-app"',
    "scripts/smoke/fake-openai-provider.ts",
    "scripts/check-personal-first-success-runtime-resolution-contract.ts",
    "scripts/check-first-success-server-facts-fixture.ts",
  ]),
);
record(
  "controlled_provider_runtime_is_production_authoritative",
  runtimeSmokesSource.includes(
    'args: ["--production-app"],\n    command: "scripts/smoke/personal-first-success-controlled-provider.ts",\n    forwardsNoArtifacts: true,\n    label: "Personal first-success controlled provider fixture"',
  ) &&
    includesAll(controlledProviderOrchestratorSource, [
      'process.argv.includes("--production-app")',
      'const devApp = process.argv.includes("--dev-app")',
      "const productionApp = !devApp",
      "--dev-app cannot be combined with --production-app or --reuse-production-app",
      '[viteCli, "build"]',
      '`${appBaseUrl}/api/auth/get-session`',
      "child.exitCode !== null",
      'response.status === 200 && bodyText.trim() === "null"',
    ]) &&
    smokeSource.includes(
      "if (externallyManagedControlledProviderFixture) {\n    return null;\n  }",
    ) &&
    includesAll(automationPreflightSource, [
      "scripts/smoke/personal-first-success-controlled-provider.ts --production-app",
      '"--production-app"',
      "timeout: 300_000",
    ]),
);
record(
  "controlled_provider_runtime_isolates_build_state",
  includesAll(controlledProviderOrchestratorSource, [
    "if (!reuseProductionApp)",
    "runtimeIsolationDir = await mkdtemp(",
    'join(rootDir, "node_modules", ".ai-gateway-controlled-runtime-")',
    "AI_GATEWAY_NITRO_BUILD_DIR",
    "AI_GATEWAY_VITE_CACHE_DIR",
    "await buildProductionApp(viteRuntimeEnv)",
    "...viteRuntimeEnv",
    "await rm(runtimeIsolationDir, { force: true, recursive: true })",
  ]) &&
    includesAll(viteConfigSource, [
      "commandScope = command === 'serve' ? 'dev' : 'build'",
      "process.env.AI_GATEWAY_NITRO_BUILD_DIR?.trim()",
      "`node_modules/.nitro/${commandScope}`",
      "process.env.AI_GATEWAY_VITE_CACHE_DIR?.trim()",
      "`node_modules/.vite/${commandScope}`",
      "buildDir: nitroBuildDir",
      "cacheDir: viteCacheDir",
      "generatedTypesDir: `${nitroBuildDir}/types`",
    ]),
);
record(
  "contract_aggregator_runs_runtime_resolution_contract",
  includesAll(contractsSource, [
    "Personal first-success runtime resolution contract",
    "First success server facts fixture",
    "scripts/check-personal-first-success-runtime-resolution-contract.ts",
    "scripts/check-first-success-server-facts-fixture.ts",
  ]),
);

const failed = checks.filter((check) => !check.passed);
const artifact = {
  artifact_paths: {
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  checked_at: new Date().toISOString(),
  checks,
  object: "personal_first_success_runtime_resolution_contract",
  status: failed.length === 0 ? "passed" : "failed",
  summary: {
    failed_checks: failed.length,
    passed_checks: checks.length - failed.length,
    total_checks: checks.length,
  },
};

if (!noArtifacts) {
  writeJson(jsonArtifactPath, artifact);
  writeText(markdownArtifactPath, renderMarkdown());
}

if (failed.length > 0) {
  console.error("Personal first-success runtime resolution contract failed:");
  for (const check of failed) {
    console.error(`- ${check.name}`);
  }
  process.exit(1);
}

console.log("Personal first-success runtime resolution contract passed.");

function read(path: string) {
  if (!existsSync(path)) {
    record(`${path}_exists`, false);
    return "";
  }

  return readFileSync(path, "utf8");
}

function readJson(path: string) {
  const contents = read(path);
  if (!contents) return null;

  try {
    return JSON.parse(contents) as unknown;
  } catch (error) {
    record(`${path}_valid_json`, false, readErrorMessage(error));
    return null;
  }
}

function record(name: string, passed: boolean, value?: unknown) {
  checks.push({ name, passed, value });
}

function includesAll(source: string, needles: Array<string>) {
  const normalizedSource = normalizeQuotes(source);
  return needles.every(
    (needle) =>
      source.includes(needle) ||
      normalizedSource.includes(normalizeQuotes(needle)),
  );
}

function normalizeQuotes(value: string) {
  return value.replaceAll('"', "'");
}

function latestSmokeArtifactHasProviderRecoveryActions() {
  if (latestSmokeArtifactPassedWithServerFacts()) return true;
  if (latestSmokeArtifactHasAuthRuntimeBlocker()) return true;

  const actions = getLatestSmokeProviderRecoveryActions();
  const keys = actions.map((action) => asString(asRecord(action).key));
  const hrefs = actions.map((action) => asString(asRecord(action).href));

  return (
    keys.includes("check_billing_credits") &&
    keys.includes("check_byok_provider_quota") &&
    keys.includes("check_api_key_scope") &&
    keys.includes("check_usage_evidence") &&
    hrefs.includes("/dashboard#billing") &&
    hrefs.includes("/dashboard#byok") &&
    hrefs.includes("/dashboard#api-keys") &&
    hrefs.includes("/dashboard#usage")
  );
}

function latestSmokeArtifactKeepsProviderBlockerRecoverable() {
  if (latestSmokeArtifactPassedWithServerFacts()) return true;
  if (latestSmokeArtifactHasAuthRuntimeBlocker()) return true;

  const artifact = asRecord(latestSmokeArtifact);
  const summary = asRecord(artifact.summary);
  const runtimeResolution = asRecord(artifact.runtime_resolution);
  const providerRecovery = asRecord(runtimeResolution.provider_recovery);
  const openRouterReference = asRecord(providerRecovery.openrouter_reference);
  const supportPacket = asRecord(providerRecovery.support_packet);
  const runtimeBlockers = asArray(artifact.runtime_blockers).map(asString);
  const dashboardEntryPoints = asArray(supportPacket.dashboard_entrypoints).map(
    asString,
  );

  return (
    artifact.status === "blocked" &&
    artifact.ready === true &&
    summary.hard_failures === 0 &&
    runtimeBlockers.includes("chat_completion_runtime_provider_blocker") &&
    runtimeResolution.provider_blocker === true &&
    runtimeResolution.next_action ===
      "resolve_provider_quota_or_byok_before_live_first_success" &&
    providerRecovery.object === "personal_first_success_provider_recovery" &&
    isRecoverableProviderBlocker(
      providerRecovery.blocker_code,
      providerRecovery.blocker_status,
    ) &&
    openRouterReference.surface === "OpenRouter Authentication/API Keys" &&
    openRouterReference.url ===
      "https://openrouter.ai/docs/api-reference/authentication" &&
    dashboardEntryPoints.includes("/dashboard#billing") &&
    dashboardEntryPoints.includes("/dashboard#byok") &&
    dashboardEntryPoints.includes("/dashboard#api-keys") &&
    dashboardEntryPoints.includes("/dashboard#usage") &&
    supportPacket.next_action ===
      "resolve_provider_quota_or_byok_before_live_first_success" &&
    supportPacket.pre_provider_checks_passed === true &&
    supportPacket.recovery_action_count === 4 &&
    supportPacket.source === "live_provider"
  );
}

function latestSmokeArtifactHasServerPreflightEvidence() {
  const artifact = asRecord(latestSmokeArtifact);
  const evidence = asRecord(artifact.server_preflight_evidence);
  const postSuccessEvidence = asRecord(artifact.post_success_evidence);
  const apiKey = asRecord(evidence.api_key);
  const dashboard = asRecord(evidence.dashboard);
  const readiness = asRecord(evidence.readiness);
  const modelsProbe = asRecord(evidence.models_probe);
  const chatProviderBlocker = asRecord(evidence.chat_provider_blocker);
  const evidenceSource = asString(evidence.source);
  const dashboardEntryPoints = asArray(evidence.dashboard_entrypoints).map(
    asString,
  );

  if (latestSmokeArtifactHasAuthRuntimeBlocker()) {
    return (
      evidence.object === "personal_first_success_server_preflight_evidence" &&
      evidenceSource === "controlled_provider_fixture" &&
      dashboard.authenticated === false &&
      apiKey.created === false &&
      modelsProbe.passed === false &&
      dashboardEntryPoints.includes("/dashboard#billing") &&
      dashboardEntryPoints.includes("/dashboard#byok") &&
      dashboardEntryPoints.includes("/dashboard#api-keys") &&
      dashboardEntryPoints.includes("/dashboard#usage")
    );
  }

  return (
    evidence.object === "personal_first_success_server_preflight_evidence" &&
    dashboard.authenticated === true &&
    dashboard.status === 200 &&
    readiness.loaded === true &&
    readiness.status === 200 &&
    apiKey.created === true &&
    asString(apiKey.id).length > 0 &&
    apiKey.key_prefix === "sk-agw" &&
    modelsProbe.passed === true &&
    modelsProbe.status === 200 &&
    modelsProbe.object === "list" &&
    ((artifact.status === "blocked" &&
      evidenceSource === "live_provider" &&
      isRecoverableProviderBlocker(
        chatProviderBlocker.code,
        chatProviderBlocker.status,
      )) ||
      (artifact.status === "passed" &&
        evidenceSource === "controlled_provider_fixture" &&
        chatProviderBlocker.code === undefined &&
        postSuccessEvidence.status === "verified" &&
        postSuccessEvidence.activity_evidence_found === true &&
        postSuccessEvidence.billing_ledger_found === true &&
        postSuccessEvidence.key_status_found === true &&
        asString(postSuccessEvidence.generation_id).length > 0 &&
        asString(postSuccessEvidence.provider_request_id).startsWith(
          "fixture-openai-",
        ))) &&
    dashboardEntryPoints.includes("/dashboard#billing") &&
    dashboardEntryPoints.includes("/dashboard#byok") &&
    dashboardEntryPoints.includes("/dashboard#api-keys") &&
    dashboardEntryPoints.includes("/dashboard#usage")
  );
}

function latestSmokeArtifactHasAuthRuntimeBlocker() {
  const artifact = asRecord(latestSmokeArtifact);
  const summary = asRecord(artifact.summary);
  const runtimeResolution = asRecord(artifact.runtime_resolution);
  const runtimeBlockers = asArray(artifact.runtime_blockers).map(asString);
  const supportCopy = asArray(runtimeResolution.support_copy).map(asString);

  return (
    artifact.status === "blocked" &&
    artifact.ready === true &&
    summary.hard_failures === 0 &&
    runtimeBlockers.includes("auth_session_runtime_unavailable") &&
    runtimeResolution.auth_runtime_blocker === true &&
    runtimeResolution.provider_blocker === false &&
    runtimeResolution.smoke_base_url_blocker === false &&
    runtimeResolution.next_action ===
      "start_database_and_verify_auth_session" &&
    supportCopy.some((line) => line.includes("PostgreSQL DATABASE_URL"))
  );
}

function latestSmokeArtifactPassedWithServerFacts() {
  const artifact = asRecord(latestSmokeArtifact);
  const summary = asRecord(artifact.summary);
  const runtimeResolution = asRecord(artifact.runtime_resolution);
  const runtimeBlockers = asArray(artifact.runtime_blockers);
  const postSuccessEvidence = asRecord(artifact.post_success_evidence);

  return (
    artifact.status === "passed" &&
    artifact.ready === true &&
    summary.hard_failures === 0 &&
    runtimeBlockers.length === 0 &&
    runtimeResolution.provider_blocker === false &&
    runtimeResolution.provider_recovery === null &&
    runtimeResolution.next_action === "none" &&
    postSuccessEvidence.status === "verified" &&
    postSuccessEvidence.source === "controlled_provider_fixture" &&
    postSuccessEvidence.activity_evidence_found === true &&
    postSuccessEvidence.billing_ledger_found === true &&
    postSuccessEvidence.key_status_found === true &&
    asString(postSuccessEvidence.generation_metadata_href).startsWith(
      "/api/v1/generation?id=",
    ) &&
    asString(postSuccessEvidence.activity_href).startsWith(
      "/api/v1/activity",
    ) &&
    asString(postSuccessEvidence.billing_ledger_href).startsWith(
      "/api/billing/ledger?type=debit&generation=",
    ) &&
    asString(postSuccessEvidence.provider_request_id).startsWith(
      "fixture-openai-",
    ) &&
    typeof postSuccessEvidence.usage_cost_micro_usd === "number" &&
    postSuccessEvidence.usage_cost_micro_usd > 0
  );
}

function getLatestSmokeProviderRecoveryActions() {
  const artifact = asRecord(latestSmokeArtifact);
  const runtimeResolution = asRecord(artifact.runtime_resolution);
  const providerRecovery = asRecord(runtimeResolution.provider_recovery);
  return asArray(providerRecovery.dashboard_actions);
}

function pickLatestSmokeRuntimeResolution() {
  const artifact = asRecord(latestSmokeArtifact);
  const runtimeResolution = asRecord(artifact.runtime_resolution);
  const postSuccessEvidence = asRecord(artifact.post_success_evidence);
  return {
    generation_id: postSuccessEvidence.generation_id,
    next_action: runtimeResolution.next_action,
    provider_blocker: runtimeResolution.provider_blocker,
    provider_recovery_actions: getLatestSmokeProviderRecoveryActions().map(
      (action) => ({
        href: asString(asRecord(action).href),
        key: asString(asRecord(action).key),
      }),
    ),
  };
}

function isRecoverableProviderBlocker(code: unknown, status: unknown) {
  const blockerCode = asString(code);
  const blockerStatus = typeof status === "number" ? status : Number(status);

  return (
    Number.isFinite(blockerStatus) &&
    blockerStatus >= 400 &&
    [
      "insufficient_quota",
      "provider_route_unavailable",
      "provider_runtime_not_configured",
      "provider_unavailable",
      "request_timeout_or_network_error",
      "upstream_error",
    ].includes(blockerCode)
  );
}

function pickLatestSmokeServerPreflightEvidence() {
  const artifact = asRecord(latestSmokeArtifact);
  const evidence = asRecord(artifact.server_preflight_evidence);
  const apiKey = asRecord(evidence.api_key);
  const dashboard = asRecord(evidence.dashboard);
  const readiness = asRecord(evidence.readiness);
  const modelsProbe = asRecord(evidence.models_probe);
  const chatProviderBlocker = asRecord(evidence.chat_provider_blocker);

  return {
    api_key: {
      created: apiKey.created,
      id_present: asString(apiKey.id).length > 0,
      key_prefix: apiKey.key_prefix,
    },
    chat_provider_blocker: chatProviderBlocker,
    dashboard,
    dashboard_entrypoints: evidence.dashboard_entrypoints,
    models_probe: modelsProbe,
    object: evidence.object,
    readiness,
    source: evidence.source,
  };
}

function pickLatestSmokeProviderRecovery() {
  const artifact = asRecord(latestSmokeArtifact);
  const summary = asRecord(artifact.summary);
  const runtimeResolution = asRecord(artifact.runtime_resolution);
  const postSuccessEvidence = asRecord(artifact.post_success_evidence);
  const providerRecovery = asRecord(runtimeResolution.provider_recovery);
  const openRouterReference = asRecord(providerRecovery.openrouter_reference);
  const supportPacket = asRecord(providerRecovery.support_packet);

  return {
    blocker_code: providerRecovery.blocker_code,
    blocker_status: providerRecovery.blocker_status,
    dashboard_entrypoints: supportPacket.dashboard_entrypoints,
    hard_failures: summary.hard_failures,
    next_action: supportPacket.next_action,
    openrouter_reference: {
      related_urls: openRouterReference.related_urls,
      surface: openRouterReference.surface,
      url: openRouterReference.url,
    },
    pre_provider_checks_passed: supportPacket.pre_provider_checks_passed,
    recovery_action_count: supportPacket.recovery_action_count,
    runtime_blockers: artifact.runtime_blockers,
    post_success_evidence: {
      billing_ledger_found: postSuccessEvidence.billing_ledger_found,
      generation_id: postSuccessEvidence.generation_id,
      key_status_found: postSuccessEvidence.key_status_found,
      provider_request_id: postSuccessEvidence.provider_request_id,
      status: postSuccessEvidence.status,
    },
    source: supportPacket.source,
    status: artifact.status,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): Array<unknown> {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function readErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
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
    "# Personal First Success Runtime Resolution Contract",
    "",
    `- Status: ${artifact.status}`,
    "",
    "| Check | Passed |",
    "| --- | --- |",
    ...checks.map(
      (check) => `| ${check.name} | ${check.passed ? "yes" : "no"} |`,
    ),
    "",
  ].join("\n");
}
