import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { count, eq, inArray } from "drizzle-orm";

loadLocalEnvDefaults([".env.local", ".env"]);

if (process.env.NODE_ENV === "production") {
  throw new Error(
    "App Rankings handler smoke refuses to run with NODE_ENV=production.",
  );
}

const { db } = await import("#/db");
const { apiKey, datasetRequestLog, developerApp, usageEvent, user } =
  await import("#/db/schema");
const { handleAppRankingsRequest } = await import("#/lib/datasets-api.server");

const suffix = randomUUID();
const fixture = {
  apiKeyId: `key_app_rankings_${suffix}`,
  otherAppId: `app_rankings_other_${suffix}`,
  otherAppUrl: `https://other-${suffix}.example/app`,
  otherUserId: `usr_app_rankings_other_${suffix}`,
  plaintextKey: `sk-agw_app_rankings_${suffix}`,
  targetAppId: `app_rankings_target_${suffix}`,
  targetAppUrl: `https://target-${suffix}.example/app`,
  userId: `usr_app_rankings_${suffix}`,
};
const assertions: Array<{ name: string; passed: boolean }> = [];
const date = completedUtcDate();

await cleanup();
let cleanupError: unknown = null;

try {
  await seed();

  const unauthorized = await handleAppRankingsRequest(
    request({ appUrl: fixture.targetAppUrl, format: "json" }, false),
  );
  record("missing_bearer_key_returns_401", unauthorized.status === 401);

  const csv = await handleAppRankingsRequest(
    request({ appUrl: fixture.targetAppUrl, format: "csv" }),
  );
  const csvBody = await csv.text();
  record(
    "scoped_csv_contains_only_target_app",
    csv.status === 200 &&
      csvBody.includes("Target App") &&
      !csvBody.includes("Other App") &&
      !csvBody.includes("Header-only App") &&
      !csvBody.includes("private%40example.com") &&
      !csvBody.includes("Cross-owner"),
  );
  record(
    "csv_exposes_file_metadata_and_quota_headers",
    csv.headers.get("content-type")?.startsWith("text/csv") === true &&
      csv.headers.get("content-disposition")?.includes("app-rankings_") ===
        true &&
      csv.headers.get("x-dataset-source") === "WheelRouter" &&
      csv.headers.has("x-dataset-ratelimit-remaining"),
  );

  const jsonl = await handleAppRankingsRequest(
    request({ appUrl: fixture.targetAppUrl, format: "jsonl" }),
  );
  const jsonlRows = (await jsonl.text())
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { app_name?: string });
  record(
    "scoped_jsonl_contains_one_target_row",
    jsonl.status === 200 &&
      jsonlRows.length === 1 &&
      jsonlRows[0]?.app_name === "Target App",
  );

  const logsBeforeInvalid = await datasetLogCount();
  const invalid = await handleAppRankingsRequest(
    request({ appUrl: fixture.targetAppUrl, format: "xlsx" }),
  );
  const invalidBody = (await invalid.json()) as {
    error?: { param?: string | null };
  };
  const logsAfterInvalid = await datasetLogCount();
  record(
    "invalid_format_fails_before_quota_log",
    invalid.status === 400 &&
      invalidBody.error?.param === "format" &&
      logsAfterInvalid === logsBeforeInvalid,
  );
} finally {
  try {
    await cleanup();
  } catch (error) {
    cleanupError = error;
  }
}

record(
  "fixture_rows_are_removed",
  cleanupError === null && (await fixtureRowCount()) === 0,
);

const failures = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(
  `${JSON.stringify({
    assertions,
    object: "app_rankings_handler_smoke",
    status: failures.length === 0 ? "passed" : "failed",
    summary: {
      failed: failures.length,
      passed: assertions.length - failures.length,
      total: assertions.length,
    },
  })}\n`,
);

if (failures.length > 0) process.exitCode = 1;

