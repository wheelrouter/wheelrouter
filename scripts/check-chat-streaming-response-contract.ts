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
  ".artifacts/automation/openrouter-chat-streaming-response-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-chat-streaming-response-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-chat-streaming-response-contract.csv";

const source = {
  platformReservation: readFileSync("src/lib/inference-billing/platform-credit-reservation.server.ts", "utf8"),
  streamPostgres: readFileSync("scripts/check-stream-cancellation-postgres.ts", "utf8"),
  chatCompletionServer: readFileSync(
    "src/lib/ai/chat-completions-api.server.ts",
    "utf8",
  ),
  chatCompletionServerTest: readFileSync(
    "src/lib/ai/chat-completions-api.server.test.ts",
    "utf8",
  ),
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
  creditsServer: readFileSync("src/lib/credits.server.ts", "utf8"),
  fakeOpenAiProvider: readFileSync(
    "scripts/smoke/fake-openai-provider.ts",
    "utf8",
  ),
  useChatCompletion: readFileSync("src/lib/chat/use-chat-completion.ts", "utf8"),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  heartbeatContract: readFileSync(
    "scripts/check-automation-heartbeat-contract.ts",
    "utf8",
  ),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  personalFirstSuccessSmoke: readFileSync(
    "scripts/smoke/personal-first-success.ts",
    "utf8",
  ),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
  supportEvidenceServer: readFileSync(
    "src/lib/chat-support-evidence.server.ts",
    "utf8",
  ),
  usageServer: readFileSync("src/lib/usage.server.ts", "utf8"),
};

const assertions: Array<Assertion> = [];

record("chat_declares_stream_chunk_and_result_types", includesAll(source.useChatCompletion, [
  "type ChatCompletionStreamChunk",
  "type ChatStreamReadResult",
  "delta?: {",
  "chunk_count: number",
  "completed: boolean",
]), pick(source.useChatCompletion, "type ChatCompletionStreamChunk"));

record("chat_requests_openai_compatible_streaming", includesAll(source.useChatCompletion, [
  "stream: true",
  "stream_options: {",
  "include_usage: true",
  "contentType.includes('text/event-stream')",
]), pick(source.useChatCompletion, "stream: true"));

record("chat_reads_sse_stream_incrementally", includesAll(source.useChatCompletion, [
  "async function readChatCompletionStream(",
  "response.body?.getReader()",
  "new TextDecoder()",
  "dataLine === '[DONE]'",
  "JSON.parse(dataLine) as ChatCompletionStreamChunk",
]), pick(source.useChatCompletion, "async function readChatCompletionStream("));

record("chat_updates_pending_assistant_message_while_streaming", includesAll(source.useChatCompletion, [
  "effectiveUpdatePhase('streaming')",
  "readChatCompletionStream(response",
  "onContent: (streamedContent)",
  "content: streamedContent || t('chat.assistantStreaming')",
  "status: 'pending'",
]), pick(source.useChatCompletion, "onContent: (streamedContent)"));

record("chat_finalizes_stream_into_normal_first_success_evidence", includesAll(source.useChatCompletion, [
  "const answer = streamResult.content.trim()",
  "id: streamValidation.generation_id ?? undefined",
  "object: 'chat.completion'",
  "usage: streamResult.usage",
  "createFirstSuccessEvidence({",
  "if (evidence) {",
  "effectiveComplete('completed')",
]), pick(source.useChatCompletion, "const answer = streamResult.content.trim()"));

record("chat_stream_generation_evidence_is_header_authoritative", includesAll(source.useChatCompletion, [
  "response.headers.get('x-generation-id')",
  "const responseId = readChatFirstSuccessGenerationId(",
  "generation_id: result.response_id",
]), pick(source.useChatCompletion, "const responseId = readChatFirstSuccessGenerationId("));

record("chat_stream_does_not_promote_provider_chunk_id", !source.useChatCompletion.includes(
  "responseId = responseId ?? (typeof chunk.id === 'string' ? chunk.id : null)",
), pick(source.useChatCompletion, "const chunk = JSON.parse(dataLine)"));

record("chat_support_receipt_records_streaming_success_evidence", includesAll(source.useChatCompletion, [
  "response_streamed: true",
  "stream_chunk_count: streamResult.chunk_count",
  "stream_completed: streamResult.completed",
  "request_lifecycle_status: 'completed'",
  "request_phase: 'completed'",
]), pick(source.useChatCompletion, "stream_chunk_count: streamResult.chunk_count"));

record("chat_support_receipt_records_streaming_failure_evidence", includesAll(source.useChatCompletion, [
  "response_streamed: contentType.includes('text/event-stream')",
  "stream_chunk_count: 0",
  "stream_completed: false",
  "request_lifecycle_status: 'blocked'",
  "request_cancelled: cancelled",
]), pick(source.useChatCompletion, "response_streamed: contentType.includes"));

record("controlled_streaming_smoke_reconciles_server_facts", includesAll(source.personalFirstSuccessSmoke, [
  "verifyControlledStreamingServerEvidence",
  "controlled_chat_stream_generation_persisted",
  "controlled_chat_stream_generation_usage_and_cost",
  "controlled_chat_stream_generation_scope_and_provider",
  "controlled_chat_stream_terminal_usage_chunk",
  "controlled_chat_stream_activity_links_generation",
  "controlled_chat_stream_ledger_single_debit",
  "controlled_chat_stream_credits_delta_matches_generation",
  "/api/v1/generation?id=",
  "/api/activity/events?generation=",
  "/api/billing/ledger?type=debit&generation=",
  "readManagementCreditsSnapshot",
]), pick(source.personalFirstSuccessSmoke, "verifyControlledStreamingServerEvidence"));

