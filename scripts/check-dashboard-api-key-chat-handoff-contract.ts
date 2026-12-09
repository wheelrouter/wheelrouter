import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  ".artifacts/automation/openrouter-dashboard-api-key-chat-handoff-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-dashboard-api-key-chat-handoff-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-dashboard-api-key-chat-handoff-contract.csv";

const source = {
  chatCompletion: readFileSync("src/lib/chat/use-chat-completion.ts", "utf8"),
  chatCompletionRoute: readFileSync(
    "src/routes/api/chat/completions.ts",
    "utf8",
  ),
  chatKeyServer: readFileSync("src/lib/chat-key.server.ts", "utf8"),
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  dashboardRoute: readFileSync("src/routes/dashboard.tsx", "utf8"),
  heartbeatContract: readFileSync(
    "scripts/check-automation-heartbeat-contract.ts",
    "utf8",
  ),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  readiness: readFileSync(
    "src/lib/personal-onboarding-readiness.server.ts",
    "utf8",
  ),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
  styles: readFileSync("src/styles.css", "utf8"),
};

const assertions: Array<Assertion> = [];

record(
  "dashboard_hands_chat_to_server_session_without_secret",
  includesAll(source.dashboardRoute, [
    "ai-gateway-chat-dashboard-key-handoff",
    'object: "chat_dashboard_key_handoff"',
    'handoff_secret_storage: "server_session"',
    "key_last4: null",
    'key_source: "ai_gateway_server_session"',
    'endpoint: "/v1/chat/completions"',
  ]),
  pick(source.dashboardRoute, "ai-gateway-chat-dashboard-key-handoff"),
);

record(
  "dashboard_renders_post_create_handoff_confirmation",
  includesAll(source.dashboardRoute, [
    'data-dashboard-api-key-chat-handoff-confirmation="ready"',
    'data-dashboard-api-key-chat-handoff-primary="true"',
    "dashboard.createKeyChatHandoffTitle",
    "dashboard.createKeyChatHandoffSecurityBody",
    "openChatWithNewKey",
  ]),
  pick(
    source.dashboardRoute,
    "data-dashboard-api-key-chat-handoff-confirmation",
  ),
);

record(
  "dashboard_keeps_existing_copy_and_playground_actions",
  includesAll(source.dashboardRoute, [
    "data-dashboard-api-key-copy-secret",
    "data-dashboard-api-key-open-chat-with-key",
    "data-dashboard-api-key-open-playground-with-key",
    "const [newKey, setNewKey]",
    "setNewKey(created.plaintextKey ?? null)",
  ]),
  pick(source.dashboardRoute, "data-dashboard-api-key-copy-secret"),
);

