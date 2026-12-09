import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";

import { and, count, eq, inArray } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import {
  account,
  apiKey,
  creditLedger,
  creditWallet,
  generationFeedback,
  providerCredential,
  session,
  usageEvent,
  user,
  verification,
  workspace,
} from "../../src/db/schema.ts";
import { createProviderCredentialForUser } from "../../src/lib/byok.server.ts";
import { grantCredits } from "../../src/lib/credits.server.ts";
import { getAuthCookie } from "./auth.ts";
import { withSmokeManagementKey } from "./api-keys.ts";
import { baseUrl, configureFetchProxy } from "./http.ts";

type Assertion = { name: string; passed: boolean; value?: unknown };
type RuntimeUsageEvent = {
  apiKeyId: string | null;
  apiType: string;
  byokCredentialId: string | null;
  cacheDiscountMicroUsd: number;
  cachedTokens: number;
  cacheWriteTokens: number;
  completionTokens: number;
  costMicroUsd: number | null;
  errorMessage: string | null;
  finishReason: string | null;
  id: string;
  isByok: boolean;
  model: string;
  promptTokens: number;
  provider: string;
  providerRequestId: string | null;
  routeAttempts: string | null;
  statusCode: string;
  streamed: boolean;
  totalTokens: number;
  userId: string | null;
  workspaceId: string | null;
};

