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
  ".artifacts/automation/openrouter-chat-retry-closeout-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-chat-retry-closeout-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-chat-retry-closeout-contract.csv";

const source = {
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
  requestMessages: readFileSync("src/lib/chat/request-messages.ts", "utf8"),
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
  supportEvidenceServer: readFileSync(
    "src/lib/chat-support-evidence.server.ts",
    "utf8",
  ),
  styles: readFileSync("src/styles.css", "utf8"),
  composer: readFileSync("src/components/chat/Composer.tsx", "utf8"),
};

const assertions: Array<Assertion> = [];

record("chat_keeps_retry_context_for_failed_first_request", includesAll(source.useChatCompletion, [
  "type ChatRetryRequestContext",
  "createRetryContext(",
  "retry_available: providerFailure.retryable",
  "retryable: providerFailure.retryable",
  "retry_prompt_source: 'last_user_message'",
  "setLastRetryRequest(createRetryContext(recovery, content, lastRetryRequest))",
]), pick(source.useChatCompletion, "type ChatRetryRequestContext"));

record("chat_retry_reuses_room_and_last_user_message", includesAll(source.useChatCompletion, [
  "const retryLastFailedRequest = useCallback",
  "findLastUserPrompt(retryRoom)",
  "setActiveRoomId(lastFailure.room_id)",
  "reuseLastUserMessage: true",
  "roomId: lastFailure.room_id",
]), pick(source.useChatCompletion, "const retryLastFailedRequest = useCallback"));

record("chat_retry_does_not_duplicate_user_message", includesAll(source.useChatCompletion, [
  "options?.reuseLastUserMessage ? [] : [userMessage]",
  "options?.reuseLastUserMessage",
  "appendMessages(",
]), pick(source.useChatCompletion, "reuseLastUserMessage ? []"));

record("chat_retry_filters_failed_helper_messages_from_model_context", includesAll(source.requestMessages, [
  "message.status !== 'error' && message.status !== 'pending'",
  ".slice(-8)",
]) && includesAll(source.useChatCompletion, ["buildChatRequestMessages", "model: targetModel.id"]), pick(source.useChatCompletion, "message.status !== 'error'"));

record("chat_retry_has_visible_failure_action_and_composer_action", includesAll(source.chatRoute, [
  'data-chat-failure-retry-first-request="true"',
  "chat.failureAction.retryFirstRequest",
  "onClick={retryLastFailedRequest}",
]) && includesAll(source.useChatCompletion, [
  "const retryLastFailedRequest = useCallback",
]) && includesAll(source.composer, [
  'data-chat-composer-retry-first-request="true"',
  "chat.retryFirstRequest",
]), pick(source.chatRoute, "data-chat-failure-retry-first-request"));

record("chat_retry_success_records_resolved_failure_evidence", includesAll(source.useChatCompletion, [
  "retry_attempt: retryOf ?",
  "retry_resolved_failure_code: retryOf?.error_code ?? null",
  "setLastRetryRequest(null)",
]), pick(source.useChatCompletion, "retry_resolved_failure_code"));

record("support_evidence_accepts_retry_fields_without_prompt_content", includesAll(source.supportEvidenceServer, [
  "retry_attempt?: unknown",
  "retry_available?: unknown",
  "retry_prompt_source?: unknown",
  "retry_resolved_failure_code?: unknown",
  "readRetryPromptSource(",
  "stores_prompt_or_response_content: false",
]), pick(source.supportEvidenceServer, "retry_available?: unknown"));

record("retry_copy_is_bilingual", includesAll(source.i18n, [
  "chat.failureAction.retryFirstRequest",
  "Retry first request",
  "Retrying the first request...",
  "重试首次请求",
  "正在重试首次请求",
]), pick(source.i18n, "chat.failureAction.retryFirstRequest"));

record("retry_button_has_dedicated_style", includesAll(source.styles, [
  ".chat-retry-button",
  "background: #fff7ed",
  "border-color: #fed7aa",
]), pick(source.styles, ".chat-retry-button"));

record("package_exposes_retry_closeout_contract", includesAll(source.packageJson, [
  '"chat-retry-closeout:check"',
  "scripts/check-chat-retry-closeout-contract.ts --json",
]), pick(source.packageJson, "chat-retry-closeout:check"));

record("contract_aggregator_runs_retry_closeout_contract", includesAll(source.checkContracts, [
  "Chat retry closeout contract",
  "scripts/check-chat-retry-closeout-contract.ts",
]), pick(source.checkContracts, "Chat retry closeout contract"));

record("heartbeat_tracks_retry_closeout_contract", includesAll(source.heartbeatContract, [
  "chatRetryCloseoutContract",
  "data-chat-failure-retry-first-request",
  "Chat retry closeout",
]), pick(source.heartbeatContract, "chatRetryCloseoutContract"));

record("runtime_preflight_runs_retry_closeout_contract", includesAll(source.runtimePreflight, [
  "chatRetryCloseoutContract",
  "checkChatRetryCloseoutContract",
  "chat_retry_closeout_contract",
]), pick(source.runtimePreflight, "chat_retry_closeout_contract"));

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
  entry_urls: ["/chat", "/api/chat/rooms", "/api/chat/support-evidence"],
  object: "chat_retry_closeout_contract",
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
    `chat-retry-closeout contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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
    "# Chat Retry Closeout Contract",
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
