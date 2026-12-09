import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import { count, eq, inArray } from "drizzle-orm";

for (const path of [".env.local", ".env"]) {
  if (existsSync(path)) loadEnvFile(path);
}

const action = readAction(process.argv[2]);
const fixtureId = readFixtureId(process.env.ACTIVITY_BROWSER_FIXTURE_ID);
const baseUrl = readBaseUrl(
  process.env.ACTIVITY_BROWSER_FIXTURE_BASE_URL ?? "http://localhost:3000",
);
assertLocalDatabase(process.env.DATABASE_URL);
assertBetterAuthOrigin(baseUrl, process.env.BETTER_AUTH_URL);

process.env.SMOKE_BASE_URL = baseUrl;
process.env.BETTER_AUTH_URL = baseUrl;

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

const fixture = {
  apiKeyId: `key_activity_browser_${fixtureId}`,
  email: `activity-browser-${fixtureId}@example.com`,
  feedbackComment: `initial_browser_feedback_${fixtureId}`,
  feedbackId: `feedback_activity_browser_${fixtureId}`,
  generationId: `gen_activity_browser_${fixtureId}`,
  workspaceId: `ws_activity_browser_${fixtureId}`,
  workspaceSlug: `activity-browser-${fixtureId}`,
};

try {
  if (action === "setup") {
    await setupFixture();
  } else if (action === "status") {
    await reportFixtureStatus();
  } else {
    await cleanupFixture();
  }
} catch (error) {
  if (action === "setup") {
    try {
      await deleteFixtureUser();
    } catch {
      // The failure response below remains secret-free. A subsequent exact
      // cleanup command is safe even when partial setup cleanup also failed.
    }
  }

  writeSafeResult(
    {
      action,
      cleanup_hint: cleanupHint(),
      error: error instanceof Error ? error.message : String(error),
      fixture_id: fixtureId,
      object: "activity_generation_feedback_browser_fixture",
      status: "failed",
    },
    process.env.ACTIVITY_BROWSER_FIXTURE_PASSWORD,
  );
  process.exitCode = 1;
}

async function setupFixture() {
  const password = readFixturePassword(
    process.env.ACTIVITY_BROWSER_FIXTURE_PASSWORD,
  );
  const existingCounts = await readFixtureCounts();
  if (totalFixtureRows(existingCounts) > 0) {
    throw new Error(
      "Fixture already exists. Run the exact cleanup command before setup.",
    );
  }

  const sessionResponse = await fetch(`${baseUrl}/api/auth/get-session`, {
    // A cold TanStack/Vite SSR compile can legitimately exceed five seconds.
    // Keep this bounded, but do not confuse development compilation with an
    // unavailable auth runtime before the fixture has written any DB facts.
    signal: AbortSignal.timeout(20_000),
  });
  if (sessionResponse.status >= 500) {
    throw new Error(
      `Local app is not ready: session status ${sessionResponse.status}.`,
    );
  }

  const { getAuthCookie } = await import("./auth.ts");
  await getAuthCookie({
    authEmail: fixture.email,
    authPassword: password,
  });
  const owner = await findFixtureUser();
  if (!owner) {
    throw new Error("Better Auth did not persist the fixture user.");
  }

  const now = new Date();
  const plaintextKey = `sk-agw_activity_browser_${fixtureId}`;
  await db.insert(workspace).values({
    createdAt: now,
    createdBy: owner.id,
    id: fixture.workspaceId,
    name: "Activity Browser Workspace",
    slug: fixture.workspaceSlug,
    userId: owner.id,
  });
  await db.insert(apiKey).values({
    canManageKeys: true,
    creatorUserId: owner.id,
    id: fixture.apiKeyId,
    keyHash: createHash("sha256").update(plaintextKey).digest("hex"),
    keyLast4: plaintextKey.slice(-4),
    keyPrefix: plaintextKey.slice(0, 12),
    name: "Activity browser key",
    userId: owner.id,
    workspaceId: fixture.workspaceId,
  });
  await db.insert(usageEvent).values({
    apiKeyId: fixture.apiKeyId,
    apiKeyName: "Activity browser key",
    completionTokens: 8,
    costMicroUsd: 12_300,
    createdAt: now,
    finishReason: "stop",
    id: fixture.generationId,
    latencyMs: 42,
    model: "openai/gpt-4.1-mini",
    promptTokens: 4,
    provider: `openai-fallback-${fixtureId}`,
    providerRequestId: `provider_request_activity_browser_${fixtureId}`,
    routeAttempts: JSON.stringify([
      {
        isByok: true,
        latencyMs: 120,
        model: "gpt-4.1-mini",
        provider: `openai-primary-${fixtureId}`,
        reason: "rate_limited",
        status: 429,
        upstreamId: `req-primary-${fixtureId}`,
      },
      {
        isByok: false,
        latencyMs: 42,
        model: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
        provider: `together-fallback-${fixtureId}`,
        reason: "selected",
        routedServiceTier: "priority",
        status: 200,
        upstreamId: `req-fallback-${fixtureId}`,
      },
    ]),
    statusCode: "200",
    totalTokens: 12,
    userId: owner.id,
    workspaceId: fixture.workspaceId,
  });
  await db.insert(generationFeedback).values({
    apiKeyId: fixture.apiKeyId,
    category: "incorrect_response",
    comment: fixture.feedbackComment,
    createdAt: now,
    generationId: fixture.generationId,
    id: fixture.feedbackId,
    userId: owner.id,
  });

  const counts = await readFixtureCounts();
  assertReadyCounts(counts);
  writeSafeResult(
    {
      action: "setup",
      activity_url: activityUrl(),
      cleanup_hint: cleanupHint(),
      counts,
      email: fixture.email,
      fixture_id: fixtureId,
      generation_id: fixture.generationId,
      login_url: `${baseUrl}/login`,
      object: "activity_generation_feedback_browser_fixture",
      status: "ready",
    },
    password,
  );
}