const assertions: Array<Assertion> = [];
const fakeProviderOrigin = process.env.SMOKE_FAKE_PROVIDER_ORIGIN;
const credentialIds: Array<string> = [];
const authEmail = `smoke-responses-embeddings-${randomUUID()}@example.com`;
let apiKeyId = "";
let cookie = "";
let generationIds: Array<string> = [];
let userId = "";
let keyLocator = "";
let plaintextKey = "";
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
      name: `Responses embeddings BYOK runtime ${Date.now()}`,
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
  assert(Boolean(keyRow?.id), "workspace_api_key_resolves_db_fact");
  if (!keyRow) throw new Error("API key DB fact unavailable");
  apiKeyId = keyRow.id;

  const prioritized = await createCredential({
    isFallback: false,
    providerKey: "fixture-provider-key-fails",
    userId,
    workspaceId,
  });
  const fallback = await createCredential({
    isFallback: true,
    providerKey: "fixture-provider-fallback-key",
    userId,
    workspaceId,
  });
  await grantCredits({
    amountMicroUsd: 1_000_000,
    description: "Responses embeddings BYOK runtime credits",
    externalId: `smoke_responses_embeddings_byok_${randomUUID()}`,
    userId,
  });
  await fetch(`${fakeProviderOrigin}/__fixture/reset`, { method: "POST" });
  const byokBalanceBefore = await readWalletBalance(userId);

  const responses = await requestInference("/api/v1/responses", {
    input: "Verify controlled Responses BYOK routing.",
    model: "openai/gpt-4.1-mini",
  });
  const embeddings = await requestInference("/api/v1/embeddings", {
    input: "Verify controlled embeddings BYOK routing.",
    model: "openai/text-embedding-3-small",
  });

  assertSuccessfulFallback(responses, fallback.id, "responses");
  assertSuccessfulFallback(embeddings, fallback.id, "embeddings");

  const responseBody = readRecord(await responses.response.json());
  const embeddingBody = readRecord(await embeddings.response.json());
  assert(
    responseBody.object === "response" &&
      embeddingBody.object === "list" &&
      Array.isArray(embeddingBody.data),
    "controlled_provider_returns_real_surface_envelopes",
    {
      embeddings_object: embeddingBody.object,
      responses_object: responseBody.object,
    },
  );

  generationIds = [responses.generationId, embeddings.generationId].filter(
    (value): value is string => Boolean(value),
  );
  const events = await readUsageEvents(generationIds);
  const responsesEvent = events.find(
    (event) => event.id === responses.generationId,
  );
  const embeddingsEvent = events.find(
    (event) => event.id === embeddings.generationId,
  );
  assertUsageEvent(responsesEvent, {
    apiKeyId: keyRow.id,
    apiType: "completions",
    credentialId: fallback.id,
    requestIdPrefix: "fixture-openai-responses-",
    workspaceId,
  });
  assertUsageEvent(embeddingsEvent, {
    apiKeyId: keyRow.id,
    apiType: "embeddings",
    credentialId: fallback.id,
    requestIdPrefix: "fixture-openai-embeddings-",
    workspaceId,
  });
  assertPersistedAttempts(responsesEvent, [429, 503, 200], "responses_fallback");
  assertPersistedAttempts(
    embeddingsEvent,
    [429, 503, 200],
    "embeddings_fallback",
  );

  const [[debits], providerStats] = await Promise.all([
    db
      .select({ value: count() })
      .from(creditLedger)
      .where(
        and(eq(creditLedger.userId, userId), eq(creditLedger.type, "debit")),
      ),
    readProviderStats(fakeProviderOrigin),
  ]);
  const byokBalanceAfter = await readWalletBalance(userId);
  assert(
    (debits?.value ?? 0) === 0 && byokBalanceAfter === byokBalanceBefore,
    "successful_byok_requests_do_not_debit_shared_credits",
    {
      balance_after_micro_usd: byokBalanceAfter,
      balance_before_micro_usd: byokBalanceBefore,
      debit_count: debits?.value ?? 0,
    },
  );
  assertProviderSequence(providerStats, "/v1/responses", {
    aliases: ["prioritized", "shared", "fallback"],
    phase: "byok_fallback",
  });
  assertProviderSequence(providerStats, "/v1/embeddings", {
    aliases: ["prioritized", "shared", "fallback"],
    phase: "byok_fallback",
  });
  assert(
    providerStats.response_dispatches === 3 &&
      providerStats.embedding_dispatches === 3,
    "each_surface_dispatches_exactly_three_attempts",
    {
      embedding_dispatches: providerStats.embedding_dispatches,
      response_dispatches: providerStats.response_dispatches,
    },
  );

  assert(
    prioritized.id !== fallback.id,
    "prioritized_and_fallback_credentials_are_distinct",
  );

  await fetch(`${fakeProviderOrigin}/__fixture/reset`, { method: "POST" });
  const allFailureBalanceBefore = await readWalletBalance(userId);
  const allFailedResponses = await requestInference("/api/v1/responses", {
    input:
      "Trigger controlled Responses failure. [[fixture:all-candidates-fail]]",
    model: "openai/gpt-4.1-mini",
  });
  const allFailedEmbeddings = await requestInference("/api/v1/embeddings", {
    input:
      "Trigger controlled embeddings failure. [[fixture:all-candidates-fail]]",
    model: "openai/text-embedding-3-small",
  });
  const allFailedChat = await requestInference("/api/v1/chat/completions", {
    messages: [
      {
        content:
          "Trigger controlled Chat failure. [[fixture:all-candidates-fail]]",
        role: "user",
      },
    ],
    model: "openai/gpt-4.1-mini",
  });
  assertAllCandidatesFailure(allFailedResponses, fallback.id, {
    surface: "responses",
    upstreamModel: "gpt-4.1-mini",
  });
  assertAllCandidatesFailure(allFailedEmbeddings, fallback.id, {
    surface: "embeddings",
    upstreamModel: "text-embedding-3-small",
  });
  assertAllCandidatesFailure(allFailedChat, fallback.id, {
    surface: "chat",
    trace: [
      {
        byok: true,
        model: "gpt-4.1-mini",
        provider: "openai",
        reason: "rate_limited",
        status: 429,
      },
      {
        byok: false,
        model: "gpt-4.1-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 503,
      },
      {
        byok: true,
        model: "gpt-4.1-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 502,
      },
      {
        byok: true,
        model: "gpt-4o-mini",
        provider: "openai",
        reason: "rate_limited",
        status: 429,
      },
      {
        byok: false,
        model: "gpt-4o-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 503,
      },
      {
        byok: true,
        model: "gpt-4o-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 502,
      },
    ],
    upstreamModel: "gpt-4o-mini",
  });
  const allFailedResponsesBody = readRecord(
    await allFailedResponses.response.json(),
  );
  const allFailedEmbeddingsBody = readRecord(
    await allFailedEmbeddings.response.json(),
  );
  const allFailedChatBody = readRecord(await allFailedChat.response.json());
  assertPureErrorEnvelopes(
    allFailedResponsesBody,
    allFailedEmbeddingsBody,
    "all_candidates_failure",
  );
  assertAllCandidatesErrorEnvelope(allFailedResponsesBody, "responses");
  assertAllCandidatesErrorEnvelope(allFailedEmbeddingsBody, "embeddings");
  assertPureErrorEnvelope(allFailedChatBody, "chat_all_candidates_failure");
  assertAllCandidatesErrorEnvelope(allFailedChatBody, "chat");

  const allFailedGenerationIds = [
    allFailedResponses.generationId,
    allFailedEmbeddings.generationId,
    allFailedChat.generationId,
  ].filter((value): value is string => Boolean(value));
  generationIds.push(...allFailedGenerationIds);
  const allFailedEvents = await readUsageEvents(allFailedGenerationIds);
  assert(
    allFailedEvents.length === 3,
    "all_candidates_failures_persist_exactly_one_event_per_surface",
    { event_ids: allFailedEvents.map((event) => event.id) },
  );
  assertAllCandidatesFailedUsageEvent(
    allFailedEvents.find(
      (event) => event.id === allFailedResponses.generationId,
    ),
    {
      apiType: "completions",
      apiKeyId,
      credentialId: fallback.id,
      generationId: allFailedResponses.generationId,
      model: "openai/gpt-4.1-mini",
      userId,
      workspaceId,
    },
  );
  assertPersistedAttempts(
    allFailedEvents.find(
      (event) => event.id === allFailedResponses.generationId,
    ),
    [429, 503, 502],
    "responses_all_candidates_failure",
  );
  assertPersistedAttempts(
    allFailedEvents.find(
      (event) => event.id === allFailedEmbeddings.generationId,
    ),
    [429, 503, 502],
    "embeddings_all_candidates_failure",
  );
  await assertCanonicalTraceConsistency({
    event: allFailedEvents.find(
      (event) => event.id === allFailedResponses.generationId,
    ),
    generationId: allFailedResponses.generationId,
    phase: "responses_all_candidates_failure",
    response: allFailedResponses.response,
  });
  await assertCanonicalTraceConsistency({
    event: allFailedEvents.find(
      (event) => event.id === allFailedEmbeddings.generationId,
    ),
    generationId: allFailedEmbeddings.generationId,
    phase: "embeddings_all_candidates_failure",
    response: allFailedEmbeddings.response,
  });
  await assertCanonicalTraceConsistency({
    event: allFailedEvents.find(
      (event) => event.id === allFailedChat.generationId,
    ),
    generationId: allFailedChat.generationId,
    phase: "chat_all_candidates_failure",
    response: allFailedChat.response,
  });
  assertAllCandidatesFailedUsageEvent(
    allFailedEvents.find((event) => event.id === allFailedChat.generationId),
    {
      apiKeyId,
      apiType: "completions",
      credentialId: fallback.id,
      generationId: allFailedChat.generationId,
      model: "openai/gpt-4.1-mini",
      surface: "chat",
      userId,
      workspaceId,
    },
  );
  assertAllCandidatesFailedUsageEvent(
    allFailedEvents.find(
      (event) => event.id === allFailedEmbeddings.generationId,
    ),
    {
      apiType: "embeddings",
      apiKeyId,
      credentialId: fallback.id,
      generationId: allFailedEmbeddings.generationId,
      model: "openai/text-embedding-3-small",
      userId,
      workspaceId,
    },
  );
  const allFailureDebits = await readDebitRows(userId, allFailedGenerationIds);
  const allFailureLedgerRows = await readLedgerRows(
    userId,
    allFailedGenerationIds,
  );
  const allFailureBalanceAfter = await readWalletBalance(userId);
  assert(
    allFailureDebits.length === 0 &&
      allFailureLedgerRows.length === 0 &&
      allFailureBalanceAfter === allFailureBalanceBefore,
    "all_candidates_failures_do_not_debit_shared_credits",
    {
      balance_after_micro_usd: allFailureBalanceAfter,
      balance_before_micro_usd: allFailureBalanceBefore,
      debit_rows: allFailureDebits.length,
      ledger_rows: allFailureLedgerRows.length,
    },
  );
  const allFailureProviderStats = await readProviderStats(fakeProviderOrigin);
  assertProviderSequence(allFailureProviderStats, "/v1/responses", {
    aliases: ["prioritized", "shared", "fallback"],
    phase: "all_candidates_failure",
  });
  assertProviderSequence(allFailureProviderStats, "/v1/embeddings", {
    aliases: ["prioritized", "shared", "fallback"],
    phase: "all_candidates_failure",
  });
  assertProviderSequence(allFailureProviderStats, "/v1/chat/completions", {
    aliases: [
      "prioritized",
      "shared",
      "fallback",
      "prioritized",
      "shared",
      "fallback",
    ],
    phase: "all_candidates_failure",
  });

  await db
    .delete(providerCredential)
    .where(inArray(providerCredential.id, credentialIds));
  await fetch(`${fakeProviderOrigin}/__fixture/reset`, { method: "POST" });

  const sharedBalanceBefore = await readWalletBalance(userId);
  const sharedResponses = await requestInference("/api/v1/responses", {
    input: "Verify shared-credit Responses billing.",
    model: "openai/gpt-4.1-mini",
  });
  const sharedEmbeddings = await requestInference("/api/v1/embeddings", {
    input: "Verify shared-credit embeddings billing.",
    model: "openai/text-embedding-3-small",
  });
  assertSuccessfulShared(sharedResponses, "responses");
  assertSuccessfulShared(sharedEmbeddings, "embeddings");

  const sharedGenerationIds = [
    sharedResponses.generationId,
    sharedEmbeddings.generationId,
  ].filter((value): value is string => Boolean(value));
  generationIds.push(...sharedGenerationIds);
  const sharedEvents = await readUsageEvents(sharedGenerationIds);
  const sharedResponsesEvent = sharedEvents.find(
    (event) => event.id === sharedResponses.generationId,
  );
  const sharedEmbeddingsEvent = sharedEvents.find(
    (event) => event.id === sharedEmbeddings.generationId,
  );
  assertSharedUsageEvent(sharedResponsesEvent, {
    apiType: "completions",
    costMicroUsd: 13,
    generationId: sharedResponses.generationId,
  });
  assertSharedUsageEvent(sharedEmbeddingsEvent, {
    apiType: "embeddings",
    costMicroUsd: 1,
    generationId: sharedEmbeddings.generationId,
  });
  assertPersistedAttempts(sharedResponsesEvent, [200], "responses_shared_success");
  assertPersistedAttempts(
    sharedEmbeddingsEvent,
    [200],
    "embeddings_shared_success",
  );

  const sharedDebits = await readDebitRows(userId, sharedGenerationIds);
  const sharedBalanceAfter = await readWalletBalance(userId);
  assert(
    sharedDebits.length === 2 &&
      sharedDebits.some(
        (row) =>
          row.usageEventId === sharedResponses.generationId &&
          row.amountMicroUsd === -13 &&
          row.balanceAfterMicroUsd === sharedBalanceBefore - 13,
      ) &&
      sharedDebits.some(
        (row) =>
          row.usageEventId === sharedEmbeddings.generationId &&
          row.amountMicroUsd === -1 &&
          row.balanceAfterMicroUsd === sharedBalanceAfter,
      ),
    "shared_successes_create_one_exact_debit_per_generation",
    sharedDebits,
  );
  assert(
    sharedBalanceBefore - sharedBalanceAfter === 14 &&
      sharedResponses.response.headers.get("x-credits-balance-micro-usd") ===
        String(sharedBalanceBefore - 13) &&
      sharedEmbeddings.response.headers.get("x-credits-balance-micro-usd") ===
        String(sharedBalanceAfter),
    "shared_successes_reconcile_wallet_and_response_headers",
    {
      balance_after_micro_usd: sharedBalanceAfter,
      balance_before_micro_usd: sharedBalanceBefore,
      delta_micro_usd: sharedBalanceBefore - sharedBalanceAfter,
    },
  );
  const sharedProviderStats = await readProviderStats(fakeProviderOrigin);
  assertProviderSequence(sharedProviderStats, "/v1/responses", {
    aliases: ["shared"],
    phase: "shared_success",
  });
  assertProviderSequence(sharedProviderStats, "/v1/embeddings", {
    aliases: ["shared"],
    phase: "shared_success",
  });

  await fetch(`${fakeProviderOrigin}/__fixture/reset`, { method: "POST" });
  const failureBalanceBefore = await readWalletBalance(userId);
  const failedResponses = await requestInference("/api/v1/responses", {
    input: "Trigger controlled Responses shared provider failure.",
    model: "openai/gpt-4.1-mini",
  });
  const failedEmbeddings = await requestInference("/api/v1/embeddings", {
    input: "Trigger controlled embeddings shared provider failure.",
    model: "openai/text-embedding-3-small",
  });
  assertFinalSharedFailure(failedResponses, "responses");
  assertFinalSharedFailure(failedEmbeddings, "embeddings");
  const failedResponsesBody = readRecord(await failedResponses.response.json());
  const failedEmbeddingsBody = readRecord(
    await failedEmbeddings.response.json(),
  );
  assertPureErrorEnvelopes(
    failedResponsesBody,
    failedEmbeddingsBody,
    "shared_failure",
  );

  const failedGenerationIds = [
    failedResponses.generationId,
    failedEmbeddings.generationId,
  ].filter((value): value is string => Boolean(value));
  generationIds.push(...failedGenerationIds);
  const failedEvents = await readUsageEvents(failedGenerationIds);
  assertFailedUsageEvent(
    failedEvents.find((event) => event.id === failedResponses.generationId),
    {
      apiType: "completions",
      generationId: failedResponses.generationId,
    },
  );
  assertPersistedAttempts(
    failedEvents.find((event) => event.id === failedResponses.generationId),
    [503],
    "responses_final_failure",
  );
  assertPersistedAttempts(
    failedEvents.find((event) => event.id === failedEmbeddings.generationId),
    [503],
    "embeddings_final_failure",
  );
  assertFailedUsageEvent(
    failedEvents.find((event) => event.id === failedEmbeddings.generationId),
    {
      apiType: "embeddings",
      generationId: failedEmbeddings.generationId,
    },
  );
  const failedDebits = await readDebitRows(userId, failedGenerationIds);
  const failureBalanceAfter = await readWalletBalance(userId);
  assert(
    failedDebits.length === 0 && failureBalanceAfter === failureBalanceBefore,
    "final_provider_failures_do_not_debit_shared_credits",
    {
      balance_after_micro_usd: failureBalanceAfter,
      balance_before_micro_usd: failureBalanceBefore,
      debit_rows: failedDebits.length,
    },
  );
  const failedProviderStats = await readProviderStats(fakeProviderOrigin);
  assertProviderSequence(failedProviderStats, "/v1/responses", {
    aliases: ["shared"],
    phase: "final_failure",
  });
  assertProviderSequence(failedProviderStats, "/v1/embeddings", {
    aliases: ["shared"],
    phase: "final_failure",
  });

  await assertGenerationDetail({
    expectedStatuses: [429, 503, 200],
    generationId: responses.generationId,
    phase: "fallback_success",
  });
  await assertGenerationDetail({
    expectedStatuses: [200],
    generationId: sharedResponses.generationId,
    phase: "direct_success",
  });
  await assertGenerationDetail({
    expectedStatuses: [429, 503, 502],
    generationId: allFailedResponses.generationId,
    phase: "final_failure",
  });
  await assertGenerationFeedback(responses.generationId);
} catch (error) {
  assert(false, "responses_embeddings_billing_runtime_unhandled_error", {
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  if (credentialIds.length > 0) {
    await db
      .delete(providerCredential)
      .where(inArray(providerCredential.id, credentialIds))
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
  const cleanupRows = await Promise.all([
    userId
      ? db
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, userId))
          .limit(1)
      : Promise.resolve([]),
    userId
      ? db
          .select({ id: generationFeedback.id })
          .from(generationFeedback)
          .where(eq(generationFeedback.userId, userId))
          .limit(1)
      : Promise.resolve([]),
    credentialIds.length
      ? db
          .select({ id: providerCredential.id })
          .from(providerCredential)
          .where(inArray(providerCredential.id, credentialIds))
          .limit(1)
      : Promise.resolve([]),
    apiKeyId
      ? db
          .select({ id: apiKey.id })
          .from(apiKey)
          .where(eq(apiKey.id, apiKeyId))
          .limit(1)
      : Promise.resolve([]),
    generationIds.length
      ? db
          .select({ id: usageEvent.id })
          .from(usageEvent)
          .where(inArray(usageEvent.id, generationIds))
          .limit(1)
      : Promise.resolve([]),
    userId
      ? db
          .select({ id: creditLedger.id })
          .from(creditLedger)
          .where(eq(creditLedger.userId, userId))
          .limit(1)
      : Promise.resolve([]),
    userId
      ? db
          .select({ id: creditWallet.id })
          .from(creditWallet)
          .where(eq(creditWallet.userId, userId))
          .limit(1)
      : Promise.resolve([]),
    workspaceId
      ? db
          .select({ id: workspace.id })
          .from(workspace)
          .where(eq(workspace.id, workspaceId))
          .limit(1)
      : Promise.resolve([]),
    userId
      ? db
          .select({ id: session.id })
          .from(session)
          .where(eq(session.userId, userId))
          .limit(1)
      : Promise.resolve([]),
    userId
      ? db
          .select({ id: account.id })
          .from(account)
          .where(eq(account.userId, userId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select({ id: verification.id })
      .from(verification)
      .where(eq(verification.identifier, authEmail))
      .limit(1),
  ]);
  const residue = {
    account: cleanupRows[9].length,
    api_key: cleanupRows[3].length,
    credit_ledger: cleanupRows[5].length,
    credit_wallet: cleanupRows[6].length,
    generation_feedback: cleanupRows[1].length,
    provider_credential: cleanupRows[2].length,
    session: cleanupRows[8].length,
    usage_event: cleanupRows[4].length,
    user: cleanupRows[0].length,
    verification: cleanupRows[10].length,
    workspace: cleanupRows[7].length,
  };
  assert(
    Object.values(residue).every((count) => count === 0),
    "runtime_rows_are_removed",
    residue,
  );
}

const failed = assertions.filter((assertion) => !assertion.passed);
const result = {
  assertions,
  object: "responses_embeddings_billing_runtime_smoke",
  ready: failed.length === 0,
  status: failed.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
};
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (failed.length > 0) process.exitCode = 1;

async function createCredential(input: {
  isFallback: boolean;
  providerKey: string;
  userId: string;
  workspaceId: string;
}) {
  const result = await createProviderCredentialForUser(input.userId, {
    isFallback: input.isFallback,
    name: input.isFallback ? "Runtime fallback" : "Runtime prioritized",
    provider: "openai",
    providerKey: input.providerKey,
    workspaceId: input.workspaceId,
  });
  if ("error" in result) throw new Error(result.error);
  credentialIds.push(result.id);
  return result;
}

async function requestInference(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${baseUrl}${path}`, {
    body: JSON.stringify(body),
    headers: {
      authorization: `Bearer ${plaintextKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  return { generationId: response.headers.get("x-generation-id"), response };
}

async function assertGenerationDetail(input: {
  expectedStatuses: Array<number>;
  generationId: string | null;
  phase: string;
}) {
  if (!input.generationId) {
    assert(false, `${input.phase}_generation_detail_has_generation_id`);
    return;
  }

  const result = await fetchJson(
    `/api/v1/generation?id=${encodeURIComponent(input.generationId)}`,
    { headers: { authorization: `Bearer ${plaintextKey}` } },
  );
  const data = readRecord(result.body.data);
  const providerResponses = Array.isArray(data.provider_responses)
    ? data.provider_responses.map(readRecord)
    : [];
  const routeAttempts = Array.isArray(data.route_attempts)
    ? data.route_attempts.map(readRecord)
    : [];

  assert(
    result.response.ok &&
      data.id === input.generationId &&
      JSON.stringify(providerResponses.map((attempt) => attempt.status)) ===
        JSON.stringify(input.expectedStatuses) &&
      JSON.stringify(routeAttempts.map((attempt) => attempt.status)) ===
        JSON.stringify(input.expectedStatuses) &&
      routeAttempts.every(
        (attempt, index) =>
          attempt.provider === "openai" &&
          attempt.reason === routeAttemptReason(input.expectedStatuses[index]!),
      ),
    `${input.phase}_canonical_generation_detail_preserves_attempt_order`,
    {
      generation_id: data.id,
      provider_responses: providerResponses,
      route_attempts: routeAttempts,
      status: result.response.status,
    },
  );
}

async function assertCanonicalTraceConsistency(input: {
  event: RuntimeUsageEvent | undefined;
  generationId: string | null;
  phase: string;
  response: Response;
}) {
  const headerAttempts = readTrace(
    input.response.headers.get("x-gateway-route-attempts"),
  );
  const persistedAttempts = readTrace(input.event?.routeAttempts ?? null);
  const result = input.generationId
    ? await fetchJson(
        `/api/v1/generation?id=${encodeURIComponent(input.generationId)}`,
        { headers: { authorization: `Bearer ${plaintextKey}` } },
      )
    : null;
  const data = readRecord(result?.body.data);
  const generationAttempts = Array.isArray(data.route_attempts)
    ? data.route_attempts.map(readRecord)
    : [];

  assert(
    Boolean(input.generationId) &&
      result?.response.ok === true &&
      data.id === input.generationId &&
      JSON.stringify(headerAttempts) === JSON.stringify(persistedAttempts) &&
      JSON.stringify(persistedAttempts) === JSON.stringify(generationAttempts),
    `${input.phase}_header_db_generation_route_attempts_match_exactly`,
    {
      generation: generationAttempts,
      header: headerAttempts,
      persisted: persistedAttempts,
    },
  );
}

async function assertGenerationFeedback(generationId: string | null) {
  if (!generationId) {
    assert(false, "generation_feedback_has_generation_id");
    return;
  }

  const inferenceKeyResult = await fetchJson(
    "/api/v1/generation/feedback",
    {
      body: JSON.stringify({
        category: "incorrect_response",
        generation_id: generationId,
      }),
      headers: {
        authorization: `Bearer ${plaintextKey}`,
        "content-type": "application/json",
      },
      method: "POST",
    },
  );
  const inferenceError = readRecord(inferenceKeyResult.body.error);
  assert(
    inferenceKeyResult.response.status === 401 && inferenceError.code === 401,
    "canonical_feedback_rejects_inference_key",
    { error: inferenceError, status: inferenceKeyResult.response.status },
  );

  await withSmokeManagementKey(cookie, async (managementKey) => {
    const result = await fetchJson("/api/v1/generation/feedback", {
      body: JSON.stringify({
        category: "incorrect_response",
        comment: "  Controlled provider response needs a source citation.  ",
        generation_id: generationId,
      }),
      headers: {
        authorization: `Bearer ${managementKey.plaintextKey}`,
        "content-type": "application/json",
      },
      method: "POST",
    });
    const [row] = await db
      .select({
        category: generationFeedback.category,
        comment: generationFeedback.comment,
        generationId: generationFeedback.generationId,
        userId: generationFeedback.userId,
      })
      .from(generationFeedback)
      .where(
        and(
          eq(generationFeedback.generationId, generationId),
          eq(generationFeedback.userId, userId),
        ),
      )
      .limit(1);

    assert(
      result.response.ok &&
        readRecord(result.body.data).success === true &&
        row?.category === "incorrect_response" &&
        row.comment === "Controlled provider response needs a source citation." &&
        row.generationId === generationId &&
        row.userId === userId,
      "management_key_feedback_persists_real_generation_fact",
      {
        category: row?.category,
        generation_id: row?.generationId,
        status: result.response.status,
      },
    );
  });
}

function routeAttemptReason(status: number) {
  if (status >= 200 && status < 300) return "selected";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "upstream_error";
  return "terminal_error";
}

function assertSuccessfulFallback(
  result: { generationId: string | null; response: Response },
  credentialId: string,
  surface: string,
) {
  const trace = readTrace(
    result.response.headers.get("x-gateway-route-attempts"),
  );
  assert(
    result.response.ok &&
      Boolean(result.generationId) &&
      result.response.headers.get("x-gateway-byok") === "true" &&
      result.response.headers.get("x-gateway-byok-credential-id") ===
        credentialId &&
      result.response.headers.get("x-gateway-fallback-used") === "true" &&
      traceMatchesExpected(
        trace,
        [
          { byok: true, source: "prioritized", status: 429 },
          { byok: false, source: "shared", status: 503 },
          { byok: true, source: "fallback", status: 200 },
        ],
      ),
    `${surface}_uses_prioritized_shared_fallback_order`,
    {
      credential_id: result.response.headers.get(
        "x-gateway-byok-credential-id",
      ),
      generation_id: result.generationId,
      status: result.response.status,
      trace,
    },
  );
}

function assertSuccessfulShared(
  result: { generationId: string | null; response: Response },
  surface: string,
) {
  const trace = readTrace(
    result.response.headers.get("x-gateway-route-attempts"),
  );
  assert(
    result.response.ok &&
      Boolean(result.generationId) &&
      result.response.headers.get("x-gateway-byok") === null &&
      result.response.headers.get("x-gateway-byok-credential-id") === null &&
      result.response.headers.get("x-gateway-fallback-used") === "false" &&
      traceMatchesExpected(trace, [
        { byok: false, source: "shared", status: 200 },
      ]),
    `${surface}_shared_success_uses_platform_credits`,
    {
      generation_id: result.generationId,
      status: result.response.status,
      trace,
    },
  );
}

function assertFinalSharedFailure(
  result: { generationId: string | null; response: Response },
  surface: string,
) {
  const trace = readTrace(
    result.response.headers.get("x-gateway-route-attempts"),
  );
  assert(
    result.response.status === 503 &&
      Boolean(result.generationId) &&
      result.response.headers.get("x-gateway-byok") === null &&
      result.response.headers.get("x-credits-balance-micro-usd") === null &&
      traceMatchesExpected(trace, [
        { byok: false, source: "shared", status: 503 },
      ]),
    `${surface}_final_shared_failure_is_not_billed`,
    {
      generation_id: result.generationId,
      status: result.response.status,
      trace,
    },
  );
}

function assertAllCandidatesFailure(
  result: { generationId: string | null; response: Response },
  fallbackCredentialId: string,
  expected: {
    surface: string;
    trace?: Array<Record<string, unknown>>;
    upstreamModel: string;
  },
) {
  const trace = readTrace(
    result.response.headers.get("x-gateway-route-attempts"),
  );
  const expectedTrace = expected.trace ?? [
    { byok: true, source: "prioritized", status: 429 },
    { byok: false, source: "shared", status: 503 },
    { byok: true, source: "fallback", status: 502 },
  ];
  assert(
    result.response.status === 502 &&
      Boolean(result.generationId) &&
      result.response.headers.get("x-generation-id") === result.generationId &&
      result.response.headers.get("x-gateway-provider") === "openai" &&
      result.response.headers.get("x-gateway-upstream-model") ===
        expected.upstreamModel &&
      result.response.headers.get("x-upstream-provider") === "OpenAI" &&
      result.response.headers.get("x-upstream-status") === "502" &&
      result.response.headers.get("x-provider-attempts") === "1" &&
      result.response.headers.get("x-gateway-byok") === "true" &&
      result.response.headers.get("x-gateway-byok-credential-id") ===
        fallbackCredentialId &&
      result.response.headers.get("x-gateway-byok-credential-label") ===
        "fix...-key" &&
      result.response.headers.get("x-gateway-fallback-used") === "true" &&
      result.response.headers.get("x-credits-balance-micro-usd") === null &&
      traceMatchesExpected(trace, expectedTrace),
    `${expected.surface}_all_candidates_failure_preserves_final_fallback_fact`,
    {
      credential_id: result.response.headers.get(
        "x-gateway-byok-credential-id",
      ),
      generation_id: result.generationId,
      provider: result.response.headers.get("x-gateway-provider"),
      status: result.response.status,
      trace,
      upstream_model: result.response.headers.get("x-gateway-upstream-model"),
    },
  );
}

function assertAllCandidatesErrorEnvelope(
  body: Record<string, unknown>,
  surface: string,
) {
  const error = readRecord(body.error);
  if (surface === "responses") {
    assert(
      error.code === "server_error" &&
        error.message ===
          "The controlled fallback provider is unavailable." &&
        body.error_type === "provider_unavailable" &&
        body.metadata === null,
      `${surface}_all_candidates_failure_preserves_normalized_error`,
      { error, error_type: body.error_type, metadata: body.metadata },
    );
    return;
  }

  const metadata = readRecord(error.metadata);
  assert(
    error.code === "fixture_fallback_provider_unavailable" &&
      error.message === "The controlled fallback provider is unavailable." &&
      error.param === null &&
      error.type === "api_error" &&
      metadata.error_type === "provider_unavailable" &&
      metadata.provider_code === "fixture_fallback_provider_unavailable" &&
      metadata.retryable === true,
    `${surface}_all_candidates_failure_preserves_normalized_error`,
    { error },
  );
}

function traceMatchesExpected(
  trace: Array<Record<string, unknown>>,
  expected: Array<Record<string, unknown>>,
) {
  return (
    trace.length === expected.length &&
    trace.every((attempt, index) => {
      const expectedAttempt = expected[index]!;
      const expectedFieldsMatch = Object.entries(expectedAttempt).every(
        ([key, value]) =>
          (key === "byok"
            ? (attempt.byok ?? attempt.isByok)
            : attempt[key]) === value,
      );

      return (
        expectedFieldsMatch &&
        typeof attempt.latencyMs === "number" &&
        attempt.latencyMs >= 0 &&
        typeof attempt.providerAttempts === "number" &&
        attempt.providerAttempts >= 1 &&
        (Number(attempt.status) < 400 ||
          typeof attempt.errorType === "string") &&
        (attempt.status !== 429 || attempt.retryAfterSeconds === 7)
      );
    })
  );
}

function assertPureErrorEnvelopes(
  responsesBody: Record<string, unknown>,
  embeddingsBody: Record<string, unknown>,
  phase: string,
) {
  assert(
    JSON.stringify(Object.keys(responsesBody).sort()) ===
      JSON.stringify(["error", "error_type", "metadata"]) &&
      JSON.stringify(Object.keys(embeddingsBody).sort()) ===
        JSON.stringify(["error"]),
    `${phase}_preserves_pure_error_envelopes`,
    {
      embeddings_keys: Object.keys(embeddingsBody).sort(),
      responses_keys: Object.keys(responsesBody).sort(),
    },
  );
}

function assertPureErrorEnvelope(body: Record<string, unknown>, phase: string) {
  assert(
    JSON.stringify(Object.keys(body).sort()) === JSON.stringify(["error"]),
    `${phase}_preserves_pure_error_envelope`,
    { keys: Object.keys(body).sort() },
  );
}

function assertUsageEvent(
  event: RuntimeUsageEvent | undefined,
  expected: {
    apiKeyId: string;
    apiType: string;
    credentialId: string;
    requestIdPrefix: string;
    workspaceId: string;
  },
) {
  assert(
    event?.apiKeyId === expected.apiKeyId &&
      event.apiType === expected.apiType &&
      event.byokCredentialId === expected.credentialId &&
      event.isByok === true &&
      event.providerRequestId?.startsWith(expected.requestIdPrefix) === true &&
      event.statusCode === "200" &&
      event.costMicroUsd !== null &&
      Number.isSafeInteger(event.costMicroUsd) &&
      event.costMicroUsd >= 0 &&
      event.workspaceId === expected.workspaceId,
    `${expected.apiType}_usage_event_matches_final_byok_attempt`,
    event,
  );
}

function assertPersistedAttempts(
  event: RuntimeUsageEvent | undefined,
  expectedStatuses: Array<number>,
  phase: string,
) {
  const attempts = readTrace(event?.routeAttempts ?? null);
  assert(
    attempts.length === expectedStatuses.length &&
      attempts.every(
        (attempt, index) =>
          attempt.model === event?.model &&
          attempt.provider === "openai" &&
          attempt.status === expectedStatuses[index] &&
          attempt.reason === routeAttemptReason(expectedStatuses[index]!) &&
          typeof attempt.latencyMs === "number" &&
          attempt.latencyMs >= 0 &&
          typeof attempt.providerAttempts === "number" &&
          attempt.providerAttempts >= 1 &&
          (attempt.status < 400 ||
            typeof attempt.errorType === "string") &&
          (attempt.status !== 429 || attempt.retryAfterSeconds === 7),
      ),
    `${phase}_persists_ordered_generation_route_attempts_with_provider_diagnostics`,
    attempts,
  );
}

function assertSharedUsageEvent(
  event: RuntimeUsageEvent | undefined,
  expected: {
    apiType: string;
    costMicroUsd: number;
    generationId: string | null;
  },
) {
  assert(
    event?.id === expected.generationId &&
      event.apiType === expected.apiType &&
      event.byokCredentialId === null &&
      event.isByok === false &&
      event.statusCode === "200" &&
      event.costMicroUsd !== null &&
      event.costMicroUsd === expected.costMicroUsd &&
      event.errorMessage === null,
    `${expected.apiType}_shared_usage_event_matches_billing_fact`,
    event,
  );
}

function assertFailedUsageEvent(
  event: RuntimeUsageEvent | undefined,
  expected: { apiType: string; generationId: string | null },
) {
  assert(
    event?.id === expected.generationId &&
      event.apiType === expected.apiType &&
      event.byokCredentialId === null &&
      event.isByok === false &&
      event.statusCode === "503" &&
      event.promptTokens === 0 &&
      event.completionTokens === 0 &&
      event.totalTokens === 0 &&
      event.costMicroUsd === 0 &&
      event.errorMessage ===
        "The controlled shared provider credential is unavailable.",
    `${expected.apiType}_failed_usage_event_preserves_zero_cost_fact`,
    event,
  );
}

function assertAllCandidatesFailedUsageEvent(
  event: RuntimeUsageEvent | undefined,
  expected: {
    apiKeyId: string;
    apiType: string;
    credentialId: string;
    generationId: string | null;
    model: string;
    surface?: string;
    userId: string;
    workspaceId: string;
  },
) {
  assert(
    event?.id === expected.generationId &&
      event.apiKeyId === expected.apiKeyId &&
      event.apiType === expected.apiType &&
      event.byokCredentialId === expected.credentialId &&
      event.isByok === true &&
      event.model === expected.model &&
      event.provider === "openai" &&
      event.statusCode === "502" &&
      event.promptTokens === 0 &&
      event.completionTokens === 0 &&
      event.totalTokens === 0 &&
      event.cachedTokens === 0 &&
      event.cacheWriteTokens === 0 &&
      event.cacheDiscountMicroUsd === 0 &&
      // A dispatched BYOK embedding failure has no usage evidence. Other
      // surfaces retain their existing zero-cost accounting contract here.
      event.costMicroUsd === (expected.apiType === "embeddings" ? null : 0) &&
      event.finishReason === null &&
      event.streamed === false &&
      event.providerRequestId === null &&
      event.userId === expected.userId &&
      event.workspaceId === expected.workspaceId &&
      event.errorMessage === "The controlled fallback provider is unavailable.",
    `${expected.surface ?? expected.apiType}_all_candidates_failed_usage_matches_final_fallback`,
    event,
  );
}

async function readUsageEvents(ids: Array<string>) {
  if (ids.length === 0) return [];
  return db
    .select({
      apiKeyId: usageEvent.apiKeyId,
      apiType: usageEvent.apiType,
      byokCredentialId: usageEvent.byokCredentialId,
      cacheDiscountMicroUsd: usageEvent.cacheDiscountMicroUsd,
      cachedTokens: usageEvent.cachedTokens,
      cacheWriteTokens: usageEvent.cacheWriteTokens,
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
    .where(inArray(usageEvent.id, ids));
}

async function readDebitRows(ownerId: string, ids: Array<string>) {
  if (ids.length === 0) return [];
  return db
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
      usageEventId: creditLedger.usageEventId,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, ownerId),
        eq(creditLedger.type, "debit"),
        inArray(creditLedger.usageEventId, ids),
      ),
    );
}

async function readLedgerRows(ownerId: string, ids: Array<string>) {
  if (ids.length === 0) return [];
  return db
    .select({
      type: creditLedger.type,
      usageEventId: creditLedger.usageEventId,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, ownerId),
        inArray(creditLedger.usageEventId, ids),
      ),
    );
}

async function readWalletBalance(ownerId: string) {
  const [wallet] = await db
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, ownerId))
    .limit(1);
  if (!wallet) throw new Error("credit wallet unavailable");
  return wallet.balanceMicroUsd;
}

