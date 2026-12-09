import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import {
  apiKey,
  datasetRequestLog,
  developerApp,
  usageEvent,
  user,
} from "../../src/db/schema.ts";
import { getPublicDeveloperAppProfile } from "../../src/lib/apps.server.ts";
import { listPublicAppRankings } from "../../src/lib/usage.server.ts";
import { getAuthCookie } from "./auth.ts";
import { baseUrl } from "./http.ts";

type Assertion = { name: string; passed: boolean; value?: unknown };
type RankingRow = {
  app_name?: string;
  top_model?: string;
  top_model_tokens?: string;
  top_provider?: string;
  top_provider_tokens?: string;
  total_requests?: number;
  total_tokens?: string;
};

const emitJson = process.argv.includes("--json");
const fakeProviderOrigin = process.env.SMOKE_FAKE_PROVIDER_ORIGIN;
const smokeOrigin = new URL(baseUrl).origin;
const assertions: Array<Assertion> = [];
const suffix = randomUUID();
const model = "openai/gpt-4.1-mini";
const routeModelA = "fixture/model-a";
const routeModelB = "fixture/model-b";
const routeProviderX = "fixture-provider-x";
const routeProviderY = "fixture-provider-y";
const routeFixtureAyId = `app_rankings_route_ay_${suffix}`;
const routeFixtureBxId = `app_rankings_route_bx_${suffix}`;
const crossOwnerUsageId = `app_rankings_cross_owner_${suffix}`;
const headerOnlyUsageId = `app_rankings_header_only_${suffix}`;
const otherUserId = `app_rankings_other_user_${suffix}`;
const headerOnlyUrl = `https://header-only-${suffix}.example/app?email=private%40example.com#secret`;
const fixtureUsageIds = [
  routeFixtureAyId,
  routeFixtureBxId,
  crossOwnerUsageId,
  headerOnlyUsageId,
];
const completedDate = latestCompletedUtcDate();
const publicApp = appFixture("public", true);
const privateApp = appFixture("private", false);
const unverifiedApp = appFixture("unverified", true);
let cookie = "";
let userId = "";
let keyLocator = "";
let internalKeyId = "";
let plaintextKey = "";

