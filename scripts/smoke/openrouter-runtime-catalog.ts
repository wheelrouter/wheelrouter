import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";

import { and, count, eq } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import {
  account,
  apiKey,
  creditLedger,
  creditWallet,
  providerCredential,
  session,
  usageEvent,
  user,
  verification,
  workspace,
} from "../../src/db/schema.ts";
import { createProviderCredentialForUser } from "../../src/lib/byok.server.ts";
import { getOrCreateCreditWallet } from "../../src/lib/credits.server.ts";
import { getAuthCookie } from "./auth.ts";
import { baseUrl, configureFetchProxy } from "./http.ts";

type Assertion = { name: string; passed: boolean; value?: unknown };

const RUNTIME_MODEL_ID = "fixture/runtime-model-0305";
const EXPECTED_REMOTE_MODELS = 305;
const EXPECTED_STATIC_MODELS = 18;
const assertions: Array<Assertion> = [];
const fakeProviderOrigin = process.env.SMOKE_FAKE_PROVIDER_ORIGIN;
const authEmail = `smoke-openrouter-catalog-${randomUUID()}@example.com`;

let apiKeyId = "";
let cookie = "";
let credentialId = "";
let generationId = "";
let keyLocator = "";
let plaintextKey = "";
let sessionCredentialId = "";
let userId = "";
let workspaceId = "";

configureFetchProxy();

