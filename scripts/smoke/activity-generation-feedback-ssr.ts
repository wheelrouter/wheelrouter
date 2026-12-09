import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { createHash, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

import { count, eq, inArray } from "drizzle-orm";

loadLocalEnvDefaults([".env.local", ".env"]);
process.env.SMOKE_BASE_URL =
  process.env.ACTIVITY_GENERATION_FEEDBACK_SSR_BASE_URL?.trim() ||
  "http://localhost:3000";
process.env.BETTER_AUTH_URL = process.env.SMOKE_BASE_URL;

const { getAuthCookie } = await import("./auth.ts");
const { baseUrl, configureFetchProxy } = await import("./http.ts");
configureFetchProxy();

if (process.env.NODE_ENV === "production") {
  throw new Error(
    "Activity generation feedback SSR smoke refuses to run with NODE_ENV=production.",
  );
}

const smokeUrl = new URL(baseUrl);
if (!["localhost", "127.0.0.1", "::1"].includes(smokeUrl.hostname)) {
  throw new Error(
    `Activity generation feedback SSR smoke only runs against localhost, received ${baseUrl}.`,
  );
}

const { db } = await import("#/db");
const {
  account,
  apiKey,
  generationFeedback,
  session,
  usageEvent,
  user,
  workspace,
} = await import("#/db/schema");

const suffix = randomUUID();
const providerRetryDiagnostics = {
  errorType: "rate_limit_exceeded",
  providerAttempts: 3,
  providerCode: "rate_limited",
  retryAfterSeconds: 17,
};
const fixture = {
  apiKeyId: `key_activity_ssr_${suffix}`,
  email: `activity-generation-ssr-${suffix}@example.com`,
  feedbackComment: `feedback_activity_ssr_${suffix}`,
  feedbackId: `feedback_activity_ssr_${suffix}`,
  generationId: `gen_activity_ssr_${suffix}`,
  model: "fixture/runtime-model-0305",
  otherEmail: `activity-generation-ssr-other-${suffix}@example.com`,
  otherPassword: "!QAZ2wsx-Activity-SSR-Other",
  password: "!QAZ2wsx-Activity-SSR",
  routeAttempts: [
    {
      ...providerRetryDiagnostics,
      isByok: true,
      latencyMs: 120,
      model: "fixture/runtime-model-0305",
      provider: `openai-primary-${suffix}`,
      reason: "rate_limited",
      status: 429,
      upstreamId: `req-primary-${suffix}`,
    },
    {
      isByok: false,
      latencyMs: 42,
      model: "fixture/runtime-model-0305",
      provider: `openai-fallback-${suffix}`,
      reason: "selected",
      routedServiceTier: "priority",
      status: 200,
      upstreamId: `req-fallback-${suffix}`,
    },
  ],
  workspaceId: `ws_activity_ssr_${suffix}`,
  workspaceSlug: `activity-generation-ssr-${suffix}`,
  submittedFeedbackComment: `submitted_feedback_activity_ssr_${suffix}`,
  unknownGenerationId: `gen_activity_ssr_unknown_${suffix}`,
};
const assertions: Array<{
  name: string;
  passed: boolean;
  value?: unknown;
}> = [];
let fixtureUserIds: Array<string> = [];
let managedViteServer: ChildProcess | null = null;
let runError: unknown = null;
let cleanupError: unknown = null;

try {
  managedViteServer = await ensureLocalViteDevServer();
  const ownerCookie = await getAuthCookie({
    authEmail: fixture.email,
    authPassword: fixture.password,
  });
  const otherCookie = await getAuthCookie({
    authEmail: fixture.otherEmail,
    authPassword: fixture.otherPassword,
  });
  const [owner, other] = await Promise.all([
    db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, fixture.email))
      .limit(1)
      .then((rows) => rows[0]),
    db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, fixture.otherEmail))
      .limit(1)
      .then((rows) => rows[0]),
  ]);

  if (!owner || !other) {
    throw new Error(
      "Better Auth did not persist both activity SSR fixture users.",
    );
  }

  fixtureUserIds = [owner.id, other.id];
  await seed(owner.id);

  const [authFacts, [workspaceRow], [keyRow], [usageRow], [feedbackRow]] =
    await Promise.all([
      countAuthFacts(owner.id),
      db
        .select({ value: count() })
        .from(workspace)
        .where(eq(workspace.userId, owner.id)),
      db
        .select({ value: count() })
        .from(apiKey)
        .where(eq(apiKey.userId, owner.id)),
      db
        .select({ value: count() })
        .from(usageEvent)
        .where(eq(usageEvent.userId, owner.id)),
      db
        .select({ value: count() })
        .from(generationFeedback)
        .where(eq(generationFeedback.userId, owner.id)),
    ]);
  const workspaceFacts = workspaceRow?.value ?? 0;
  const keyFacts = keyRow?.value ?? 0;
  const usageFacts = usageRow?.value ?? 0;
  const feedbackFacts = feedbackRow?.value ?? 0;
  record(
    "better_auth_persisted_user_account_and_session",
    authFacts.users === 1 && authFacts.accounts >= 1 && authFacts.sessions >= 1,
    authFacts,
  );
  record(
    "workspace_key_usage_and_feedback_facts_are_persisted",
    workspaceFacts === 1 &&
      keyFacts === 1 &&
      usageFacts === 1 &&
      feedbackFacts === 1,
    { feedbackFacts, keyFacts, usageFacts, workspaceFacts },
  );

  const unauthenticated = await fetch(activityUrl(), {
    headers: { accept: "text/html" },
    redirect: "manual",
  });
  record(
    "activity_generation_requires_session",
    [302, 303, 307, 308].includes(unauthenticated.status) &&
      unauthenticated.headers.get("location")?.includes("/login") === true,
    {
      location: unauthenticated.headers.get("location"),
      status: unauthenticated.status,
    },
  );

  const ownerResponse = await fetch(activityUrl(), {
    headers: { accept: "text/html", cookie: ownerCookie },
  });
  const ownerHtml = await ownerResponse.text();
  const attemptMarkup = readAttemptMarkup(ownerHtml);
  const primaryIndex = attemptMarkup.indexOf(fixture.routeAttempts[0].provider);
  const fallbackIndex = attemptMarkup.indexOf(
    fixture.routeAttempts[1].provider,
  );
  const primaryAttemptMarkup = attemptMarkup.slice(primaryIndex, fallbackIndex);
  const fallbackAttemptMarkup = attemptMarkup.slice(fallbackIndex);

  record("owner_activity_ssr_returns_html", ownerResponse.status === 200, {
    content_type: ownerResponse.headers.get("content-type"),
    status: ownerResponse.status,
  });
  record(
    "activity_ssr_contains_generation_focus_and_detail",
    ownerHtml.includes("activity-generation-focus") &&
      ownerHtml.includes("activity-generation-detail") &&
      ownerHtml.includes(fixture.generationId) &&
      ownerHtml.includes("$0.0123") &&
      ownerHtml.includes(">12<"),
    {
      detail_marker: ownerHtml.includes("activity-generation-detail"),
      generation_marker: ownerHtml.includes(fixture.generationId),
    },
  );
  const recoveryHref = `/playground?generation=${encodeURIComponent(
    fixture.generationId,
  )}&amp;model=${encodeURIComponent(fixture.model)}&amp;source=activity`;
  record(
    "activity_generation_detail_exposes_redacted_runtime_model_recovery",
    ownerHtml.includes(
      'data-activity-generation-playground-recovery="server-fact"',
    ) &&
      ownerHtml.includes(recoveryHref) &&
      !recoveryHref.includes(plaintextFixtureKey()) &&
      !recoveryHref.includes("prompt="),
    { recovery_href: recoveryHref },
  );

  const playgroundResponse = await fetch(
    `${baseUrl}${recoveryHref.replaceAll("&amp;", "&")}`,
    { headers: { accept: "text/html", cookie: ownerCookie } },
  );
  const [anonymousPlayground, foreignPlayground, mismatchedPlayground] =
    await Promise.all([
      fetch(`${baseUrl}${recoveryHref.replaceAll("&amp;", "&")}`, {
        headers: { accept: "text/html" },
      }),
      fetch(`${baseUrl}${recoveryHref.replaceAll("&amp;", "&")}`, {
        headers: { accept: "text/html", cookie: otherCookie },
      }),
      fetch(
        `${baseUrl}${recoveryHref
          .replaceAll("&amp;", "&")
          .replace(encodeURIComponent(fixture.model), "openai%2Fgpt-4.1-mini")}`,
        { headers: { accept: "text/html", cookie: ownerCookie } },
      ),
    ]);
  const [anonymousHtml, foreignHtml, mismatchedHtml] = await Promise.all([
    anonymousPlayground.text(),
    foreignPlayground.text(),
    mismatchedPlayground.text(),
  ]);
  record(
    "playground_recovery_rejects_unverified_or_cross_tenant_claims",
    !anonymousHtml.includes("data-playground-activity-generation-recovery") &&
      !foreignHtml.includes("data-playground-activity-generation-recovery") &&
      !mismatchedHtml.includes("data-playground-activity-generation-recovery"),
    {
      anonymous_status: anonymousPlayground.status,
      foreign_status: foreignPlayground.status,
      mismatched_status: mismatchedPlayground.status,
    },
  );
  const playgroundHtml = await playgroundResponse.text();
  record(
    "playground_ssr_preserves_runtime_model_and_source_generation",
    playgroundResponse.status === 200 &&
      playgroundHtml.includes(
        'data-playground-activity-generation-recovery="server-fact"',
      ) &&
      playgroundHtml.includes(fixture.generationId) &&
      playgroundHtml.includes(`value="${fixture.model}"`) &&
      playgroundHtml.includes("original prompt and API key were not placed"),
    { status: playgroundResponse.status },
  );
  record(
    "activity_ssr_preserves_provider_attempt_order_and_reasons",
    attemptMarkup.includes("activity-route-attempts") &&
      primaryIndex >= 0 &&
      fallbackIndex > primaryIndex &&
      primaryAttemptMarkup.includes("429") &&
      primaryAttemptMarkup.includes("rate_limited") &&
      fallbackAttemptMarkup.includes("200") &&
      fallbackAttemptMarkup.includes("selected") &&
      primaryAttemptMarkup.includes(fixture.routeAttempts[0].upstreamId) &&
      fallbackAttemptMarkup.includes(fixture.routeAttempts[1].upstreamId) &&
      fallbackAttemptMarkup.includes("priority"),
    {
      fallback_index: fallbackIndex,
      fallback_reason: fallbackAttemptMarkup.includes("selected"),
      fallback_status: fallbackAttemptMarkup.includes("200"),
      markup_present: attemptMarkup.length > 0,
      primary_index: primaryIndex,
      primary_reason: primaryAttemptMarkup.includes("rate_limited"),
      primary_status: primaryAttemptMarkup.includes("429"),
    },
  );
  record(
    "activity_ssr_renders_persisted_provider_retry_diagnostics",
    primaryAttemptMarkup.includes("Provider request attempts") &&
      primaryAttemptMarkup.includes(
        String(providerRetryDiagnostics.providerAttempts),
      ) &&
      primaryAttemptMarkup.includes("Error type") &&
      primaryAttemptMarkup.includes(providerRetryDiagnostics.errorType) &&
      primaryAttemptMarkup.includes("Provider code") &&
      primaryAttemptMarkup.includes(providerRetryDiagnostics.providerCode) &&
      primaryAttemptMarkup.includes("Retry after") &&
      primaryAttemptMarkup.includes(
        String(providerRetryDiagnostics.retryAfterSeconds),
      ),
    {
      error_type: primaryAttemptMarkup.includes(
        providerRetryDiagnostics.errorType,
      ),
      provider_attempts: primaryAttemptMarkup.includes(
        String(providerRetryDiagnostics.providerAttempts),
      ),
      provider_code: primaryAttemptMarkup.includes(
        providerRetryDiagnostics.providerCode,
      ),
      retry_after_seconds: primaryAttemptMarkup.includes(
        String(providerRetryDiagnostics.retryAfterSeconds),
      ),
    },
  );
  record(
    "activity_ssr_omits_unpublished_provider_retry_diagnostics",
    !fallbackAttemptMarkup.includes("Provider request attempts") &&
      !fallbackAttemptMarkup.includes("Error type") &&
      !fallbackAttemptMarkup.includes("Provider code") &&
      !fallbackAttemptMarkup.includes("Retry after"),
    {
      error_type_label: fallbackAttemptMarkup.includes("Error type"),
      provider_attempts_label: fallbackAttemptMarkup.includes(
        "Provider request attempts",
      ),
      provider_code_label: fallbackAttemptMarkup.includes("Provider code"),
      retry_after_label: fallbackAttemptMarkup.includes("Retry after"),
    },
  );
  record(
    "activity_ssr_exposes_safe_raw_generation_metadata",
    ownerHtml.includes("activity-generation-raw-metadata") &&
      ownerHtml.includes(fixture.routeAttempts[0].upstreamId) &&
      ownerHtml.includes(fixture.routeAttempts[1].upstreamId) &&
      ownerHtml.includes("provider_responses"),
  );
  record(
    "activity_ssr_contains_persisted_feedback_and_submit_ui",
    ownerHtml.includes("activity-generation-feedback") &&
      ownerHtml.includes(fixture.feedbackComment) &&
      (ownerHtml.includes('maxlength="1000"') ||
        ownerHtml.includes('maxLength="1000"')) &&
      ownerHtml.includes('value="incorrect_response"'),
    {
      feedback_form: ownerHtml.includes("activity-generation-feedback"),
      feedback_marker: ownerHtml.includes(fixture.feedbackComment),
    },
  );
  record(
    "activity_ssr_exposes_feedback_lookup_by_generation_id",
    ownerHtml.includes("activity-generation-feedback-lookup") &&
      ownerHtml.includes('name="generation"') &&
      ownerHtml.includes('method="get"') &&
      ownerHtml.includes("Feedback by generation ID"),
  );
  const feedbackHref = `/activity?generation=${encodeURIComponent(
    fixture.generationId,
  )}&amp;q=${encodeURIComponent(fixture.generationId)}#generation-feedback`;
  record(
    "activity_ssr_row_links_generation_to_feedback_form",
    ownerHtml.includes(feedbackHref),
    { feedback_href: feedbackHref },
  );

  const unauthenticatedMutation = await feedbackRequest(null, {
    category: "latency",
    generationId: fixture.generationId,
  });
  record(
    "session_feedback_requires_authentication",
    unauthenticatedMutation.status === 401,
    { status: unauthenticatedMutation.status },
  );

  const crossOriginMutation = await feedbackRequest(
    ownerCookie,
    {
      category: "latency",
      generationId: fixture.generationId,
    },
    "https://attacker.example",
  );
  record(
    "session_feedback_rejects_cross_origin_mutation",
    crossOriginMutation.status === 403,
    { status: crossOriginMutation.status },
  );

  const invalidMutation = await feedbackRequest(ownerCookie, {
    category: "latency",
    generationId: 42,
  });
  const invalidMutationBody = (await invalidMutation.json()) as {
    code?: string;
  };
  record(
    "session_feedback_rejects_malformed_input_without_500",
    invalidMutation.status === 400 &&
      invalidMutationBody.code === "invalid_request",
    { code: invalidMutationBody.code, status: invalidMutation.status },
  );

  const foreignMutation = await feedbackRequest(otherCookie, {
    category: "billing",
    generationId: fixture.generationId,
  });
  record(
    "foreign_session_cannot_submit_generation_feedback",
    foreignMutation.status === 404,
    { status: foreignMutation.status },
  );

  const ownerMutation = await feedbackRequest(ownerCookie, {
    category: "latency",
    comment: `  ${fixture.submittedFeedbackComment}  `,
    generationId: fixture.generationId,
  });
  const ownerMutationBody = (await ownerMutation.json()) as {
    data?: { category?: string; comment?: string; generationId?: string };
  };
  const persistedFeedback = await db
    .select({
      category: generationFeedback.category,
      comment: generationFeedback.comment,
      generationId: generationFeedback.generationId,
      userId: generationFeedback.userId,
    })
    .from(generationFeedback)
    .where(eq(generationFeedback.generationId, fixture.generationId));
  record(
    "owner_session_feedback_post_persists_and_trims_input",
    ownerMutation.status === 200 &&
      ownerMutationBody.data?.category === "latency" &&
      ownerMutationBody.data.comment === fixture.submittedFeedbackComment &&
      ownerMutationBody.data.generationId === fixture.generationId &&
      persistedFeedback.length === 2 &&
      persistedFeedback.some(
        (row) =>
          row.category === "latency" &&
          row.comment === fixture.submittedFeedbackComment &&
          row.userId === owner.id,
      ),
    {
      feedback_count: persistedFeedback.length,
      status: ownerMutation.status,
    },
  );

  const refreshedOwnerResponse = await fetch(activityUrl(), {
    headers: { accept: "text/html", cookie: ownerCookie },
  });
  const refreshedOwnerHtml = await refreshedOwnerResponse.text();
  record(
    "activity_ssr_renders_feedback_created_by_session_post",
    refreshedOwnerResponse.status === 200 &&
      refreshedOwnerHtml.includes(fixture.submittedFeedbackComment),
  );

  const unknownResponse = await fetch(
    `${baseUrl}/activity?generation=${encodeURIComponent(
      fixture.unknownGenerationId,
    )}`,
    { headers: { accept: "text/html", cookie: ownerCookie } },
  );
  const unknownHtml = await unknownResponse.text();
  record(
    "feedback_lookup_preserves_unknown_id_and_shows_not_found",
    unknownResponse.status === 200 &&
      unknownHtml.includes(fixture.unknownGenerationId) &&
      unknownHtml.includes("activity-generation-feedback-lookup") &&
      unknownHtml.includes("This generation was not found for your account."),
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
  "fixture_auth_and_generation_facts_are_removed",
  cleanupError === null && remainingFixtureRows === 0,
  cleanupError ? errorDiagnostic(cleanupError) : remainingFixtureRows,
);