async function readProviderStats(origin: string) {
  const response = await fetch(`${origin}/__fixture/stats`);
  const body = readRecord(await response.json());
  return {
    embedding_dispatches: Number(body.embedding_dispatches ?? 0),
    request_log: Array.isArray(body.request_log)
      ? body.request_log.map(readRecord)
      : [],
    response_dispatches: Number(body.response_dispatches ?? 0),
  };
}

function assertProviderSequence(
  stats: { request_log: Array<Record<string, unknown>> },
  path: string,
  expected: { aliases: Array<string>; phase: string },
) {
  const aliases = stats.request_log
    .filter((entry) => entry.path === path)
    .map((entry) => entry.credential_alias);
  assert(
    JSON.stringify(aliases) === JSON.stringify(expected.aliases),
    `${expected.phase}_${path.replaceAll("/", "_")}_authorization_sequence_is_exact`,
    aliases,
  );
}

async function readSessionUserId(authCookie: string) {
  const session = await fetchJson("/api/auth/get-session", {
    headers: { cookie: authCookie },
  });
  const id = readString(readRecord(session.body.user).id);
  if (!session.response.ok || !id) throw new Error("session user unavailable");
  return id;
}

async function fetchJson(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = readRecord(await response.json());
  return { body, response };
}

function readTrace(value: string | null) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}
