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
  ".artifacts/automation/openrouter-chat-failure-recovery-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-chat-failure-recovery-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-chat-failure-recovery-contract.csv";

const source = {
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
  chatSupportEvidence: readFileSync(
    "src/lib/chat-support-evidence.server.ts",
    "utf8",
  ),
  firstCallRecovery: readFileSync("src/lib/first-call-recovery.ts", "utf8"),
  useChatCompletion: readFileSync("src/lib/chat/use-chat-completion.ts", "utf8"),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  heartbeatContract: readFileSync(
    "scripts/check-automation-heartbeat-contract.ts",
    "utf8",
  ),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
  styles: readFileSync("src/styles.css", "utf8"),
};

const assertions: Array<Assertion> = [];

record("chat_failure_recovery_has_kind_selector", includesAll(source.chatRoute, [
  'data-chat-failure-recovery="true"',
  "data-chat-failure-recovery-kind",
  "lastFailure.recovery_kind",
]), pick(source.chatRoute, "data-chat-failure-recovery-kind"));

record("chat_failure_recovery_has_primary_action", includesAll(source.chatRoute, [
  'data-chat-failure-primary-action="true"',
  "failurePrimaryAction(lastFailure.recovery_kind, t)",
  "chat.failurePrimaryAction.",
]), pick(source.chatRoute, "data-chat-failure-primary-action"));

record("chat_failure_recovery_has_diagnostics_grid", includesAll(source.chatRoute, [
  'data-chat-failure-diagnostics="true"',
  "chat.failureStatus",
  "chat.failureCode",
  "chat.failureModel",
  "chat.failureProvider",
  "chat.failureSupport",
  "chat.failureEndpoint",
]), pick(source.chatRoute, "data-chat-failure-diagnostics"));

record("chat_failure_recovery_has_provider_runtime_repair_card",
  // UI data attributes rendered in chat route; object type defined in hook
  includesAll(source.chatRoute, [
    'data-chat-provider-runtime-repair="true"',
    "data-chat-provider-runtime-repair-status",
    'data-chat-provider-runtime-repair-diagnostics="true"',
    'data-chat-provider-runtime-repair-primary="true"',
    "lastFailure.provider_runtime_repair",
  ]) && includesAll(source.useChatCompletion, [
    "chat_provider_runtime_repair",
  ]),
  pick(source.chatRoute, "data-chat-provider-runtime-repair"));

record("chat_failure_recovery_has_billing_recovery_grid", includesAll(source.chatRoute, [
  'data-chat-billing-recovery="true"',
  "buildChatBillingRecoveryItems",
  "data-chat-billing-recovery-item",
  "classifyFirstCallFailure",
  "buildFirstCallRecoveryItems",
]) && /\bfrom\s+(['"])#\/lib\/first-call-recovery\1/.test(source.chatRoute) && includesAll(source.firstCallRecovery, [
  "402 insufficient_credits",
  "low_balance auto_top_up",
  "429 quota_exceeded",
  "429 provider_quota_byok",
  "generation_activity",
  "404 model_not_found",
  "/dashboard#billing",
  "/dashboard#byok",
  "/dashboard#usage",
  "/dashboard#workspaces",
  "/models",
]), pick(source.chatRoute, "data-chat-billing-recovery"));

record("chat_failure_recovery_billing_recovery_uses_live_balance_and_estimate", includesAll(source.chatRoute, [
  "balanceMicroUsd",
  "costEstimateMicroUsd",
  "type FirstCallRecoveryItem",
  "billingRecoveryByokNeedsAction",
  "billingRecoveryUsageNeedsAction",
  "billingRecoveryCreditsNeedsAction",
  "billingRecoveryCreditsReady",
]), pick(source.chatRoute, "buildChatBillingRecoveryItems"));

record("chat_failure_recovery_distinguishes_provider_failure_kinds", includesAll(source.firstCallRecovery, [
  "classifyProviderFailureRecovery",
  "status === 402",
  "providerFailureKind = 'payment_required'",
  "providerFailureKind = 'provider_quota'",
  "status === 429",
  "providerFailureKind = 'rate_limit'",
  "retryable: providerFailureKind === 'rate_limit'",
]), pick(source.firstCallRecovery, "providerFailureKind = 'provider_quota'"));

record("chat_failure_recovery_runtime_repair_links_to_operator_surfaces", includesAll(source.useChatCompletion, [
  "createProviderRuntimeRepair",
  "/dashboard#providers",
  "/dashboard#api-keys",
  "/api/providers/preflight?model=",
  "providerPreflight?.recovery_actions?.[0]",
]), pick(source.useChatCompletion, "function createProviderRuntimeRepair"));

