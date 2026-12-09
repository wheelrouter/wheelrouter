import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { createHash, randomUUID } from "node:crypto";

import { and, count, eq, inArray, isNull } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import {
  apiKey,
  creditLedger,
  session,
  usageEvent,
  user,
} from "../../src/db/schema.ts";
import {
  readFusionResponseEvidence,
  sumFusionMeasuredCostMicroUsd,
} from "../../src/lib/fusion/response-evidence.ts";
import {
  type FusionMessage,
  runFusionOrchestration,
} from "../../src/lib/fusion/run-fusion.ts";
import {
  FIRST_PARTY_CHAT_KEY_NAME,
  RETIRED_CHAT_PLATFORM_KEY_NAME,
} from "../../src/lib/chat-key.server.ts";
import { getAuthCookie } from "./auth.ts";
import { baseUrl } from "./http.ts";

type Assertion = { name: string; passed: boolean; value?: unknown };

const emitJson = process.argv.includes("--json");
const fakeProviderOrigin = process.env.SMOKE_FAKE_PROVIDER_ORIGIN;
const assertions: Array<Assertion> = [];
const models = ["openai/gpt-4.1-mini", "openai/gpt-4.1"];
const fuser = "openai/gpt-4o-mini";
let cookie = "";
let userId = "";
let internalKeyId = "";
let generationIds: Array<string> = [];

