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
  ".artifacts/automation/openrouter-chat-request-lifecycle-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-chat-request-lifecycle-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-chat-request-lifecycle-contract.csv";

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
  supportEvidenceServer: readFileSync(
    "src/lib/chat-support-evidence.server.ts",
    "utf8",
  ),
  styles: readFileSync("src/styles.css", "utf8"),
};

const assertions: Array<Assertion> = [];

record("chat_tracks_request_lifecycle_state", includesAll(source.useChatCompletion, [
  "type ChatRequestLifecycle",
  "object: 'chat_request_lifecycle'",
  "const [requestLifecycle, setRequestLifecycle]",
  "requestAbortControllerRef",
  "createRequestLifecycle({",
]), pick(source.useChatCompletion, "type ChatRequestLifecycle"));

record("chat_renders_visible_lifecycle_panel", includesAll(source.chatRoute, [
  "data-chat-request-lifecycle={requestLifecycle.status}",
  'data-chat-request-lifecycle-diagnostics="true"',
  "chat.requestLifecycleTitle",
  "requestLifecycleTitle(requestLifecycle, t)",
  "requestLifecyclePhaseLabel(requestLifecycle.phase, t)",
]), pick(source.chatRoute, "data-chat-request-lifecycle"));

record("chat_lifecycle_has_stop_control", includesAll(source.chatRoute, [
  'data-chat-request-stop="true"',
]) && includesAll(source.useChatCompletion, [
  "const stopCurrentRequest = useCallback",
  "requestAbortControllerRef.current?.abort()",
  "setStatus(t('chat.requestCancelling'))",
  "phase: 'cancelled'",
]), pick(source.useChatCompletion, "const stopCurrentRequest = useCallback"));

record("chat_fetch_is_abortable", includesAll(source.useChatCompletion, [
  "const requestController = new AbortController()",
  "requestAbortControllerRef.current = requestController",
  "signal: requestController.signal",
  "requestAbortControllerRef.current = null",
]), pick(source.useChatCompletion, "signal: requestController.signal"));

record("chat_updates_gateway_provider_and_finalizing_phases", includesAll(source.useChatCompletion, [
  "effectiveUpdatePhase('calling_gateway')",
  "effectiveUpdatePhase('waiting_provider')",
  "effectiveUpdatePhase('finalizing')",
  "effectiveComplete('completed')",
  "effectiveComplete('blocked')",
]), pick(source.useChatCompletion, "effectiveUpdatePhase('calling_gateway')"));

record("chat_cancelled_request_becomes_499_recovery", includesAll(source.useChatCompletion, [
  "error instanceof DOMException && error.name === 'AbortError'",
  "const lifecycleStatus = cancelled ? 'cancelled' : 'blocked'",
  "? 'request_cancelled'",
  ": streamError?.validation.code ?? 'network_error'",
  "? 499",
  ": (streamError?.result.stream_error?.status_code ??",
  "(streamError ? 502 : 0))",
  "request_cancelled: cancelled",
]), pick(source.useChatCompletion, "request_cancelled: cancelled"));

record("chat_support_evidence_records_lifecycle_without_secret_content", includesAll(source.supportEvidenceServer, [
  "request_cancelled?: unknown",
  "request_elapsed_ms?: unknown",
  "request_lifecycle_status?: unknown",
  "request_phase?: unknown",
  "readRequestLifecycleStatus(",
  "readRequestPhase(",
  "stores_prompt_or_response_content: false",
]), pick(source.supportEvidenceServer, "request_lifecycle_status?: unknown"));

record("chat_submits_lifecycle_receipts_for_success_and_failure", includesAll(source.useChatCompletion, [
  "request_elapsed_ms: requestLifecycleElapsed(lifecycle)",
  "request_lifecycle_status: 'blocked'",
  "request_lifecycle_status: 'completed'",
  "request_lifecycle_status: lifecycleStatus",
  "request_phase: lifecycleStatus",
]), pick(source.useChatCompletion, "request_elapsed_ms: requestLifecycleElapsed"));

record("lifecycle_copy_is_bilingual", includesAll(source.i18n, [
  "chat.requestLifecycleTitle",
  "Request progress",
  "chat.requestStop",
  "Stop",
  "请求进度",
  "停止",
]), pick(source.i18n, "chat.requestLifecycleTitle"));

record("lifecycle_panel_has_dedicated_responsive_styles", includesAll(source.styles, [
  ".chat-request-lifecycle",
  ".chat-request-lifecycle.running",
  ".chat-request-lifecycle.completed",
  ".chat-request-lifecycle.blocked",
  ".chat-request-lifecycle dl",
  ".chat-request-lifecycle button",
]), pick(source.styles, ".chat-request-lifecycle"));

record("package_exposes_lifecycle_contract", includesAll(source.packageJson, [
  '"chat-request-lifecycle:check"',
  "scripts/check-chat-request-lifecycle-contract.ts --json",
]), pick(source.packageJson, "chat-request-lifecycle:check"));

record("contract_aggregator_runs_lifecycle_contract", includesAll(source.checkContracts, [
  "Chat request lifecycle contract",
  "scripts/check-chat-request-lifecycle-contract.ts",
]), pick(source.checkContracts, "Chat request lifecycle contract"));

record("heartbeat_tracks_lifecycle_contract", includesAll(source.heartbeatContract, [
  "chatRequestLifecycleContract",
  "data-chat-request-lifecycle",
  "Chat request lifecycle",
]), pick(source.heartbeatContract, "chatRequestLifecycleContract"));

record("runtime_preflight_runs_lifecycle_contract", includesAll(source.runtimePreflight, [
  "chatRequestLifecycleContract",
  "checkChatRequestLifecycleContract",
  "chat_request_lifecycle_contract",
]), pick(source.runtimePreflight, "chat_request_lifecycle_contract"));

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
  entry_urls: ["/chat", "/v1/chat/completions", "/api/chat/support-evidence"],
  object: "chat_request_lifecycle_contract",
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
    `chat-request-lifecycle contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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
    "# Chat Request Lifecycle Contract",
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