record("chat_failure_recovery_uses_provider_preflight", includesAll(source.chatRoute, [
  "providerPreflightTitle(",
  "primaryProviderPreflight?.status",
  'data-chat-failure-refresh-provider="true"',
  "refreshProviderPreflight()",
]), pick(source.chatRoute, "data-chat-failure-refresh-provider"));

record("chat_failure_recovery_surfaces_support_receipt", includesAll(source.chatRoute, [
  "lastSupportReceipt?.action_log_id",
  "supportReceiptStatus",
  "chat.failureSupportPending",
]), pick(source.chatRoute, "chat.failureSupportPending"));

record("chat_failure_recovery_copy_packet_still_available", includesAll(source.chatRoute, [
  'data-chat-failure-recovery-copy="true"',
  "copyFailureRecovery()",
  "chat_failure_recovery: lastFailure",
]), pick(source.chatRoute, "data-chat-failure-recovery-copy"));

record("chat_failure_recovery_has_next_fix_guidance", includesAll(source.chatRoute, [
  'data-chat-failure-next-fix="true"',
  "lastFailure.next_fix",
  "chat.failureNextFixLabel",
]), pick(source.chatRoute, "data-chat-failure-next-fix"));

record("chat_failure_recovery_packet_includes_next_fix", includesAll(source.useChatCompletion, [
  "next_fix: string",
  "providerFailureNextFix(",
  "providerFailureNextActions(",
  "function failureNextFix",
  "chat.failureNextFix.",
]), pick(source.useChatCompletion, "function failureNextFix"));

record("chat_failure_recovery_preserves_retry_support_facts",
  includesAll(source.useChatCompletion, [
    "provider_failure_kind: ProviderFailureKind | null",
    "provider_request_id: string | null",
    "retry_after: string | null",
    "retryable: boolean",
    "response.headers.get('x-request-id')",
    "response.headers.get('retry-after')",
    "retry_available: providerFailure.retryable",
  ]) && includesAll(source.chatRoute, [
    "lastFailure.provider_failure_kind",
    "lastFailure.provider_request_id",
    "lastFailure.retry_after",
    "lastFailure.retryable",
  ]) && includesAll(source.chatSupportEvidence, [
    "provider_failure_kind: readProviderFailureKind",
    "provider_request_id: readText",
    "retry_after: readText",
    "retryable: body.retryable === true",
  ]),
  pick(source.useChatCompletion, "provider_failure_kind"));

record("chat_failure_recovery_clears_stale_success_and_tracks_generation",
  includesAll(source.useChatCompletion, [
    "setLastEvidence(null)",
    "setLastFailure(null)",
    "setSupportReceiptStatus(null)",
    "supportEvidenceEpochRef.current += 1",
    "evidenceEpoch !== supportEvidenceEpochRef.current",
    "chatCompletionStorageKeyForScope('evidence', userId, workspaceId)",
    "if (evidenceStorageKey) window.localStorage.removeItem(evidenceStorageKey)",
    "responseId: response.headers.get('x-generation-id')",
    "responseId: streamError?.result.response_id",
    "response_id: responseId",
    "buildChatFirstSuccessDashboardHref(responseId, 'usage')",
  ]) && includesAll(source.chatSupportEvidence, [
    "buildDashboardGenerationEvidenceHref(responseId)",
    "generationEvidenceHref ?? '/api/providers/preflight'",
  ]),
  pick(source.useChatCompletion, "setLastEvidence(null)"));

record("chat_failure_recovery_classifies_key_scope_provider_rate_upstream", includesAll(source.useChatCompletion, [
  "api_key_invalid",
  "model_scope",
  "provider_not_configured",
  "rate_limited",
  "upstream_unreachable",
  "failureNextActions",
  "providerBlockerCode",
  "providerStatus",
  "input.httpStatus === 500",
]), pick(source.useChatCompletion, "function classifyChatFailure"));

record("chat_failure_recovery_css_is_scannable", includesAll(source.styles, [
  ".chat-failure-recovery-header",
  ".chat-failure-next-fix",
  ".chat-failure-recovery-next",
  ".chat-failure-recovery dl",
  ".chat-billing-recovery-grid",
  ".chat-billing-recovery-items",
  ".chat-billing-recovery-item",
  "grid-template-columns: repeat(6, minmax(0, 1fr))",
  ".chat-failure-recovery button:disabled",
]), pick(source.styles, ".chat-failure-recovery-header"));