const failures = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(
  `${JSON.stringify({
    assertions,
    object: "activity_generation_feedback_ssr_smoke",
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

async function seed(userId: string) {
  const now = new Date();
  const plaintextKey = plaintextFixtureKey();

  await db.insert(workspace).values({
    createdAt: now,
    createdBy: userId,
    id: fixture.workspaceId,
    name: "Activity SSR Workspace",
    slug: fixture.workspaceSlug,
    userId,
  });
  await db.insert(apiKey).values({
    canManageKeys: true,
    creatorUserId: userId,
    id: fixture.apiKeyId,
    keyHash: createHash("sha256").update(plaintextKey).digest("hex"),
    keyLast4: plaintextKey.slice(-4),
    keyPrefix: plaintextKey.slice(0, 12),
    name: "Activity SSR key",
    userId,
    workspaceId: fixture.workspaceId,
  });
  await db.insert(usageEvent).values({
    apiKeyId: fixture.apiKeyId,
    apiKeyName: "Activity SSR key",
    completionTokens: 8,
    costMicroUsd: 12_300,
    createdAt: now,
    finishReason: "stop",
    id: fixture.generationId,
    latencyMs: 42,
    model: fixture.model,
    promptTokens: 4,
    provider: fixture.routeAttempts[1].provider,
    providerRequestId: `provider_request_activity_ssr_${suffix}`,
    routeAttempts: JSON.stringify(fixture.routeAttempts),
    statusCode: "200",
    totalTokens: 12,
    userId,
    workspaceId: fixture.workspaceId,
  });
  await db.insert(generationFeedback).values({
    apiKeyId: fixture.apiKeyId,
    category: "incorrect_response",
    comment: fixture.feedbackComment,
    createdAt: now,
    generationId: fixture.generationId,
    id: fixture.feedbackId,
    userId,
  });
}

function plaintextFixtureKey() {
  return `sk-agw_activity_ssr_${suffix}`;
}

function activityUrl() {
  return `${baseUrl}/activity?generation=${encodeURIComponent(fixture.generationId)}`;
}

function feedbackRequest(
  cookie: string | null,
  body: Record<string, unknown>,
  origin = smokeUrl.origin,
) {
  return fetch(`${baseUrl}/api/generation/feedback`, {
    body: JSON.stringify(body),
    headers: {
      ...(cookie ? { cookie } : {}),
      "content-type": "application/json",
      origin,
    },
    method: "POST",
  });
}

function readAttemptMarkup(html: string) {
  const start = html.indexOf("activity-route-attempts");
  const end = html.indexOf("activity-generation-feedback", start);

  if (start < 0) return "";
  return html.slice(start, end > start ? end : start + 8_000);
}

async function countAuthFacts(userId: string) {
  const [[users], [accounts], [sessions]] = await Promise.all([
    db.select({ value: count() }).from(user).where(eq(user.id, userId)),
    db
      .select({ value: count() })
      .from(account)
      .where(eq(account.userId, userId)),
    db
      .select({ value: count() })
      .from(session)
      .where(eq(session.userId, userId)),
  ]);

  return {
    accounts: accounts?.value ?? 0,
    sessions: sessions?.value ?? 0,
    users: users?.value ?? 0,
  };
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
  return (
    await db
      .select({ id: user.id })
      .from(user)
      .where(inArray(user.email, [fixture.email, fixture.otherEmail]))
  ).map((entry) => entry.id);
}

async function fixtureRowCount() {
  const discoveredUserIds = await discoverFixtureUserIds();
  const userIds = Array.from(
    new Set([...fixtureUserIds, ...discoveredUserIds]),
  );
  const [
    [users],
    [accounts],
    [sessions],
    [workspaces],
    [keys],
    [events],
    [feedbackRows],
  ] = await Promise.all([
    db.select({ value: count() }).from(user).where(inArray(user.id, userIds)),
    db
      .select({ value: count() })
      .from(account)
      .where(inArray(account.userId, userIds)),
    db
      .select({ value: count() })
      .from(session)
      .where(inArray(session.userId, userIds)),
    db
      .select({ value: count() })
      .from(workspace)
      .where(eq(workspace.id, fixture.workspaceId)),
    db
      .select({ value: count() })
      .from(apiKey)
      .where(eq(apiKey.id, fixture.apiKeyId)),
    db
      .select({ value: count() })
      .from(usageEvent)
      .where(eq(usageEvent.id, fixture.generationId)),
    db
      .select({ value: count() })
      .from(generationFeedback)
      .where(inArray(generationFeedback.userId, userIds)),
  ]);

  return [
    users,
    accounts,
    sessions,
    workspaces,
    keys,
    events,
    feedbackRows,
  ].reduce((total, row) => total + (row?.value ?? 0), 0);
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

async function ensureLocalViteDevServer() {
  if (await appIsReachable()) return null;

  const child = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "dev",
      "--port",
      smokeUrl.port || "3000",
      "--host",
      smokeUrl.hostname === "localhost" ? "127.0.0.1" : smokeUrl.hostname,
    ],
    { env: process.env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  const appendOutput = (chunk: Buffer | string) => {
    output = `${output}${String(chunk)}`.slice(-4_000);
  };
  child.stdout.on("data", appendOutput);
  child.stderr.on("data", appendOutput);

  const deadline = Date.now() + 25_000;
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
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(1_500),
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

function errorDiagnostic(error: unknown) {
  if (error instanceof Error) {
    const diagnostics =
      "diagnostics" in error &&
      typeof error.diagnostics === "object" &&
      error.diagnostics !== null
        ? error.diagnostics
        : undefined;
    return {
      message: error.message,
      name: error.name,
      ...(diagnostics ? { diagnostics } : {}),
    };
  }
  return { message: String(error), name: "UnknownError" };
}

function loadLocalEnvDefaults(files: Array<string>) {
  for (const file of files) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        continue;
      }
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
