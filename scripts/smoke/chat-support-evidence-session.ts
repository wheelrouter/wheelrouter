import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

import { inArray } from "drizzle-orm";

loadLocalEnvDefaults([".env.local", ".env"]);
process.env.SMOKE_BASE_URL =
  process.env.CHAT_SUPPORT_EVIDENCE_SESSION_BASE_URL?.trim() ||
  "http://localhost:3107";
process.env.BETTER_AUTH_URL = process.env.SMOKE_BASE_URL;

const { getAuthCookie } = await import("./auth.ts");
const { baseUrl, configureFetchProxy } = await import("./http.ts");
configureFetchProxy();

if (process.env.NODE_ENV === "production") {
  throw new Error(
    "Chat support evidence session smoke refuses to run with NODE_ENV=production.",
  );
}

const smokeUrl = new URL(baseUrl);
if (!["localhost", "127.0.0.1", "::1"].includes(smokeUrl.hostname)) {
  throw new Error(
    `Chat support evidence session smoke only runs against localhost, received ${baseUrl}.`,
  );
}

const { db } = await import("#/db");
const { account, session, supportActionLog, usageEvent, user } =
  await import("#/db/schema");

const suffix = randomUUID();
const fixture = {
  failedGenerationId: `gen_chat_support_failed_${suffix}`,
  successGenerationId: `gen_chat_support_success_${suffix}`,
  unknownGenerationId: `gen_chat_support_unknown_${suffix}`,
  users: [
    {
      email: `chat-support-owner-${suffix}@example.com`,
      name: "Chat Support Owner",
    },
    {
      email: `chat-support-other-${suffix}@example.com`,
      name: "Chat Support Other",
    },
  ],
};
const assertions: Array<{ name: string; passed: boolean; value?: unknown }> = [];
let fixtureUserIds: Array<string> = [];
let cleanupError: unknown = null;
let managedViteServer: ChildProcess | null = null;
let runError: unknown = null;