try {
  assert(Boolean(fakeProviderOrigin), "fake_provider_origin_present");
  if (!fakeProviderOrigin) throw new Error("fake provider origin unavailable");

  cookie = await getAuthCookie({});
  userId = await readSessionUserId(cookie);
  const readiness = await fetchJson("/api/keys", { headers: { cookie } });
  const workspaceId = readString(
    readRecord(readiness.body.default_workspace).id,
  );
  assert(
    readiness.response.ok && Boolean(workspaceId),
    "app_rankings_workspace_ready",
    {
      status: readiness.response.status,
      workspace_id: workspaceId,
    },
  );
  if (!workspaceId) throw new Error("default workspace unavailable");

  const created = await fetchJson("/api/keys", {
    body: JSON.stringify({
      allowedModels: model,
      name: `App rankings runtime ${Date.now()}`,
      requestsPerMinute: 60,
      workspaceId,
    }),
    headers: {
      cookie,
      "content-type": "application/json",
      origin: smokeOrigin,
    },
    method: "POST",
  });
  keyLocator = readString(readRecord(created.body.created_key).id);
  plaintextKey = readString(created.body.plaintextKey);
  assert(
    created.response.ok &&
      Boolean(keyLocator) &&
      plaintextKey.startsWith("sk-agw"),
    "app_rankings_scoped_key_created",
    { status: created.response.status },
  );
  if (!keyLocator || !plaintextKey) throw new Error("API key creation failed");

  const [keyRow] = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(and(eq(apiKey.userId, userId), eq(apiKey.keyHash, keyLocator)))
    .limit(1);
  internalKeyId = keyRow?.id ?? "";
  assert(Boolean(internalKeyId), "app_rankings_key_resolves_db_fact");
  if (!internalKeyId) throw new Error("API key DB fact unavailable");

  await db
    .insert(developerApp)
    .values([
      developerAppRow(publicApp, userId),
      developerAppRow(privateApp, userId),
      developerAppRow(unverifiedApp, userId),
    ]);

  const introspection = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${plaintextKey}` },
  });
  assert(introspection.ok, "app_rankings_credit_wallet_initialized", {
    status: introspection.status,
  });

  await fetch(`${fakeProviderOrigin}/__fixture/reset`, { method: "POST" });
  const dispatchesBefore = await readProviderDispatches();
  const publicGenerationId = await createAttributedGeneration(publicApp);
  const privateGenerationId = await createAttributedGeneration(privateApp);
  const unverifiedGenerationId = await createAttributedGeneration(unverifiedApp);
  const dispatchesAfter = await readProviderDispatches();
  const generationIds = [
    publicGenerationId,
    privateGenerationId,
    unverifiedGenerationId,
  ].filter(Boolean);
  fixtureUsageIds.push(...generationIds);

  assert(
    generationIds.length === 3 && new Set(generationIds).size === 3,
    "app_rankings_requests_expose_distinct_generation_ids",
    { generation_ids: generationIds },
  );
  assert(
    dispatchesAfter - dispatchesBefore === 3,
    "app_rankings_requests_reach_provider",
    { provider_dispatch_delta: dispatchesAfter - dispatchesBefore },
  );

  const usageRows = await db
    .select({
      apiKeyId: usageEvent.apiKeyId,
      appCategories: usageEvent.appCategories,
      appId: usageEvent.appId,
      appTitle: usageEvent.appTitle,
      appUrl: usageEvent.appUrl,
      id: usageEvent.id,
      model: usageEvent.model,
      provider: usageEvent.provider,
      totalTokens: usageEvent.totalTokens,
    })
    .from(usageEvent)
    .where(inArray(usageEvent.id, generationIds));
  const publicUsage = usageRows.find((row) => row.id === publicGenerationId);
  const privateUsage = usageRows.find((row) => row.id === privateGenerationId);
  const unverifiedUsage = usageRows.find(
    (row) => row.id === unverifiedGenerationId,
  );
  assert(
    usageRows.length === 3 &&
      usageRows.every(
        (row) =>
          row.apiKeyId === internalKeyId &&
          row.model === model &&
          row.provider === "openai" &&
          row.totalTokens > 0,
      ) &&
      publicUsage?.appId === publicApp.id &&
      publicUsage.appUrl === publicApp.appUrl &&
      publicUsage.appTitle === publicApp.appTitle &&
      publicUsage.appCategories === JSON.stringify(publicApp.categoryList) &&
      privateUsage?.appId === privateApp.id &&
      unverifiedUsage?.appId === unverifiedApp.id,
    "app_rankings_headers_persist_server_usage_facts",
    { usage_count: usageRows.length },
  );
  if (!publicUsage) throw new Error("public app usage fact unavailable");

  const [publicUsageFact] = await db
    .select()
    .from(usageEvent)
    .where(eq(usageEvent.id, publicGenerationId))
    .limit(1);
  if (!publicUsageFact) throw new Error("public app usage row unavailable");

  const now = new Date();
  await db.insert(user).values({
    createdAt: now,
    email: `${otherUserId}@example.com`,
    emailVerified: true,
    id: otherUserId,
    image: null,
    name: "App rankings cross-owner fixture",
    updatedAt: now,
  });

  await db
    .update(usageEvent)
    .set({
      completionTokens: 60,
      costMicroUsd: 0,
      model: routeModelA,
      promptTokens: 0,
      provider: routeProviderX,
      totalTokens: 60,
    })
    .where(eq(usageEvent.id, publicGenerationId));
  await db.insert(usageEvent).values([
    {
      ...publicUsageFact,
      completionTokens: 100,
      costMicroUsd: 0,
      id: routeFixtureAyId,
      model: routeModelA,
      promptTokens: 0,
      provider: routeProviderY,
      totalTokens: 100,
    },
    {
      ...publicUsageFact,
      completionTokens: 60,
      costMicroUsd: 0,
      id: routeFixtureBxId,
      model: routeModelB,
      promptTokens: 0,
      provider: routeProviderX,
      totalTokens: 60,
    },
    {
      ...publicUsageFact,
      apiKeyId: null,
      completionTokens: 900,
      id: crossOwnerUsageId,
      totalTokens: 900,
      userId: otherUserId,
    },
    {
      ...publicUsageFact,
      appId: null,
      appTitle: "Header-only private attribution",
      appUrl: headerOnlyUrl,
      completionTokens: 700,
      id: headerOnlyUsageId,
      totalTokens: 700,
    },
  ]);

  const [publicProfile, privateProfile, unverifiedProfile] = await Promise.all([
    getPublicDeveloperAppProfile(publicApp.id),
    getPublicDeveloperAppProfile(privateApp.id),
    getPublicDeveloperAppProfile(unverifiedApp.id),
  ]);
  assert(
      publicProfile?.id === publicApp.id &&
      publicProfile.stats30d.requests === 3 &&
      publicProfile.stats30d.totalTokens === 220 &&
      !("verificationToken" in publicProfile) &&
      !("userId" in publicProfile) &&
      privateProfile === null &&
      unverifiedProfile === null,
    "app_public_profile_enforces_visibility_verification_and_redaction",
    {
      private_profile: privateProfile,
      public_profile_keys: publicProfile ? Object.keys(publicProfile).sort() : [],
      unverified_profile: unverifiedProfile,
    },
  );

  const completedAt = new Date(`${completedDate}T12:00:00.000Z`);
  await db
    .update(usageEvent)
    .set({ createdAt: completedAt })
    .where(inArray(usageEvent.id, fixtureUsageIds));

  const appRankings = await listPublicAppRankings();
  const appRanking = appRankings.find((row) => row.appId === publicApp.id);
  assert(
    appRanking?.topModel === routeModelA &&
      appRanking.topModelTokens === "160" &&
      appRanking.topProvider === routeProviderX &&
      appRanking.topProviderTokens === "120" &&
      appRanking.requests === 3 &&
      appRanking.totalTokens === 220 &&
      !appRankings.some(
        (row) =>
          row.appTitle === "Header-only private attribution" ||
          row.appUrl.includes("private%40example.com"),
      ),
    "app_rankings_page_requires_verified_owner_matched_apps",
    { row: appRanking, rows: appRankings.length },
  );

  const filteredQuery = new URLSearchParams({
    app_url: publicApp.appUrl,
    end_date: completedDate,
    q: publicApp.appTitle,
    start_date: completedDate,
    subcategory: publicApp.categoryList[0],
  });
  const [missingBearer, invalidBearer] = await Promise.all([
    fetch(`${baseUrl}/datasets/app-rankings?${filteredQuery}`),
    fetch(`${baseUrl}/datasets/app-rankings?${filteredQuery}`, {
      headers: { authorization: "Bearer sk-agw-invalid-runtime-key" },
    }),
  ]);
  const [missingBearerBody, invalidBearerBody] = await Promise.all([
    missingBearer.json(),
    invalidBearer.json(),
  ]);
  assert(
    missingBearer.status === 401 &&
      readString(readRecord(readRecord(missingBearerBody).error).code) ===
        "missing_api_key" &&
      invalidBearer.status === 401 &&
      readString(readRecord(readRecord(invalidBearerBody).error).code) ===
        "invalid_api_key",
    "app_rankings_dataset_requires_valid_bearer_key",
    {
      invalid_bearer_status: invalidBearer.status,
      missing_bearer_status: missingBearer.status,
    },
  );

  const filteredJsonl = await fetchDataset(`${filteredQuery}&format=jsonl`);
  const filteredRows = parseJsonl(filteredJsonl.body);
  const ranking = filteredRows[0];
  assert(
    filteredJsonl.response.ok &&
      filteredRows.length === 1 &&
      ranking?.app_name === publicApp.appTitle &&
      ranking.top_model === routeModelA &&
      ranking.top_model_tokens === "160" &&
      ranking.top_provider === routeProviderX &&
      ranking.top_provider_tokens === "120" &&
      ranking.total_requests === 3 &&
      ranking.total_tokens === "220" &&
      ranking.top_model === appRanking?.topModel &&
      ranking.top_model_tokens === appRanking.topModelTokens &&
      ranking.top_provider === appRanking.topProvider &&
      ranking.top_provider_tokens === appRanking.topProviderTokens,
    "app_rankings_jsonl_matches_independent_route_aggregates",
    { row: ranking, status: filteredJsonl.response.status },
  );

  const groupQuery = new URLSearchParams(filteredQuery);
  groupQuery.delete("subcategory");
  groupQuery.set("category", "coding");
  const groupedJsonl = await fetchDataset(`${groupQuery}&format=jsonl`);
  const groupedRows = parseJsonl(groupedJsonl.body);
  assert(
    groupedJsonl.response.ok &&
      groupedRows.length === 1 &&
      groupedRows[0]?.app_name === ranking?.app_name &&
      groupedRows[0]?.total_tokens === ranking?.total_tokens,
    "app_rankings_category_group_matches_subcategory_result",
    { row: groupedRows[0], status: groupedJsonl.response.status },
  );

  const conflictingQuery = new URLSearchParams(filteredQuery);
  conflictingQuery.set("category", "coding");
  conflictingQuery.set("subcategory", "roleplay");
  const conflicting = await fetchDataset(`${conflictingQuery}&format=json`);
  const conflictingBody = readRecord(JSON.parse(conflicting.body));
  assert(
    conflicting.response.status === 400 &&
      readString(readRecord(conflictingBody.error).param) === "subcategory",
    "app_rankings_rejects_conflicting_category_pair",
    { status: conflicting.response.status },
  );

  const csv = await fetchDataset(`${filteredQuery}&format=csv`);
  const expectedFilename = `app-rankings_${completedDate}_${completedDate}`;
  assert(
    filteredJsonl.response.headers
      .get("content-type")
      ?.startsWith("application/x-ndjson") === true &&
      filteredJsonl.response.headers.get("content-disposition") ===
        `attachment; filename="${expectedFilename}.jsonl"` &&
      csv.response.headers.get("content-disposition") ===
        `attachment; filename="${expectedFilename}.csv"` &&
      csv.response.headers.get("cache-control") === "no-store" &&
      csv.response.headers.get("x-dataset-ratelimit-limit") === "30",
    "app_rankings_downloads_expose_stable_file_metadata",
    {
      csv_disposition: csv.response.headers.get("content-disposition"),
      jsonl_disposition: filteredJsonl.response.headers.get(
        "content-disposition",
      ),
    },
  );
  assert(
    csv.response.ok &&
      csv.response.headers.get("content-type")?.startsWith("text/csv") ===
        true &&
      csv.response.headers.get("x-dataset-source") === "WheelRouter" &&
      csv.body.includes(publicApp.appTitle) &&
      csv.body.includes(routeModelA) &&
      csv.body.includes(routeProviderX),
    "app_rankings_csv_matches_filtered_jsonl_and_metadata",
    { status: csv.response.status },
  );

  const allQuery = new URLSearchParams({
    end_date: completedDate,
    format: "jsonl",
    limit: "100",
    start_date: completedDate,
  });
  const allJsonl = await fetchDataset(allQuery.toString());
  const allRows = parseJsonl(allJsonl.body);
  assert(
    allJsonl.response.ok &&
      allRows.some((row) => row.app_name === publicApp.appTitle) &&
      !allRows.some((row) => row.app_name === privateApp.appTitle) &&
      !allRows.some((row) => row.app_name === unverifiedApp.appTitle) &&
      !allRows.some(
        (row) =>
          row.app_name === "Header-only private attribution" ||
          JSON.stringify(row).includes("private%40example.com"),
      ),
    "app_rankings_public_dataset_excludes_unverified_and_header_only_attribution",
    { status: allJsonl.response.status },
  );
} catch (error) {
  assert(false, "app_rankings_runtime_unhandled_error", {
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  if (cookie && keyLocator) {
    await fetch(`${baseUrl}/api/keys`, {
      body: JSON.stringify({ id: keyLocator }),
      headers: {
        cookie,
        "content-type": "application/json",
        origin: smokeOrigin,
      },
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (userId) {
    await deleteFixtureUsers([userId, otherUserId])
      .catch(() => undefined);
  }
  const [
    remainingApps,
    remainingDatasetLogs,
    remainingKeys,
    remainingUsage,
    remainingUsers,
  ] = await Promise.all([
    db
      .select({ id: developerApp.id })
      .from(developerApp)
      .where(
        inArray(developerApp.id, [
          publicApp.id,
          privateApp.id,
          unverifiedApp.id,
        ]),
      ),
    db
      .select({ id: datasetRequestLog.id })
      .from(datasetRequestLog)
      .where(eq(datasetRequestLog.userId, userId)),
    db
      .select({ id: apiKey.id })
      .from(apiKey)
      .where(eq(apiKey.id, internalKeyId)),
    db
      .select({ id: usageEvent.id })
      .from(usageEvent)
      .where(inArray(usageEvent.id, fixtureUsageIds)),
    db
      .select({ id: user.id })
      .from(user)
      .where(inArray(user.id, [userId, otherUserId])),
  ]);
  assert(
    remainingApps.length === 0 &&
      remainingDatasetLogs.length === 0 &&
      remainingKeys.length === 0 &&
      remainingUsage.length === 0 &&
      remainingUsers.length === 0,
    "app_rankings_runtime_rows_are_removed",
    {
      remaining_apps: remainingApps.length,
      remaining_dataset_logs: remainingDatasetLogs.length,
      remaining_keys: remainingKeys.length,
      remaining_usage: remainingUsage.length,
      remaining_users: remainingUsers.length,
    },
  );
}

const failed = assertions.filter((assertion) => !assertion.passed);
const result = {
  assertions,
  object: "app_rankings_runtime_smoke",
  ready: failed.length === 0,
  status: failed.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
};
process.stdout.write(
  `${emitJson ? JSON.stringify(result, null, 2) : result.status}\n`,
);
if (failed.length > 0) process.exitCode = 1;

function appFixture(
  visibility: "private" | "public" | "unverified",
  isPublic: boolean,
) {
  const categoryList = ["cli-agent", "programming-app"];
  const appTitle = `Runtime ${visibility} app ${suffix}`;
  return {
    appTitle,
    appUrl: new URL(`https://${visibility}-${suffix}.example/app`).toString(),
    categories: JSON.stringify(categoryList),
    categoryList,
    id: `app_rankings_${visibility}_${suffix}`,
    isPublic,
    name: appTitle,
    visibility,
    verificationStatus: visibility === "unverified" ? "pending" : "verified",
    verificationToken: `agw-app-verify=${suffix}-${visibility}`,
  };
}