record(
  "chat_accepts_extended_handoff_metadata",
  includesAll(source.chatRoute, [
    "type ChatDashboardKeyHandoff",
    "key_last4?: string | null",
  ]) &&
    [
      /handoff_secret_storage\?\s*:\s*(['"])server_session\1/,
      /key_source\?\s*:\s*(['"])ai_gateway_server_session\1/,
      /source\s*:\s*(['"])dashboard_api_key_create\1/,
    ].every((pattern) => pattern.test(source.chatRoute)),
  pick(source.chatRoute, "type ChatDashboardKeyHandoff"),
);

record(
  "chat_calls_cookie_authenticated_first_party_route",
  includesAll(source.chatCompletion, [
    "const response = await fetch(",
    "`/api/chat/completions?workspace_id=${encodeURIComponent(workspaceId)}`",
    ": '/api/chat/completions'",
    "'content-type': 'application/json'",
    "stream: true",
  ]),
  pick(source.chatCompletion, "const response = await fetch("),
);

record(
  "first_party_route_injects_server_only_credential",
  includesAll(source.chatCompletionRoute, [
    'createFileRoute("/api/chat/completions")',
    "ensureFirstPartyChatKeyForCurrentUser",
    'headers.set("authorization", authorization)',
    "const authorizedRequest = new Request",
    "handleChatCompletionsApiPost",
  ]),
  pick(source.chatCompletionRoute, "ensureFirstPartyChatKeyForCurrentUser"),
);

record(
  "server_credential_is_stable_and_hash_backed",
  includesAll(source.chatKeyServer, [
    'FIRST_PARTY_CHAT_KEY_NAME = "__first_party_chat__"',
    'createHmac("sha256", secret)',
    "ensureDefaultWorkspaceForUser(userId)",
    "eq(apiKey.workspaceId, workspaceId)",
    "return db.transaction(async (tx) =>",
    '.for("update")',
    ".returning({ id: apiKey.id })",
    "apiKeyAuditEvent",
    "workspaceId,",
    "eq(apiKey.keyHash, keyHash)",
    ".onConflictDoNothing({ target: apiKey.keyHash })",
  ]),
  pick(source.chatKeyServer, "FIRST_PARTY_CHAT_KEY_NAME"),
);

record(
  "chat_plaintext_session_key_hook_is_retired",
  !existsSync("src/lib/chat/use-session-chat-key.ts"),
  "src/lib/chat/use-session-chat-key.ts",
);

record(
  "chat_renders_handoff_readiness_details",
  includesAll(source.chatRoute, [
    'data-chat-dashboard-handoff-readiness="ready"',
    "chat.dashboardHandoffKey",
    "chat.dashboardHandoffEndpoint",
    "chat.dashboardHandoffKeyType",
    "chat.dashboardHandoffPlatformKey",
    "dashboardHandoff.endpoint",
  ]),
  pick(source.chatRoute, "data-chat-dashboard-handoff-readiness"),
);

record(
  "readiness_contract_requires_handoff_selectors",
  includesAll(source.readiness, [
    "personal_onboarding_api_key_acquisition_guide",
    '[data-dashboard-api-key-chat-handoff-confirmation="ready"]',
    '[data-dashboard-api-key-chat-handoff-primary="true"]',
    "open_chat_with_gateway_key",
  ]),
  pick(source.readiness, "[data-dashboard-api-key-chat-handoff-confirmation"),
);

record(
  "handoff_copy_is_bilingual_and_explains_server_session",
  includesAll(source.i18n, [
    "dashboard.createKeyChatHandoffTitle",
    "Ready to test in Chat",
    "可以去 Chat 测试了",
    "Chat authenticates server-side.",
    "Chat 在服务端完成鉴权。",
    "the internal inference credential remains server-side.",
    "内部推理凭据始终保留在服务端。",
    "chat.dashboardHandoffPlatformKey",
  ]),
  pick(source.i18n, "dashboard.createKeyChatHandoffTitle"),
);

record(
  "handoff_has_responsive_dashboard_and_chat_css",
  includesAll(source.styles, [
    ".dashboard-api-key-chat-handoff-confirmation",
    ".dashboard-api-key-chat-handoff-confirmation dl",
    ".chat-dashboard-handoff-readiness",
    "@media (max-width: 900px)",
    "@media (max-width: 760px)",
  ]),
  pick(source.styles, ".dashboard-api-key-chat-handoff-confirmation"),
);

record(
  "package_exposes_handoff_contract",
  includesAll(source.packageJson, [
    '"dashboard-api-key-chat-handoff:check"',
    "scripts/check-dashboard-api-key-chat-handoff-contract.ts --json",
    '"dashboard-api-key-chat-handoff-fixture:check"',
    "scripts/check-dashboard-api-key-chat-handoff-fixture.ts --json",
  ]),
  pick(source.packageJson, "dashboard-api-key-chat-handoff:check"),
);

record(
  "contract_aggregator_runs_handoff_contract",
  includesAll(source.checkContracts, [
    "Dashboard API key Chat handoff contract",
    "scripts/check-dashboard-api-key-chat-handoff-contract.ts",
    "Dashboard API key Chat handoff fixture",
    "scripts/check-dashboard-api-key-chat-handoff-fixture.ts",
  ]),
  pick(source.checkContracts, "Dashboard API key Chat handoff contract"),
);

record(
  "heartbeat_tracks_handoff_contract",
  includesAll(source.heartbeatContract, [
    "dashboardApiKeyChatHandoffContract",
    "dashboard_api_key_chat_handoff_contract",
    "Dashboard API key Chat handoff",
  ]),
  pick(source.heartbeatContract, "dashboardApiKeyChatHandoffContract"),
);

record(
  "runtime_preflight_runs_handoff_contract",
  includesAll(source.runtimePreflight, [
    "dashboardApiKeyChatHandoffContract",
    "checkDashboardApiKeyChatHandoffContract",
    "dashboard_api_key_chat_handoff_contract",
    "rootCommands.dashboardApiKeyChatHandoffContract",
  ]),
  pick(source.runtimePreflight, "dashboard_api_key_chat_handoff_contract"),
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
  entry_urls: ["/dashboard#api-key-create", "/chat", "/v1/chat/completions"],
  object: "dashboard_api_key_chat_handoff_contract",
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
    `dashboard-api-key-chat-handoff contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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
    "# Dashboard API Key Chat Handoff Contract",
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
  return `"${value.replaceAll('"', '""')}"`;
}