try {
  managedViteServer = await ensureLocalViteDevServer();
  const [ownerCookie, otherCookie] = await Promise.all(
    fixture.users.map((entry) =>
      getAuthCookie({
        authEmail: entry.email,
        authPassword: "!QAZ2wsx-Chat-Support-Session",
      }),
    ),
  );
  const fixtureUsers = await db
    .select({ email: user.email, id: user.id })
    .from(user)
    .where(
      inArray(
        user.email,
        fixture.users.map((entry) => entry.email),
      ),
    );
  fixtureUserIds = fixtureUsers.map((entry) => entry.id);
  const ownerUser = fixtureUsers.find(
    (entry) => entry.email === fixture.users[0]?.email,
  );
  const otherUser = fixtureUsers.find(
    (entry) => entry.email === fixture.users[1]?.email,
  );
  record("better_auth_created_both_session_users", fixtureUsers.length === 2);

  if (!ownerUser || !otherUser) {
    throw new Error("Better Auth session fixture users were not created.");
  }

  await seed(ownerUser.id);

  const unauthenticated = await postEvidence(null, fixture.successGenerationId);
  record("first_success_requires_session", unauthenticated.status === 401, {
    status: unauthenticated.status,
  });
  await recordNoActionLogs("unauthenticated_request_writes_no_action_log");

  const otherAttempt = await postEvidence(
    otherCookie,
    fixture.successGenerationId,
  );
  const otherAttemptBody = await readJson(otherAttempt);
  record(
    "other_session_cannot_verify_owner_generation",
    otherAttempt.status === 404 &&
      otherAttemptBody.code === "invalid_request" &&
      typeof otherAttemptBody.action_log_id !== "string",
    otherAttemptBody,
  );
  await recordNoActionLogs("other_session_writes_no_action_log");

  const unknownAttempt = await postEvidence(
    ownerCookie,
    fixture.unknownGenerationId,
  );
  const unknownAttemptBody = await readJson(unknownAttempt);
  record(
    "unknown_generation_cannot_create_receipt",
    unknownAttempt.status === 404 &&
      unknownAttemptBody.code === "invalid_request" &&
      typeof unknownAttemptBody.action_log_id !== "string",
    unknownAttemptBody,
  );
  await recordNoActionLogs("unknown_generation_writes_no_action_log");

  const failedAttempt = await postEvidence(
    ownerCookie,
    fixture.failedGenerationId,
  );
  const failedAttemptBody = await readJson(failedAttempt);
  record(
    "failed_generation_cannot_create_receipt",
    failedAttempt.status === 409 &&
      failedAttemptBody.code === "invalid_request" &&
      typeof failedAttemptBody.action_log_id !== "string",
    failedAttemptBody,
  );
  await recordNoActionLogs("failed_generation_writes_no_action_log");

  const ownerSuccess = await postEvidence(
    ownerCookie,
    fixture.successGenerationId,
  );
  const ownerSuccessBody = await readJson(ownerSuccess);
  record(
    "owner_records_verified_first_success",
    ownerSuccess.status === 200 &&
      ownerSuccessBody.object === "chat_support_evidence_receipt" &&
      ownerSuccessBody.evidence_kind === "first_success" &&
      ownerSuccessBody.model === "openai/gpt-4.1-mini" &&
      typeof ownerSuccessBody.action_log_id === "string",
    ownerSuccessBody,
  );

  const actionLogs = await db
    .select({
      auditVerificationStatus: supportActionLog.auditVerificationStatus,
      actorApiKeyId: supportActionLog.actorApiKeyId,
      action: supportActionLog.action,
      applyStatus: supportActionLog.applyStatus,
      authType: supportActionLog.authType,
      dryRun: supportActionLog.dryRun,
      id: supportActionLog.id,
      queueName: supportActionLog.queueName,
      receiptJson: supportActionLog.receiptJson,
      supportAction: supportActionLog.supportAction,
      userId: supportActionLog.userId,
    })
    .from(supportActionLog)
    .where(inArray(supportActionLog.userId, fixtureUserIds));
  const actionLog = actionLogs[0];
  const persistedReceipt = parseJsonRecord(actionLog?.receiptJson);
  record(
    "only_owner_success_writes_verified_action_log",
    actionLogs.length === 1 &&
      actionLog?.id === ownerSuccessBody.action_log_id &&
      actionLog.userId === ownerUser.id &&
      actionLog.actorApiKeyId === null &&
      actionLog.authType === "session" &&
      actionLog.action === "record_chat_first_success_evidence" &&
      actionLog.applyStatus === "recorded" &&
      actionLog.dryRun === false &&
      actionLog.supportAction === "record_chat_first_success_evidence" &&
      actionLog.auditVerificationStatus === "verified" &&
      actionLog.queueName === "chat_first_success_support_evidence" &&
      persistedReceipt?.response_id === fixture.successGenerationId &&
      persistedReceipt.model === "openai/gpt-4.1-mini" &&
      persistedReceipt.support_kind === "first_success",
    { action_log_count: actionLogs.length, action_log_id: actionLog?.id },
  );
} catch (error) {
  runError = error;
  record("runtime_path_completed", false, errorDiagnostic(error));
} finally {
  try {
    await cleanup();
  } catch (error) {
    cleanupError = error;
  }
  await stopChild(managedViteServer);
}

let remainingFixtureRows: number | null = null;
try {
  remainingFixtureRows = await fixtureRowCount();
} catch (error) {
  cleanupError ??= error;
}
record(
  "fixture_users_generations_and_logs_are_removed",
  cleanupError === null && remainingFixtureRows === 0,
  cleanupError ? errorDiagnostic(cleanupError) : remainingFixtureRows,
);

const failures = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(
  `${JSON.stringify({
    assertions,
    object: "chat_support_evidence_session_smoke",
    runtime_error: runError ? errorDiagnostic(runError) : null,
    status: failures.length === 0 ? "passed" : "failed",
    summary: {
      failed: failures.length,
      passed: assertions.length - failures.length,
      total: assertions.length,
    },
  })}\n`,
);
if (failures.length > 0) process.exitCode = 1;

async function seed(ownerUserId: string) {
  const now = new Date();
  await db.insert(usageEvent).values([
    {
      completionTokens: 8,
      costMicroUsd: 123,
      createdAt: now,
      errorMessage: null,
      finishReason: "stop",
      id: fixture.successGenerationId,
      latencyMs: 42,
      model: "openai/gpt-4.1-mini",
      promptTokens: 4,
      provider: "openai",
      providerRequestId: `provider_request_chat_support_${suffix}`,
      statusCode: "200",
      totalTokens: 12,
      userId: ownerUserId,
    },
    {
      completionTokens: 0,
      costMicroUsd: 0,
      createdAt: now,
      errorMessage: "Provider route unavailable",
      finishReason: "error",
      id: fixture.failedGenerationId,
      latencyMs: 18,
      model: "openai/gpt-4.1-mini",
      promptTokens: 0,
      provider: "openai",
      statusCode: "502",
      totalTokens: 0,
      userId: ownerUserId,
    },
  ]);
}

