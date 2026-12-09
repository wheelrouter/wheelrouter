import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { eq, inArray } from "drizzle-orm";

import { getAuthCookie } from "./auth.ts";
import { baseUrl, configureFetchProxy } from "./http.ts";

loadLocalEnvDefaults([".env.local", ".env"]);
configureFetchProxy();

if (process.env.NODE_ENV === "production") {
  throw new Error(
    "Dashboard generation session smoke refuses to run with NODE_ENV=production.",
  );
}

const { db } = await import("#/db");
const { apiKey, creditLedger, usageEvent, user } = await import("#/db/schema");

const suffix = randomUUID();
const fixture = {
  generationId: `gen_dashboard_session_${suffix}`,
  generationMarker: `provider_request_dashboard_session_${suffix}`,
  foreignApiKeyHash: `foreign_api_key_hash_dashboard_session_${suffix}`,
  foreignApiKeyId: `key_dashboard_session_other_${suffix}`,
  ledgerId: `ledger_dashboard_session_${suffix}`,
  ledgerMarker: `ledger_description_dashboard_session_${suffix}`,
  users: [
    {
      email: `dashboard-session-owner-${suffix}@example.com`,
      name: "Dashboard Session Owner",
    },
    {
      email: `dashboard-session-other-${suffix}@example.com`,
      name: "Dashboard Session Other",
    },
  ],
};
const assertions: Array<{ name: string; passed: boolean }> = [];
let fixtureUserIds: Array<string> = [];
let cleanupError: unknown = null;
let managedViteServer: ChildProcess | null = null;

