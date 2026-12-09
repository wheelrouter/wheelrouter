import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

import { and, eq, gte, or, sql } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import {
  apiKey,
  creditLedger,
  creditWallet,
  responseCacheEntry,
  usageEvent,
  userDataPolicy,
  workspace,
} from "../../src/db/schema.ts";
import {
  getBillingUsageAttributionForUser,
  sumWorkspaceSpendMicroUsd,
} from "../../src/lib/usage.server.ts";
import { getWorkspaceBudgetWindowStart } from "../../src/lib/workspace-budget.ts";
import { getAuthCookie } from "./auth.ts";
import { createSmokeManagementKeyRecord } from "./api-keys.ts";
import { baseUrl } from "./http.ts";

type Interval = "daily" | "weekly" | "monthly" | "lifetime";
type Assertion = { name: string; passed: boolean; value?: unknown };

const emitJson = process.argv.includes("--json");
const noArtifacts = process.argv.includes("--no-artifacts");
const fakeProviderOrigin = process.env.SMOKE_FAKE_PROVIDER_ORIGIN;
const checkedAt = new Date().toISOString();
const startedAt = new Date();
const assertions: Array<Assertion> = [];
const intervals: Array<Record<string, unknown>> = [];
let byokAccounting: Record<string, unknown> | null = null;
let keyByokAccounting: Record<string, unknown> | null = null;
let realByokAccounting: Record<string, unknown> | null = null;
let byokApiKeyFilterAccounting: Record<string, unknown> | null = null;
let byokFallbackAccounting: Record<string, unknown> | null = null;
let zdrCacheAccounting: Record<string, unknown> | null = null;
let cacheHitGateAccounting: Record<string, unknown> | null = null;
let streamingCacheAccounting: Record<string, unknown> | null = null;
let realByokCredentialId = "";
let cookie = "";
let userId = "";
let keyId = "";
let plaintextKey = "";
let secondKeyId = "";
let secondInternalKeyId = "";
let secondPlaintextKey = "";
let managementKeyId = "";
let managementPlaintextKey = "";
let memberCookie = "";
let memberKeyId = "";
let memberKeyLocator = "";
let memberPlaintextKey = "";
let memberUserId = "";
let workspaceId = "";
let isolatedWorkspaceId = "";
let originalBudgets: Record<string, number | null> | null = null;