async function postEvidence(cookie: string | null, responseId: string) {
  return fetch(`${baseUrl}/api/chat/support-evidence`, {
    body: JSON.stringify({
      endpoint: "/v1/chat/completions",
      has_usage: true,
      model: "openai/gpt-4.1-mini",
      object: "chat.completion",
      response_id: responseId,
      room_id: `room-chat-support-${suffix}`,
      support_kind: "first_success",
    }),
    headers: {
      ...(cookie ? { cookie } : {}),
      "content-type": "application/json",
    },
    method: "POST",
  });
}

async function readJson(response: Response) {
  const text = await response.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { text };
  }
}

async function cleanup() {
  const discoveredUserIds = await discoverFixtureUserIds();
  fixtureUserIds = Array.from(
    new Set([...fixtureUserIds, ...discoveredUserIds]),
  );
  if (fixtureUserIds.length === 0) return;
  await deleteFixtureUsers(fixtureUserIds);
}

async function discoverFixtureUserIds() {
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(
      inArray(
        user.email,
        fixture.users.map((entry) => entry.email),
      ),
    );
  return rows.map((entry) => entry.id);
}

async function fixtureRowCount() {
  if (fixtureUserIds.length === 0) return 0;
  const [users, sessions, accounts, events, logs] = await Promise.all([
    db
      .select({ id: user.id })
      .from(user)
      .where(inArray(user.id, fixtureUserIds)),
    db
      .select({ id: session.id })
      .from(session)
      .where(inArray(session.userId, fixtureUserIds)),
    db
      .select({ id: account.id })
      .from(account)
      .where(inArray(account.userId, fixtureUserIds)),
    db
      .select({ id: usageEvent.id })
      .from(usageEvent)
      .where(inArray(usageEvent.userId, fixtureUserIds)),
    db
      .select({ id: supportActionLog.id })
      .from(supportActionLog)
      .where(inArray(supportActionLog.userId, fixtureUserIds)),
  ]);
  return (
    users.length +
    sessions.length +
    accounts.length +
    events.length +
    logs.length
  );
}

async function recordNoActionLogs(name: string) {
  const rows = await db
    .select({ id: supportActionLog.id })
    .from(supportActionLog)
    .where(inArray(supportActionLog.userId, fixtureUserIds));
  record(name, rows.length === 0, { action_log_count: rows.length });
}

function parseJsonRecord(value: string | undefined) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function errorDiagnostic(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      ...(error.cause ? { cause: errorDiagnostic(error.cause) } : {}),
      message: error.message,
      name: error.name,
      ...("diagnostics" in error &&
      error.diagnostics !== null &&
      typeof error.diagnostics === "object"
        ? { diagnostics: error.diagnostics }
        : {}),
    };
  }
  return { message: String(error) };
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

async function ensureLocalViteDevServer() {
  const child = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "dev",
      "--port",
      smokeUrl.port || "3000",
      "--host",
      smokeUrl.hostname,
    ],
    { env: process.env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  const appendOutput = (chunk: Buffer | string) => {
    output = `${output}${String(chunk)}`.slice(-4_000);
  };
  child.stdout.on("data", appendOutput);
  child.stderr.on("data", appendOutput);

  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (await appIsReachable()) return child;
    if (child.exitCode !== null) break;
    await delay(500);
  }

  child.kill("SIGTERM");
  throw new Error(
    `Managed Vite server did not become ready for ${baseUrl}: ${output.trim()}`,
  );
}

async function appIsReachable() {
  try {
    const response = await fetch(`${baseUrl}/api/auth/get-session`, {
      redirect: "manual",
      signal: AbortSignal.timeout(2_000),
    });
    return response.status < 500;
  } catch {
    return false;
  }
}

async function stopChild(child: ChildProcess | null) {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([
    new Promise<void>((resolve) => child.once("exit", () => resolve())),
    delay(3_000),
  ]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

function loadLocalEnvDefaults(files: Array<string>) {
  for (const file of files) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("="))
        continue;
      const separator = trimmed.indexOf("=");
      const key = trimmed.slice(0, separator).trim();
      let value = trimmed.slice(separator + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}
