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
  ".artifacts/automation/openrouter-chat-usage-ledger-result-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-chat-usage-ledger-result-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-chat-usage-ledger-result-contract.csv";

const source = {
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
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

record("chat_declares_usage_ledger_result_type", includesAll(source.useChatCompletion, [
  "type ChatUsageLedgerResult",
  "object: 'chat_usage_ledger_result'",
  "ledger_status: 'linked' | 'pending'",
  "usage_summary: {",
  "support_action_log_href: string | null",
  "support_export_href: string | null",
]), pick(source.useChatCompletion, "type ChatUsageLedgerResult"));

record("chat_derives_result_from_first_success_evidence", includesAll(source.useChatCompletion, [
  "createChatUsageLedgerResult({",
  "evidence: lastEvidence",
  "receipt: lastSupportReceipt",
  "summarizeChatUsage(input.evidence.usage)",
  "activity_href: input.evidence.activity_href",
  "billing_href: input.evidence.billing_href",
]), pick(source.useChatCompletion, "function createChatUsageLedgerResult"));

record("chat_summarizes_provider_usage_without_prompt_or_key", includesAll(source.useChatCompletion, [
  "function readUsageNumber(",
  "function summarizeChatUsage(",
  "prompt_tokens",
  "completion_tokens",
  "total_tokens",
  "input_tokens",
  "output_tokens",
]), pick(source.useChatCompletion, "function summarizeChatUsage"));

record("chat_renders_usage_ledger_card_selectors", includesAll(source.chatRoute, [
  "data-chat-usage-ledger-result",
  "data-chat-usage-ledger-diagnostics",
  "data-chat-usage-ledger-actions",
  "data-chat-usage-ledger-copy",
]), pick(source.chatRoute, "data-chat-usage-ledger-result"));

record("chat_result_card_links_activity_billing_and_support", includesAll(source.chatRoute, [
  "usageLedgerResult.activity_href",
  "usageLedgerResult.billing_href",
  "usageLedgerResult.support_action_log_href",
  "usageLedgerResult.support_export_href",
  "chat.usageLedgerOpenActivity",
  "chat.usageLedgerOpenBilling",
]), pick(source.chatRoute, "usageLedgerResult.activity_href"));

record("chat_copies_redacted_usage_ledger_packet", includesAll(source.chatRoute, [
  "async function copyUsageLedgerResult()",
  "chat_usage_ledger_result: usageLedgerResult",
  "navigator.clipboard.writeText(",
]) && /setStatus\(t\((['"])chat\.usageLedgerCopied\1\)\)/.test(source.chatRoute), pick(source.chatRoute, "async function copyUsageLedgerResult"));

record("usage_ledger_copy_is_bilingual", includesAll(source.i18n, [
  "chat.usageLedgerTitle",
  "This reply is ready for billing review",
  "本次回复已可进入账单核对",
  "chat.usageLedgerTotalTokens",
  "chat.usageLedgerUsagePending",
  "chat.usageLedgerSupportReceipt",
]), pick(source.i18n, "chat.usageLedgerTitle"));

record("usage_ledger_card_has_responsive_css", includesAll(source.styles, [
  ".chat-usage-ledger-result",
  ".chat-usage-ledger-result.linked",
  ".chat-usage-ledger-result.pending",
  ".chat-usage-ledger-result dl",
  ".chat-usage-ledger-result-actions",
]), pick(source.styles, ".chat-usage-ledger-result"));

record("package_exposes_usage_ledger_contract", includesAll(source.packageJson, [
  '"chat-usage-ledger-result:check"',
  "scripts/check-chat-usage-ledger-result-contract.ts --json",
]), pick(source.packageJson, "chat-usage-ledger-result:check"));

record("contract_aggregator_runs_usage_ledger_contract", includesAll(source.checkContracts, [
  "Chat usage ledger result contract",
  "scripts/check-chat-usage-ledger-result-contract.ts",
]), pick(source.checkContracts, "Chat usage ledger result contract"));

record("heartbeat_tracks_usage_ledger_contract", includesAll(source.heartbeatContract, [
  "chatUsageLedgerResultContract",
  "chat_usage_ledger_result_contract",
  "Chat usage ledger result",
]), pick(source.heartbeatContract, "chatUsageLedgerResultContract"));

record("runtime_preflight_runs_usage_ledger_contract", includesAll(source.runtimePreflight, [
  "chatUsageLedgerResultContract",
  "checkChatUsageLedgerResultContract",
  "chat_usage_ledger_result_contract",
  "rootCommands.chatUsageLedgerResultContract",
]), pick(source.runtimePreflight, "chat_usage_ledger_result_contract"));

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
  entry_urls: ["/chat", "/activity", "/billing", "/api/chat/support-evidence"],
  object: "chat_usage_ledger_result_contract",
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
    `chat-usage-ledger-result contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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
    "# Chat Usage Ledger Result Contract",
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