async function reportFixtureStatus() {
  const counts = await readFixtureCounts();
  const owner = await findFixtureUser();
  const [generation] = await db
    .select({ userId: usageEvent.userId })
    .from(usageEvent)
    .where(eq(usageEvent.id, fixture.generationId))
    .limit(1);
  const expectedCategory = readOptionalBoundedString(
    readOption("--expect-category"),
    50,
  );
  const expectedComment = readOptionalBoundedString(
    readOption("--expect-comment"),
    1_000,
  );
  const feedbackRows = await db
    .select({
      category: generationFeedback.category,
      comment: generationFeedback.comment,
    })
    .from(generationFeedback)
    .where(eq(generationFeedback.generationId, fixture.generationId));
  const browserFeedbackPresent =
    !expectedCategory && !expectedComment
      ? null
      : feedbackRows.some(
          (row) =>
            (!expectedCategory || row.category === expectedCategory) &&
            (!expectedComment || row.comment === expectedComment),
        );
  const ownerMatches = Boolean(
    owner && generation && generation.userId === owner.id,
  );
  const ready = ownerMatches && isReadyCounts(counts);
  const passed = ready && browserFeedbackPresent !== false;

  writeSafeResult({
    action: "status",
    activity_url: activityUrl(),
    browser_feedback_present: browserFeedbackPresent,
    cleanup_hint: cleanupHint(),
    counts,
    fixture_id: fixtureId,
    generation_id: fixture.generationId,
    object: "activity_generation_feedback_browser_fixture",
    owner_matches_generation: ownerMatches,
    status: passed ? "ready" : "failed",
  });
  if (!passed) process.exitCode = 1;
}

async function cleanupFixture() {
  const countsBefore = await readFixtureCounts();
  await deleteFixtureUser();
  const countsAfter = await readFixtureCounts();
  const cleaned = totalFixtureRows(countsAfter) === 0;

  writeSafeResult({
    action: "cleanup",
    counts_after: countsAfter,
    counts_before: countsBefore,
    fixture_id: fixtureId,
    object: "activity_generation_feedback_browser_fixture",
    status: cleaned ? "cleaned" : "failed",
  });
  if (!cleaned) process.exitCode = 1;
}

async function deleteFixtureUser() {
  const owner = await findFixtureUser();
  if (owner) {
    await deleteFixtureUsers([owner.id]);
  }
}

async function findFixtureUser() {
  return db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, fixture.email))
    .limit(1)
    .then((rows) => rows[0]);
}

