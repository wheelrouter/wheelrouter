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
  ".artifacts/automation/openrouter-chat-first-success-quality-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-chat-first-success-quality-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-chat-first-success-quality-contract.csv";

const source = {
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  heartbeatContract: readFileSync(
    "scripts/check-automation-heartbeat-contract.ts",
    "utf8",
  ),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  composer: readFileSync("src/components/chat/Composer.tsx", "utf8"),
  chatReferenceStyles: readFileSync(
    "src/components/chat/chat-reference.css",
    "utf8",
  ),
  messageBubble: readFileSync("src/components/chat/MessageBubble.tsx", "utf8"),
  messageBubbleStyles: readFileSync(
    "src/components/chat/message-bubble.css",
    "utf8",
  ),
  packageJson: readFileSync("package.json", "utf8"),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
  styles: readFileSync("src/styles.css", "utf8"),
};
const composerBoxRule = cssRule(
  source.chatReferenceStyles,
  ".chat-reference-page .chat-composer-box",
);
const composerTextareaRule = cssRule(
  source.chatReferenceStyles,
  ".chat-reference-page .chat-composer-textarea",
);
const userMessageRule = cssRule(
  source.messageBubbleStyles,
  ".chat-response-card.user",
);

const assertions: Array<Assertion> = [];

record("chat_topbar_has_session_readiness", includesAll(source.chatRoute, [
  'data-chat-session-readiness',
  "firstRequestReadyCount",
  "chat.sessionRoom",
  "chat.sessionFirstRequest",
]), pick(source.chatRoute, "data-chat-session-readiness"));

// The former step panel is now an aggregate readiness summary. Verify that
// rendered surface instead of keeping the retired step selector alive.
record("chat_first_request_readiness_summary_is_visible", includesAll(source.chatRoute, [
  "firstRequestReadyCount",
  "chat.sessionFirstRequest",
  "chat.sessionReadyChecks",
  "data-chat-session-readiness",
]) && includesAll(source.i18n, [
  "chat.firstRequestStepModel",
  "chat.firstRequestStepKey",
  "chat.firstRequestStepProvider",
  "chat.firstRequestStepPrompt",
]), pick(source.chatRoute, "firstRequestReadyCount"));

// Chat is a first-party surface: the browser carries the signed-in cookie while
// the internal inference credential stays server-side.
record("chat_server_session_rule_is_explicit", includesAll(source.chatRoute, [
  "gatewayKeyReady",
  "chat.composerKeyReady",
  "data-chat-session-readiness",
]) && includesAll(source.i18n, [
  "chat.platformKeyRule",
  "chat.platformKeyRuleReady",
]), pick(source.chatRoute, "gatewayKeyReady"));

// Message metadata now lives in an accessible overflow panel instead of a
// permanently visible footer. Keep checking the timestamp formatter and the
// user-facing metadata controls without pinning the retired CSS class.
record("chat_messages_have_readable_metadata", includesAll(source.messageBubble, [
  'className={`chat-message-turn ${role} ${status ?? \'\'}`}',
  "data-chat-message-role={role}",
  'className={`chat-response-card ${role}`}',
  'className="chat-response-body"',
  'className="chat-turn-footer"',
  'className="chat-turn-menu"',
  'className="chat-message-metadata"',
  "formatChatTimestamp(timestamp, locale)",
]), pick(source.messageBubble, "chat-message-metadata"));

record("chat_quality_css_has_bounded_launch_workbench", includesAll(source.styles, [
  ".chat-session-readiness",
  "min-width: min(100%, 260px)",
  'data-chat-session-readiness="ready"',
]), pick(source.styles, ".chat-session-readiness"));

record("chat_quality_css_targets_rendered_message_structure", source.messageBubble.includes(
  "import './message-bubble.css'",
) && includesAll(source.messageBubbleStyles, [
  ".chat-message-turn",
  ".chat-response-card",
  ".chat-response-body",
  ".chat-turn-footer",
]), pick(source.messageBubbleStyles, ".chat-message-turn"));

record("chat_quality_css_keeps_user_messages_compact", includesAll(source.messageBubbleStyles, [
  ".chat-message-turn.user",
  "@media (max-width: 640px)",
]) && includesAll(userMessageRule, [
  "width: fit-content",
  "max-width:",
  "padding:",
]), pick(source.messageBubbleStyles, ".chat-response-card.user"));

record("chat_quality_composer_uses_rendered_structure", includesAll(source.composer, [
  'className="chat-composer-box" data-chat-composer',
  'className="chat-composer-textarea"',
  'className="chat-composer-toolbar"',
  'className="chat-composer-toolbar-left"',
  'className="chat-composer-toolbar-right"',
  "data-chat-attach",
  "data-chat-send",
]) && source.chatRoute.includes('data-chat-composer="true"'), pick(source.composer, "chat-composer-box"));

record("chat_quality_css_keeps_composer_dense_and_responsive", includesAll(source.chatReferenceStyles, [
  ".chat-composer-shell",
  ".chat-composer-toolbar",
  "@media (max-width: 640px)",
]) && includesAll(composerBoxRule, [
  "border-radius:",
  "padding:",
  "position: relative",
]) && includesAll(composerTextareaRule, [
  "width: 100%",
  "min-height:",
  "max-height:",
  "resize: none",
]), pick(source.chatReferenceStyles, ".chat-composer-box"));

record("chat_quality_copy_is_localized", includesAll(source.i18n, [
  "chat.platformKeyRule",
  "chat.platformKeyRuleReady",
  "chat.firstRequestStepProvider",
  "chat.sessionReadyChecks",
  "The browser sends the session cookie",
  "内部推理凭据始终保留在服务端",
]), pick(source.i18n, "chat.platformKeyRule"));

record("package_exposes_first_success_quality_contract", includesAll(source.packageJson, [
  '"chat-first-success-quality:check"',
  "scripts/check-chat-first-success-quality-contract.ts --json",
]), pick(source.packageJson, "chat-first-success-quality:check"));

record("contract_aggregator_runs_first_success_quality_contract", includesAll(source.checkContracts, [
  "Chat first-success quality contract",
  "scripts/check-chat-first-success-quality-contract.ts",
]), pick(source.checkContracts, "Chat first-success quality contract"));

record("heartbeat_contract_tracks_first_success_quality_contract", includesAll(source.heartbeatContract, [
  "chatFirstSuccessQualityContract",
  "data-chat-session-readiness",
  "Chat first-success quality",
]), pick(source.heartbeatContract, "chatFirstSuccessQualityContract"));

record("runtime_preflight_runs_first_success_quality_contract", includesAll(source.runtimePreflight, [
  "chatFirstSuccessQualityContract",
  "checkChatFirstSuccessQualityContract",
  "chat_first_success_quality_contract",
]), pick(source.runtimePreflight, "chat_first_success_quality_contract"));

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
  entry_urls: ["/chat", "/dashboard#api-key-create", "/playground"],
  object: "chat_first_success_quality_contract",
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
    `chat-first-success-quality contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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

function cssRule(sourceText: string, selector: string) {
  const selectorIndex = sourceText.indexOf(selector);
  const openingBraceIndex = sourceText.indexOf("{", selectorIndex);
  const closingBraceIndex = sourceText.indexOf("}", openingBraceIndex);

  if (selectorIndex === -1 || openingBraceIndex === -1 || closingBraceIndex === -1) {
    return "";
  }

  return sourceText.slice(selectorIndex, closingBraceIndex + 1);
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
    "# Chat First-Success Quality Contract",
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