try {
  managedViteServer = await ensureLocalViteDevServer();
  const [ownerCookie, otherCookie] = await Promise.all(
    fixture.users.map((entry) =>
      getAuthCookie({
        authEmail: entry.email,
        authPassword: "!QAZ2wsx-Dashboard-Session",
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

  await seed(ownerUser.id, otherUser.id);

  const unauthenticated = await fetch(dashboardUrl(), { redirect: "manual" });
  record(
    "dashboard_generation_requires_session",
    [302, 303, 307, 308].includes(unauthenticated.status) &&
      unauthenticated.headers.get("location")?.includes("/login") === true,
  );

  const ownerDashboard = await fetch(dashboardUrl(), {
    headers: { cookie: ownerCookie },
  });
  const ownerHtml = await ownerDashboard.text();
  record("owner_dashboard_generation_loads", ownerDashboard.status === 200);
  record(
    "owner_dashboard_loader_contains_generation_fact",
    ownerHtml.includes(fixture.generationMarker),
  );
  record(
    "owner_dashboard_loader_contains_generation_debit",
    ownerHtml.includes(fixture.ledgerMarker),
  );
  record(
    "owner_dashboard_does_not_join_foreign_api_key_metadata",
    !ownerHtml.includes(fixture.foreignApiKeyHash),
  );

  const otherDashboard = await fetch(dashboardUrl(), {
    headers: { cookie: otherCookie },
  });
  const otherHtml = await otherDashboard.text();
  record("other_dashboard_generation_loads", otherDashboard.status === 200);
  record(
    "other_session_cannot_recover_generation_fact",
    !otherHtml.includes(fixture.generationMarker),
  );
  record(
    "other_session_cannot_recover_generation_debit",
    !otherHtml.includes(fixture.ledgerMarker),
  );

  const ownerLedger = await fetch(ledgerUrl(), {
    headers: { cookie: ownerCookie },
  });
  const ownerLedgerBody = (await ownerLedger.json()) as LedgerPage;
  record(
    "owner_session_reads_exact_generation_ledger_api",
    ownerLedger.status === 200 &&
      ownerLedgerBody.auth_type === "session" &&
      ownerLedgerBody.data.length === 1 &&
      ownerLedgerBody.data[0]?.id === fixture.ledgerId &&
      ownerLedgerBody.data[0].usage_event_id === fixture.generationId,
  );

  const otherLedger = await fetch(ledgerUrl(), {
    headers: { cookie: otherCookie },
  });
  const otherLedgerBody = (await otherLedger.json()) as LedgerPage;
  record(
    "other_session_gets_empty_generation_ledger_api",
    otherLedger.status === 200 &&
      otherLedgerBody.auth_type === "session" &&
      otherLedgerBody.data.length === 0 &&
      otherLedgerBody.total === 0,
  );
} finally {
  try {
    await cleanup();
  } catch (error) {
    cleanupError = error;
  }
  await stopChild(managedViteServer);
}

record(
  "fixture_users_and_facts_are_removed",
  cleanupError === null && (await fixtureRowCount()) === 0,
);

const failures = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(
  `${JSON.stringify({
    assertions,
    object: "dashboard_generation_session_smoke",
    status: failures.length === 0 ? "passed" : "failed",
    summary: {
      failed: failures.length,
      passed: assertions.length - failures.length,
      total: assertions.length,
    },
  })}\n`,
);
if (failures.length > 0) process.exitCode = 1;

type LedgerPage = {
  auth_type?: string;
  data: Array<{ id?: string; usage_event_id?: string | null }>;
  total?: number;
};

async function seed(ownerUserId: string, otherUserId: string) {
  const now = new Date();
  await db.insert(apiKey).values({
    id: fixture.foreignApiKeyId,
    keyHash: fixture.foreignApiKeyHash,
    keyLast4: "9999",
    keyPrefix: "sk-agw_other",
    name: "Foreign dashboard session key",
    userId: otherUserId,
  });
  await db.insert(usageEvent).values({
    apiKeyId: fixture.foreignApiKeyId,
    completionTokens: 8,
    costMicroUsd: 123,
    createdAt: now,
    id: fixture.generationId,
    latencyMs: 42,
    model: "openai/gpt-4.1-mini",
    promptTokens: 4,
    provider: "openai",
    providerRequestId: fixture.generationMarker,
    statusCode: "200",
    totalTokens: 12,
    userId: ownerUserId,
  });
  await db.insert(creditLedger).values({
    amountMicroUsd: -123,
    balanceAfterMicroUsd: 999_877,
    createdAt: now,
    description: fixture.ledgerMarker,
    id: fixture.ledgerId,
    type: "debit",
    usageEventId: fixture.generationId,
    userId: ownerUserId,
  });
}

function dashboardUrl() {
  return `${baseUrl}/dashboard?generation=${encodeURIComponent(fixture.generationId)}#usage`;
}

function ledgerUrl() {
  return `${baseUrl}/api/billing/ledger?generation=${encodeURIComponent(
    fixture.generationId,
  )}&limit=1&offset=0&type=debit`;
}

async function cleanup() {
  if (fixtureUserIds.length === 0) return;
  await deleteFixtureUsers(fixtureUserIds);
}

async function fixtureRowCount() {
  if (fixtureUserIds.length === 0) return 0;
  const [users, keys, events, ledgers] = await Promise.all([
    db
      .select({ id: user.id })
      .from(user)
      .where(inArray(user.id, fixtureUserIds)),
    db
      .select({ id: apiKey.id })
      .from(apiKey)
      .where(eq(apiKey.id, fixture.foreignApiKeyId)),
    db
      .select({ id: usageEvent.id })
      .from(usageEvent)
      .where(eq(usageEvent.id, fixture.generationId)),
    db
      .select({ id: creditLedger.id })
      .from(creditLedger)
      .where(eq(creditLedger.id, fixture.ledgerId)),
  ]);
  return users.length + keys.length + events.length + ledgers.length;
}

function record(name: string, passed: boolean) {
  assertions.push({ name, passed });
}

async function ensureLocalViteDevServer() {
  const url = new URL(baseUrl);
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) return null;
  if (await appIsReachable()) return null;

  const child = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "dev",
      "--port",
      url.port || "3000",
      "--host",
      "127.0.0.1",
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
    const response = await fetch(`${baseUrl}/dashboard`, {
      method: "HEAD",
      redirect: "manual",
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