function developerAppRow(
  app: ReturnType<typeof appFixture>,
  fixtureUserId: string,
) {
  return {
    appTitle: app.appTitle,
    appUrl: app.appUrl,
    categories: app.categories,
    id: app.id,
    isPublic: app.isPublic,
    name: app.name,
    userId: fixtureUserId,
    verificationStatus: app.verificationStatus,
    verificationToken: app.verificationToken,
  };
}

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

async function createAttributedGeneration(app: ReturnType<typeof appFixture>) {
  const response = await fetch(`${baseUrl}/v1/chat/completions`, {
    body: JSON.stringify({
      messages: [
        { content: `Attribute runtime request ${randomUUID()}`, role: "user" },
      ],
      model,
      stream: false,
    }),
    headers: {
      authorization: `Bearer ${plaintextKey}`,
      "content-type": "application/json",
      "HTTP-Referer": app.appUrl,
      "X-OpenRouter-Categories": app.categoryList.join(","),
      "X-OpenRouter-Metadata": "enabled",
      "X-OpenRouter-Title": app.appTitle,
    },
    method: "POST",
  });
  const body = (await response.json()) as Record<string, unknown>;
  const generationId =
    response.headers.get("x-generation-id") ?? readString(body.id);
  assert(
    response.ok && Boolean(generationId),
    `app_rankings_${app.visibility}_request_succeeds`,
    {
      generation_id: generationId,
      status: response.status,
    },
  );
  return generationId;
}

async function readSessionUserId(authCookie: string) {
  const session = await fetchJson("/api/auth/get-session", {
    headers: { cookie: authCookie },
  });
  const id = readString(readRecord(session.body.user).id);
  if (!session.response.ok || !id) throw new Error("session user unavailable");
  return id;
}

async function readProviderDispatches() {
  const response = await fetch(`${fakeProviderOrigin}/__fixture/stats`);
  return Number(
    readRecord(await response.json()).chat_completion_dispatches ?? 0,
  );
}

async function fetchDataset(query: string) {
  const response = await fetch(`${baseUrl}/datasets/app-rankings?${query}`, {
    headers: { authorization: `Bearer ${plaintextKey}` },
  });
  return { body: await response.text(), response };
}

async function fetchJson(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = (await response.json()) as Record<string, unknown>;
  return { body, response };
}

function parseJsonl(input: string) {
  return input
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as RankingRow);
}

function latestCompletedUtcDate() {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}
