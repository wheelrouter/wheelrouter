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
  ".artifacts/automation/openrouter-chat-first-response-proof-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-chat-first-response-proof-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-chat-first-response-proof-contract.csv";

const source = {
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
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
  supportEvidenceServer: readFileSync(
    "src/lib/chat-support-evidence.server.ts",
    "utf8",
  ),
  styles: readFileSync("src/styles.css", "utf8"),
  useChatCompletion: readFileSync(
    "src/lib/chat/use-chat-completion.ts",
    "utf8",
  ),
};

const assertions: Array<Assertion> = [];

record("chat_renders_first_response_proof_panel", includesAll(source.chatRoute, [
  'data-chat-first-response-proof=',
  "chat.firstResponseProofTitle",
  "chat.firstResponseProofSuccess",
  "chat.firstResponseProofBlocked",
  "data-chat-first-response-proof-diagnostics",
]), pick(source.chatRoute, "data-chat-first-response-proof"));

// Moved to src/lib/chat/use-chat-completion.ts (createFirstSuccessEvidence) in refactor.
record("chat_success_evidence_carries_runtime_proof", includesAll(source.useChatCompletion, [
  "first_response_status: 'success'",
  "provider_runtime_status: input.providerPreflight?.status ?? null",
  "provider_blocker_code: input.providerPreflight?.blocker_code ?? null",
  "response_object: input.json.object ?? 'chat.completion'",
]), pick(source.useChatCompletion, "first_response_status: 'success'"));

// Moved to src/lib/chat/use-chat-completion.ts (createChatFailureRecovery) in refactor.
record("chat_failure_recovery_carries_blocker_proof", includesAll(source.useChatCompletion, [
  "first_response_status: 'blocked'",
  "provider_recovery_actions: input.providerPreflight?.recovery_actions ?? []",
  "provider_runtime_status: input.providerPreflight?.status ?? null",
  "provider_blocker_code: input.providerPreflight?.blocker_code ?? null",
]), pick(source.useChatCompletion, "first_response_status: 'blocked'"));

// Moved to src/lib/chat/use-chat-completion.ts (sendToModel) in refactor.
record("chat_send_paths_attach_provider_preflight", includesAll(source.useChatCompletion, [
  "providerPreflight: primaryProviderPreflight",
  "createFirstSuccessEvidence({",
  "createChatFailureRecovery({",
]), `${count(source.useChatCompletion, "providerPreflight: primaryProviderPreflight")} send paths`);

record("chat_support_evidence_accepts_first_response_fields", includesAll(source.supportEvidenceServer, [
  "first_response_status?: unknown",
  "provider_runtime_status?: unknown",
  "provider_blocker_code?: unknown",
  "provider_recovery_actions?: unknown",
  "readFirstResponseStatus(",
]), pick(source.supportEvidenceServer, "first_response_status?: unknown"));

record("chat_support_receipt_records_provider_status_without_content", includesAll(source.supportEvidenceServer, [
  "provider status",
  "provider blocker",
  "stores_prompt_or_response_content: false",
  "response_content",
]), pick(source.supportEvidenceServer, "provider blocker"));

record("chat_first_response_copy_action_is_available", includesAll(source.chatRoute, [
  'data-chat-first-response-proof-copy="true"',
  "lastEvidence",
  "copyFirstSuccessEvidence()",
  "copyFailureRecovery()",
]), pick(source.chatRoute, "data-chat-first-response-proof-copy"));

record("chat_first_response_i18n_is_bilingual", includesAll(source.i18n, [
  "chat.firstResponseProofTitle",
  "The first model reply is working",
  "The first model reply is blocked",
  "首次模型回复已跑通",
  "首次模型回复被阻塞",
]), pick(source.i18n, "chat.firstResponseProofTitle"));

record("chat_first_response_css_is_responsive", includesAll(source.styles, [
  ".chat-first-response-proof",
  ".chat-first-response-proof.success",
  ".chat-first-response-proof.blocked",
  ".chat-first-response-proof dl",
  ".chat-first-response-proof-actions",
]), pick(source.styles, ".chat-first-response-proof"));

record("package_exposes_first_response_proof_contract", includesAll(source.packageJson, [
  '"chat-first-response-proof:check"',
  "scripts/check-chat-first-response-proof-contract.ts --json",
]), pick(source.packageJson, "chat-first-response-proof:check"));

record("contract_aggregator_runs_first_response_proof_contract", includesAll(source.checkContracts, [
  "Chat first-response proof contract",
  "scripts/check-chat-first-response-proof-contract.ts",
]), pick(source.checkContracts, "Chat first-response proof contract"));

record("heartbeat_contract_tracks_first_response_proof_contract", includesAll(source.heartbeatContract, [
  "chatFirstResponseProofContract",
  "data-chat-first-response-proof",
  "Chat first-response proof",
]), pick(source.heartbeatContract, "chatFirstResponseProofContract"));

record("runtime_preflight_runs_first_response_proof_contract", includesAll(source.runtimePreflight, [
  "chatFirstResponseProofContract",
  "checkChatFirstResponseProofContract",
  "chat_first_response_proof_contract",
]), pick(source.runtimePreflight, "chat_first_response_proof_contract"));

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
  entry_urls: ["/chat", "/dashboard#api-key-create", "/api/chat/support-evidence"],
  object: "chat_first_response_proof_contract",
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
    `chat-first-response-proof contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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

function count(sourceText: string, needle: string) {
  return sourceText.split(needle).length - 1;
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
    "# Chat First-Response Proof Contract",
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