try {
  assert(Boolean(fakeProviderOrigin), "controlled_provider_ready");
  if (!fakeProviderOrigin) throw new Error("fake provider origin unavailable");

  cookie = await getAuthCookie({ authEmail });
  userId = await readSessionUserId(cookie);
  const readiness = await fetchJson("/api/keys", { headers: { cookie } });
  workspaceId = readString(readRecord(readiness.body.default_workspace).id);
  assert(
    readiness.response.ok && Boolean(workspaceId),
    "default_workspace_ready",
    { status: readiness.response.status, workspace_id: workspaceId },
  );
  if (!workspaceId) throw new Error("default workspace unavailable");

  const createdKey = await fetchJson("/api/keys", {
    body: JSON.stringify({
      name: "OpenRouter runtime catalog smoke",
      requestsPerMinute: 60,
      workspaceId,
    }),
    headers: {
      cookie,
      "content-type": "application/json",
      origin: new URL(baseUrl).origin,
    },
    method: "POST",
  });
  keyLocator = readString(readRecord(createdKey.body.created_key).id);
  plaintextKey = readString(createdKey.body.plaintextKey);
  assert(
    createdKey.response.ok &&
      Boolean(keyLocator) &&
      plaintextKey.startsWith("sk-agw"),
    "workspace_api_key_created",
    { status: createdKey.response.status },
  );
  if (!keyLocator || !plaintextKey) throw new Error("API key creation failed");

  const [keyRow] = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(and(eq(apiKey.userId, userId), eq(apiKey.keyHash, keyLocator)))
    .limit(1);
  apiKeyId = keyRow?.id ?? "";
  assert(Boolean(apiKeyId), "workspace_api_key_resolves_db_fact");
  if (!apiKeyId) throw new Error("API key DB fact unavailable");

  await getOrCreateCreditWallet(userId);
  await db
    .update(creditWallet)
    .set({ balanceMicroUsd: 0, updatedAt: new Date() })
    .where(eq(creditWallet.userId, userId));
  const billingBefore = await readBillingFact(userId);
  assert(
    billingBefore.balanceMicroUsd === 0,
    "runtime_byok_is_preflighted_with_zero_platform_balance",
    billingBefore,
  );

  await resetProviderFixture(fakeProviderOrigin);
  const anonymousCatalog = await listSessionModels("");
  assert(
    anonymousCatalog.response.status === 401 &&
      anonymousCatalog.response.headers.get("cache-control") ===
        "private, no-store" &&
      anonymousCatalog.response.headers.get("vary") === "Cookie",
    "anonymous_session_catalog_is_private_and_rejected",
    {
      cache_control: anonymousCatalog.response.headers.get("cache-control"),
      status: anonymousCatalog.response.status,
      vary: anonymousCatalog.response.headers.get("vary"),
    },
  );
  const staticSessionCatalog = await listSessionModels(cookie);
  assert(
    staticSessionCatalog.response.ok &&
      staticSessionCatalog.source === "local" &&
      staticSessionCatalog.ids.length === EXPECTED_STATIC_MODELS &&
      !staticSessionCatalog.ids.includes(RUNTIME_MODEL_ID),
    "session_without_byok_returns_static_catalog",
    {
      count: staticSessionCatalog.ids.length,
      source: staticSessionCatalog.source,
      status: staticSessionCatalog.response.status,
    },
  );
  const staticCatalog = await listUserModels();
  const staticStats = await readProviderStats(fakeProviderOrigin);
  assert(
    staticCatalog.response.ok &&
      staticCatalog.ids.length === EXPECTED_STATIC_MODELS &&
      !staticCatalog.ids.includes(RUNTIME_MODEL_ID),
    "no_byok_returns_only_verified_static_catalog",
    { count: staticCatalog.ids.length, status: staticCatalog.response.status },
  );
  assert(
    staticStats.catalog_dispatches === 0,
    "no_byok_never_contacts_openrouter_catalog",
    staticStats,
  );

  const createdCredential = await createProviderCredentialForUser(userId, {
    allowedApiKeyHashes: [keyLocator],
    name: "OpenRouter runtime catalog smoke",
    provider: "openrouter",
    providerKey: "fixture-openrouter-user-key",
    workspaceId,
  });
  if ("error" in createdCredential) throw new Error(createdCredential.error);
  credentialId = createdCredential.id;

  const expandedCatalog = await listUserModels();
  const expandedStats = await readProviderStats(fakeProviderOrigin);
  assert(
    expandedCatalog.response.ok &&
      expandedCatalog.ids.length ===
        EXPECTED_STATIC_MODELS + EXPECTED_REMOTE_MODELS &&
      expandedCatalog.ids.includes(RUNTIME_MODEL_ID),
    "scoped_byok_expands_catalog_with_305_callable_models",
    {
      count: expandedCatalog.ids.length,
      expected: EXPECTED_STATIC_MODELS + EXPECTED_REMOTE_MODELS,
      runtime_model_present: expandedCatalog.ids.includes(RUNTIME_MODEL_ID),
      status: expandedCatalog.response.status,
    },
  );
  assert(
    expandedStats.catalog_dispatches === 1,
    "scoped_catalog_fetches_remote_source_once",
    expandedStats,
  );
  const scopedSessionCatalog = await listSessionModels(cookie);
  assert(
    scopedSessionCatalog.response.ok &&
      scopedSessionCatalog.source === "local" &&
      scopedSessionCatalog.ids.length === EXPECTED_STATIC_MODELS &&
      !scopedSessionCatalog.ids.includes(RUNTIME_MODEL_ID),
    "api_key_scoped_byok_does_not_leak_into_session_catalog",
    {
      count: scopedSessionCatalog.ids.length,
      source: scopedSessionCatalog.source,
      status: scopedSessionCatalog.response.status,
    },
  );

  const inference = await fetch(`${baseUrl}/api/v1/chat/completions`, {
    body: JSON.stringify({
      messages: [{ content: "Prove the runtime catalog path.", role: "user" }],
      model: RUNTIME_MODEL_ID,
      stream: false,
    }),
    headers: {
      authorization: `Bearer ${plaintextKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  const inferenceBody = readRecord(await inference.json());
  const headerGenerationId = inference.headers.get("x-generation-id") ?? "";
  generationId = headerGenerationId;
  assert(
    inference.ok &&
      inferenceBody.model === RUNTIME_MODEL_ID &&
      inference.headers.get("x-gateway-provider") === "openrouter" &&
      inference.headers.get("x-gateway-byok") === "true" &&
      inference.headers.get("x-gateway-byok-credential-id") === credentialId &&
      Boolean(headerGenerationId) &&
      inferenceBody.id === headerGenerationId,
    "runtime_model_executes_through_exact_openrouter_byok_credential",
    {
      byok: inference.headers.get("x-gateway-byok"),
      credential_id: inference.headers.get("x-gateway-byok-credential-id"),
      generation_id: generationId,
      model: inferenceBody.model,
      provider: inference.headers.get("x-gateway-provider"),
      status: inference.status,
    },
  );

  const event = await readUsageEvent(generationId);
  const routeAttempts = readRouteAttempts(event?.routeAttempts ?? null);
  assert(
    Boolean(event) &&
      event?.userId === userId &&
      event.apiKeyId === apiKeyId &&
      event.apiKeyName === "OpenRouter runtime catalog smoke" &&
      event.workspaceId === workspaceId &&
      event.model === RUNTIME_MODEL_ID &&
      event.provider === "openrouter" &&
      event.statusCode === "200" &&
      event.apiType === "completions" &&
      event.isByok === true &&
      event.byokCredentialId === credentialId &&
      event.promptTokens === 11 &&
      event.completionTokens === 7 &&
      event.totalTokens === 18 &&
      event.costMicroUsd === 25 &&
      event.streamed === false &&
      event.finishReason === "stop" &&
      event.errorMessage === null &&
      event.providerRequestId?.startsWith(
        "fixture-openai-chatcmpl_fixture_",
      ) === true &&
      routeAttempts.length === 1 &&
      routeAttempts[0]?.provider === "openrouter" &&
      routeAttempts[0]?.model === RUNTIME_MODEL_ID &&
      routeAttempts[0]?.isByok === true &&
      routeAttempts[0]?.reason === "selected" &&
      routeAttempts[0]?.status === 200,
    "usage_event_persists_exact_runtime_catalog_server_fact",
    { event, route_attempts: routeAttempts },
  );

  const billingAfter = await readBillingFact(userId);
  const generationLedger = await db
    .select({ externalId: creditLedger.externalId, id: creditLedger.id })
    .from(creditLedger)
    .where(eq(creditLedger.usageEventId, generationId));
  const externalDebit = await db
    .select({ id: creditLedger.id })
    .from(creditLedger)
    .where(eq(creditLedger.externalId, `usage:${generationId}:debit`));
  assert(
    billingAfter.balanceMicroUsd === billingBefore.balanceMicroUsd &&
      billingAfter.debitCount === billingBefore.debitCount &&
      billingAfter.debitSum === billingBefore.debitSum &&
      billingAfter.ledgerCount === billingBefore.ledgerCount &&
      generationLedger.length === 0 &&
      externalDebit.length === 0,
    "external_byok_usage_never_mutates_platform_wallet_or_ledger",
    { after: billingAfter, before: billingBefore },
  );

  const sessionCredential = await createProviderCredentialForUser(userId, {
    name: "OpenRouter session catalog smoke",
    provider: "openrouter",
    providerKey: "fixture-openrouter-user-key",
    workspaceId,
  });
  if ("error" in sessionCredential) throw new Error(sessionCredential.error);
  sessionCredentialId = sessionCredential.id;
  const expandedSessionCatalog = await listSessionModels(cookie);
  assert(
    expandedSessionCatalog.response.ok &&
      expandedSessionCatalog.source === "session_byok" &&
      expandedSessionCatalog.ids.length ===
        EXPECTED_STATIC_MODELS + EXPECTED_REMOTE_MODELS &&
      expandedSessionCatalog.ids.includes(RUNTIME_MODEL_ID),
    "workspace_byok_expands_authenticated_session_catalog",
    {
      count: expandedSessionCatalog.ids.length,
      runtime_model_present:
        expandedSessionCatalog.ids.includes(RUNTIME_MODEL_ID),
      source: expandedSessionCatalog.source,
      status: expandedSessionCatalog.response.status,
    },
  );

  const finalStats = await readProviderStats(fakeProviderOrigin);
  const catalogRequests = finalStats.request_log.filter(
    (entry) => entry.path === "/v1/models/user",
  );
  const chatRequests = finalStats.request_log.filter(
    (entry) => entry.path === "/v1/chat/completions",
  );
  assert(
    finalStats.catalog_dispatches === 2 &&
      finalStats.chat_dispatches === 1 &&
      catalogRequests.length === 2 &&
      chatRequests.length === 1,
    "controlled_upstream_observes_scoped_and_session_catalog_dispatches",
    finalStats,
  );
} catch (error) {
  assert(false, "openrouter_runtime_catalog_unhandled_error", {
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  if (credentialId) {
    await db
      .delete(providerCredential)
      .where(eq(providerCredential.id, credentialId))
      .catch(() => undefined);
  }
  if (sessionCredentialId) {
    await db
      .delete(providerCredential)
      .where(eq(providerCredential.id, sessionCredentialId))
      .catch(() => undefined);
  }
  if (cookie && keyLocator) {
    await fetch(`${baseUrl}/api/keys`, {
      body: JSON.stringify({ id: keyLocator }),
      headers: { cookie, "content-type": "application/json" },
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (userId) {
    await deleteFixtureUsers([userId])
      .catch(() => undefined);
  }
  await db
    .delete(verification)
    .where(eq(verification.identifier, authEmail))
    .catch(() => undefined);
  const residue = await readResidue();
  assert(
    Object.values(residue).every((value) => value === 0),
    "runtime_catalog_rows_are_removed",
    residue,
  );
}

const failed = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(
  `${JSON.stringify(
    {
      assertions,
      object: "openrouter_runtime_catalog_smoke",
      ready: failed.length === 0,
      status: failed.length === 0 ? "passed" : "failed",
      summary: {
        failed_assertions: failed.length,
        passed_assertions: assertions.length - failed.length,
        total_assertions: assertions.length,
      },
    },
    null,
    2,
  )}\n`,
);
if (failed.length > 0) process.exitCode = 1;

async function listUserModels() {
  const response = await fetch(`${baseUrl}/models/user`, {
    headers: { authorization: `Bearer ${plaintextKey}` },
  });
  const body = readRecord(await response.json());
  const data = Array.isArray(body.data) ? body.data.map(readRecord) : [];
  return { ids: data.map((model) => readString(model.id)), response };
}

async function listSessionModels(sessionCookie: string) {
  const response = await fetch(
    `${baseUrl}/api/models/callable?workspace_id=${encodeURIComponent(workspaceId)}`,
    { headers: sessionCookie ? { cookie: sessionCookie } : undefined },
  );
  const body = readRecord(await response.json());
  const data = Array.isArray(body.data) ? body.data.map(readRecord) : [];
  return {
    ids: data.map((model) => readString(model.id)),
    response,
    source: readString(body.source),
  };
}

async function readSessionUserId(sessionCookie: string) {
  const result = await fetchJson("/api/auth/get-session", {
    headers: { cookie: sessionCookie },
  });
  const id = readString(readRecord(result.body.user).id);
  assert(
    result.response.ok && Boolean(id),
    "authenticated_session_has_user_fact",
  );
  if (!id) throw new Error("authenticated user unavailable");
  return id;
}

async function fetchJson(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = readRecord(await response.json());
  return { body, response };
}

async function resetProviderFixture(origin: string) {
  const response = await fetch(`${origin}/__fixture/reset`, { method: "POST" });
  if (!response.ok) throw new Error("fake provider reset failed");
}

async function readProviderStats(origin: string) {
  const response = await fetch(`${origin}/__fixture/stats`);
  const body = readRecord(await response.json());
  return {
    catalog_dispatches: Number(body.catalog_dispatches ?? 0),
    chat_dispatches: Number(body.chat_completion_dispatches ?? 0),
    request_log: Array.isArray(body.request_log)
      ? body.request_log.map(readRecord)
      : [],
  };
}

async function readUsageEvent(id: string) {
  if (!id) return undefined;
  const [row] = await db
    .select({
      apiKeyId: usageEvent.apiKeyId,
      apiKeyName: usageEvent.apiKeyName,
      apiType: usageEvent.apiType,
      byokCredentialId: usageEvent.byokCredentialId,
      completionTokens: usageEvent.completionTokens,
      costMicroUsd: usageEvent.costMicroUsd,
      errorMessage: usageEvent.errorMessage,
      finishReason: usageEvent.finishReason,
      id: usageEvent.id,
      isByok: usageEvent.isByok,
      model: usageEvent.model,
      promptTokens: usageEvent.promptTokens,
      provider: usageEvent.provider,
      providerRequestId: usageEvent.providerRequestId,
      routeAttempts: usageEvent.routeAttempts,
      statusCode: usageEvent.statusCode,
      streamed: usageEvent.streamed,
      totalTokens: usageEvent.totalTokens,
      userId: usageEvent.userId,
      workspaceId: usageEvent.workspaceId,
    })
    .from(usageEvent)
    .where(eq(usageEvent.id, id))
    .limit(1);
  return row;
}

async function readBillingFact(ownerId: string) {
  const [wallet] = await db
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, ownerId))
    .limit(1);
  const ledger = await db
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      type: creditLedger.type,
    })
    .from(creditLedger)
    .where(eq(creditLedger.userId, ownerId));
  const debits = ledger.filter((row) => row.type === "debit");
  return {
    balanceMicroUsd: wallet?.balanceMicroUsd ?? Number.NaN,
    debitCount: debits.length,
    debitSum: debits.reduce((sum, row) => sum + row.amountMicroUsd, 0),
    ledgerCount: ledger.length,
  };
}

async function readResidue() {
  const countWhere = async (table: any, where: any) => {
    const [row] = await db.select({ value: count() }).from(table).where(where);
    return row?.value ?? 0;
  };
  return {
    account: userId ? await countWhere(account, eq(account.userId, userId)) : 0,
    api_key: apiKeyId ? await countWhere(apiKey, eq(apiKey.id, apiKeyId)) : 0,
    credit_ledger: userId
      ? await countWhere(creditLedger, eq(creditLedger.userId, userId))
      : 0,
    credit_wallet: userId
      ? await countWhere(creditWallet, eq(creditWallet.userId, userId))
      : 0,
    provider_credential: credentialId
      ? await countWhere(
          providerCredential,
          eq(providerCredential.id, credentialId),
        )
      : 0,
    session: userId ? await countWhere(session, eq(session.userId, userId)) : 0,
    usage_event: userId
      ? await countWhere(usageEvent, eq(usageEvent.userId, userId))
      : 0,
    user: userId ? await countWhere(user, eq(user.id, userId)) : 0,
    verification: await countWhere(
      verification,
      eq(verification.identifier, authEmail),
    ),
    workspace: workspaceId
      ? await countWhere(workspace, eq(workspace.id, workspaceId))
      : 0,
  };
}

function readRouteAttempts(value: string | null) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(readRecord) : [];
  } catch {
    return [];
  }
}

function readRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}