try {
  assert(Boolean(fakeProviderOrigin), "fake_provider_origin_present");
  if (!fakeProviderOrigin) throw new Error("fake provider origin unavailable");

  await fetch(`${fakeProviderOrigin}/__fixture/reset`, { method: "POST" });
  const unauthorizedDispatchesBefore = await readProviderDispatches();
  const unauthorized = await fetch(`${baseUrl}/api/chat/completions`, {
    body: JSON.stringify({
      messages: [{ content: "Unauthorized Fusion probe", role: "user" }],
      model: models[0],
      stream: false,
    }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  const unauthorizedBody = readRecord(await unauthorized.json());
  const unauthorizedDispatchesAfter = await readProviderDispatches();
  assert(
    unauthorized.status === 401 &&
      readString(readRecord(unauthorizedBody.error).code) === "invalid_session" &&
      unauthorizedDispatchesAfter === unauthorizedDispatchesBefore,
    "fusion_cookie_endpoint_rejects_missing_session_without_dispatch",
    {
      provider_dispatch_delta:
        unauthorizedDispatchesAfter - unauthorizedDispatchesBefore,
      status: unauthorized.status,
    },
  );

  cookie = await getAuthCookie({});
  userId = await readSessionUserId(cookie);
  const retiredRouteDispatchesBefore = await readProviderDispatches();
  const retiredRouteResponse = await fetch(`${baseUrl}/api/chat/session-key`, {
    headers: { cookie },
  });
  const retiredRouteDispatchesAfter = await readProviderDispatches();
  assert(
    retiredRouteResponse.status === 404 &&
      retiredRouteDispatchesAfter === retiredRouteDispatchesBefore,
    "fusion_plaintext_session_key_route_is_retired",
    {
      provider_dispatch_delta:
        retiredRouteDispatchesAfter - retiredRouteDispatchesBefore,
      status: retiredRouteResponse.status,
    },
  );

  const readiness = await fetchJson("/api/keys", { headers: { cookie } });
  const workspaceId = readString(readRecord(readiness.body.default_workspace).id);
  assert(readiness.response.ok && Boolean(workspaceId), "fusion_workspace_ready", {
      status: readiness.response.status,
      workspace_id: workspaceId,
  });
  if (!workspaceId) throw new Error("default workspace unavailable");

  const retiredPlaintextKey = `sk-agw_${randomUUID()}`;
  const retiredKeyId = randomUUID();
  await db.insert(apiKey).values({
    id: retiredKeyId,
    keyHash: createHash("sha256").update(retiredPlaintextKey).digest("hex"),
    keyLast4: retiredPlaintextKey.slice(-4),
    keyPrefix: retiredPlaintextKey.slice(0, 12),
    name: RETIRED_CHAT_PLATFORM_KEY_NAME,
    requestsPerMinute: 240,
    userId,
    workspaceId,
  });
  const retiredDispatchesBefore = await readProviderDispatches();
  const retiredResponse = await fetch(`${baseUrl}/v1/chat/completions`, {
    body: JSON.stringify({
      messages: [{ content: "Retired browser key probe", role: "user" }],
      model: models[0],
      stream: false,
    }),
    headers: {
      authorization: `Bearer ${retiredPlaintextKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  const retiredBody = readRecord(await retiredResponse.json());
  const retiredDispatchesAfter = await readProviderDispatches();
  const [retiredKeyFact] = await db
    .select({ lastUsedAt: apiKey.lastUsedAt })
    .from(apiKey)
    .where(eq(apiKey.id, retiredKeyId))
    .limit(1);
  assert(
    retiredResponse.status === 401 &&
      readString(readRecord(retiredBody.error).code) === "invalid_api_key" &&
      retiredKeyFact?.lastUsedAt === null &&
      retiredDispatchesAfter === retiredDispatchesBefore,
    "fusion_retired_browser_key_is_rejected_without_dispatch",
    {
      provider_dispatch_delta:
        retiredDispatchesAfter - retiredDispatchesBefore,
      last_used_at: retiredKeyFact?.lastUsedAt,
      status: retiredResponse.status,
    },
  );

  const balance = await fetchJson("/api/chat/balance", {
    headers: { cookie },
  });
  assert(
    balance.response.ok &&
      Number(balance.body.balance_micro_usd ?? 0) > 0,
    "fusion_credit_wallet_initialized",
    {
      balance_micro_usd: balance.body.balance_micro_usd,
      status: balance.response.status,
    },
  );

  const hiddenKeysBefore = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(
      and(
        eq(apiKey.userId, userId),
        eq(apiKey.name, FIRST_PARTY_CHAT_KEY_NAME),
        isNull(apiKey.revokedAt),
      ),
    );
  assert(
    hiddenKeysBefore.length === 0,
    "fusion_hidden_key_is_created_only_on_first_request",
    { active_hidden_keys: hiddenKeysBefore.length },
  );

  const dispatchesBefore = await readProviderDispatches();
  const result = await runFusionOrchestration({
    callModel: callFusionModel,
    fuser,
    models,
    prompt: `Compare runtime evidence ${randomUUID()}`,
  });
  const dispatchesAfter = await readProviderDispatches();
  const executions = [...result.candidates, ...(result.fused ? [result.fused] : [])];
  generationIds = executions
    .map((execution) => execution.evidence?.generationId)
    .filter((id): id is string => Boolean(id));

  assert(
    result.candidates.length === models.length &&
      result.candidates.every((candidate) => candidate.content && !candidate.error) &&
      Boolean(result.fused?.content) &&
      !result.fused?.error,
    "fusion_candidates_and_fuser_succeed",
    { candidates: result.candidates.length, fused: Boolean(result.fused?.content) },
  );
  assert(
    dispatchesAfter - dispatchesBefore === models.length + 1,
    "fusion_provider_dispatches_match_fanout_and_fuser",
    { provider_dispatch_delta: dispatchesAfter - dispatchesBefore },
  );
  assert(
    generationIds.length === models.length + 1 &&
      new Set(generationIds).size === generationIds.length &&
      executions.every(
        (execution) =>
          execution.evidence?.statusCode === 200 &&
          typeof execution.evidence.usage?.costMicroUsd === "number",
      ),
    "fusion_exposes_distinct_generation_and_cost_evidence",
    { generation_ids: generationIds },
  );

  const hiddenKeys = await db
    .select({
      disabledAt: apiKey.disabledAt,
      expiresAt: apiKey.expiresAt,
      id: apiKey.id,
      keyHash: apiKey.keyHash,
      keyPrefix: apiKey.keyPrefix,
      revokedAt: apiKey.revokedAt,
      workspaceId: apiKey.workspaceId,
    })
    .from(apiKey)
    .where(
      and(
        eq(apiKey.userId, userId),
        eq(apiKey.name, FIRST_PARTY_CHAT_KEY_NAME),
        isNull(apiKey.revokedAt),
      ),
    );
  const [hiddenKey] = hiddenKeys;
  internalKeyId = hiddenKey?.id ?? "";
  assert(
    hiddenKeys.length === 1 &&
      hiddenKey?.workspaceId === workspaceId &&
      hiddenKey.disabledAt === null &&
      hiddenKey.revokedAt === null &&
      (hiddenKey.expiresAt === null || hiddenKey.expiresAt > new Date()),
    "fusion_uses_one_active_workspace_hidden_key",
    {
      active_hidden_keys: hiddenKeys.length,
      workspace_id: hiddenKey?.workspaceId,
    },
  );
  if (!internalKeyId) throw new Error("Fusion hidden key DB fact unavailable");

  const visibleKeys = await fetchJson("/api/keys", { headers: { cookie } });
  const visibleKeyJson = JSON.stringify(visibleKeys.body);
  assert(
    visibleKeys.response.ok &&
      !visibleKeyJson.includes(FIRST_PARTY_CHAT_KEY_NAME) &&
      !visibleKeyJson.includes(internalKeyId) &&
      !visibleKeyJson.includes(hiddenKey.keyHash) &&
      !visibleKeyJson.includes(hiddenKey.keyPrefix),
    "fusion_hidden_key_is_absent_from_key_management",
    { status: visibleKeys.response.status },
  );

  const usageRows = await db
    .select({
      apiKeyId: usageEvent.apiKeyId,
      costMicroUsd: usageEvent.costMicroUsd,
      id: usageEvent.id,
      model: usageEvent.model,
      provider: usageEvent.provider,
    })
    .from(usageEvent)
    .where(inArray(usageEvent.id, generationIds));
  const debitRows = await db
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      usageEventId: creditLedger.usageEventId,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, userId),
        eq(creditLedger.type, "debit"),
        inArray(creditLedger.usageEventId, generationIds),
      ),
    );
  assert(
    usageRows.length === generationIds.length &&
      usageRows.every((row) => row.apiKeyId === internalKeyId) &&
      debitRows.length === generationIds.length &&
      new Set(debitRows.map((row) => row.usageEventId)).size === generationIds.length,
    "fusion_generations_link_usage_and_unique_debits",
    { debit_count: debitRows.length, usage_count: usageRows.length },
  );
  const expectedModels = [...models, fuser].sort();
  const persistedModels = usageRows.map((row) => row.model).sort();
  const evidenceCosts = new Map(
    executions.map((execution) => [
      execution.evidence?.generationId,
      execution.evidence?.usage?.costMicroUsd,
    ]),
  );
  assert(
    JSON.stringify(persistedModels) === JSON.stringify(expectedModels) &&
      usageRows.every(
        (row) =>
          row.provider === "openai" &&
          row.costMicroUsd === evidenceCosts.get(row.id),
      ),
    "fusion_activity_models_and_costs_match_executions",
    { models: persistedModels },
  );
  const measuredCostMicroUsd = sumFusionMeasuredCostMicroUsd(
    executions.map((execution) => execution.evidence),
  );
  const usageCostMicroUsd = usageRows.reduce(
    (total, row) => total + requireKnownCost(row.costMicroUsd),
    0,
  );
  const debitCostMicroUsd = -debitRows.reduce(
    (total, row) => total + row.amountMicroUsd,
    0,
  );
  assert(
    measuredCostMicroUsd > 0 &&
      usageCostMicroUsd === measuredCostMicroUsd &&
      debitCostMicroUsd === measuredCostMicroUsd,
    "fusion_measured_cost_reconciles_usage_and_debits",
    {
      debit_cost_micro_usd: debitCostMicroUsd,
      measured_cost_micro_usd: measuredCostMicroUsd,
      usage_cost_micro_usd: usageCostMicroUsd,
    },
  );

  const recoveryDispatchesBefore = await readProviderDispatches();
  const recoveryResult = await runFusionOrchestration({
    callModel: callFusionModel,
    fuser,
    models,
    prompt: "Trigger controlled Fusion single-candidate 503.",
  });
  const recoveryDispatchesAfter = await readProviderDispatches();
  const recoveryExecutions = [
    ...recoveryResult.candidates,
    ...(recoveryResult.fused ? [recoveryResult.fused] : []),
  ];
  const recoveryGenerationIds = recoveryExecutions
    .map((execution) => execution.evidence?.generationId)
    .filter((id): id is string => Boolean(id));
  generationIds = [...generationIds, ...recoveryGenerationIds];
  const failedCandidate = recoveryResult.candidates.find(
    (candidate) => candidate.model === "openai/gpt-4.1",
  );
  const successfulCandidate = recoveryResult.candidates.find(
    (candidate) => candidate.model === "openai/gpt-4.1-mini",
  );
  assert(
    recoveryResult.candidates.length === models.length &&
      failedCandidate?.evidence?.statusCode === 503 &&
      Boolean(failedCandidate.error) &&
      !failedCandidate.content &&
      Boolean(successfulCandidate?.content) &&
      !successfulCandidate?.error &&
      Boolean(recoveryResult.fused?.content) &&
      !recoveryResult.fused?.error &&
      recoveryDispatchesAfter - recoveryDispatchesBefore === models.length + 1,
    "fusion_partial_failure_still_runs_fuser",
    {
      failed_model: failedCandidate?.model,
      fuser_status: recoveryResult.fused?.evidence?.statusCode,
      provider_dispatch_delta:
        recoveryDispatchesAfter - recoveryDispatchesBefore,
    },
  );
  assert(
    recoveryGenerationIds.length === models.length + 1 &&
      new Set(recoveryGenerationIds).size === recoveryGenerationIds.length,
    "fusion_partial_failure_exposes_all_generation_ids",
    { generation_ids: recoveryGenerationIds },
  );

  const recoveryUsageRows = await db
    .select({
      apiKeyId: usageEvent.apiKeyId,
      completionTokens: usageEvent.completionTokens,
      costMicroUsd: usageEvent.costMicroUsd,
      errorMessage: usageEvent.errorMessage,
      id: usageEvent.id,
      model: usageEvent.model,
      promptTokens: usageEvent.promptTokens,
      statusCode: usageEvent.statusCode,
      totalTokens: usageEvent.totalTokens,
    })
    .from(usageEvent)
    .where(inArray(usageEvent.id, recoveryGenerationIds));
  const recoveryDebitRows = await db
    .select({ usageEventId: creditLedger.usageEventId })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, userId),
        eq(creditLedger.type, "debit"),
        inArray(creditLedger.usageEventId, recoveryGenerationIds),
      ),
    );
  const failedGenerationId = failedCandidate?.evidence?.generationId;
  const failedUsage = recoveryUsageRows.find(
    (row) => row.id === failedGenerationId,
  );
  assert(
    recoveryUsageRows.length === recoveryGenerationIds.length &&
      recoveryUsageRows.every((row) => row.apiKeyId === internalKeyId) &&
      failedUsage?.model === "openai/gpt-4.1" &&
      failedUsage.statusCode === "503" &&
      failedUsage.promptTokens === 0 &&
      failedUsage.completionTokens === 0 &&
      failedUsage.totalTokens === 0 &&
      failedUsage.costMicroUsd === 0 &&
      Boolean(failedUsage.errorMessage),
    "fusion_partial_failure_persists_zero_cost_usage",
    { failed_generation_id: failedGenerationId, failed_usage: failedUsage },
  );
  const debitedGenerationIds = new Set(
    recoveryDebitRows.map((row) => row.usageEventId),
  );
  assert(
    recoveryDebitRows.length === models.length &&
      !debitedGenerationIds.has(failedGenerationId ?? "") &&
      recoveryUsageRows
        .filter((row) => row.statusCode === "200")
        .every((row) => debitedGenerationIds.has(row.id)),
    "fusion_partial_failure_has_no_debit",
    {
      debit_count: recoveryDebitRows.length,
      failed_generation_id: failedGenerationId,
    },
  );

  const hardFailureDispatchesBefore = await readProviderDispatches();
  const hardFailureResult = await runFusionOrchestration({
    callModel: callFusionModel,
    fuser,
    models,
    prompt: "Trigger controlled Fusion all-panels failure.",
  });
  const hardFailureDispatchesAfter = await readProviderDispatches();
  const hardFailureGenerationIds = hardFailureResult.candidates
    .map((candidate) => candidate.evidence?.generationId)
    .filter((id): id is string => Boolean(id));
  generationIds = [...generationIds, ...hardFailureGenerationIds];
  assert(
    hardFailureResult.failureReason === "all_panels_failed" &&
      hardFailureResult.fused === null &&
      hardFailureResult.candidates.length === models.length &&
      hardFailureResult.candidates.every(
        (candidate) =>
          candidate.evidence?.statusCode === 503 &&
          Boolean(candidate.error) &&
          !candidate.content,
      ) &&
      hardFailureDispatchesAfter - hardFailureDispatchesBefore >= models.length,
    "fusion_all_panels_failed_is_typed",
    {
      failure_reason: hardFailureResult.failureReason,
      provider_dispatch_delta:
        hardFailureDispatchesAfter - hardFailureDispatchesBefore,
    },
  );
  assert(
    hardFailureGenerationIds.length === models.length &&
      new Set(hardFailureGenerationIds).size === hardFailureGenerationIds.length,
    "fusion_all_panels_failed_exposes_generation_ids",
    { generation_ids: hardFailureGenerationIds },
  );

  const hardFailureUsageRows = await db
    .select({
      costMicroUsd: usageEvent.costMicroUsd,
      errorMessage: usageEvent.errorMessage,
      id: usageEvent.id,
      model: usageEvent.model,
      statusCode: usageEvent.statusCode,
    })
    .from(usageEvent)
    .where(inArray(usageEvent.id, hardFailureGenerationIds));
  const hardFailureDebitRows = await db
    .select({ usageEventId: creditLedger.usageEventId })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, userId),
        eq(creditLedger.type, "debit"),
        inArray(creditLedger.usageEventId, hardFailureGenerationIds),
      ),
    );
  assert(
    hardFailureUsageRows.length === models.length &&
      JSON.stringify(hardFailureUsageRows.map((row) => row.model).sort()) ===
        JSON.stringify([...models].sort()) &&
      hardFailureUsageRows.every(
        (row) =>
          row.statusCode === "503" &&
          row.costMicroUsd === 0 &&
          Boolean(row.errorMessage),
      ),
    "fusion_all_panels_failed_persists_zero_cost_usage",
    { usage_rows: hardFailureUsageRows },
  );
  assert(
    hardFailureDebitRows.length === 0,
    "fusion_all_panels_failed_has_no_debit",
    { debit_count: hardFailureDebitRows.length },
  );

  const judgeFailureDispatchesBefore = await readProviderDispatches();
  const judgeFailureResult = await runFusionOrchestration({
    callModel: callFusionModel,
    fuser,
    models,
    prompt: "[[fixture:fusion:fuser-503]]",
  });
  const judgeFailureDispatchesAfter = await readProviderDispatches();
  const judgeFailureExecutions = [
    ...judgeFailureResult.candidates,
    ...(judgeFailureResult.fused ? [judgeFailureResult.fused] : []),
  ];
  const judgeFailureGenerationIds = judgeFailureExecutions
    .map((execution) => execution.evidence?.generationId)
    .filter((id): id is string => Boolean(id));
  generationIds = [...generationIds, ...judgeFailureGenerationIds];
  const failedJudgeGenerationId =
    judgeFailureResult.fused?.evidence?.generationId ?? "";
  assert(
    judgeFailureResult.failureReason === null &&
      judgeFailureResult.degradationReason === "judge_failed" &&
      judgeFailureResult.candidates.length === models.length &&
      judgeFailureResult.candidates.every(
        (candidate) => Boolean(candidate.content) && !candidate.error,
      ) &&
      judgeFailureResult.fused?.evidence?.statusCode === 503 &&
      Boolean(judgeFailureResult.fused.error) &&
      !judgeFailureResult.fused.content &&
      judgeFailureDispatchesAfter - judgeFailureDispatchesBefore >=
        models.length + 1,
    "fusion_judge_failure_preserves_candidates",
    {
      degradation_reason: judgeFailureResult.degradationReason,
      fuser_status: judgeFailureResult.fused?.evidence?.statusCode,
      provider_dispatch_delta:
        judgeFailureDispatchesAfter - judgeFailureDispatchesBefore,
    },
  );
  assert(
    judgeFailureGenerationIds.length === models.length + 1 &&
      new Set(judgeFailureGenerationIds).size ===
        judgeFailureGenerationIds.length &&
      Boolean(failedJudgeGenerationId),
    "fusion_judge_failure_exposes_all_generation_ids",
    { generation_ids: judgeFailureGenerationIds },
  );

  const judgeFailureUsageRows = await db
    .select({
      apiKeyId: usageEvent.apiKeyId,
      costMicroUsd: usageEvent.costMicroUsd,
      errorMessage: usageEvent.errorMessage,
      id: usageEvent.id,
      model: usageEvent.model,
      statusCode: usageEvent.statusCode,
    })
    .from(usageEvent)
    .where(inArray(usageEvent.id, judgeFailureGenerationIds));
  const judgeFailureDebitRows = await db
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      usageEventId: creditLedger.usageEventId,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, userId),
        eq(creditLedger.type, "debit"),
        inArray(creditLedger.usageEventId, judgeFailureGenerationIds),
      ),
    );
  const failedJudgeUsage = judgeFailureUsageRows.find(
    (row) => row.id === failedJudgeGenerationId,
  );
  const successfulJudgeCandidateIds = new Set(
    judgeFailureResult.candidates
      .map((candidate) => candidate.evidence?.generationId)
      .filter((id): id is string => Boolean(id)),
  );
  assert(
    judgeFailureUsageRows.length === models.length + 1 &&
      judgeFailureUsageRows.every((row) => row.apiKeyId === internalKeyId) &&
      failedJudgeUsage?.model === fuser &&
      failedJudgeUsage.statusCode === "503" &&
      failedJudgeUsage.costMicroUsd === 0 &&
      Boolean(failedJudgeUsage.errorMessage) &&
      judgeFailureUsageRows
        .filter((row) => successfulJudgeCandidateIds.has(row.id))
        .every((row) => row.statusCode === "200" && row.costMicroUsd !== null && row.costMicroUsd > 0),
    "fusion_judge_failure_persists_zero_cost_usage",
    {
      failed_generation_id: failedJudgeGenerationId,
      usage_rows: judgeFailureUsageRows,
    },
  );
  const judgeFailureDebitedIds = new Set(
    judgeFailureDebitRows.map((row) => row.usageEventId),
  );
  const judgeFailureUsageCost = judgeFailureUsageRows.reduce(
    (total, row) => total + requireKnownCost(row.costMicroUsd),
    0,
  );
  const judgeFailureDebitCost = -judgeFailureDebitRows.reduce(
    (total, row) => total + row.amountMicroUsd,
    0,
  );
  assert(
    judgeFailureDebitRows.length === models.length &&
      !judgeFailureDebitedIds.has(failedJudgeGenerationId) &&
      [...successfulJudgeCandidateIds].every((id) =>
        judgeFailureDebitedIds.has(id),
      ) &&
      judgeFailureDebitCost === judgeFailureUsageCost,
    "fusion_judge_failure_has_no_failed_judge_debit",
    {
      debit_count: judgeFailureDebitRows.length,
      debit_cost_micro_usd: judgeFailureDebitCost,
      usage_cost_micro_usd: judgeFailureUsageCost,
    },
  );
} catch (error) {
  assert(false, "fusion_runtime_unhandled_error", {
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  if (userId) {
    await deleteFixtureUsers([userId]).catch(() => undefined);
  }
  const [remainingUser] = userId
    ? await db.select({ value: count() }).from(user).where(eq(user.id, userId))
    : [{ value: 0 }];
  const [remainingSessions] = userId
    ? await db
        .select({ value: count() })
        .from(session)
        .where(eq(session.userId, userId))
    : [{ value: 0 }];
  const [remainingKeys] = userId
    ? await db
        .select({ value: count() })
        .from(apiKey)
        .where(eq(apiKey.userId, userId))
    : [{ value: 0 }];
  const [remainingUsage] = generationIds.length
    ? await db
        .select({ value: count() })
        .from(usageEvent)
        .where(inArray(usageEvent.id, generationIds))
    : [{ value: 0 }];
  const [remainingLedger] = userId
    ? await db
        .select({ value: count() })
        .from(creditLedger)
        .where(eq(creditLedger.userId, userId))
    : [{ value: 0 }];
  assert(
    remainingUser?.value === 0 &&
      remainingSessions?.value === 0 &&
      remainingKeys?.value === 0 &&
      remainingUsage?.value === 0 &&
      remainingLedger?.value === 0,
    "fusion_runtime_rows_are_removed",
    {
      api_keys: remainingKeys?.value,
      ledger_rows: remainingLedger?.value,
      sessions: remainingSessions?.value,
      usage_rows: remainingUsage?.value,
      users: remainingUser?.value,
    },
  );
}

const failed = assertions.filter((assertion) => !assertion.passed);
const result = {
  assertions,
  object: "fusion_runtime_smoke",
  ready: failed.length === 0,
  status: failed.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
};
process.stdout.write(`${emitJson ? JSON.stringify(result, null, 2) : result.status}\n`);
if (failed.length > 0) process.exitCode = 1;

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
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
  return Number(readRecord(await response.json()).chat_completion_dispatches ?? 0);
}

async function callFusionModel(model: string, messages: Array<FusionMessage>) {
  const response = await fetch(`${baseUrl}/api/chat/completions`, {
    body: JSON.stringify({
      max_tokens: 1024,
      messages,
      model,
      stream: false,
    }),
    headers: {
      cookie,
      "content-type": "application/json",
      "x-openrouter-metadata": "enabled",
      "x-openrouter-title": "WheelRouter Fusion Runtime",
    },
    method: "POST",
  });
  const body = (await response.json()) as Record<string, unknown>;
  const content = readString(
    readRecord(readRecord(readArray(body.choices)[0]).message).content,
  );
  return {
    content,
    evidence: readFusionResponseEvidence(response, body),
    error: response.ok && content ? null : `HTTP ${response.status}`,
    recovery: null,
  };
}

async function fetchJson(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = (await response.json()) as Record<string, unknown>;
  return { body, response };
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readArray(value: unknown): Array<unknown> {
  return Array.isArray(value) ? value : [];
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function requireKnownCost(costMicroUsd: number | null) {
  if (costMicroUsd === null) {
    throw new Error("Expected known usage cost for fusion settlement fixture");
  }
  return costMicroUsd;
}
