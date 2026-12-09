import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  buildChatFirstSuccessDashboardHref,
  readChatFirstSuccessGenerationId,
  selectWorkspaceFirstSuccessEvidence,
} from "#/lib/dashboard-first-success-evidence";

const sourceLabels = {
  chat: "Chat",
  playground: "Playground",
  server: "Server usage",
};
const server = {
  generationId: "gen_server_123",
  model: "openai/gpt-4.1-mini",
};
const playground = {
  generationId: "gen_local_stale",
  model: "stale/playground-model",
};
const chat = {
  model: "stale/chat-model",
  responseId: "resp_local_stale",
};

const authoritative = selectWorkspaceFirstSuccessEvidence({
  chat,
  playground,
  server,
  sourceLabels,
});
assert.deepEqual(authoritative, {
  authority: "server_verified",
  evidenceId: server.generationId,
  evidenceKind: "generation",
  model: server.model,
  receiptSource: null,
  source: sourceLabels.server,
});

const playgroundCandidate = selectWorkspaceFirstSuccessEvidence({
  chat,
  playground,
  server: null,
  sourceLabels,
});
assert.equal(playgroundCandidate?.authority, "client_handoff_unverified");
assert.equal(playgroundCandidate?.receiptSource, "playground");

const chatCandidate = selectWorkspaceFirstSuccessEvidence({
  chat,
  playground: null,
  server: null,
  sourceLabels,
});
assert.equal(chatCandidate?.authority, "client_handoff_unverified");
assert.equal(chatCandidate?.evidenceKind, "generation");
assert.equal(chatCandidate?.receiptSource, "chat");

assert.equal(readChatFirstSuccessGenerationId(" gen_chat_123 "), "gen_chat_123");
assert.equal(readChatFirstSuccessGenerationId(""), null);
assert.equal(readChatFirstSuccessGenerationId(undefined), null);
assert.equal(
  buildChatFirstSuccessDashboardHref("gen/chat 123", "usage"),
  "/dashboard?generation=gen%2Fchat%20123&receipt_source=chat#usage",
);

const chatHook = readFileSync("src/lib/chat/use-chat-completion.ts", "utf8");
const dashboard = readFileSync("src/routes/dashboard.tsx", "utf8");
assert.match(chatHook, /readChatFirstSuccessGenerationId\(input\.json\.id\)/);
assert.match(chatHook, /buildChatFirstSuccessDashboardHref\(parsed\.response_id/);
assert.match(chatHook, /x-generation-id'\) \?\? json\.id/);
assert.match(chatHook, /if \(evidence\) \{/);
assert.doesNotMatch(chatHook, /dashboard\?response=/);
assert.doesNotMatch(chatHook, /input\.json\.id \?\? `chat-/);
assert.doesNotMatch(chatHook, /responseId = responseId \?\? .*chunk\.id/);

assert.match(
  dashboard,
  /const hasFirstRequestEvidence =\s*workspaceFirstSuccessEvidence\?\.authority === "server_verified"/,
);
assert.match(
  dashboard,
  /key: "verify",[\s\S]*?ready: hasFirstRequestEvidence/,
);
assert.doesNotMatch(
  dashboard,
  /key: "verify",[\s\S]*?ready: Boolean\(latest(?:Chat|Playground)FirstSuccessEvidence\)/,
);
assert.match(
  dashboard,
  /serverVerifiedFirstSuccessEvents\.find\([\s\S]*?event\.generationId ===[\s\S]*?latestPlaygroundFirstSuccessEvidence\.generation_id/,
);
assert.match(
  dashboard,
  /const multiModelReadinessVerifiedCount = serverVerifiedFirstSuccessModelCount/,
);
assert.doesNotMatch(
  dashboard,
  /latestPlaygroundFirstSuccessEvidence\s*\?\s*1/,
);

assert.equal(
  selectWorkspaceFirstSuccessEvidence({
    chat: null,
    playground: null,
    server: null,
    sourceLabels,
  }),
  null,
);

console.log("Dashboard first-success evidence authority check passed.");