record("chat_failure_recovery_css_has_mobile_guardrails", includesAll(source.styles, [
  ".chat-failure-recovery a",
  ".chat-failure-recovery button",
  ".chat-billing-recovery-item",
  ".chat-provider-runtime-repair",
  ".chat-failure-recovery .chat-provider-runtime-repair dl",
  "grid-template-columns: repeat(3, minmax(0, 1fr))",
  "grid-template-columns: 1fr",
]), pick(source.styles, ".chat-failure-recovery a"));

record("chat_failure_recovery_copy_is_localized", includesAll(source.i18n, [
  '"chat.failurePrimaryAction.api_key_invalid"',
  '"chat.failurePrimaryAction.provider_not_configured"',
  '"chat.failureProvider": "Provider"',
  '"chat.failureSupport": "Support receipt"',
  '"chat.failureAction.refreshProvider": "Refresh provider"',
  '"chat.failureNextFixLabel": "Next fix"',
  '"chat.failureNextFix.api_key_invalid"',
  '"chat.failureNextFix.provider_not_configured"',
  '"chat.providerRuntimeRepairTitle": "Runtime repair path"',
  '"chat.providerRuntimeRepairConfigure": "Open provider runtime settings"',
  '"chat.providerRuntimeRepairRefresh": "Refresh provider preflight"',
  '"chat.billingRecoveryTitle": "Credits and request recovery"',
  '"chat.billingRecoveryCreditsTitle": "Credits balance"',
  '"chat.billingRecoveryAutoTopUpTitle": "Auto top-up"',
  '"chat.billingRecoveryBudgetTitle": "Budget and quota"',
  '"chat.billingRecoveryByokTitle": "BYOK provider quota"',
  '"chat.billingRecoveryModelTitle": "Model route"',
  '"chat.billingRecoveryUsageTitle": "Usage evidence"',
  '"chat.failureProvider": "服务商"',
  '"chat.failureSupport": "支持回执"',
  '"chat.failureAction.refreshProvider": "刷新服务商"',
  '"chat.failureNextFixLabel": "下一步修复"',
  '"chat.providerRuntimeRepairTitle": "运行时修复路径"',
  '"chat.providerRuntimeRepairConfigure": "打开服务商运行时设置"',
  '"chat.providerRuntimeRepairRefresh": "刷新服务商预检"',
  '"chat.billingRecoveryTitle": "Credits 与请求恢复"',
  '"chat.billingRecoveryCreditsTitle": "Credits 余额"',
  '"chat.billingRecoveryAutoTopUpTitle": "自动充值"',
  '"chat.billingRecoveryBudgetTitle": "预算与限额"',
  '"chat.billingRecoveryByokTitle": "BYOK 服务商额度"',
  '"chat.billingRecoveryModelTitle": "模型路由"',
  '"chat.billingRecoveryUsageTitle": "用量证据"',
]), pick(source.i18n, "chat.failurePrimaryAction.api_key_invalid"));

record("package_exposes_failure_recovery_contract", includesAll(source.packageJson, [
  '"chat-failure-recovery:check"',
  "scripts/check-chat-failure-recovery-contract.ts --json",
]), pick(source.packageJson, "chat-failure-recovery:check"));

record("contract_aggregator_runs_failure_recovery_contract", includesAll(source.checkContracts, [
  "Chat failure recovery contract",
  "scripts/check-chat-failure-recovery-contract.ts",
]), pick(source.checkContracts, "Chat failure recovery contract"));

record("heartbeat_contract_tracks_failure_recovery_contract", includesAll(source.heartbeatContract, [
  "chatFailureRecoveryContract",
  "data-chat-failure-diagnostics",
  "Chat failure recovery",
]), pick(source.heartbeatContract, "chatFailureRecoveryContract"));

record("runtime_preflight_runs_failure_recovery_contract", includesAll(source.runtimePreflight, [
  "chatFailureRecoveryContract",
  "checkChatFailureRecoveryContract",
  "chat_failure_recovery_contract",
]), pick(source.runtimePreflight, "chat_failure_recovery_contract"));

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
  entry_urls: ["/chat", "/playground", "/support", "/dashboard#api-key-create"],
  object: "chat_failure_recovery_contract",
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
    `chat-failure-recovery contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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
    "# Chat Failure Recovery Contract",
    "",
    `- Status: ${value.status}`,
    `- Checked at: ${value.checked_at}`,
    `- Assertions: ${value.summary.passed_assertions}/${value.summary.total_assertions}`,
    "",
    "| Assertion | Passed |",
    "| --- | --- |",
    ...value.assertions.map((assertion) => `| ${assertion.name} | ${assertion.passed ? "yes" : "no"} |`),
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
  return `"${value.replaceAll('"', '""')}"`;
}