async function readFixtureCounts() {
  const owner = await findFixtureUser();
  const userIds = owner ? [owner.id] : [];
  const [
    [users],
    [accounts],
    [sessions],
    [workspaces],
    [keys],
    [events],
    [feedback],
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(user)
      .where(eq(user.email, fixture.email)),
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
      .where(eq(generationFeedback.generationId, fixture.generationId)),
  ]);

  return {
    accounts: accounts?.value ?? 0,
    api_keys: keys?.value ?? 0,
    feedback: feedback?.value ?? 0,
    sessions: sessions?.value ?? 0,
    usage_events: events?.value ?? 0,
    users: users?.value ?? 0,
    workspaces: workspaces?.value ?? 0,
  };
}

type FixtureCounts = Awaited<ReturnType<typeof readFixtureCounts>>;

function assertReadyCounts(counts: FixtureCounts) {
  if (!isReadyCounts(counts)) {
    throw new Error(`Fixture facts are incomplete: ${JSON.stringify(counts)}.`);
  }
}

function isReadyCounts(counts: FixtureCounts) {
  return (
    counts.users === 1 &&
    counts.accounts >= 1 &&
    counts.sessions >= 1 &&
    counts.workspaces === 1 &&
    counts.api_keys === 1 &&
    counts.usage_events === 1 &&
    counts.feedback >= 1
  );
}

function totalFixtureRows(counts: FixtureCounts) {
  return Object.values(counts).reduce((total, value) => total + value, 0);
}

function activityUrl() {
  return `${baseUrl}/activity?generation=${encodeURIComponent(
    fixture.generationId,
  )}&q=${encodeURIComponent(fixture.generationId)}#generation-feedback`;
}

function cleanupHint() {
  return "Run the browser fixture cleanup package command with the same ACTIVITY_BROWSER_FIXTURE_ID.";
}

function writeSafeResult(
  result: Record<string, unknown>,
  fixturePassword?: string,
) {
  const output = JSON.stringify(result);
  const forbidden = [
    fixturePassword,
    "better-auth.session_token",
    "set-cookie",
    "authorization",
    "sk-agw_",
    process.env.DATABASE_URL,
  ].filter((value): value is string => Boolean(value));
  if (forbidden.some((value) => output.includes(value))) {
    throw new Error(
      "Browser fixture output contained forbidden secret material.",
    );
  }
  process.stdout.write(`${output}\n`);
}

function readAction(value: string | undefined) {
  if (value === "setup" || value === "status" || value === "cleanup") {
    return value;
  }
  throw new Error("Expected action: setup, status, or cleanup.");
}

function readFixtureId(value: string | undefined) {
  const fixtureId = value?.trim() ?? "";
  if (!/^[a-z0-9][a-z0-9-]{7,63}$/.test(fixtureId)) {
    throw new Error(
      "ACTIVITY_BROWSER_FIXTURE_ID must match [a-z0-9-] and be 8-64 characters.",
    );
  }
  return fixtureId;
}

function readFixturePassword(value: string | undefined) {
  if (!value || value.length < 12 || value.length > 128) {
    throw new Error(
      "ACTIVITY_BROWSER_FIXTURE_PASSWORD must be 12-128 characters.",
    );
  }
  return value;
}

function readBaseUrl(value: string) {
  const url = new URL(value);
  if (url.origin !== "http://localhost:3000" || url.pathname !== "/") {
    throw new Error(
      "ACTIVITY_BROWSER_FIXTURE_BASE_URL must be exactly http://localhost:3000.",
    );
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Browser fixtures refuse to run with NODE_ENV=production.");
  }
  return url.origin;
}

function assertBetterAuthOrigin(base: string, configured: string | undefined) {
  if (configured && new URL(configured).origin !== base) {
    throw new Error("BETTER_AUTH_URL must match the browser fixture origin.");
  }
}

function assertLocalDatabase(value: string | undefined) {
  if (!value) throw new Error("DATABASE_URL is required.");
  const hostname = new URL(value).hostname;
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname)) {
    throw new Error("Browser fixtures only run against a local database.");
  }
}

function readOption(name: string) {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${name} requires a value.`);
  }
  return value;
}

function readOptionalBoundedString(
  value: string | undefined,
  maxLength: number,
) {
  if (value === undefined) return null;
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new Error(`Expected a non-empty value no longer than ${maxLength}.`);
  }
  return normalized;
}