record("controlled_mid_stream_error_persists_failure_without_debit", includesAll(
  `${source.chatCompletionServer}\n${source.creditsServer}\n${source.personalFirstSuccessSmoke}`,
  [
    "readErrorStatusCode(errorRecord.code)",
    "statusCode: String(input.statusCode)",
    "verifyControlledStreamingErrorServerEvidence",
    "controlled_chat_mid_stream_error_generation_persisted",
    "controlled_chat_mid_stream_error_generation_unknown_cost",
    "controlled_chat_mid_stream_error_activity_links_failure",
    "controlled_chat_mid_stream_error_has_no_debit",
    "controlled_chat_mid_stream_error_credits_match_reservation",
  ],
), pick(source.personalFirstSuccessSmoke, "verifyControlledStreamingErrorServerEvidence"));

record("controlled_stream_cancellation_persists_499_with_pending_hold", includesAll(
  `${source.chatCompletionServer}\n${source.fakeOpenAiProvider}\n${source.personalFirstSuccessSmoke}\n${source.usageServer}`,
  [
    'outcome === "cancelled" ? 499 : 502',
    "writeSseCancellationFixture",
    "verifyControlledStreamingCancellationServerEvidence",
    "controlled_chat_stream_cancellation_generation_persisted",
    "controlled_chat_stream_cancellation_reaches_provider",
    "controlled_chat_stream_cancellation_activity_links_generation",
    "controlled_chat_stream_cancellation_has_no_debit",
    "controlled_chat_stream_cancellation_credits_match_reservation",
    "row.finishReason === \"cancelled\"",
  ],
), pick(source.personalFirstSuccessSmoke, "verifyControlledStreamingCancellationServerEvidence"));

record("interrupted_platform_streams_retain_unknown_cost_and_financial_hold", includesAll(
  `${source.chatCompletionServer}\n${source.platformReservation}\n${source.streamPostgres}\n${source.personalFirstSuccessSmoke}`,
  [
    "recordPendingPlatformStream", "markInferenceBillingPendingReconciliationWithStore",
    'costMicroUsd: null', 'streamAccountingState: "pending"',
    "verifyPendingStreamingBilling", "withIsolatedStreamingAccount",
    "complete_usage_without_done", "Unresolved cost must continue blocking the finite owner budget.",
    "Repeated or late finalization must not rewrite the original outcome.",
  ],
));

record("streaming_settlement_retries_are_bounded_and_tested", includesAll(
  `${source.chatCompletionServer}\n${source.chatCompletionServerTest}`,
  [
    "attempt < 3",
    "Failed to finalize streaming usage accounting.",
    "generationId: input.generationId",
    "retries a transient streaming settlement failure",
    "bounds retries when streaming settlement keeps failing",
    "expect(finalize).toHaveBeenCalledTimes(3)",
  ],
), pick(source.chatCompletionServer, "for (let attempt = 0; attempt < 3; attempt += 1)"));

record("support_server_accepts_streaming_receipt_fields", includesAll(source.supportEvidenceServer, [
  "response_streamed?: unknown",
  "stream_chunk_count?: unknown",
  "stream_completed?: unknown",
  "response_streamed: body.response_streamed === true",
  "stream_chunk_count: readNumber(body.stream_chunk_count)",
  "stream_completed: body.stream_completed === true",
]), pick(source.supportEvidenceServer, "response_streamed?: unknown"));

record("streaming_copy_is_bilingual", includesAll(source.i18n, [
  "chat.assistantStreaming",
  "Streaming response...",
  "chat.requestLifecyclePhase.streaming",
  "Streaming response",
  "正在生成回复...",
  "正在生成回复",
]), pick(source.i18n, "chat.assistantStreaming"));

record("package_exposes_streaming_contract", includesAll(source.packageJson, [
  '"chat-streaming-response:check"',
  "scripts/check-chat-streaming-response-contract.ts --json",
]), pick(source.packageJson, "chat-streaming-response:check"));

record("contract_aggregator_runs_streaming_contract", includesAll(source.checkContracts, [
  "Chat streaming response contract",
  "scripts/check-chat-streaming-response-contract.ts",
]), pick(source.checkContracts, "Chat streaming response contract"));

record("heartbeat_tracks_streaming_contract", includesAll(source.heartbeatContract, [
  "chatStreamingResponseContract",
  "chat_streaming_response_contract",
  "Chat streaming response",
]), pick(source.heartbeatContract, "chatStreamingResponseContract"));

record("runtime_preflight_runs_streaming_contract", includesAll(source.runtimePreflight, [
  "chatStreamingResponseContract",
  "checkChatStreamingResponseContract",
  "chat_streaming_response_contract",
  "rootCommands.chatStreamingResponseContract",
]), pick(source.runtimePreflight, "chat_streaming_response_contract"));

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
  object: "chat_streaming_response_contract",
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
    `chat-streaming-response contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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
    "# Chat Streaming Response Contract",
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
