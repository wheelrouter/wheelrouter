import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import "./load-env.ts";

import { randomUUID } from "node:crypto";

import { count, inArray } from "drizzle-orm";

assertLocalDatabase(process.env.DATABASE_URL);

const { db } = await import("#/db");
const { developerApp, usageEvent, user } = await import("#/db/schema");
const { getPublicModelInsights } =
  await import("#/lib/public-model-insights.server");

const runId = randomUUID();
const userId = `smoke_public_insights_user_${runId}`;
const otherUserId = `smoke_public_insights_other_user_${runId}`;
const modelId = `smoke/public-insights-${runId}`;
const otherModelId = `smoke/public-insights-other-${runId}`;
const verifiedAppId = `smoke_public_insights_verified_${runId}`;
const privateAppId = `smoke_public_insights_private_${runId}`;
const pendingAppId = `smoke_public_insights_pending_${runId}`;
const now = new Date();
const currentDay = utcDayStart(now);
const completedDay = addUtcDays(currentDay, -1);
const expiredDay = addUtcDays(currentDay, -31);
const assertions: Array<{ name: string; passed: boolean; value?: unknown }> = [];

try {
  await db.insert(user).values([
    {
      id: userId,
      name: "Public insights DB smoke",
      email: `public-insights-${runId}@example.com`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: otherUserId,
      name: "Public insights cross-owner smoke",
      email: `public-insights-other-${runId}@example.com`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await db.insert(developerApp).values([
    {
      id: verifiedAppId,
      userId,
      name: "Verified public fixture",
      appUrl: `https://verified-${runId}.example.com`,
      categories: '["Productivity"]',
      isPublic: true,
      publicOptInAt: now,
      verificationToken: `verify_${runId}`,
      verificationStatus: "verified",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: privateAppId,
      userId,
      name: "Private fixture",
      appUrl: `https://private-${runId}.example.com`,
      isPublic: false,
      verificationToken: `private_${runId}`,
      verificationStatus: "verified",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: pendingAppId,
      userId,
      name: "Pending fixture",
      appUrl: `https://pending-${runId}.example.com`,
      isPublic: true,
      publicOptInAt: now,
      verificationToken: `pending_${runId}`,
      verificationStatus: "pending",
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await db.insert(usageEvent).values([
    usage({
      appId: verifiedAppId,
      createdAt: completedDay,
      id: `verified_${runId}`,
      model: modelId,
      tokens: 100,
    }),
    usage({
      appId: privateAppId,
      createdAt: completedDay,
      id: `private_${runId}`,
      model: modelId,
      tokens: 200,
    }),
    usage({
      appId: pendingAppId,
      createdAt: completedDay,
      id: `pending_${runId}`,
      model: modelId,
      tokens: 300,
    }),
    usage({
      appId: null,
      appTitle: "Header-only fixture",
      appUrl: `https://header-${runId}.example.com`,
      createdAt: completedDay,
      id: `header_${runId}`,
      model: modelId,
      tokens: 400,
    }),
    usage({
      appId: verifiedAppId,
      createdAt: currentDay,
      id: `current_day_${runId}`,
      model: modelId,
      tokens: 500,
    }),
    usage({
      appId: verifiedAppId,
      createdAt: completedDay,
      id: `other_model_${runId}`,
      model: otherModelId,
      tokens: 600,
    }),
    usage({
      appId: verifiedAppId,
      createdAt: expiredDay,
      id: `expired_${runId}`,
      model: modelId,
      tokens: 700,
    }),
    usage({
      appId: verifiedAppId,
      createdAt: completedDay,
      id: `cross_owner_${runId}`,
      model: modelId,
      tokens: 800,
      userId: otherUserId,
    }),
  ]);

  const insights = await getPublicModelInsights(modelId, now);
  check("reader_available", insights.status === "available", insights.status);
  check(
    "completed_window_only",
    insights.window.completed &&
      insights.window.endDate === toUtcDate(addUtcDays(currentDay, -1)),
    insights.window,
  );
  check(
    "exact_model_completed_activity",
    insights.activity.requests === 5 &&
      insights.activity.totalTokens === 1_800,
    {
      requests: insights.activity.requests,
      totalTokens: insights.activity.totalTokens,
    },
  );
  check(
    "public_activity_omits_aggregate_platform_cost",
    !Object.hasOwn(insights.activity, "totalCostMicroUsd"),
    Object.keys(insights.activity),
  );
  check(
    "verified_public_app_only",
    insights.apps.length === 1 &&
      insights.apps[0]?.id === verifiedAppId &&
      insights.apps[0]?.requests === 1 &&
      insights.apps[0]?.totalTokens === 100,
    insights.apps,
  );
  check(
    "no_private_or_header_attribution",
    !JSON.stringify(insights.apps).includes("Private fixture") &&
      !JSON.stringify(insights.apps).includes("Pending fixture") &&
      !JSON.stringify(insights.apps).includes("Header-only fixture"),
    insights.apps.map((app) => app.name),
  );
  check(
    "cross_owner_app_attribution_excluded",
    insights.apps[0]?.requests === 1 && insights.apps[0]?.totalTokens === 100,
    insights.apps,
  );
} finally {
  const fixtureUserIds = [userId, otherUserId];
  await deleteFixtureUsers(fixtureUserIds);
  const [[remainingUser], [remainingApps], [remainingUsage]] =
    await Promise.all([
      db
        .select({ value: count() })
        .from(user)
        .where(inArray(user.id, fixtureUserIds)),
      db
        .select({ value: count() })
        .from(developerApp)
        .where(inArray(developerApp.userId, fixtureUserIds)),
      db
        .select({ value: count() })
        .from(usageEvent)
        .where(inArray(usageEvent.userId, fixtureUserIds)),
    ]);
  const remaining = {
    apps: remainingApps?.value ?? -1,
    usageEvents: remainingUsage?.value ?? -1,
    users: remainingUser?.value ?? -1,
  };
  check(
    "fixture_cleanup",
    Object.values(remaining).every((value) => value === 0),
    remaining,
  );
}

const failed = assertions.filter((assertion) => !assertion.passed);
console.log(
  JSON.stringify(
    {
      assertions,
      failed: failed.length,
      object: "public_model_insights_db_smoke",
      passed: assertions.length - failed.length,
      status: failed.length === 0 ? "passed" : "failed",
    },
    null,
    2,
  ),
);
process.exit(failed.length === 0 ? 0 : 1);

function usage(input: {
  appId: string | null;
  appTitle?: string;
  appUrl?: string;
  createdAt: Date;
  id: string;
  model: string;
  tokens: number;
  userId?: string;
}) {
  return {
    id: input.id,
    userId: input.userId ?? userId,
    appId: input.appId,
    appTitle: input.appTitle,
    appUrl: input.appUrl,
    model: input.model,
    provider: "controlled-smoke",
    statusCode: "200",
    promptTokens: input.tokens,
    completionTokens: 0,
    totalTokens: input.tokens,
    costMicroUsd: input.tokens,
    latencyMs: 100,
    createdAt: input.createdAt,
  };
}

function check(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function assertLocalDatabase(value: string | undefined) {
  if (!value) {
    throw new Error("DATABASE_URL is required.");
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("DB smoke refuses to run with NODE_ENV=production.");
  }
  const hostname = new URL(value).hostname;
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname)) {
    throw new Error("DB smoke only runs against a local database.");
  }
}

function utcDayStart(value: Date) {
  return new Date(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
  );
}

function addUtcDays(value: Date, days: number) {
  const result = new Date(value);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function toUtcDate(value: Date) {
  return value.toISOString().slice(0, 10);
}