try {
  assert(Boolean(fakeProviderOrigin), "fake_provider_origin_present");
  if (!fakeProviderOrigin) throw new Error("fake provider origin unavailable");
  cookie = await getAuthCookie({});
  userId = await readSessionUserId(cookie);
  const keyReadiness = await fetchJson("/api/keys", { headers: { cookie } });
  workspaceId = readString(readRecord(keyReadiness.body.default_workspace).id);
  assert(keyReadiness.response.ok && Boolean(workspaceId), "workspace_ready", {
    status: keyReadiness.response.status,
    workspace_id: workspaceId,
  });
  if (!keyReadiness.response.ok || !workspaceId) {
    throw new Error("default workspace unavailable");
  }

  const created = await fetchJson("/api/keys", {
    body: JSON.stringify({
      allowedModels: "openai/gpt-4.1-mini",
      name: `Workspace budget smoke ${Date.now()}`,
      requestsPerMinute: 60,
      workspaceId,
    }),
    headers: { cookie, "content-type": "application/json" },
    method: "POST",
  });
  keyId = readString(readRecord(created.body.created_key).id);
  plaintextKey = readString(created.body.plaintextKey);
  assert(
    created.response.ok && Boolean(keyId) && plaintextKey.startsWith("sk-agw"),
    "workspace_key_created",
    {
      key_id: keyId,
      status: created.response.status,
    },
  );

  if (!created.response.ok || !keyId || !plaintextKey.startsWith("sk-agw")) {
    throw new Error("workspace key creation failed");
  }

  const managementKey = await createSmokeManagementKeyRecord(cookie);
  managementKeyId = managementKey.id;
  managementPlaintextKey = managementKey.plaintextKey;
  assert(
    Boolean(managementKeyId) && managementPlaintextKey.startsWith("sk-agw"),
    "management_key_created_for_byok_control_plane",
    { key_id: managementKeyId },
  );

  memberCookie = await getAuthCookie({
    authEmail: `workspace-budget-member-${randomUUID()}@example.test`,
  });
  memberUserId = await readSessionUserId(memberCookie);
  const memberAdded = await fetchJson(`/workspaces/${workspaceId}/members/add`, {
    body: JSON.stringify({ user_ids: [memberUserId] }),
    headers: {
      authorization: `Bearer ${managementPlaintextKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  assert(
    memberAdded.response.ok && memberAdded.body.added_count === 1,
    "workspace_budget_member_added",
    {
      added_count: memberAdded.body.added_count ?? null,
      status: memberAdded.response.status,
    },
  );

  const memberKeyCreated = await fetchJson("/api/keys", {
    body: JSON.stringify({
      allowedModels: "openai/gpt-4.1-mini",
      name: `Workspace budget member ${Date.now()}`,
      requestsPerMinute: 20,
      workspaceId,
    }),
    headers: { cookie: memberCookie, "content-type": "application/json" },
    method: "POST",
  });
  memberKeyLocator = readString(memberKeyCreated.body.id);
  memberPlaintextKey = readString(memberKeyCreated.body.plaintextKey);
  const [memberKeyRow] = memberKeyLocator
    ? await db
        .select({ id: apiKey.id, workspaceId: apiKey.workspaceId })
        .from(apiKey)
        .where(eq(apiKey.keyHash, memberKeyLocator))
        .limit(1)
    : [];
  memberKeyId = memberKeyRow?.id ?? "";
  assert(
    memberKeyCreated.response.ok &&
      memberPlaintextKey.startsWith("sk-agw") &&
      Boolean(memberKeyId) &&
      memberKeyRow?.workspaceId === workspaceId,
    "workspace_budget_member_scoped_key_created",
    {
      status: memberKeyCreated.response.status,
      workspace_id: memberKeyRow?.workspaceId ?? null,
    },
  );
  const memberKeyIntrospection = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${memberPlaintextKey}` },
  });
  assert(memberKeyIntrospection.ok, "workspace_budget_member_wallet_initialized", {
    status: memberKeyIntrospection.status,
  });

  const isolatedWorkspaceCreated = await fetchJson("/api/v1/workspaces", {
    body: JSON.stringify({
      description: "Runtime isolation control for workspace budgets",
      name: `Workspace isolation ${Date.now()}`,
      slug: `workspace-isolation-${Date.now().toString(36)}`,
    }),
    headers: {
      authorization: `Bearer ${managementPlaintextKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  isolatedWorkspaceId = readString(
    readRecord(isolatedWorkspaceCreated.body.data).id,
  );
  assert(
    isolatedWorkspaceCreated.response.status === 201 &&
      Boolean(isolatedWorkspaceId),
    "isolated_workspace_created_via_management_api",
    {
      status: isolatedWorkspaceCreated.response.status,
      workspace_id: isolatedWorkspaceId,
    },
  );
  if (!isolatedWorkspaceId) {
    throw new Error("isolated workspace creation failed");
  }

  const secondCreated = await fetchJson("/api/v1/keys", {
    body: JSON.stringify({
      allowedModels: ["openai/gpt-4.1-mini"],
      canManageKeys: false,
      name: `Workspace budget filter smoke ${Date.now()}`,
      requestsPerMinute: 20,
      workspace_id: isolatedWorkspaceId,
    }),
    headers: {
      authorization: `Bearer ${managementPlaintextKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  const secondCreatedData = readRecord(secondCreated.body.data);
  secondKeyId = readString(secondCreatedData.hash);
  secondPlaintextKey = readString(secondCreated.body.key);
  assert(
    secondCreated.response.status === 201 &&
      Boolean(secondKeyId) &&
      secondPlaintextKey.startsWith("sk-agw") &&
      readString(secondCreatedData.workspace_id) === isolatedWorkspaceId,
    "byok_filter_platform_key_created",
    {
      key_id: secondKeyId,
      status: secondCreated.response.status,
      workspace_id: readString(secondCreatedData.workspace_id),
    },
  );
  if (
    !secondCreated.response.ok ||
    !secondKeyId ||
    !secondPlaintextKey.startsWith("sk-agw")
  ) {
    throw new Error("BYOK filter platform key creation failed");
  }

  const publicKeyLocator = keyId;
  const [firstKeyRow] = await db
    .select({ id: apiKey.id, keyHash: apiKey.keyHash })
    .from(apiKey)
    .where(
      or(eq(apiKey.id, publicKeyLocator), eq(apiKey.keyHash, publicKeyLocator)),
    )
    .limit(1);
  assert(
    Boolean(firstKeyRow?.id) && firstKeyRow?.keyHash === publicKeyLocator,
    "workspace_key_public_locator_resolves_db_fact",
    {
      internal_id: firstKeyRow?.id ?? null,
      public_locator: publicKeyLocator,
    },
  );
  if (!firstKeyRow?.id || !firstKeyRow.keyHash) {
    throw new Error("first API key DB fact unavailable");
  }
  keyId = firstKeyRow.id;

  const secondPublicKeyLocator = secondKeyId;
  const [secondKeyRow] = await db
    .select({
      id: apiKey.id,
      keyHash: apiKey.keyHash,
      workspaceId: apiKey.workspaceId,
    })
    .from(apiKey)
    .where(
      or(
        eq(apiKey.id, secondPublicKeyLocator),
        eq(apiKey.keyHash, secondPublicKeyLocator),
      ),
    )
    .limit(1);
  assert(
    Boolean(secondKeyRow?.id) &&
      secondKeyRow?.keyHash === secondPublicKeyLocator &&
      secondKeyRow?.workspaceId === isolatedWorkspaceId,
    "isolated_workspace_key_resolves_db_fact",
    {
      internal_id: secondKeyRow?.id ?? null,
      public_locator: secondPublicKeyLocator,
      workspace_id: secondKeyRow?.workspaceId ?? null,
    },
  );
  if (!secondKeyRow?.id || secondKeyRow.workspaceId !== isolatedWorkspaceId) {
    throw new Error("isolated workspace key DB fact unavailable");
  }
  secondInternalKeyId = secondKeyRow.id;

  const keyIntrospection = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${plaintextKey}` },
  });
  assert(keyIntrospection.ok, "credit_wallet_initialized", {
    status: keyIntrospection.status,
  });
  if (!keyIntrospection.ok)
    throw new Error("credit wallet initialization failed");

  const [workspaceRow] = await db
    .select({
      dailyBudgetMicroUsd: workspace.dailyBudgetMicroUsd,
      lifetimeBudgetMicroUsd: workspace.lifetimeBudgetMicroUsd,
      monthlyBudgetMicroUsd: workspace.monthlyBudgetMicroUsd,
      weeklyBudgetMicroUsd: workspace.weeklyBudgetMicroUsd,
    })
    .from(workspace)
    .where(and(eq(workspace.id, workspaceId), eq(workspace.userId, userId)))
    .limit(1);
  assert(Boolean(workspaceRow), "workspace_db_fact_found");
  if (!workspaceRow) throw new Error("workspace DB fact unavailable");
  originalBudgets = workspaceRow ? readBudgets(workspaceRow) : null;

  await resetProviderStats();
  const memberSharedSpendBefore = await sumWorkspaceSpendMicroUsd({
    since: getWorkspaceBudgetWindowStart("daily"),
    workspaceId,
  });
  const ownerBillingBefore = await getBillingUsageAttributionForUser(userId);
  const ownerWorkspaceBillingBefore =
    ownerBillingBefore.workspaces.find((row) => row.workspaceId === workspaceId)
      ?.totalCostMicroUsd ?? 0;
  await setOnlyBudget("daily", memberSharedSpendBefore + 100_000_000);
  const memberDispatchesBefore = await readProviderStats();
  const memberSuccessResponse = await requestCompletion(
    "member-exhausts-shared-budget",
    memberPlaintextKey,
  );
  const memberSuccessBody = (await memberSuccessResponse.json()) as Record<
    string,
    unknown
  >;
  const memberGenerationId =
    memberSuccessResponse.headers.get("x-generation-id") ??
    readString(memberSuccessBody.id);
  const memberDispatchesAfter = await readProviderStats();
  const [memberUsage] = memberGenerationId
    ? await db
        .select({
          apiKeyId: usageEvent.apiKeyId,
          costMicroUsd: usageEvent.costMicroUsd,
          userId: usageEvent.userId,
          workspaceId: usageEvent.workspaceId,
        })
        .from(usageEvent)
        .where(eq(usageEvent.id, memberGenerationId))
        .limit(1)
    : [];
  const memberSharedSpendAfter = await sumWorkspaceSpendMicroUsd({
    since: getWorkspaceBudgetWindowStart("daily"),
    workspaceId,
  });
  const ownerBillingAfter = await getBillingUsageAttributionForUser(userId);
  const ownerWorkspaceBillingAfter =
    ownerBillingAfter.workspaces.find((row) => row.workspaceId === workspaceId)
      ?.totalCostMicroUsd ?? 0;
  assert(
    memberSuccessResponse.ok &&
      memberDispatchesAfter === memberDispatchesBefore + 1 &&
      memberUsage?.apiKeyId === memberKeyId &&
      memberUsage.userId === memberUserId &&
      memberUsage.workspaceId === workspaceId &&
      (memberUsage.costMicroUsd ?? 0) > 1 &&
      memberSharedSpendAfter ===
        memberSharedSpendBefore + (memberUsage.costMicroUsd ?? 0),
    "workspace_member_usage_exhausts_shared_workspace_budget",
    {
      cost_micro_usd: memberUsage?.costMicroUsd ?? null,
      generation_id: memberGenerationId || null,
      provider_dispatch_delta: memberDispatchesAfter - memberDispatchesBefore,
      shared_spend_after_micro_usd: memberSharedSpendAfter,
      shared_spend_before_micro_usd: memberSharedSpendBefore,
      status: memberSuccessResponse.status,
      workspace_id: memberUsage?.workspaceId ?? null,
    },
  );
  assert(
    ownerBillingAfter.totalCostMicroUsd ===
      ownerBillingBefore.totalCostMicroUsd + (memberUsage?.costMicroUsd ?? 0) &&
      ownerBillingAfter.totalRequests === ownerBillingBefore.totalRequests + 1 &&
      ownerWorkspaceBillingAfter ===
        ownerWorkspaceBillingBefore + (memberUsage?.costMicroUsd ?? 0),
    "workspace_member_usage_visible_in_owner_billing_attribution",
    {
      owner_billing_after_micro_usd: ownerBillingAfter.totalCostMicroUsd,
      owner_billing_before_micro_usd: ownerBillingBefore.totalCostMicroUsd,
      owner_request_delta:
        ownerBillingAfter.totalRequests - ownerBillingBefore.totalRequests,
      workspace_billing_after_micro_usd: ownerWorkspaceBillingAfter,
      workspace_billing_before_micro_usd: ownerWorkspaceBillingBefore,
    },
  );

  await setOnlyBudget("daily", memberSharedSpendAfter);
  const ownerBlockedDispatchesBefore = await readProviderStats();
  const ownerBlockedResponse = await requestCompletion(
    "owner-blocked-by-member-shared-spend",
  );
  const ownerBlockedBody = (await ownerBlockedResponse.json()) as Record<
    string,
    unknown
  >;
  const ownerBlockedDispatchesAfter = await readProviderStats();
  assert(
    ownerBlockedResponse.status === 403 &&
      readString(readRecord(ownerBlockedBody.error).code) ===
        "workspace_daily_budget_exceeded" &&
      ownerBlockedResponse.headers.get("x-workspace-budget-interval") ===
        "daily" &&
      ownerBlockedDispatchesAfter === ownerBlockedDispatchesBefore,
    "workspace_member_spend_blocks_owner_before_provider_dispatch",
    {
      provider_dispatch_delta:
        ownerBlockedDispatchesAfter - ownerBlockedDispatchesBefore,
      status: ownerBlockedResponse.status,
    },
  );
  await clearBudgets();

  await resetProviderStats();
  await setOnlyBudget("daily", 1);
  const isolationUsageId = await insertSyntheticUsage({
    costMicroUsd: 2_000_000,
    isByok: false,
  });
  const isolatedDispatchesBefore = await readProviderStats();
  const isolatedResponse = await requestCompletion(
    "isolated-workspace-remains-available",
    secondPlaintextKey,
  );
  const isolatedBody = (await isolatedResponse.json()) as Record<
    string,
    unknown
  >;
  const isolatedGenerationId =
    isolatedResponse.headers.get("x-generation-id") ??
    readString(isolatedBody.id);
  const isolatedDispatchesAfter = await readProviderStats();
  const [isolatedGeneration] = isolatedGenerationId
    ? await db
        .select({ apiKeyId: usageEvent.apiKeyId })
        .from(usageEvent)
        .where(eq(usageEvent.id, isolatedGenerationId))
        .limit(1)
    : [];
  assert(
    isolatedResponse.ok &&
      isolatedDispatchesAfter === isolatedDispatchesBefore + 1 &&
      isolatedGeneration?.apiKeyId === secondInternalKeyId,
    "workspace_budget_isolated_between_workspaces",
    {
      generation_api_key_id: isolatedGeneration?.apiKeyId ?? null,
      generation_id: isolatedGenerationId || null,
      isolated_workspace_id: isolatedWorkspaceId,
      provider_dispatch_delta:
        isolatedDispatchesAfter - isolatedDispatchesBefore,
      status: isolatedResponse.status,
    },
  );

  const blockedDispatchesBefore = await readProviderStats();
  const stillBlockedResponse = await requestCompletion(
    "source-workspace-remains-blocked",
  );
  const stillBlockedBody = (await stillBlockedResponse.json()) as Record<
    string,
    unknown
  >;
  const blockedDispatchesAfter = await readProviderStats();
  assert(
    stillBlockedResponse.status === 403 &&
      readString(readRecord(stillBlockedBody.error).code) ===
        "workspace_daily_budget_exceeded" &&
      stillBlockedResponse.headers.get("x-workspace-budget-interval") ===
        "daily" &&
      blockedDispatchesAfter === blockedDispatchesBefore,
    "source_workspace_budget_still_blocks_before_provider",
    {
      provider_dispatch_delta:
        blockedDispatchesAfter - blockedDispatchesBefore,
      status: stillBlockedResponse.status,
    },
  );
  await db.delete(usageEvent).where(eq(usageEvent.id, isolationUsageId));
  await clearBudgets();

  await resetProviderStats();
  for (const interval of ["daily", "weekly", "monthly", "lifetime"] as const) {
    await setOnlyBudget(interval, 1);
    const before = await readFacts();
    const response = await requestCompletion(interval);
    const body = (await response.json()) as Record<string, unknown>;
    const after = await readFacts();
    const code = readString(readRecord(body.error).code);
    const generationId = response.headers.get("x-generation-id");
    const passed =
      response.status === 403 &&
      code === `workspace_${interval}_budget_exceeded` &&
      response.headers.get("x-workspace-budget-interval") === interval &&
      before.providerDispatches === after.providerDispatches &&
      before.walletBalance === after.walletBalance &&
      before.debitCount === after.debitCount &&
      after.billableUsageCount === before.billableUsageCount &&
      after.rejectionCount === before.rejectionCount + 1;
    assert(passed, `workspace_${interval}_budget_blocks_before_provider`, {
      code,
      generation_id: generationId,
      provider_dispatch_delta:
        after.providerDispatches - before.providerDispatches,
      status: response.status,
      wallet_delta_micro_usd: after.walletBalance - before.walletBalance,
    });
    intervals.push({
      code,
      generation_id: generationId,
      interval,
      provider_dispatch_delta:
        after.providerDispatches - before.providerDispatches,
      status: response.status,
      wallet_delta_micro_usd: after.walletBalance - before.walletBalance,
    });
  }

  await clearBudgets();
  const recoveryBefore = await readFacts();
  const recoveryResponse = await requestCompletion("recovery");
  const recoveryBody = (await recoveryResponse.json()) as Record<
    string,
    unknown
  >;
  const recoveryAfter = await readFacts();
  const recoveryGenerationId =
    recoveryResponse.headers.get("x-generation-id") ??
    readString(recoveryBody.id);
  assert(
    recoveryResponse.ok &&
      recoveryAfter.providerDispatches ===
        recoveryBefore.providerDispatches + 1 &&
      recoveryAfter.billableUsageCount ===
        recoveryBefore.billableUsageCount + 1 &&
      recoveryAfter.debitCount === recoveryBefore.debitCount + 1 &&
      recoveryAfter.walletBalance < recoveryBefore.walletBalance,
    "workspace_budget_clear_recovers_successfully",
    {
      generation_id: recoveryGenerationId,
      provider_dispatch_delta:
        recoveryAfter.providerDispatches - recoveryBefore.providerDispatches,
      status: recoveryResponse.status,
      wallet_delta_micro_usd:
      recoveryAfter.walletBalance - recoveryBefore.walletBalance,
    },
  );
  const [recoveryUsageRow] = recoveryGenerationId
    ? await db
        .select({
          apiKeyId: usageEvent.apiKeyId,
          completionTokens: usageEvent.completionTokens,
          costMicroUsd: usageEvent.costMicroUsd,
          isByok: usageEvent.isByok,
          model: usageEvent.model,
          promptTokens: usageEvent.promptTokens,
          provider: usageEvent.provider,
          statusCode: usageEvent.statusCode,
          streamed: usageEvent.streamed,
          totalTokens: usageEvent.totalTokens,
        })
        .from(usageEvent)
        .where(eq(usageEvent.id, recoveryGenerationId))
        .limit(1)
    : [];
  const recoveryUsage = requireKnownUsageCost(recoveryUsageRow);
  const recoveryDebits = recoveryGenerationId
    ? await db
        .select({
          amountMicroUsd: creditLedger.amountMicroUsd,
          balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
          id: creditLedger.id,
          usageEventId: creditLedger.usageEventId,
        })
        .from(creditLedger)
        .where(
          and(
            eq(creditLedger.userId, userId),
            eq(creditLedger.type, "debit"),
            eq(creditLedger.usageEventId, recoveryGenerationId),
          ),
        )
    : [];
  const recoveryDebit = recoveryDebits[0];
  assert(
    recoveryDebits.length === 1 &&
      recoveryUsage?.apiKeyId === keyId &&
      (recoveryUsage.costMicroUsd ?? 0) > 0 &&
      recoveryDebit?.usageEventId === recoveryGenerationId &&
      recoveryDebit.amountMicroUsd === -recoveryUsage.costMicroUsd &&
      recoveryDebit.balanceAfterMicroUsd === recoveryAfter.walletBalance,
    "workspace_budget_recovery_generation_links_usage_and_debit",
    {
      api_key_id: recoveryUsage?.apiKeyId ?? null,
      debit_amount_micro_usd: recoveryDebit?.amountMicroUsd ?? null,
      debit_count: recoveryDebits.length,
      generation_id: recoveryGenerationId,
      ledger_balance_after_micro_usd:
        recoveryDebit?.balanceAfterMicroUsd ?? null,
      usage_cost_micro_usd: recoveryUsage?.costMicroUsd ?? null,
      wallet_balance_micro_usd: recoveryAfter.walletBalance,
    },
  );
  const nonStreamingRetryBefore = await readFacts();
  if (recoveryGenerationId && recoveryUsage) {
    const { settleNonStreamingUsageBilling } =
      await import("../../src/lib/credits.server.ts");
    await settleNonStreamingUsageBilling({
      amountMicroUsd: recoveryUsage.costMicroUsd,
      description: "Workspace budget non-streaming retry",
      usage: {
        apiKeyId: recoveryUsage.apiKeyId ?? undefined,
        completionTokens: recoveryUsage.completionTokens,
        costMicroUsd: recoveryUsage.costMicroUsd,
        id: recoveryGenerationId,
        isByok: recoveryUsage.isByok,
        model: recoveryUsage.model,
        promptTokens: recoveryUsage.promptTokens,
        provider: recoveryUsage.provider,
        statusCode: Number(recoveryUsage.statusCode),
        streamed: recoveryUsage.streamed,
        totalTokens: recoveryUsage.totalTokens,
        userId,
        workspaceId,
      },
    });
  }
  const nonStreamingRetryAfter = await readFacts();
  assert(
    Boolean(recoveryGenerationId) &&
      Boolean(recoveryUsage) &&
      nonStreamingRetryAfter.debitCount === nonStreamingRetryBefore.debitCount &&
      nonStreamingRetryAfter.walletBalance ===
        nonStreamingRetryBefore.walletBalance,
    "non_streaming_usage_billing_retry_is_idempotent",
    {
      debit_delta:
        nonStreamingRetryAfter.debitCount - nonStreamingRetryBefore.debitCount,
      generation_id: recoveryGenerationId,
      wallet_delta_micro_usd:
        nonStreamingRetryAfter.walletBalance -
        nonStreamingRetryBefore.walletBalance,
    },
  );
  let nonStreamingMutationError = "";
  if (recoveryGenerationId && recoveryUsage) {
    const { settleNonStreamingUsageBilling } =
      await import("../../src/lib/credits.server.ts");
    try {
      await settleNonStreamingUsageBilling({
        amountMicroUsd: recoveryUsage.costMicroUsd + 1,
        description: "Workspace budget mutated non-streaming retry",
        usage: {
          apiKeyId: recoveryUsage.apiKeyId ?? undefined,
          completionTokens: recoveryUsage.completionTokens,
          costMicroUsd: recoveryUsage.costMicroUsd + 1,
          id: recoveryGenerationId,
          isByok: recoveryUsage.isByok,
          model: recoveryUsage.model,
          promptTokens: recoveryUsage.promptTokens,
          provider: recoveryUsage.provider,
          statusCode: Number(recoveryUsage.statusCode),
          streamed: recoveryUsage.streamed,
          totalTokens: recoveryUsage.totalTokens,
          userId,
          workspaceId,
        },
      });
    } catch (error) {
      nonStreamingMutationError =
        error instanceof Error ? error.message : String(error);
    }
  }
  const nonStreamingMutationAfter = await readFacts();
  assert(
    nonStreamingMutationError ===
      "Non-streaming settlement replay does not match usage." &&
      nonStreamingMutationAfter.debitCount ===
        nonStreamingRetryAfter.debitCount &&
      nonStreamingMutationAfter.walletBalance ===
        nonStreamingRetryAfter.walletBalance,
    "non_streaming_usage_billing_rejects_mutated_replay",
    {
      debit_delta:
        nonStreamingMutationAfter.debitCount -
        nonStreamingRetryAfter.debitCount,
      error: nonStreamingMutationError,
      generation_id: recoveryGenerationId,
      wallet_delta_micro_usd:
        nonStreamingMutationAfter.walletBalance -
        nonStreamingRetryAfter.walletBalance,
    },
  );

  await setOnlyBudget("daily", 1_000_000);
  await insertSyntheticUsage({ costMicroUsd: 2_000_000, isByok: true });
  const byokBefore = await readFacts();
  const byokResponse = await requestCompletion("byok-excluded");
  await byokResponse.arrayBuffer();
  const byokAfter = await readFacts();
  const byokExcluded =
    byokResponse.ok &&
    byokAfter.providerDispatches === byokBefore.providerDispatches + 1 &&
    byokAfter.debitCount === byokBefore.debitCount + 1 &&
    byokAfter.billableUsageCount === byokBefore.billableUsageCount + 1 &&
    byokAfter.rejectionCount === byokBefore.rejectionCount &&
    byokAfter.walletBalance < byokBefore.walletBalance;
  assert(byokExcluded, "workspace_budget_excludes_byok_provider_cost", {
    provider_dispatch_delta:
      byokAfter.providerDispatches - byokBefore.providerDispatches,
    status: byokResponse.status,
    wallet_delta_micro_usd: byokAfter.walletBalance - byokBefore.walletBalance,
  });

  await insertSyntheticUsage({ costMicroUsd: 2_000_000, isByok: false });
  const billedBefore = await readFacts();
  const billedResponse = await requestCompletion("platform-billed-blocks");
  const billedBody = (await billedResponse.json()) as Record<string, unknown>;
  const billedAfter = await readFacts();
  const billedBlocks =
    billedResponse.status === 403 &&
    readString(readRecord(billedBody.error).code) ===
      "workspace_daily_budget_exceeded" &&
    billedResponse.headers.get("x-workspace-budget-interval") === "daily" &&
    Boolean(billedResponse.headers.get("x-generation-id")) &&
    billedAfter.providerDispatches === billedBefore.providerDispatches &&
    billedAfter.debitCount === billedBefore.debitCount &&
    billedAfter.billableUsageCount === billedBefore.billableUsageCount &&
    billedAfter.walletBalance === billedBefore.walletBalance &&
    billedAfter.rejectionCount === billedBefore.rejectionCount + 1;
  assert(billedBlocks, "workspace_budget_counts_platform_billed_cost", {
    provider_dispatch_delta:
      billedAfter.providerDispatches - billedBefore.providerDispatches,
    status: billedResponse.status,
    wallet_delta_micro_usd:
      billedAfter.walletBalance - billedBefore.walletBalance,
  });
  byokAccounting = {
    byok_provider_dispatch_delta:
      byokAfter.providerDispatches - byokBefore.providerDispatches,
    byok_status: byokResponse.status,
    platform_provider_dispatch_delta:
      billedAfter.providerDispatches - billedBefore.providerDispatches,
    platform_status: billedResponse.status,
  };

  await clearBudgets();
  await db
    .update(apiKey)
    .set({
      budgetResetInterval: "monthly",
      includeByokUsageInLimits: false,
      monthlyBudgetMicroUsd: 100_000_000,
    })
    .where(eq(apiKey.id, keyId));
  await insertSyntheticUsage({ costMicroUsd: 200_000_000, isByok: true });
  const keyByokBefore = await readFacts();
  const keyByokResponse = await requestCompletion("key-byok-excluded");
  await keyByokResponse.arrayBuffer();
  const keyByokAfter = await readFacts();
  const keyByokExcluded =
    keyByokResponse.ok &&
    keyByokAfter.providerDispatches === keyByokBefore.providerDispatches + 1 &&
    keyByokAfter.debitCount === keyByokBefore.debitCount + 1 &&
    keyByokAfter.billableUsageCount === keyByokBefore.billableUsageCount + 1 &&
    keyByokAfter.walletBalance < keyByokBefore.walletBalance;
  assert(keyByokExcluded, "api_key_limit_excludes_byok_when_disabled", {
    provider_dispatch_delta:
      keyByokAfter.providerDispatches - keyByokBefore.providerDispatches,
    status: keyByokResponse.status,
    wallet_delta_micro_usd:
      keyByokAfter.walletBalance - keyByokBefore.walletBalance,
  });

  await insertSyntheticUsage({ costMicroUsd: 200_000_000, isByok: false });
  const keyBilledBefore = await readFacts();
  const keyBilledResponse = await requestCompletion(
    "key-platform-billed-blocks",
  );
  const keyBilledBody = (await keyBilledResponse.json()) as Record<
    string,
    unknown
  >;
  const keyBilledAfter = await readFacts();
  const keyBilledBlocks =
    keyBilledResponse.status === 429 &&
    readString(readRecord(keyBilledBody.error).code) ===
      "key_monthly_budget_exceeded" &&
    keyBilledAfter.providerDispatches === keyBilledBefore.providerDispatches &&
    keyBilledAfter.debitCount === keyBilledBefore.debitCount &&
    keyBilledAfter.billableUsageCount === keyBilledBefore.billableUsageCount &&
    keyBilledAfter.walletBalance === keyBilledBefore.walletBalance;
  assert(keyBilledBlocks, "api_key_limit_counts_platform_usage", {
    provider_dispatch_delta:
      keyBilledAfter.providerDispatches - keyBilledBefore.providerDispatches,
    status: keyBilledResponse.status,
    wallet_delta_micro_usd:
      keyBilledAfter.walletBalance - keyBilledBefore.walletBalance,
  });
  keyByokAccounting = {
    byok_provider_dispatch_delta:
      keyByokAfter.providerDispatches - keyByokBefore.providerDispatches,
    byok_status: keyByokResponse.status,
    platform_provider_dispatch_delta:
      keyBilledAfter.providerDispatches - keyBilledBefore.providerDispatches,
    platform_status: keyBilledResponse.status,
  };

  await clearBudgets();
  await db
    .update(apiKey)
    .set({ monthlyBudgetMicroUsd: null })
    .where(eq(apiKey.id, keyId));
  const cacheGatePartitionKey = `cache-gate-${randomUUID()}`;
  const cacheSeedResponse = await requestCachedCompletion(
    cacheGatePartitionKey,
    plaintextKey,
  );
  const cacheSeedBody = (await cacheSeedResponse.json()) as Record<
    string,
    unknown
  >;
  const cacheSeedGenerationId =
    cacheSeedResponse.headers.get("x-generation-id") ??
    readString(cacheSeedBody.id);
  assert(
    cacheSeedResponse.ok &&
      cacheSeedResponse.headers.get("x-gateway-response-cache") !== "hit" &&
      Boolean(cacheSeedGenerationId),
    "platform_response_cache_seeded_for_zero_cost_gate",
    { generation_id: cacheSeedGenerationId, status: cacheSeedResponse.status },
  );
  const cacheSeedFacts = await readFacts();
  await db
    .update(apiKey)
    .set({ monthlyBudgetMicroUsd: 1 })
    .where(eq(apiKey.id, keyId));
  await setOnlyBudget("daily", 1);
  await db
    .update(creditWallet)
    .set({ balanceMicroUsd: 0 })
    .where(eq(creditWallet.userId, userId));

  const cacheHitBefore = await readFacts();
  const cacheHitResponse = await requestCachedCompletion(
    cacheGatePartitionKey,
    plaintextKey,
  );
  const cacheHitBody = (await cacheHitResponse.json()) as Record<
    string,
    unknown
  >;
  const cacheHitAfter = await readFacts();
  const cacheHitGenerationId =
    cacheHitResponse.headers.get("x-generation-id") ??
    readString(cacheHitBody.id);
  const [cacheHitUsage] = cacheHitGenerationId
    ? await db
        .select({
          completionTokens: usageEvent.completionTokens,
          costMicroUsd: usageEvent.costMicroUsd,
          promptTokens: usageEvent.promptTokens,
          responseCacheSourceId: usageEvent.responseCacheSourceId,
          totalTokens: usageEvent.totalTokens,
        })
        .from(usageEvent)
        .where(eq(usageEvent.id, cacheHitGenerationId))
        .limit(1)
    : [];
  const clientUsage = readRecord(cacheHitBody.usage);
  const cacheHitPassed =
    cacheHitResponse.ok &&
    cacheHitResponse.headers.get("x-gateway-response-cache") === "hit" &&
    cacheHitAfter.providerDispatches === cacheHitBefore.providerDispatches &&
    cacheHitAfter.debitCount === cacheHitBefore.debitCount &&
    cacheHitAfter.rejectionCount === cacheHitBefore.rejectionCount &&
    cacheHitAfter.walletBalance === cacheHitBefore.walletBalance &&
    cacheHitUsage?.costMicroUsd === 0 &&
    cacheHitUsage.promptTokens === 0 &&
    cacheHitUsage.completionTokens === 0 &&
    cacheHitUsage.totalTokens === 0 &&
    cacheHitUsage.responseCacheSourceId === cacheSeedGenerationId &&
    cacheHitBody.openrouter_metadata === undefined &&
    clientUsage.prompt_tokens === 0 &&
    clientUsage.completion_tokens === 0 &&
    clientUsage.total_tokens === 0;
  assert(cacheHitPassed, "cache_hit_bypasses_cost_gates_and_zeroes_tokens", {
    cache_source_id: cacheHitUsage?.responseCacheSourceId ?? null,
    client_usage: clientUsage,
    internal_usage: cacheHitUsage ?? null,
    router_metadata_present: cacheHitBody.openrouter_metadata !== undefined,
    debit_delta: cacheHitAfter.debitCount - cacheHitBefore.debitCount,
    provider_dispatch_delta:
      cacheHitAfter.providerDispatches - cacheHitBefore.providerDispatches,
    rejection_delta:
      cacheHitAfter.rejectionCount - cacheHitBefore.rejectionCount,
    status: cacheHitResponse.status,
    wallet_delta_micro_usd:
      cacheHitAfter.walletBalance - cacheHitBefore.walletBalance,
  });
  cacheHitGateAccounting = {
    cache_source_id: cacheHitUsage?.responseCacheSourceId ?? null,
    debit_delta: cacheHitAfter.debitCount - cacheHitBefore.debitCount,
    provider_dispatch_delta:
      cacheHitAfter.providerDispatches - cacheHitBefore.providerDispatches,
    rejection_delta:
      cacheHitAfter.rejectionCount - cacheHitBefore.rejectionCount,
    wallet_delta_micro_usd:
      cacheHitAfter.walletBalance - cacheHitBefore.walletBalance,
  };

  await db
    .update(creditWallet)
    .set({ balanceMicroUsd: cacheSeedFacts.walletBalance })
    .where(eq(creditWallet.userId, userId));

  await clearBudgets();
  await db
    .update(apiKey)
    .set({ monthlyBudgetMicroUsd: null })
    .where(eq(apiKey.id, keyId));

  const streamingCacheKey = `stream-cache-${randomUUID()}`;
  const streamSeedBefore = await readFacts();
  const streamSeedResponse = await requestStreamingCachedCompletion(
    streamingCacheKey,
    plaintextKey,
  );
  const streamSeedText = await streamSeedResponse.text();
  const streamSeedAfter = await readFacts();
  const streamSeedGenerationId =
    streamSeedResponse.headers.get("x-generation-id") ?? "";
  const streamSeedFrames = readSseJsonFrames(streamSeedText);
  const [streamSeedRow] = streamSeedGenerationId
    ? await db
        .select({
          cacheWriteTokens: usageEvent.cacheWriteTokens,
          cachedTokens: usageEvent.cachedTokens,
          completionTokens: usageEvent.completionTokens,
          costMicroUsd: usageEvent.costMicroUsd,
          errorMessage: usageEvent.errorMessage,
          finishReason: usageEvent.finishReason,
          isByok: usageEvent.isByok,
          promptTokens: usageEvent.promptTokens,
          statusCode: usageEvent.statusCode,
          totalTokens: usageEvent.totalTokens,
        })
        .from(usageEvent)
        .where(eq(usageEvent.id, streamSeedGenerationId))
        .limit(1)
    : [];
  const streamSeedFact = requireKnownUsageCost(streamSeedRow);
  const streamingEntryReady = await waitForStreamingCacheEntry(
    streamingCacheKey,
  );
  assert(
    streamSeedResponse.ok &&
      streamSeedResponse.headers
        .get("content-type")
        ?.includes("text/event-stream") === true &&
      streamSeedResponse.headers.get("x-gateway-response-cache") !== "hit" &&
      streamSeedAfter.providerDispatches ===
        streamSeedBefore.providerDispatches + 1 &&
      streamSeedAfter.debitCount === streamSeedBefore.debitCount + 1 &&
      streamSeedFact?.promptTokens === 11 &&
      streamSeedFact.completionTokens === 7 &&
      streamSeedFact.totalTokens === 18 &&
      streamSeedFact.costMicroUsd > 0 &&
      streamSeedFact.errorMessage === null &&
      streamSeedAfter.walletBalance - streamSeedBefore.walletBalance ===
        -streamSeedFact.costMicroUsd &&
      Boolean(streamSeedGenerationId) &&
      streamSeedFrames.length > 0 &&
      streamingEntryReady,
    "streaming_response_cache_seeded",
    {
      cache_entry_ready: streamingEntryReady,
      generation_id: streamSeedGenerationId,
      internal_usage: streamSeedFact ?? null,
      debit_delta: streamSeedAfter.debitCount - streamSeedBefore.debitCount,
      provider_dispatch_delta:
        streamSeedAfter.providerDispatches - streamSeedBefore.providerDispatches,
      status: streamSeedResponse.status,
      wallet_delta_micro_usd:
        streamSeedAfter.walletBalance - streamSeedBefore.walletBalance,
    },
  );
  const streamRetryBefore = await readFacts();
  if (streamSeedFact) {
    const { finalizeStreamingUsageBilling } = await import(
      "../../src/lib/credits.server.ts"
    );
    await finalizeStreamingUsageBilling({
      completionTokens: streamSeedFact.completionTokens,
      costMicroUsd: streamSeedFact.costMicroUsd,
      errorMessage: null,
      finishReason: "stop",
      isByok: false,
      latencyMs: 1,
      promptTokens: streamSeedFact.promptTokens,
      statusCode: 200,
      totalTokens: streamSeedFact.totalTokens,
      usageEventId: streamSeedGenerationId,
      userId,
    });
  }
  const streamRetryAfter = await readFacts();
  assert(
    Boolean(streamSeedFact) &&
      streamRetryAfter.debitCount === streamRetryBefore.debitCount &&
      streamRetryAfter.walletBalance === streamRetryBefore.walletBalance,
    "streaming_usage_billing_retry_is_idempotent",
    {
      debit_delta: streamRetryAfter.debitCount - streamRetryBefore.debitCount,
      wallet_delta_micro_usd:
        streamRetryAfter.walletBalance - streamRetryBefore.walletBalance,
    },
  );
  const streamMutationRejections: Array<string> = [];
  const streamMutationBefore = await readFacts();
  if (streamSeedFact) {
    const { finalizeStreamingUsageBilling } = await import(
      "../../src/lib/credits.server.ts"
    );
    const replayInput = {
      cacheWriteTokens: streamSeedFact.cacheWriteTokens,
      cachedTokens: streamSeedFact.cachedTokens,
      completionTokens: streamSeedFact.completionTokens,
      costMicroUsd: streamSeedFact.costMicroUsd,
      errorMessage: streamSeedFact.errorMessage,
      finishReason: streamSeedFact.finishReason,
      isByok: streamSeedFact.isByok,
      latencyMs: 1,
      promptTokens: streamSeedFact.promptTokens,
      statusCode: Number(streamSeedFact.statusCode),
      totalTokens: streamSeedFact.totalTokens,
      usageEventId: streamSeedGenerationId,
      userId,
    };
    for (const [label, override] of [
      ["cost", { costMicroUsd: streamSeedFact.costMicroUsd + 1 }],
      [
        "tokens",
        {
          completionTokens: streamSeedFact.completionTokens + 1,
          totalTokens: streamSeedFact.totalTokens + 1,
        },
      ],
      ["owner", { userId: randomUUID() }],
      ["byok", { isByok: !streamSeedFact.isByok }],
    ] as const) {
      try {
        await finalizeStreamingUsageBilling({ ...replayInput, ...override });
      } catch {
        streamMutationRejections.push(label);
      }
    }
  }
  const streamMutationAfter = await readFacts();
  const [streamFactAfterMutations] = streamSeedGenerationId
    ? await db
        .select({
          cacheWriteTokens: usageEvent.cacheWriteTokens,
          cachedTokens: usageEvent.cachedTokens,
          completionTokens: usageEvent.completionTokens,
          costMicroUsd: usageEvent.costMicroUsd,
          errorMessage: usageEvent.errorMessage,
          finishReason: usageEvent.finishReason,
          isByok: usageEvent.isByok,
          promptTokens: usageEvent.promptTokens,
          statusCode: usageEvent.statusCode,
          totalTokens: usageEvent.totalTokens,
        })
        .from(usageEvent)
        .where(eq(usageEvent.id, streamSeedGenerationId))
        .limit(1)
    : [];
  assert(
    streamMutationRejections.length === 4 &&
      streamMutationAfter.debitCount === streamMutationBefore.debitCount &&
      streamMutationAfter.walletBalance === streamMutationBefore.walletBalance &&
      JSON.stringify(streamFactAfterMutations) === JSON.stringify(streamSeedFact),
    "streaming_usage_billing_rejects_finalized_mutation",
    {
      debit_delta:
        streamMutationAfter.debitCount - streamMutationBefore.debitCount,
      rejected_mutations: streamMutationRejections,
      usage_unchanged:
        JSON.stringify(streamFactAfterMutations) === JSON.stringify(streamSeedFact),
      wallet_delta_micro_usd:
        streamMutationAfter.walletBalance - streamMutationBefore.walletBalance,
    },
  );
  const duplicateDebitId = randomUUID();
  const duplicateDebitBefore = await readFacts();
  let duplicateDebitRejected = false;
  if (streamSeedFact) {
    try {
      await db.insert(creditLedger).values({
        amountMicroUsd: -streamSeedFact.costMicroUsd,
        balanceAfterMicroUsd: streamSeedAfter.walletBalance,
        description: "Duplicate streaming settlement fixture",
        id: duplicateDebitId,
        type: "debit",
        usageEventId: streamSeedGenerationId,
        userId,
      });
    } catch {
      duplicateDebitRejected = true;
    }
  }
  const duplicateDebitAfter = await readFacts();
  assert(
    duplicateDebitRejected &&
      duplicateDebitAfter.debitCount === duplicateDebitBefore.debitCount &&
      duplicateDebitAfter.walletBalance === duplicateDebitBefore.walletBalance,
    "streaming_usage_billing_rejects_duplicate_debits",
    {
      debit_delta:
        duplicateDebitAfter.debitCount - duplicateDebitBefore.debitCount,
      rejected: duplicateDebitRejected,
      wallet_delta_micro_usd:
        duplicateDebitAfter.walletBalance - duplicateDebitBefore.walletBalance,
    },
  );

  const noDebitBefore = await readFacts();
  const zeroCostGenerationId = await insertSyntheticStreamingUsage(false);
  const byokGenerationId = await insertSyntheticStreamingUsage(true);
  const { finalizeStreamingUsageBilling } = await import(
    "../../src/lib/credits.server.ts"
  );
  const zeroCostInput = {
    completionTokens: 0,
    costMicroUsd: 0,
    errorMessage: null,
    finishReason: null,
    isByok: false,
    latencyMs: 1,
    promptTokens: 0,
    statusCode: 200,
    totalTokens: 0,
    usageEventId: zeroCostGenerationId,
    userId,
  };
  await finalizeStreamingUsageBilling(zeroCostInput);
  await finalizeStreamingUsageBilling(zeroCostInput);
  let zeroCostMutationRejected = false;
  try {
    await finalizeStreamingUsageBilling({ ...zeroCostInput, costMicroUsd: 1 });
  } catch {
    zeroCostMutationRejected = true;
  }
  const byokInput = {
    completionTokens: 7,
    costMicroUsd: 16,
    errorMessage: null,
    finishReason: "stop",
    isByok: true,
    latencyMs: 1,
    promptTokens: 11,
    statusCode: 200,
    totalTokens: 18,
    usageEventId: byokGenerationId,
    userId,
  };
  await finalizeStreamingUsageBilling(byokInput);
  await finalizeStreamingUsageBilling(byokInput);
  let byokMutationRejected = false;
  try {
    await finalizeStreamingUsageBilling({ ...byokInput, isByok: false });
  } catch {
    byokMutationRejected = true;
  }
  const noDebitAfter = await readFacts();
  const noDebitRows = await db
    .select({ id: creditLedger.id })
    .from(creditLedger)
    .where(
      or(
        eq(creditLedger.usageEventId, zeroCostGenerationId),
        eq(creditLedger.usageEventId, byokGenerationId),
      ),
    );
  const noDebitEvents = await db
    .select({
      costMicroUsd: usageEvent.costMicroUsd,
      errorMessage: usageEvent.errorMessage,
      id: usageEvent.id,
      isByok: usageEvent.isByok,
    })
    .from(usageEvent)
    .where(
      or(
        eq(usageEvent.id, zeroCostGenerationId),
        eq(usageEvent.id, byokGenerationId),
      ),
    );
  assert(
    zeroCostMutationRejected &&
      byokMutationRejected &&
      noDebitRows.length === 0 &&
      noDebitAfter.debitCount === noDebitBefore.debitCount &&
      noDebitAfter.walletBalance === noDebitBefore.walletBalance &&
      noDebitEvents.some(
        (event) =>
          event.id === zeroCostGenerationId &&
          event.costMicroUsd === 0 &&
          event.errorMessage === null &&
          event.isByok === false,
      ) &&
      noDebitEvents.some(
        (event) =>
          event.id === byokGenerationId &&
          event.costMicroUsd === 16 &&
          event.errorMessage === null &&
          event.isByok === true,
      ),
    "streaming_zero_cost_and_byok_settlements_remain_no_debit",
    {
      byok_mutation_rejected: byokMutationRejected,
      debit_delta: noDebitAfter.debitCount - noDebitBefore.debitCount,
      ledger_rows: noDebitRows.length,
      wallet_delta_micro_usd:
        noDebitAfter.walletBalance - noDebitBefore.walletBalance,
      zero_cost_mutation_rejected: zeroCostMutationRejected,
    },
  );

  const streamHitBefore = await readFacts();
  const streamHitResponse = await requestStreamingCachedCompletion(
    streamingCacheKey,
    plaintextKey,
  );
  const streamHitText = await streamHitResponse.text();
  const streamHitAfter = await readFacts();
  const streamHitGenerationId =
    streamHitResponse.headers.get("x-generation-id") ?? "";
  const streamHitFrames = readSseJsonFrames(streamHitText);
  const streamHitUsage = readRecord(
    streamHitFrames.find((frame) => frame.usage)?.usage,
  );
  const [streamHitFact] = streamHitGenerationId
    ? await db
        .select({
          completionTokens: usageEvent.completionTokens,
          costMicroUsd: usageEvent.costMicroUsd,
          promptTokens: usageEvent.promptTokens,
          responseCacheSourceId: usageEvent.responseCacheSourceId,
          streamed: usageEvent.streamed,
          totalTokens: usageEvent.totalTokens,
        })
        .from(usageEvent)
        .where(eq(usageEvent.id, streamHitGenerationId))
        .limit(1)
    : [];
  const streamHitPassed =
    streamHitResponse.ok &&
    streamHitResponse.headers.get("x-gateway-response-cache") === "hit" &&
    streamHitAfter.providerDispatches === streamHitBefore.providerDispatches &&
    streamHitAfter.debitCount === streamHitBefore.debitCount &&
    Boolean(streamHitGenerationId) &&
    streamHitGenerationId !== streamSeedGenerationId &&
    streamHitFrames.length > 0 &&
    streamHitFrames.every(
      (frame) =>
        frame.id === streamHitGenerationId &&
        typeof frame.created === "number" &&
        frame.openrouter_metadata === undefined,
    ) &&
    streamHitUsage.prompt_tokens === 0 &&
    streamHitUsage.completion_tokens === 0 &&
    streamHitUsage.total_tokens === 0 &&
    streamHitUsage.cost_micro_usd === 0 &&
    streamHitText.includes("data: [DONE]") &&
    streamHitFact?.promptTokens === 0 &&
    streamHitFact.completionTokens === 0 &&
    streamHitFact.totalTokens === 0 &&
    streamHitFact.costMicroUsd === 0 &&
    streamHitFact.streamed === true &&
    streamHitFact.responseCacheSourceId === streamSeedGenerationId;
  assert(streamHitPassed, "streaming_cache_hit_rewrites_identity_and_usage", {
    client_usage: streamHitUsage,
    generation_id: streamHitGenerationId,
    internal_usage: streamHitFact ?? null,
    provider_dispatch_delta:
      streamHitAfter.providerDispatches - streamHitBefore.providerDispatches,
    source_generation_id: streamSeedGenerationId,
    status: streamHitResponse.status,
  });
  streamingCacheAccounting = {
    generation_id: streamHitGenerationId,
    provider_dispatch_delta:
      streamHitAfter.providerDispatches - streamHitBefore.providerDispatches,
    source_generation_id: streamSeedGenerationId,
  };

  const byokCreate = await fetchJson("/byok", {
    body: JSON.stringify({
      allowed_api_key_hashes: [firstKeyRow.keyHash],
      key: "fixture-provider-key",
      name: "Workspace budget real BYOK smoke",
      provider: "openai",
    }),
    headers: {
      authorization: `Bearer ${managementPlaintextKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  realByokCredentialId = readString(readRecord(byokCreate.body.data).id);
  assert(
    byokCreate.response.status === 201 && Boolean(realByokCredentialId),
    "real_byok_credential_created",
    { status: byokCreate.response.status },
  );
  if (!realByokCredentialId)
    throw new Error("real BYOK credential unavailable");

  const byokCachePartitionKey = `byok-filter-${randomUUID()}`;
  const realByokBefore = await readFacts();
  const realByokResponse = await requestCachedCompletion(
    byokCachePartitionKey,
    plaintextKey,
  );
  await realByokResponse.arrayBuffer();
  const realByokAfter = await readFacts();
  const realByokGenerationId = realByokResponse.headers.get("x-generation-id");
  const [realByokUsage] = realByokGenerationId
    ? await db
        .select({
          byokCredentialId: usageEvent.byokCredentialId,
          costMicroUsd: usageEvent.costMicroUsd,
          isByok: usageEvent.isByok,
        })
        .from(usageEvent)
        .where(eq(usageEvent.id, realByokGenerationId))
        .limit(1)
    : [];
  const realByokPassed =
    realByokResponse.ok &&
    realByokResponse.headers.get("x-gateway-byok") === "true" &&
    realByokAfter.providerDispatches ===
      realByokBefore.providerDispatches + 1 &&
    realByokAfter.debitCount === realByokBefore.debitCount &&
    realByokAfter.walletBalance === realByokBefore.walletBalance &&
    realByokUsage?.isByok === true &&
    realByokUsage.byokCredentialId === realByokCredentialId &&
    (realByokUsage.costMicroUsd ?? 0) > 0;
  assert(realByokPassed, "real_byok_request_does_not_debit_credits", {
    generation_id: realByokGenerationId,
    provider_dispatch_delta:
      realByokAfter.providerDispatches - realByokBefore.providerDispatches,
    status: realByokResponse.status,
    usage_is_byok: realByokUsage?.isByok ?? null,
    wallet_delta_micro_usd:
      realByokAfter.walletBalance - realByokBefore.walletBalance,
  });
  realByokAccounting = {
    debit_delta: realByokAfter.debitCount - realByokBefore.debitCount,
    provider_dispatch_delta:
      realByokAfter.providerDispatches - realByokBefore.providerDispatches,
    status: realByokResponse.status,
    usage_cost_micro_usd: realByokUsage?.costMicroUsd ?? null,
    wallet_delta_micro_usd:
      realByokAfter.walletBalance - realByokBefore.walletBalance,
  };

  const filteredBefore = await readFacts();
  const filteredResponse = await requestCachedCompletion(
    byokCachePartitionKey,
    secondPlaintextKey,
  );
  await filteredResponse.arrayBuffer();
  const filteredAfter = await readFacts();
  const filteredGenerationId = filteredResponse.headers.get("x-generation-id");
  const [filteredUsage] = filteredGenerationId
    ? await db
        .select({
          byokCredentialId: usageEvent.byokCredentialId,
          costMicroUsd: usageEvent.costMicroUsd,
          isByok: usageEvent.isByok,
        })
        .from(usageEvent)
        .where(eq(usageEvent.id, filteredGenerationId))
        .limit(1)
    : [];
  const filteredPassed =
    filteredResponse.ok &&
    filteredResponse.headers.get("x-gateway-response-cache") !== "hit" &&
    filteredResponse.headers.get("x-gateway-byok") === "false" &&
    filteredAfter.providerDispatches ===
      filteredBefore.providerDispatches + 1 &&
    filteredAfter.debitCount === filteredBefore.debitCount + 1 &&
    filteredAfter.walletBalance < filteredBefore.walletBalance &&
    filteredUsage?.isByok === false &&
    filteredUsage.byokCredentialId === null;
  assert(filteredPassed, "byok_api_key_filter_falls_back_to_platform", {
    generation_id: filteredGenerationId,
    provider_dispatch_delta:
      filteredAfter.providerDispatches - filteredBefore.providerDispatches,
    status: filteredResponse.status,
    usage_is_byok: filteredUsage?.isByok ?? null,
    wallet_delta_micro_usd:
      filteredAfter.walletBalance - filteredBefore.walletBalance,
  });
  byokApiKeyFilterAccounting = {
    allowed_key_byok: realByokResponse.headers.get("x-gateway-byok"),
    filtered_key_cache:
      filteredResponse.headers.get("x-gateway-response-cache") ?? "miss",
    filtered_key_byok: filteredResponse.headers.get("x-gateway-byok"),
    filtered_key_debit_delta:
      filteredAfter.debitCount - filteredBefore.debitCount,
    filtered_key_wallet_delta_micro_usd:
      filteredAfter.walletBalance - filteredBefore.walletBalance,
  };

  const zdrCachePartitionKey = `zdr-cache-${randomUUID()}`;
  const zdrSeedBefore = await readFacts();
  const zdrSeedResponse = await requestCachedCompletion(
    zdrCachePartitionKey,
    plaintextKey,
  );
  await zdrSeedResponse.arrayBuffer();
  const zdrSeedAfter = await readFacts();
  const zdrCacheBefore =
    await readResponseCacheEntryMetrics(zdrCachePartitionKey);
  assert(
    zdrSeedResponse.ok &&
      zdrSeedResponse.headers.get("x-gateway-response-cache") !== "hit" &&
      zdrSeedAfter.providerDispatches ===
        zdrSeedBefore.providerDispatches + 1 &&
      zdrCacheBefore.count === 1,
    "response_cache_seeded_before_account_zdr",
    {
      cache_entries: zdrCacheBefore.count,
      provider_dispatch_delta:
        zdrSeedAfter.providerDispatches - zdrSeedBefore.providerDispatches,
      status: zdrSeedResponse.status,
    },
  );
  await db
    .update(userDataPolicy)
    .set({ zdrOpenai: true, updatedAt: new Date() })
    .where(eq(userDataPolicy.userId, userId));
  const zdrBefore = await readFacts();
  const firstZdrResponse = await requestCachedCompletion(
    zdrCachePartitionKey,
    plaintextKey,
  );
  await firstZdrResponse.arrayBuffer();
  const secondZdrResponse = await requestCachedCompletion(
    zdrCachePartitionKey,
    plaintextKey,
  );
  await secondZdrResponse.arrayBuffer();
  const zdrAfter = await readFacts();
  const zdrCacheAfter =
    await readResponseCacheEntryMetrics(zdrCachePartitionKey);
  const zdrCachePassed =
    firstZdrResponse.ok &&
    secondZdrResponse.ok &&
    firstZdrResponse.headers.get("x-gateway-response-cache") === "bypass-zdr" &&
    secondZdrResponse.headers.get("x-gateway-response-cache") ===
      "bypass-zdr" &&
    firstZdrResponse.headers.get("x-gateway-byok") === "true" &&
    secondZdrResponse.headers.get("x-gateway-byok") === "true" &&
    zdrAfter.providerDispatches === zdrBefore.providerDispatches + 2 &&
    zdrAfter.debitCount === zdrBefore.debitCount &&
    zdrAfter.walletBalance === zdrBefore.walletBalance &&
    zdrCacheAfter.count === zdrCacheBefore.count &&
    zdrCacheAfter.hitCount === zdrCacheBefore.hitCount;
  assert(zdrCachePassed, "account_zdr_bypasses_response_cache", {
    cache_entries_after: zdrCacheAfter.count,
    cache_hit_count_after: zdrCacheAfter.hitCount,
    first_cache_status: firstZdrResponse.headers.get(
      "x-gateway-response-cache",
    ),
    provider_dispatch_delta:
      zdrAfter.providerDispatches - zdrBefore.providerDispatches,
    second_cache_status: secondZdrResponse.headers.get(
      "x-gateway-response-cache",
    ),
    wallet_delta_micro_usd: zdrAfter.walletBalance - zdrBefore.walletBalance,
  });
  zdrCacheAccounting = {
    cache_entries_after: zdrCacheAfter.count,
    cache_hit_count_after: zdrCacheAfter.hitCount,
    debit_delta: zdrAfter.debitCount - zdrBefore.debitCount,
    provider_dispatch_delta:
      zdrAfter.providerDispatches - zdrBefore.providerDispatches,
    wallet_delta_micro_usd: zdrAfter.walletBalance - zdrBefore.walletBalance,
  };
  await db
    .update(userDataPolicy)
    .set({ zdrOpenai: false, updatedAt: new Date() })
    .where(eq(userDataPolicy.userId, userId));

  const byokUpdate = await fetchJson(`/byok/${realByokCredentialId}`, {
    body: JSON.stringify({ key: "fixture-provider-key-fails" }),
    headers: {
      authorization: `Bearer ${managementPlaintextKey}`,
      "content-type": "application/json",
    },
    method: "PATCH",
  });
  assert(byokUpdate.response.ok, "byok_failure_fixture_enabled", {
    status: byokUpdate.response.status,
  });

  const fallbackBefore = await readFacts();
  const fallbackResponse = await requestCompletion("byok-platform-fallback");
  await fallbackResponse.arrayBuffer();
  const fallbackAfter = await readFacts();
  const fallbackGenerationId = fallbackResponse.headers.get("x-generation-id");
  const fallbackAttempts = readRouteAttempts(
    fallbackResponse.headers.get("x-gateway-route-attempts"),
  );
  const [fallbackUsage] = fallbackGenerationId
    ? await db
        .select({
          byokCredentialId: usageEvent.byokCredentialId,
          costMicroUsd: usageEvent.costMicroUsd,
          isByok: usageEvent.isByok,
        })
        .from(usageEvent)
        .where(eq(usageEvent.id, fallbackGenerationId))
        .limit(1)
    : [];
  const fallbackPassed =
    fallbackResponse.ok &&
    fallbackResponse.headers.get("x-gateway-byok") === "false" &&
    fallbackResponse.headers.get("x-gateway-fallback-used") === "true" &&
    fallbackAfter.providerDispatches ===
      fallbackBefore.providerDispatches + 2 &&
    fallbackAfter.debitCount === fallbackBefore.debitCount + 1 &&
    fallbackAfter.walletBalance - fallbackBefore.walletBalance ===
      -(fallbackUsage?.costMicroUsd ?? 0) &&
    (fallbackUsage?.costMicroUsd ?? 0) > 0 &&
    fallbackUsage?.isByok === false &&
    fallbackUsage.byokCredentialId === null &&
    fallbackAttempts.length === 2 &&
    fallbackAttempts[0]?.byok === true &&
    fallbackAttempts[0]?.status === 429 &&
    fallbackAttempts[1]?.byok === false &&
    fallbackAttempts[1]?.status === 200;
  assert(fallbackPassed, "byok_failure_falls_back_to_platform_once", {
    attempts: fallbackAttempts,
    debit_delta: fallbackAfter.debitCount - fallbackBefore.debitCount,
    generation_id: fallbackGenerationId,
    provider_dispatch_delta:
      fallbackAfter.providerDispatches - fallbackBefore.providerDispatches,
    status: fallbackResponse.status,
    usage_cost_micro_usd: fallbackUsage?.costMicroUsd ?? null,
    wallet_delta_micro_usd:
      fallbackAfter.walletBalance - fallbackBefore.walletBalance,
  });
  byokFallbackAccounting = {
    attempts: fallbackAttempts,
    debit_delta: fallbackAfter.debitCount - fallbackBefore.debitCount,
    provider_dispatch_delta:
      fallbackAfter.providerDispatches - fallbackBefore.providerDispatches,
    usage_cost_micro_usd: fallbackUsage?.costMicroUsd ?? null,
    wallet_delta_micro_usd:
      fallbackAfter.walletBalance - fallbackBefore.walletBalance,
  };
} catch (error) {
  assert(false, "workspace_budget_smoke_unhandled_error", {
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  if (workspaceId && originalBudgets) {
    await db
      .update(workspace)
      .set({
        dailyBudgetMicroUsd: originalBudgets.daily,
        lifetimeBudgetMicroUsd: originalBudgets.lifetime,
        monthlyBudgetMicroUsd: originalBudgets.monthly,
        weeklyBudgetMicroUsd: originalBudgets.weekly,
      })
      .where(eq(workspace.id, workspaceId));
  }
  if (realByokCredentialId && managementPlaintextKey) {
    await fetch(`${baseUrl}/byok/${realByokCredentialId}`, {
      headers: { authorization: `Bearer ${managementPlaintextKey}` },
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (cookie && keyId) {
    await fetch(`${baseUrl}/api/keys`, {
      body: JSON.stringify({ id: keyId }),
      headers: { cookie, "content-type": "application/json" },
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (secondKeyId && managementPlaintextKey) {
    await fetch(`${baseUrl}/api/v1/keys/${encodeURIComponent(secondKeyId)}`, {
      headers: { authorization: `Bearer ${managementPlaintextKey}` },
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (isolatedWorkspaceId && managementPlaintextKey) {
    await fetch(`${baseUrl}/api/v1/workspaces/${isolatedWorkspaceId}`, {
      headers: { authorization: `Bearer ${managementPlaintextKey}` },
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (cookie && managementKeyId) {
    await fetch(`${baseUrl}/api/keys`, {
      body: JSON.stringify({ id: managementKeyId }),
      headers: { cookie, "content-type": "application/json" },
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (memberCookie && memberKeyLocator) {
    await fetch(`${baseUrl}/api/keys`, {
      body: JSON.stringify({ id: memberKeyLocator }),
      headers: { cookie: memberCookie, "content-type": "application/json" },
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (memberUserId) {
    await deleteFixtureUsers([memberUserId])
      .catch(() => undefined);
  }
  if (userId) {
    await deleteFixtureUsers([userId])
      .catch(() => undefined);
  }
}

const failed = assertions.filter((assertion) => !assertion.passed);
const artifact = {
  assertions,
  byok_api_key_filter_accounting: byokApiKeyFilterAccounting,
  byok_accounting: byokAccounting,
  byok_fallback_accounting: byokFallbackAccounting,
  cache_hit_gate_accounting: cacheHitGateAccounting,
  checked_at: checkedAt,
  intervals,
  key_byok_accounting: keyByokAccounting,
  object: "workspace_budget_enforcement_smoke",
  real_byok_accounting: realByokAccounting,
  streaming_cache_accounting: streamingCacheAccounting,
  zdr_cache_accounting: zdrCacheAccounting,
  ready: failed.length === 0,
  status: failed.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
};
if (!noArtifacts) {
  writeArtifacts(artifact);
}
process.stdout.write(
  emitJson
    ? `${JSON.stringify(artifact, null, 2)}\n`
    : `workspace budget smoke ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions}\n`,
);
process.exit(artifact.ready ? 0 : 1);

async function readSessionUserId(authCookie: string) {
  const session = await fetchJson("/api/auth/get-session", {
    headers: { cookie: authCookie },
  });
  const id = readString(readRecord(session.body.user).id);
  if (!session.response.ok || !id)
    throw new Error("session user id unavailable");
  return id;
}

async function requestCompletion(label: string, apiKeyValue = plaintextKey) {
  return fetch(`${baseUrl}/v1/chat/completions`, {
    body: JSON.stringify({
      messages: [
        {
          content: `workspace budget smoke ${label} ${randomUUID()}`,
          role: "user",
        },
      ],
      model: "openai/gpt-4.1-mini",
      stream: false,
    }),
    headers: {
      authorization: `Bearer ${apiKeyValue}`,
      "content-type": "application/json",
      "x-openrouter-metadata": "enabled",
    },
    method: "POST",
  });
}

async function requestCachedCompletion(
  cachePartitionKey: string,
  apiKeyValue: string,
) {
  return fetch(`${baseUrl}/v1/chat/completions`, {
    body: JSON.stringify({
      messages: [
        {
          content: `workspace BYOK cache partition ${cachePartitionKey}`,
          role: "user",
        },
      ],
      model: "openai/gpt-4.1-mini",
      prompt_cache_key: cachePartitionKey,
      stream: false,
    }),
    headers: {
      authorization: `Bearer ${apiKeyValue}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
}

async function requestStreamingCachedCompletion(
  cachePartitionKey: string,
  apiKeyValue: string,
) {
  return fetch(`${baseUrl}/v1/chat/completions`, {
    body: JSON.stringify({
      messages: [
        {
          content: `workspace streaming cache ${cachePartitionKey}`,
          role: "user",
        },
      ],
      model: "openai/gpt-4.1-mini",
      prompt_cache_key: cachePartitionKey,
      stream: true,
      stream_options: { include_usage: true },
    }),
    headers: {
      authorization: `Bearer ${apiKeyValue}`,
      "content-type": "application/json",
      "x-openrouter-metadata": "enabled",
    },
    method: "POST",
  });
}

function readSseJsonFrames(text: string) {
  const frames: Array<Record<string, unknown>> = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice("data:".length).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      const parsed = JSON.parse(payload) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        frames.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Ignore provider keepalive or diagnostic frames.
    }
  }
  return frames;
}

async function waitForStreamingCacheEntry(promptCacheKey: string) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const [entry] = await db
      .select({ id: responseCacheEntry.id })
      .from(responseCacheEntry)
      .where(
        and(
          eq(responseCacheEntry.userId, userId),
          eq(responseCacheEntry.promptCacheKey, promptCacheKey),
          eq(responseCacheEntry.isStreaming, true),
        ),
      )
      .limit(1);
    if (entry) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

async function readFacts() {
  const [wallet] = await db
    .select({ balance: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, userId))
    .limit(1);
  const [debits] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, userId),
        eq(creditLedger.type, "debit"),
        gte(creditLedger.createdAt, startedAt),
      ),
    );
  const [billable] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.apiKeyId, keyId),
        gte(usageEvent.createdAt, startedAt),
        sql`${usageEvent.costMicroUsd} > 0`,
      ),
    );
  const [rejections] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.apiKeyId, keyId),
        gte(usageEvent.createdAt, startedAt),
        eq(usageEvent.costMicroUsd, 0),
        eq(usageEvent.statusCode, "403"),
      ),
    );
  return {
    billableUsageCount: billable?.count ?? 0,
    debitCount: debits?.count ?? 0,
    providerDispatches: await readProviderStats(),
    rejectionCount: rejections?.count ?? 0,
    walletBalance: wallet?.balance ?? 0,
  };
}

async function setOnlyBudget(interval: Interval, amount: number) {
  await clearBudgets();
  const limitUsd = amount / 1_000_000;
  const response = await fetch(
    `${baseUrl}/api/v1/workspaces/${encodeURIComponent(workspaceId)}/budgets/${interval}`,
    {
      body: JSON.stringify({ limit_usd: limitUsd }),
      headers: {
        authorization: `Bearer ${managementPlaintextKey}`,
        "content-type": "application/json",
      },
      method: "PUT",
    },
  );
  const body = (await response.json()) as Record<string, unknown>;
  const data = readRecord(body.data);
  assert(
    response.ok &&
      readString(data.workspace_id) === workspaceId &&
      readString(data.reset_interval) === interval &&
      Number(data.limit_usd) === limitUsd,
    `workspace_${interval}_budget_set_via_management_api`,
    {
      limit_usd: data.limit_usd ?? null,
      status: response.status,
      workspace_id: readString(data.workspace_id) || null,
    },
  );
}

async function insertSyntheticUsage(input: {
  costMicroUsd: number;
  isByok: boolean;
}) {
  const id = randomUUID();
  await db.insert(usageEvent).values({
    apiKeyId: keyId,
    costMicroUsd: input.costMicroUsd,
    id,
    isByok: input.isByok,
    model: "openai/gpt-4.1-mini",
    provider: "openai",
    statusCode: "200",
    userId,
    workspaceId,
  });
  return id;
}

async function insertSyntheticStreamingUsage(isByok: boolean) {
  const id = randomUUID();
  await db.insert(usageEvent).values({
    apiKeyId: keyId,
    errorMessage: null,
    id,
    isByok,
    model: "openai/gpt-4.1-mini",
    provider: "openai",
    statusCode: "200",
    streamed: true,
    streamAccountingState: "pending",
    userId,
    workspaceId,
  });
  return id;
}

async function clearBudgets() {
  for (const interval of ["daily", "weekly", "monthly", "lifetime"] as const) {
    const response = await fetch(
      `${baseUrl}/api/v1/workspaces/${encodeURIComponent(workspaceId)}/budgets/${interval}`,
      {
        headers: { authorization: `Bearer ${managementPlaintextKey}` },
        method: "DELETE",
      },
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert(
      response.ok && body.deleted === true,
      `workspace_${interval}_budget_cleared_via_management_api`,
      { status: response.status },
    );
  }
}

async function readProviderStats() {
  const response = await fetch(`${fakeProviderOrigin}/__fixture/stats`);
  const body = (await response.json()) as Record<string, unknown>;
  return Number(body.chat_completion_dispatches ?? 0);
}

async function readResponseCacheEntryMetrics(promptCacheKey: string) {
  const [row] = await db
    .select({
      count: sql<number>`count(*)::int`,
      hitCount: sql<number>`coalesce(sum(${responseCacheEntry.hitCount}), 0)::int`,
    })
    .from(responseCacheEntry)
    .where(
      and(
        eq(responseCacheEntry.userId, userId),
        eq(responseCacheEntry.promptCacheKey, promptCacheKey),
      ),
    );
  return { count: row?.count ?? 0, hitCount: row?.hitCount ?? 0 };
}

async function resetProviderStats() {
  await fetch(`${fakeProviderOrigin}/__fixture/reset`, { method: "POST" });
}

async function fetchJson(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = (await response.json()) as Record<string, unknown>;
  return { body, response };
}

function readBudgets(row: {
  dailyBudgetMicroUsd: number | null;
  lifetimeBudgetMicroUsd: number | null;
  monthlyBudgetMicroUsd: number | null;
  weeklyBudgetMicroUsd: number | null;
}) {
  return {
    daily: row.dailyBudgetMicroUsd,
    lifetime: row.lifetimeBudgetMicroUsd,
    monthly: row.monthlyBudgetMicroUsd,
    weekly: row.weeklyBudgetMicroUsd,
  };
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function readRouteAttempts(value: string | null) {
  if (!value) return [];

  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter(
          (attempt): attempt is { byok: boolean; status: number } =>
            Boolean(attempt) &&
            typeof attempt === "object" &&
            "byok" in attempt &&
            typeof attempt.byok === "boolean" &&
            "status" in attempt &&
            typeof attempt.status === "number",
        )
      : [];
  } catch {
    return [];
  }
}

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, value });
}

function writeArtifacts(value: typeof artifact) {
  const directory = ".artifacts/automation";
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    `${directory}/openrouter-workspace-budget-enforcement-smoke.json`,
    `${JSON.stringify(value, null, 2)}\n`,
  );
}

// These settlement fixtures require known cost; unknown must fail the smoke.
function requireKnownUsageCost<T extends { costMicroUsd: number | null }>(
  row: T | undefined,
) {
  if (!row) return undefined;
  if (row.costMicroUsd === null) {
    throw new Error("Expected known usage cost for workspace settlement fixture");
  }
  return { ...row, costMicroUsd: row.costMicroUsd };
}