async function seed() {
  const now = new Date();
  const eventDate = new Date(`${date}T12:00:00.000Z`);

  await db.insert(user).values({
    createdAt: now,
    email: `${fixture.userId}@example.com`,
    emailVerified: true,
    id: fixture.userId,
    image: null,
    name: "App Rankings Handler Fixture",
    updatedAt: now,
  });
  await db.insert(user).values({
    createdAt: now,
    email: `${fixture.otherUserId}@example.com`,
    emailVerified: true,
    id: fixture.otherUserId,
    image: null,
    name: "App Rankings Cross-owner Fixture",
    updatedAt: now,
  });
  await db.insert(apiKey).values({
    id: fixture.apiKeyId,
    keyHash: createHash("sha256").update(fixture.plaintextKey).digest("hex"),
    keyLast4: fixture.plaintextKey.slice(-4),
    keyPrefix: fixture.plaintextKey.slice(0, 12),
    name: "App rankings fixture key",
    userId: fixture.userId,
  });
  await db.insert(developerApp).values([
    {
      appTitle: "Target App",
      appUrl: fixture.targetAppUrl,
      categories: "coding,cli-agent",
      id: fixture.targetAppId,
      isPublic: true,
      name: "Target App",
      userId: fixture.userId,
      verificationStatus: "verified",
      verificationToken: `verify_${suffix}_target`,
    },
    {
      appTitle: "Other App",
      appUrl: fixture.otherAppUrl,
      categories: "coding,cli-agent",
      id: fixture.otherAppId,
      isPublic: true,
      name: "Other App",
      userId: fixture.userId,
      verificationStatus: "verified",
      verificationToken: `verify_${suffix}_other`,
    },
  ]);
  await db
    .insert(usageEvent)
    .values([
      usageRow(
        fixture.targetAppId,
        fixture.targetAppUrl,
        "Target App",
        1200,
        eventDate,
      ),
      usageRow(
        fixture.otherAppId,
        fixture.otherAppUrl,
        "Other App",
        2400,
        eventDate,
      ),
      {
        ...usageRow(
          fixture.targetAppId,
          fixture.targetAppUrl,
          "Cross-owner App",
          9_999,
          eventDate,
        ),
        apiKeyId: null,
        id: `gen_cross_owner_${suffix}`,
        userId: fixture.otherUserId,
      },
      {
        ...usageRow(
          null,
          `https://header-${suffix}.example/app?email=private%40example.com#secret`,
          "Header-only App",
          8_888,
          eventDate,
        ),
        id: `gen_header_only_${suffix}`,
      },
    ]);
}

function usageRow(
  appId: string | null,
  appUrl: string,
  appTitle: string,
  totalTokens: number,
  createdAt: Date,
) {
  return {
    apiKeyId: fixture.apiKeyId,
    appCategories: "coding,cli-agent",
    appId,
    appTitle,
    appUrl,
    completionTokens: totalTokens,
    createdAt,
    id: `gen_${appId}`,
    model: "openai/gpt-4.1-mini",
    provider: "openai",
    statusCode: "200",
    totalTokens,
    userId: fixture.userId,
  };
}

function request(
  input: { appUrl: string; format: string },
  authenticated = true,
) {
  const url = new URL("https://gateway.example/datasets/app-rankings");
  url.searchParams.set("app_url", input.appUrl);
  url.searchParams.set("end_date", date);
  url.searchParams.set("format", input.format);
  url.searchParams.set("start_date", date);

  return new Request(url, {
    headers: authenticated
      ? { authorization: `Bearer ${fixture.plaintextKey}` }
      : undefined,
  });
}

async function datasetLogCount() {
  const [row] = await db
    .select({ value: count() })
    .from(datasetRequestLog)
    .where(eq(datasetRequestLog.userId, fixture.userId));
  return row?.value ?? 0;
}

async function cleanup() {
  await deleteFixtureUsers([fixture.userId, fixture.otherUserId]);
}

async function fixtureRowCount() {
  const [[users], [keys], [apps], [events], [logs]] = await Promise.all([
    db
      .select({ value: count() })
      .from(user)
      .where(inArray(user.id, [fixture.userId, fixture.otherUserId])),
    db
      .select({ value: count() })
      .from(apiKey)
      .where(eq(apiKey.userId, fixture.userId)),
    db
      .select({ value: count() })
      .from(developerApp)
      .where(eq(developerApp.userId, fixture.userId)),
    db
      .select({ value: count() })
      .from(usageEvent)
      .where(
        inArray(usageEvent.userId, [fixture.userId, fixture.otherUserId]),
      ),
    db
      .select({ value: count() })
      .from(datasetRequestLog)
      .where(eq(datasetRequestLog.userId, fixture.userId)),
  ]);
  return [users, keys, apps, events, logs].reduce(
    (total, row) => total + (row?.value ?? 0),
    0,
  );
}

function record(name: string, passed: boolean) {
  assertions.push({ name, passed });
}

function completedUtcDate() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function loadLocalEnvDefaults(files: Array<string>) {
  for (const file of files) {
    if (!existsSync(file)) continue;

    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("="))
        continue;

      const [key, ...parts] = trimmed.split("=");
      const name = key.trim();
      if (!name || process.env[name] !== undefined) continue;

      const value = parts.join("=").trim();
      process.env[name] =
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
          ? value.slice(1, -1)
          : value;
    }
  }
}
