import { containsSourceFragment } from './lib/source-contract'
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
  ".artifacts/automation/openrouter-workspace-budgets-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-workspace-budgets-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-workspace-budgets-contract.csv";

const source = {
  byokApi: readFileSync("src/lib/byok-api.server.ts", "utf8"),
  byokServer: readFileSync("src/lib/byok.server.ts", "utf8"),
  creditsServer: readFileSync("src/lib/credits.server.ts", "utf8"),
  budgetsRoute: readFileSync("src/routes/workspaces/$id/budgets.ts", "utf8"),
  budgetIntervalRoute: readFileSync(
    "src/routes/workspaces/$id/budgets/$interval.ts",
    "utf8",
  ),
  canonicalBudgetsRoute: readFileSync(
    "src/routes/api/v1/workspaces/$id/budgets.ts",
    "utf8",
  ),
  canonicalBudgetIntervalRoute: readFileSync(
    "src/routes/api/v1/workspaces/$id/budgets/$interval.ts",
    "utf8",
  ),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  dataPolicyRouting: readFileSync("src/lib/ai/data-policy-routing.ts", "utf8"),
  heartbeatContract: readFileSync(
    "scripts/check-automation-heartbeat-contract.ts",
    "utf8",
  ),
  openapiContract: readFileSync("src/lib/openapi-contract.server.ts", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  providers: readFileSync("src/lib/ai/providers/index.server.ts", "utf8"),
  responseCache: readFileSync("src/lib/response-cache.server.ts", "utf8"),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
  chatCompletions: readFileSync(
    "src/lib/ai/chat-completions-api.server.ts",
    "utf8",
  ),
  embeddings: readFileSync("src/lib/ai/embeddings-api.server.ts", "utf8"),
  keyIntrospection: readFileSync(
    "src/lib/key-introspection-api.server.ts",
    "utf8",
  ),
  responses: readFileSync("src/lib/ai/responses-api.server.ts", "utf8"),
  schema: readFileSync("src/db/schema.ts", "utf8"),
  workspaceBudgetIntervalsMigration: readFileSync(
    "drizzle/0060_workspace_budget_intervals.sql",
    "utf8",
  ),
  workspacesApi: readFileSync("src/lib/workspaces-api.server.ts", "utf8"),
  workspacesServer: readFileSync("src/lib/workspaces.server.ts", "utf8"),
  usageServer: readFileSync("src/lib/usage.server.ts", "utf8"),
  textCompletions: readFileSync(
    "src/lib/ai/text-completions.server.ts",
    "utf8",
  ),
  workspaceBudget: readFileSync("src/lib/workspace-budget.ts", "utf8"),
  workspaceBudgetSmoke: readFileSync(
    "scripts/smoke/workspace-budget-enforcement.ts",
    "utf8",
  ),
};

const assertions: Array<Assertion> = [];

record(
  "workspace_server_exports_openrouter_budget_model",
  includesAll(source.workspacesServer, [
    "export type OpenRouterWorkspaceBudget",
    "limit_usd: number | null",
    "type WorkspaceBudgetInterval =",
    "reset_interval: WorkspaceBudgetInterval",
    "workspace_id: string",
  ]),
  pick(source.workspacesServer, "export type OpenRouterWorkspaceBudget"),
);

record(
  "workspace_server_lists_configured_budget_intervals",
  includesAll(source.workspacesServer, [
    "listOpenRouterWorkspaceBudgetsForUser",
    "capability: buildWorkspaceBudgetCapability()",
    "WORKSPACE_BUDGET_INTERVALS",
    "readWorkspaceBudgetMicroUsd(existing, interval) !== null",
    "toOpenRouterWorkspaceBudget",
  ]),
  pick(source.workspacesServer, "listOpenRouterWorkspaceBudgetsForUser"),
);

record(
  "workspace_server_exposes_honest_budget_capability",
  includesAll(source.workspacesServer, [
    "buildWorkspaceBudgetCapability",
    "object: 'workspace_budget_capability'",
    "supported_intervals: WORKSPACE_BUDGET_INTERVALS",
    "enforced_intervals: WORKSPACE_BUDGET_INTERVALS",
    "This gateway persists daily, weekly, monthly, and lifetime workspace budget limits",
    "Daily, weekly, monthly, and lifetime budgets are enforced before provider dispatch",
    "OpenRouter Workspaces/Billing",
    "https://openrouter.ai/settings/credits",
    "dashboard_entrypoint: '/dashboard#workspace-budget'",
  ]),
  pick(source.workspacesServer, "buildWorkspaceBudgetCapability"),
);

record(
  "workspace_runtime_enforces_all_intervals_before_dispatch",
  includesAll(source.usageServer, [
    '["daily", workspaceRow.dailyBudgetMicroUsd]',
    '["weekly", workspaceRow.weeklyBudgetMicroUsd]',
    '["monthly", workspaceRow.monthlyBudgetMicroUsd]',
    '["lifetime", workspaceRow.lifetimeBudgetMicroUsd]',
    "eq(usageEvent.isByok, false)",
    "getWorkspaceBudgetWindowStart(resetInterval)",
  ]) &&
    includesAll(source.workspaceBudget, [
      "since.setUTCHours(0, 0, 0, 0)",
      "since.getUTCDay()",
      "since.setUTCDate(1)",
    ]) &&
    includesAll(source.chatCompletions, [
      "getWorkspaceSpendLimit",
      "Workspace ${workspaceSpendLimit.resetInterval",
      "workspace_${workspaceSpendLimit.resetInterval",
      "statusCode: 403",
      '"x-workspace-budget-interval"',
      "response ??= await handleChatCompletion",
    ]) &&
    source.chatCompletions.indexOf("getWorkspaceSpendLimit") <
      source.chatCompletions.indexOf("response ??= await handleChatCompletion"),
  pick(source.chatCompletions, "workspaceSpendLimit.allowed"),
);

record(
  "api_key_byok_limit_switch_reaches_runtime_surfaces",
  includesAll(source.usageServer, [
    "includeByokUsageInLimits = true",
    "includeByokUsageInLimits ? undefined : eq(usageEvent.isByok, false)",
  ]) &&
    [
      source.chatCompletions,
      source.textCompletions,
      source.responses,
      source.embeddings,
      source.keyIntrospection,
    ].every((value) => value.includes("includeByokUsageInLimits")) &&
    [source.chatCompletions, source.textCompletions].every(
      (value) => value.includes("costMicroUsd > 0 && !isByok"),
    ) &&
    // Native Responses creates platform billing terms only for a platform
    // attempt; BYOK persists usage without reserving or debiting wallet funds.
    includesAll(source.responses, [
      "if (!credential) {",
      "const terms = createResponsesBillingTerms({",
      "billingAttempts.set(attemptIndex, billingAttempt)",
      "const selectedBillingAttempt = billingAttempts.get(selectedAttemptIndex)",
      "if (selectedBillingAttempt) {",
      "await settlePlatformCredits({",
      "usageEvent = await logUsageEvent(usageInput)",
    ]) &&
    /reservationDisposition === "settle"\s*&&\s*\(platformChargeMicroUsd > 0 \|\| billingTerms\)\s*&&\s*!isByok/.test(source.embeddings) &&
    includesAll(source.embeddings, [
      'settleEmbeddingPlatformCredits',
      'return logUsageEvent(usageInput)',
    ]),
  pick(source.usageServer, "includeByokUsageInLimits = true"),
);

record(
  "byok_api_key_filter_reaches_all_inference_surfaces",
  includesAll(source.byokApi, ["allowed_api_key_hashes?: unknown"]) &&
    includesAll(source.byokServer, [
      "allowedApiKeyHashes: input.allowed_api_key_hashes",
      "allowedApiKeyHashes: providerCredential.allowedApiKeyHashes",
      "allowedApiKeyHashes.includes(input.apiKeyHash)",
      "parseApiKeyHashAllowlist",
    ]) &&
    source.openapiContract.includes("allowed_api_key_hashes") &&
    [
      source.chatCompletions,
      source.textCompletions,
      source.responses,
      source.embeddings,
    ].every((runtimeSource) =>
      runtimeSource.includes("apiKeyHash: authResult.apiKeyHash"),
    ) &&
    source.providers.includes("apiKeyHash: context.apiKeyHash"),
  pick(source.byokServer, "allowedApiKeyHashes.includes(input.apiKeyHash)"),
);

record(
  "byok_fallback_respects_model_funding_policy",
  includesAll(source.providers, [
    "buildByokRouteAttempts(",
    "model.billingMode === 'external_byok'",
    "credentials.filter((credential) => !credential.isFallback)",
    "credentials.filter((credential) => credential.isFallback)",
    "[...prioritized, null, ...fallback]",
    "body: effectiveBody",
    "hasCredentialFallback && attemptResponse.status >= 400",
    "fallbackUsed: attempts.length > 1",
    "byokCredentialId: attemptCredential?.id ?? null",
  ]),
  pick(source.providers, "buildByokRouteAttempts("),
);

record(
  "response_cache_is_partitioned_by_authenticated_api_key",
  includesAll(source.responseCache, [
    "apiKeyHash: string",
    "api_key_hash: input.apiKeyHash",
    "cacheKeyHash: cacheIdentity.cacheKeyHash",
  ]) &&
    includesAll(source.chatCompletions, [
      "readCachedChatCompletionResponse({",
      "apiKeyHash: authResult.apiKeyHash",
      "writeCachedChatCompletionResponse({",
    ]),
  pick(source.responseCache, "api_key_hash: input.apiKeyHash"),
);

record(
  "account_zdr_disables_response_cache_before_read_and_write",
  includesAll(source.dataPolicyRouting, [
    "dataPolicyDisablesResponseCache",
    "policy.zdrNonFrontier",
    "policy.zdrOpenAI === true",
    "policy.zdrAnthropic === true",
    "policy.zdrGoogle === true",
  ]) &&
    includesAll(source.chatCompletions, [
      "responseCacheDisabledByDataPolicy",
      "dataPolicyDisablesResponseCache(",
      'response.headers.set("x-gateway-response-cache", "bypass-zdr")',
      "!input.responseCacheDisabledByDataPolicy",
    ]),
  pick(source.chatCompletions, "responseCacheDisabledByDataPolicy"),
);

record(
  "cache_hits_bypass_cost_gates_and_zero_billable_facts",
  includesAll(source.chatCompletions, [
    'quota.reason === "monthly_cost_limit"',
    "!responseCacheHit &&",
    "if (!responseCacheHit) {",
    "zeroUsageTokens: responseCacheHit",
    "completionTokens: 0,",
    "promptTokens: 0,",
    "totalTokens: 0,",
    "const billableUsage = responseCacheHit",
    "includeRouterMetadata && !responseCacheHit",
  ]) &&
    source.chatCompletions.indexOf("readCachedChatCompletionResponse({") <
      source.chatCompletions.indexOf("API key monthly budget exceeded."),
  pick(source.chatCompletions, "zeroUsageTokens: responseCacheHit"),
);

record(
  "streaming_cache_hits_rewrite_identity_and_zero_usage",
  includesAll(source.chatCompletions, [
    "attachGenerationIdToStreamingCacheHitResponse",
    "attachStreamingUsageFinalizer",
    "finalizeStreamingUsageBilling",
    "streamAccountingState: isStreaming",
    "responseCacheHit && isStreaming",
    "delete normalized.openrouter_metadata",
    "attachGatewayUsageCost(normalized.usage, 0, true)",
  ]) &&
    includesAll(source.workspaceBudgetSmoke, [
      "streaming_response_cache_seeded",
      "streaming_usage_billing_retry_is_idempotent",
      "streaming_usage_billing_rejects_finalized_mutation",
      "streaming_cache_hit_rewrites_identity_and_usage",
      'streamHitResponse.headers.get("x-gateway-response-cache") === "hit"',
    ]),
  pick(source.workspaceBudgetSmoke, "streaming_cache_hit_rewrites_identity_and_usage"),
);

record(
  "streaming_usage_settlement_is_immutable_after_finalization",
  includesAll(source.creditsServer, [
    'accountingState !== "pending"',
    'throw new Error("Finalized streaming usage cannot be changed.")',
    'throw new Error("Streaming settlement cannot change BYOK ownership.")',
    'throw new Error("Streaming usage has multiple debit settlements.")',
    "shouldDebit !== Boolean(existingDebit)",
  ]) &&
    includesAll(source.workspaceBudgetSmoke, [
      "streaming_usage_billing_rejects_finalized_mutation",
      "streaming_usage_billing_rejects_duplicate_debits",
      "streaming_zero_cost_and_byok_settlements_remain_no_debit",
      'streamMutationRejections.length === 4',
      'JSON.stringify(streamFactAfterMutations) === JSON.stringify(streamSeedFact)',
    ]),
  pick(source.creditsServer, "Finalized streaming usage cannot be changed."),
);

record(
  "non_streaming_usage_billing_is_transactional_and_idempotent",
  includesAll(source.creditsServer, [
    "export async function settleNonStreamingUsageBilling",
    "const result = await db.transaction(async (tx) =>",
    "const usage = await logUsageEvent(",
    "tx,",
    "for(\"update\")",
    "eq(usageEvent.id, usageEventId)",
    "eq(creditLedger.usageEventId, usageEventId)",
    "Non-streaming settlement replay does not match usage.",
    "Non-streaming settlement replay is incomplete.",
    "Usage debit does not match the existing settlement.",
  ]) &&
    includesAll(source.workspaceBudgetSmoke, [
      "non_streaming_usage_billing_retry_is_idempotent",
      "non_streaming_usage_billing_rejects_mutated_replay",
      "settleNonStreamingUsageBilling",
      "nonStreamingRetryAfter.debitCount === nonStreamingRetryBefore.debitCount",
      "nonStreamingRetryAfter.walletBalance ===",
      "nonStreamingMutationAfter.debitCount ===",
      "nonStreamingMutationAfter.walletBalance ===",
    ]),
  pick(
    source.creditsServer,
    "export async function settleNonStreamingUsageBilling",
  ),
);

record(
  "workspace_budget_recovery_links_generation_usage_and_debit",
  includesAll(source.workspaceBudgetSmoke, [
    "workspace_budget_recovery_generation_links_usage_and_debit",
    "eq(creditLedger.usageEventId, recoveryGenerationId)",
    'eq(creditLedger.type, "debit")',
    "recoveryDebits.length === 1",
    "recoveryDebit.amountMicroUsd === -recoveryUsage.costMicroUsd",
    "recoveryDebit.balanceAfterMicroUsd === recoveryAfter.walletBalance",
  ]),
  pick(
    source.workspaceBudgetSmoke,
    "workspace_budget_recovery_generation_links_usage_and_debit",
  ),
);

record(
  "workspace_server_upserts_budget_interval_limit",
  includesAll(source.workspacesServer, [
    "upsertOpenRouterWorkspaceBudgetForUser",
    "limit_usd is required",
    "readNullableUsdMicroAmount(input.limit_usd",
    "workspaceBudgetUpdateForInterval",
    "normalizedInterval.value",
    "limitMicroUsd",
  ]),
  pick(source.workspacesServer, "upsertOpenRouterWorkspaceBudgetForUser"),
);

record(
  "workspace_server_deletes_budget_interval",
  includesAll(source.workspacesServer, [
    "deleteOpenRouterWorkspaceBudgetForUser",
    "workspaceBudgetUpdateForInterval(normalizedInterval.value, null)",
    "return { deleted: true }",
  ]),
  pick(source.workspacesServer, "deleteOpenRouterWorkspaceBudgetForUser"),
);

record(
  "workspace_server_supports_openrouter_budget_intervals",
  includesAll(source.workspacesServer, [
    "normalizeWorkspaceBudgetInterval",
    "WORKSPACE_BUDGET_INTERVALS.includes",
    "Workspace budget interval must be daily, weekly, monthly, or lifetime",
    "workspaceBudgetUpdateForInterval",
    "readWorkspaceBudgetMicroUsd",
  ]),
  pick(source.workspacesServer, "normalizeWorkspaceBudgetInterval"),
);

record(
  "workspace_server_enforces_openrouter_budget_ordering",
  includesAll(source.workspacesServer, [
    "validateWorkspaceBudgetOrdering",
    "workspaceBudgetLimitsWithCandidate",
    "lifetime > monthly > weekly > daily",
    "broaderLimit <= narrowerLimit",
  ]),
  pick(source.workspacesServer, "validateWorkspaceBudgetOrdering"),
);

record(
  "schema_persists_workspace_budget_intervals",
  includesAll(source.schema, [
    'dailyBudgetMicroUsd: integer("daily_budget_micro_usd")',
    'weeklyBudgetMicroUsd: integer("weekly_budget_micro_usd")',
    'monthlyBudgetMicroUsd: integer("monthly_budget_micro_usd")',
    'lifetimeBudgetMicroUsd: integer("lifetime_budget_micro_usd")',
  ]) &&
    includesAll(source.workspaceBudgetIntervalsMigration, [
      'ADD COLUMN IF NOT EXISTS "daily_budget_micro_usd"',
      'ADD COLUMN IF NOT EXISTS "weekly_budget_micro_usd"',
      'ADD COLUMN IF NOT EXISTS "lifetime_budget_micro_usd"',
    ]),
  pick(source.schema, "dailyBudgetMicroUsd"),
);

record(
  "workspace_api_uses_management_keys",
  includesAll(source.workspacesApi, [
    "handleOpenRouterWorkspaceBudgetsListRequest",
    "handleOpenRouterWorkspaceBudgetUpsertRequest",
    "handleOpenRouterWorkspaceBudgetDeleteRequest",
    "requireWorkspaceManagementKey(request)",
  ]),
  pick(source.workspacesApi, "handleOpenRouterWorkspaceBudgetsListRequest"),
);

record(
  "workspace_api_validates_json_and_not_found",
  includesAll(source.workspacesApi, [
    "readJsonObjectBody<WorkspaceBudgetBody>(request)",
    "workspaceValidationError(result.error, result.status)",
    "workspaceNotFound()",
  ]),
  pick(source.workspacesApi, "WorkspaceBudgetBody"),
);

record(
  "workspace_budget_routes_map_http_methods",
  includesAll(source.budgetsRoute, [
    "createFileRoute('/workspaces/$id/budgets')",
    "GET: ({ request, params })",
    "handleOpenRouterWorkspaceBudgetsListRequest(request, params.id)",
  ]) &&
    includesAll(source.budgetIntervalRoute, [
      "createFileRoute('/workspaces/$id/budgets/$interval')",
      "DELETE: ({ request, params })",
      "PUT: ({ request, params })",
      "handleOpenRouterWorkspaceBudgetDeleteRequest",
      "handleOpenRouterWorkspaceBudgetUpsertRequest",
      "params.interval",
    ]),
  pick(
    source.budgetIntervalRoute,
    "createFileRoute('/workspaces/$id/budgets/$interval')",
  ),
);

record(
  "workspace_budget_routes_expose_canonical_api_v1_aliases",
  includesAll(source.canonicalBudgetsRoute, [
    "createFileRoute('/api/v1/workspaces/$id/budgets')",
    "handleOpenRouterWorkspaceBudgetsListRequest(request, params.id)",
  ]) &&
    includesAll(source.canonicalBudgetIntervalRoute, [
      "'/api/v1/workspaces/$id/budgets/$interval'",
      "handleOpenRouterWorkspaceBudgetDeleteRequest",
      "handleOpenRouterWorkspaceBudgetUpsertRequest",
      "params.interval",
    ]) &&
    source.workspaceBudgetSmoke.includes(
      "/api/v1/workspaces/${encodeURIComponent(workspaceId)}/budgets/${interval}",
    ),
  pick(
    source.canonicalBudgetIntervalRoute,
    "'/api/v1/workspaces/$id/budgets/$interval'",
  ),
);

record(
  "openapi_documents_workspace_budget_contract",
  includesAll(source.openapiContract, [
    "workspaceBudgetSchema",
    "workspaceBudgetCapabilitySchema",
    "workspaceBudgetListResponseSchema",
    "workspaceBudgetResponseSchema",
    "workspaceBudgetUpsertRequestSchema",
    'required: ["data"]',
    "capability: workspaceBudgetCapabilitySchema",
    "supported_intervals",
    "enforced_intervals",
    'enum: ["daily", "weekly", "monthly", "lifetime"]',
    '"/workspaces/{id}/budgets"',
    '"/workspaces/{id}/budgets/{interval}"',
    "listWorkspaceBudgets",
    "upsertWorkspaceBudget",
    "deleteWorkspaceBudget",
  ]),
  pick(source.openapiContract, "workspaceBudgetSchema"),
);

record(
  "package_exposes_workspace_budget_contract",
  includesAll(source.packageJson, [
    '"workspace-budgets:check"',
    "scripts/check-workspace-budgets-contract.ts --json",
  ]),
  pick(source.packageJson, "workspace-budgets:check"),
);

record(
  "contract_aggregator_runs_workspace_budget_contract",
  includesAll(source.checkContracts, [
    "Workspace budgets contract",
    "scripts/check-workspace-budgets-contract.ts",
  ]),
  pick(source.checkContracts, "Workspace budgets contract"),
);

record(
  "heartbeat_contract_tracks_workspace_budget_contract",
  includesAll(source.heartbeatContract, [
    "workspaceBudgetsContract",
    "workspace_budgets_contract",
    "Workspace budgets contract",
  ]),
  pick(source.heartbeatContract, "workspaceBudgetsContract"),
);

record(
  "runtime_preflight_runs_workspace_budget_contract",
  includesAll(source.runtimePreflight, [
    "workspaceBudgetsContract",
    "checkWorkspaceBudgetsContract",
    "workspace_budgets_contract",
  ]),
  pick(source.runtimePreflight, "workspace_budgets_contract"),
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
    "/api/v1/workspaces/{id}/budgets",
    "/api/v1/workspaces/{id}/budgets/{interval}",
    "/dashboard#workspace-budget",
  ],
  object: "workspace_budgets_contract",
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
    `workspace-budgets contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  );
}

if (!artifact.ready) {
  process.exitCode = 1;
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function includesAll(sourceText: string, needles: Array<string>) {
  return needles.every((needle) => containsSourceFragment(sourceText, needle));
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
    "# Workspace Budgets Contract",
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
