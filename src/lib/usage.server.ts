import { randomUUID } from "node:crypto";

import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";

import { db } from "#/db";
import {
  apiKey,
  developerApp,
  providerIncident,
  usageEvent,
  workspace,
  workspaceMember,
} from "#/db/schema";

// Compatibility read for the older BYOK fee calculator. Actual wallet
// settlement stays in the newer transaction-aware billing implementation.
export async function countByokRequestsMonthToDate(userId: string) {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const [row] = await db.select({ count: sql<number>`count(*)::int` })
    .from(usageEvent)
    .where(and(
      eq(usageEvent.userId, userId),
      eq(usageEvent.isByok, true),
      gte(usageEvent.createdAt, start),
      lt(usageEvent.createdAt, end),
    ));
  return row?.count ?? 0;
}
import { gatewayModels, type ProviderId } from "#/lib/ai/models";
import { gatewayProviders } from "#/lib/ai/providers";
import type {
  GatewayProviderOperationalSignal,
  GatewayProviderOperationalSignals,
} from "#/lib/ai/model-endpoints";
import {
  getLatestCompletedUtcDayWindow,
  getPublicCompletedUtcWindow,
} from "#/lib/public-analytics-window";
import { classifyProviderHealth } from "#/lib/provider-health";
import { normalizeAppUrl } from "#/lib/gateway-core/app-attribution";
import { readCurrentSession } from "#/lib/session.server";
import { buildActivityStatusCondition } from './activity-status-filter.server';
import { currentUsageLedgerScope } from './usage-ledger-scope.server';
import {
  getWorkspaceBudgetWindowStart,
  type WorkspaceBudgetInterval,
} from "#/lib/workspace-budget";
import {
  evaluateWorkspaceCapability,
  parseWorkspaceDeveloperBillingRolesEnabled,
} from "#/lib/workspace-capabilities";
import {
  parseGenerationRouteAttempts,
  serializeGenerationRouteAttempts,
  toOpenRouterProviderResponses,
} from "#/lib/generation-route-attempts";

export { getWorkspaceBudgetWindowStart } from "#/lib/workspace-budget";
export type { WorkspaceBudgetInterval } from "#/lib/workspace-budget";

const DEFAULT_DAILY_REQUEST_LIMIT = 100;
// Sum native decimals before rounding to display micro-USD. Legacy usage keeps
// its original integer accounting; this expression never writes either ledger.
const usageCostForTotals = sql`coalesce(${usageEvent.nativeCostUsd} * 1000000, ${usageEvent.costMicroUsd})`;
const DEFAULT_MONTHLY_COST_LIMIT_MICRO_USD = 5_000_000;
const DEFAULT_PER_KEY_REQUESTS_PER_MINUTE = 60;

export type UsageQuota = {
  dailyRequestLimit: number;
  monthlyCostLimitMicroUsd: number;
  requestsToday: number;
  costMicroUsd30d: number;
  unknownCostRequests?: number;
  dailyRequestsRemaining: number;
  monthlyCostRemainingMicroUsd: number;
  allowed: boolean;
  reason: "daily_request_limit" | "monthly_cost_limit" | null;
};

export type ApiKeyRateLimit = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
  requestsInWindow: number;
  windowSeconds: number;
};

export type ApiKeySpendLimit = {
  allowed: boolean;
  budgetMicroUsd: number | null;
  costMicroUsd30d: number;
  unknownCostRequests?: number;
  remainingMicroUsd: number | null;
  resetInterval: "daily" | "weekly" | "monthly";
};

export type WorkspaceSpendLimit = {
  allowed: boolean;
  budgetMicroUsd: number | null;
  costMicroUsd: number;
  remainingMicroUsd: number | null;
  resetInterval: WorkspaceBudgetInterval | null;
  workspaceId: string | null;
};

export type WorkspaceBillingAggregate = Readonly<{
  monthlyBudgetMicroUsd: number | null;
  requests30d: number;
  totalCostMicroUsd30d: number;
  totalTokens30d: number;
  unknownCostRequests: number;
  workspaceId: string;
  workspaceName: string;
}>;

type WorkspaceBillingAggregateResult =
  | WorkspaceBillingAggregate
  | { error: "not_found" };

export type WorkspaceUsageAggregate = Readonly<{
  requests30d: number;
  totalCostMicroUsd30d: number;
  totalTokens30d: number;
  unknownCostRequests: number;
  workspaceId: string;
  workspaceName: string;
}>;

type WorkspaceUsageAggregateResult =
  | WorkspaceUsageAggregate
  | { error: "not_found" };

type ApiKeyUsageWindow = {
  unknownCostRequests: number;
  unknownByokCostRequests: number;
  byokCostMicroUsd: number;
  costMicroUsd: number;
  errors: number;
  requests: number;
  tokens: number;
};

export type ProviderTelemetrySample = {
  completionTokens: number;
  latencyMs: number | null;
  provider: string;
  statusCode: string | number;
};

export type PublicProviderIncident = {
  body: string;
  provider: string;
  resolvedAt: string | null;
  severity: "healthy" | "slow" | "degraded" | "ready";
  source: string;
  startedAt: string;
  title: string;
};

type PublicAppRouteAttribution = {
  topModel: string | null;
  topModelTokens: bigint;
  topProvider: string | null;
  topProviderTokens: bigint;
};

type PublicAppModelAttributionRow = {
  appKey: string;
  model: string;
  totalTokens: string;
};

type PublicAppProviderAttributionRow = {
  appKey: string;
  provider: string;
  totalTokens: string;
};

export type GenerationUsageRow = {
  id: string;
  appId: string | null;
  appCategories: string | null;
  appTitle: string | null;
  appUrl: string | null;
  apiKeyId?: string | null;
  apiKeyHash?: string | null;
  apiKeyName?: string | null;
  apiType: UsageApiType;
  cacheDiscountMicroUsd: number;
  cachedTokens: number;
  completionTokens: number;
  costMicroUsd: number | null;
  createdAt: Date;
  errorMessage: string | null;
  finishReason: string | null;
  latencyMs: number | null;
  model: string;
  promptTokens: number;
  provider: string;
  providerRequestId: string | null;
  routeAttempts?: string | null;
  cacheWriteTokens: number;
  responseCacheSourceId: string | null;
  byokCredentialId: string | null;
  isByok: boolean;
  generationName: string | null;
  parentSpanId: string | null;
  sessionId: string | null;
  spanName: string | null;
  statusCode: string;
  streamed: boolean;
  streamAccountingState?: string | null;
  traceId: string | null;
  traceName: string | null;
  totalTokens: number;
  workspaceId?: string | null;
  workspaceName?: string | null;
};

export type UsageApiType =
  | "completions"
  | "embeddings"
  | "rerank"
  | "tts"
  | "stt"
  | "video";

export type LogUsageEventInput = {
  id?: string;
  userId: string;
  apiKeyId?: string;
  apiKeyName?: string;
  appId?: string | null;
  appCategories?: Array<string>;
  apiType?: UsageApiType;
  model: string;
  provider: string;
  statusCode: number;
  promptTokens?: number;
  completionTokens?: number;
  cachedTokens?: number;
  cacheWriteTokens?: number;
  cacheDiscountMicroUsd?: number;
  totalTokens?: number;
  costMicroUsd?: number | null;
  responseCacheSourceId?: string | null;
  latencyMs?: number;
  providerRequestId?: string;
  inferenceBillingAttemptId?: string | null;
  routeAttempts?: string | null;
  byokCredentialId?: string | null;
  isByok?: boolean;
  finishReason?: string | null;
  streamed?: boolean;
  generationName?: string | null;
  guardrailFlagCount?: number;
  guardrailRedactionCount?: number;
  parentSpanId?: string | null;
  sessionId?: string | null;
  spanName?: string | null;
  traceId?: string | null;
  traceName?: string | null;
  appUrl?: string | null;
  appTitle?: string | null;
  errorMessage?: string | null;
  streamAccountingState?: "pending" | "finalized" | "quarantined" | null;
  streamAccountingClosedAt?: Date | null;
  workspaceId?: string | null;
};

type UsageEventInsertExecutor = Pick<typeof db, "insert">;

export async function logUsageEvent(
  input: LogUsageEventInput,
  database: UsageEventInsertExecutor = db,
) {
  const guardrailFlagCount = readGuardrailAuditCount(input.guardrailFlagCount);
  const guardrailRedactionCount = readGuardrailAuditCount(
    input.guardrailRedactionCount,
  );
  if (
    input.costMicroUsd === null &&
    !(input.isByok && input.apiType === "embeddings") &&
    !(input.apiType === "completions" && ["response_usage_unavailable", "response_provider_failure"].includes(input.errorMessage ?? "")) &&
    !(input.streamed && ["pending", "quarantined"].includes(input.streamAccountingState ?? ""))
  ) {
    throw new Error(
      "Unknown cost requires explicit unavailable Responses evidence, BYOK embeddings, or unresolved stream accounting.",
    );
  }
  const id = input.id ?? randomUUID();

  await database.insert(usageEvent).values({
    id,
    userId: input.userId,
    apiKeyId: input.apiKeyId,
    apiKeyName: input.apiKeyName,
    workspaceId: input.workspaceId,
    appId: input.appId,
    appCategories: serializeAppCategories(input.appCategories),
    // OpenRouter generation metadata groups Responses under `completions` in
    // the current public schema, while embeddings/rerank/audio/video keep their
    // own API type. Persist it once so billing, activity, and metadata agree.
    apiType: input.apiType ?? "completions",
    model: input.model,
    provider: input.provider,
    statusCode: String(input.statusCode),
    promptTokens: input.promptTokens ?? 0,
    completionTokens: input.completionTokens ?? 0,
    cachedTokens: input.cachedTokens ?? 0,
    cacheWriteTokens: input.cacheWriteTokens ?? 0,
    cacheDiscountMicroUsd: input.cacheDiscountMicroUsd ?? 0,
    responseCacheSourceId: input.responseCacheSourceId,
    totalTokens:
      input.totalTokens ??
      (input.promptTokens ?? 0) + (input.completionTokens ?? 0),
    costMicroUsd: input.costMicroUsd === undefined ? 0 : input.costMicroUsd,
    latencyMs: input.latencyMs ?? null,
    providerRequestId: input.providerRequestId,
    inferenceBillingAttemptId: input.inferenceBillingAttemptId,
    routeAttempts: serializeGenerationRouteAttempts(input.routeAttempts),
    // Persist BYOK as a billing fact. Response headers are useful for the
    // caller, but invoices, activity summaries, and generation metadata need a
    // durable source of truth after the request body has left memory.
    byokCredentialId: input.byokCredentialId,
    isByok: input.isByok ?? false,
    finishReason: input.finishReason,
    streamed: input.streamed ?? false,
    traceId: input.traceId,
    traceName: input.traceName,
    spanName: input.spanName,
    generationName: input.generationName,
    guardrailFlagCount,
    guardrailRedactionCount,
    parentSpanId: input.parentSpanId,
    sessionId: input.sessionId,
    appUrl: input.appUrl,
    appTitle: input.appTitle,
    errorMessage: input.errorMessage,
    streamAccountingState: input.streamAccountingState,
    streamAccountingClosedAt: input.streamAccountingClosedAt,
  });

  return { id };
}

function readGuardrailAuditCount(value: number | undefined) {
  const count = value ?? 0;
  if (!Number.isInteger(count) || count < 0 || count > 2_147_483_647) {
    throw new Error('Guardrail audit counts must be nonnegative PostgreSQL integers.');
  }
  return count;
}

export async function logUsageRejectionEvent(input: {
  userId: string;
  apiKeyId: string;
  apiKeyName?: string | null;
  appCategories?: Array<string>;
  appTitle?: string | null;
  appUrl?: string | null;
  apiType?: UsageApiType;
  errorMessage: string;
  latencyMs?: number;
  model: string;
  provider: string;
  statusCode: number;
  workspaceId?: string | null;
}) {
  // Rejections happen before provider dispatch, so they have no token usage or
  // cost. Persisting them in the normal usage ledger gives support and billing
  // views one audit trail for successful generations and commercial guardrails.
  return logUsageEvent({
    apiKeyId: input.apiKeyId,
    apiKeyName: input.apiKeyName ?? undefined,
    appCategories: input.appCategories,
    appTitle: input.appTitle,
    appUrl: input.appUrl,
    apiType: input.apiType,
    costMicroUsd: 0,
    errorMessage: input.errorMessage,
    latencyMs: input.latencyMs,
    model: input.model,
    provider: input.provider,
    statusCode: input.statusCode,
    totalTokens: 0,
    userId: input.userId,
    workspaceId: input.workspaceId,
  });
}

export async function getGenerationForApiKey(input: {
  apiKeyId: string;
  generationId: string;
  userId: string;
}) {
  const [row] = await db
    .select({
      id: usageEvent.id,
      appId: usageEvent.appId,
      appCategories: usageEvent.appCategories,
      appTitle: usageEvent.appTitle,
      appUrl: usageEvent.appUrl,
      apiKeyId: usageEvent.apiKeyId,
      apiKeyHash: apiKey.keyHash,
      apiKeyName: usageEvent.apiKeyName,
      apiType: usageEvent.apiType,
      completionTokens: usageEvent.completionTokens,
      cachedTokens: usageEvent.cachedTokens,
      cacheWriteTokens: usageEvent.cacheWriteTokens,
      cacheDiscountMicroUsd: usageEvent.cacheDiscountMicroUsd,
      costMicroUsd: usageEvent.costMicroUsd,
      createdAt: usageEvent.createdAt,
      errorMessage: usageEvent.errorMessage,
      finishReason: usageEvent.finishReason,
      latencyMs: usageEvent.latencyMs,
      model: usageEvent.model,
      promptTokens: usageEvent.promptTokens,
      provider: usageEvent.provider,
      providerRequestId: usageEvent.providerRequestId,
      routeAttempts: usageEvent.routeAttempts,
      responseCacheSourceId: usageEvent.responseCacheSourceId,
      byokCredentialId: usageEvent.byokCredentialId,
      isByok: usageEvent.isByok,
      generationName: usageEvent.generationName,
      parentSpanId: usageEvent.parentSpanId,
      sessionId: usageEvent.sessionId,
      spanName: usageEvent.spanName,
      statusCode: usageEvent.statusCode,
      streamed: usageEvent.streamed,
      streamAccountingState: usageEvent.streamAccountingState,
      traceId: usageEvent.traceId,
      traceName: usageEvent.traceName,
      totalTokens: usageEvent.totalTokens,
      workspaceId: usageEvent.workspaceId,
      workspaceName: sql<string | null>`coalesce(${workspace.name}, null)`,
    })
    .from(usageEvent)
    .leftJoin(
      apiKey,
      and(
        eq(usageEvent.apiKeyId, apiKey.id),
        eq(apiKey.userId, usageEvent.userId),
      ),
    )
    .leftJoin(
      workspace,
      and(
        eq(usageEvent.workspaceId, workspace.id),
        eq(workspace.userId, usageEvent.userId),
      ),
    )
    .where(
      and(
        eq(usageEvent.id, input.generationId),
        currentUsageLedgerScope(),
        eq(usageEvent.userId, input.userId),
        eq(usageEvent.apiKeyId, input.apiKeyId),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  return formatGenerationMetadata({
    ...row,
    apiType: normalizeUsageApiType(row.apiType),
  });
}

export async function getGenerationForCurrentUser(input: {
  generationId: string;
}) {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return getGenerationForUser({
    generationId: input.generationId,
    userId: session.user.id,
  });
}

export async function getGenerationForUser(input: {
  generationId: string;
  userId: string;
}) {
  const generationId = input.generationId.trim();

  if (!generationId) {
    return null;
  }

  const [row] = await db
    .select({
      id: usageEvent.id,
      appId: usageEvent.appId,
      appCategories: usageEvent.appCategories,
      appTitle: usageEvent.appTitle,
      appUrl: usageEvent.appUrl,
      apiKeyId: usageEvent.apiKeyId,
      apiKeyHash: apiKey.keyHash,
      apiKeyName: usageEvent.apiKeyName,
      apiType: usageEvent.apiType,
      completionTokens: usageEvent.completionTokens,
      cachedTokens: usageEvent.cachedTokens,
      cacheWriteTokens: usageEvent.cacheWriteTokens,
      cacheDiscountMicroUsd: usageEvent.cacheDiscountMicroUsd,
      costMicroUsd: usageEvent.costMicroUsd,
      createdAt: usageEvent.createdAt,
      errorMessage: usageEvent.errorMessage,
      finishReason: usageEvent.finishReason,
      latencyMs: usageEvent.latencyMs,
      model: usageEvent.model,
      promptTokens: usageEvent.promptTokens,
      provider: usageEvent.provider,
      providerRequestId: usageEvent.providerRequestId,
      routeAttempts: usageEvent.routeAttempts,
      responseCacheSourceId: usageEvent.responseCacheSourceId,
      byokCredentialId: usageEvent.byokCredentialId,
      isByok: usageEvent.isByok,
      generationName: usageEvent.generationName,
      parentSpanId: usageEvent.parentSpanId,
      sessionId: usageEvent.sessionId,
      spanName: usageEvent.spanName,
      statusCode: usageEvent.statusCode,
      streamed: usageEvent.streamed,
      streamAccountingState: usageEvent.streamAccountingState,
      traceId: usageEvent.traceId,
      traceName: usageEvent.traceName,
      totalTokens: usageEvent.totalTokens,
      workspaceId: usageEvent.workspaceId,
      workspaceName: sql<string | null>`coalesce(${workspace.name}, null)`,
    })
    .from(usageEvent)
    .leftJoin(
      apiKey,
      and(
        eq(usageEvent.apiKeyId, apiKey.id),
        eq(apiKey.userId, usageEvent.userId),
      ),
    )
    .leftJoin(
      workspace,
      and(
        eq(usageEvent.workspaceId, workspace.id),
        eq(workspace.userId, usageEvent.userId),
      ),
    )
    .where(
      and(eq(usageEvent.id, generationId), eq(usageEvent.userId, input.userId), currentUsageLedgerScope()),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  return formatGenerationMetadata({
    ...row,
    apiType: normalizeUsageApiType(row.apiType),
  });
}

export function formatGenerationMetadata(row: GenerationUsageRow) {
  const statusCode = Number(row.statusCode);
  const status =
    Number.isFinite(statusCode) && statusCode >= 200 && statusCode < 400
      ? "success"
      : "error";
  const totalCostUsd =
    row.costMicroUsd === null ? null : microUsdToUsd(row.costMicroUsd);
  const routeAttempts = parseGenerationRouteAttempts(row.routeAttempts);

  // This endpoint intentionally returns operational metadata only. Prompt and
  // completion bodies stay out of usage_event so generation lookups remain safe
  // for dashboards, resellers, and automated billing reconciliation.
  return {
    data: {
      id: row.id,
      api_key_id: row.apiKeyHash ?? null,
      api_key_name: row.apiKeyName ?? null,
      model: row.model,
      provider_name: row.provider,
      provider: row.provider,
      status,
      status_code: Number.isFinite(statusCode) ? statusCode : row.statusCode,
      created_at: row.createdAt.toISOString(),
      data_region: null,
      upstream_id: row.providerRequestId,
      upstream_status_code: Number.isFinite(statusCode) ? statusCode : null,
      total_cost: totalCostUsd,
      total_cost_micro_usd: row.costMicroUsd,
      cache_discount:
        row.cacheDiscountMicroUsd > 0
          ? microUsdToUsd(row.cacheDiscountMicroUsd)
          : null,
      upstream_inference_cost: null,
      tokens_prompt: row.promptTokens,
      tokens_completion: row.completionTokens,
      tokens_total: row.totalTokens,
      native_tokens_prompt: row.promptTokens,
      native_tokens_completion: row.completionTokens,
      native_tokens_completion_images: 0,
      native_tokens_cached: row.cachedTokens,
      native_tokens_cache_write: row.cacheWriteTokens,
      native_tokens_reasoning: 0,
      native_tokens_total: row.totalTokens,
      cache_discount_micro_usd: row.cacheDiscountMicroUsd,
      finish_reason: row.finishReason,
      native_finish_reason: row.finishReason,
      byok_credential_id: row.byokCredentialId,
      is_byok: row.isByok,
      api_type: row.apiType,
      app_id: parseNumericAppId(row.appId),
      external_user: null,
      http_referer: row.appUrl,
      moderation_latency: null,
      num_fetches: null,
      num_input_audio_prompt: 0,
      num_media_completion: 0,
      num_media_prompt: 0,
      num_search_results: null,
      provider_responses: toOpenRouterProviderResponses(routeAttempts),
      // Gateway extension retaining the safe routing reason alongside the
      // OpenRouter-compatible provider_responses projection above.
      route_attempts: routeAttempts,
      request_id: null,
      response_cache_source_id: row.responseCacheSourceId,
      router: null,
      service_tier: null,
      upstream_inference_cost_micro_usd: null,
      user_agent: null,
      web_search_engine: null,
      // OpenRouter's generation metadata treats `usage` as USD spend. Keep
      // token counts in explicit token fields so billing reconciliation does
      // not depend on gateway-specific overloads of the same property.
      usage: totalCostUsd,
      usage_include: true,
      generation_time: row.latencyMs,
      latency_ms: row.latencyMs,
      latency: row.latencyMs,
      latency_seconds: row.latencyMs === null ? null : row.latencyMs / 1000,
      provider_request_id: row.providerRequestId,
      trace_id: row.traceId,
      trace_name: row.traceName,
      span_name: row.spanName,
      generation_name: row.generationName,
      parent_span_id: row.parentSpanId,
      session_id: row.sessionId,
      origin: row.appUrl,
      app_category_list: parseAppRankingCategories(row.appCategories),
      app_categories: parseAppRankingCategories(row.appCategories),
      app_url: row.appUrl,
      app_title: row.appTitle,
      workspace_id: row.workspaceId ?? null,
      workspace_name: row.workspaceName ?? null,
      streamed: row.streamed,
      stream_accounting_state: row.streamAccountingState ?? null,
      cancelled:
        row.finishReason === "cancelled" ||
        row.errorMessage === "client_cancelled",
      error: row.errorMessage,
    },
  };
}

function parseNumericAppId(appId: string | null) {
  if (!appId) {
    return null;
  }

  const value = Number(appId);
  return Number.isSafeInteger(value) ? value : null;
}

function normalizeUsageApiType(input: string): UsageApiType {
  return isUsageApiType(input) ? input : "completions";
}

function isUsageApiType(input: string): input is UsageApiType {
  return (
    input === "completions" ||
    input === "embeddings" ||
    input === "rerank" ||
    input === "tts" ||
    input === "stt" ||
    input === "video"
  );
}

export async function getProviderOperationalSignals(
  windowMinutes = 30,
): Promise<GatewayProviderOperationalSignals> {
  return getProviderOperationalSignalsForWindow({ windowMinutes });
}

export async function getModelProviderOperationalSignals(
  modelId: string,
  windowMinutes = 30,
): Promise<GatewayProviderOperationalSignals> {
  return getProviderOperationalSignalsForWindow({ modelId, windowMinutes });
}

async function getProviderOperationalSignalsForWindow({
  modelId,
  windowMinutes,
}: {
  modelId?: string;
  windowMinutes: number;
}): Promise<GatewayProviderOperationalSignals> {
  const since = new Date();
  since.setMinutes(since.getMinutes() - windowMinutes);
  const conditions = [
    currentUsageLedgerScope(),
    gte(usageEvent.createdAt, since),
  ];

  if (modelId) {
    conditions.push(eq(usageEvent.model, modelId));
  }

  const rows = await catchPublicAnalyticsDrift(
    db
      .select({
        completionTokens: usageEvent.completionTokens,
        latencyMs: usageEvent.latencyMs,
        provider: usageEvent.provider,
        statusCode: usageEvent.statusCode,
      })
      .from(usageEvent)
      .where(and(...conditions)),
    [],
    modelId
      ? "getModelProviderOperationalSignals"
      : "getProviderOperationalSignals",
  );

  return buildProviderOperationalSignals(rows);
}

export const PROVIDER_PERFORMANCE_MIN_SAMPLES = 10;
export const PROVIDER_UPTIME_MIN_SAMPLES = 100;

export function buildProviderOperationalSignals(
  samples: Array<ProviderTelemetrySample>,
): GatewayProviderOperationalSignals {
  const knownProviders = new Set<string>(
    gatewayModels.map((model) => model.provider),
  );
  const grouped = new Map<ProviderId, Array<ProviderTelemetrySample>>();

  for (const sample of samples) {
    if (!knownProviders.has(sample.provider)) {
      continue;
    }

    const provider = sample.provider as ProviderId;
    grouped.set(provider, [...(grouped.get(provider) ?? []), sample]);
  }

  return Object.fromEntries(
    Array.from(grouped.entries()).map(([provider, providerSamples]) => {
      return [provider, buildProviderOperationalSignal(providerSamples)];
    }),
  ) as GatewayProviderOperationalSignals;
}

function buildProviderOperationalSignal(
  samples: Array<ProviderTelemetrySample>,
): GatewayProviderOperationalSignal {
  const successes = samples.filter((sample) =>
    isSuccessfulStatus(sample.statusCode),
  );
  const latencySeconds = successes
    .flatMap((sample) =>
      sample.latencyMs === null ? [] : [sample.latencyMs / 1000],
    )
    .filter((value) => Number.isFinite(value) && value > 0);
  const throughputSamples = successes
    .flatMap((sample) => {
      if (sample.latencyMs === null) {
        return [];
      }
      const seconds = sample.latencyMs / 1000;

      return seconds > 0 ? [sample.completionTokens / seconds] : [];
    })
    .filter((value) => Number.isFinite(value) && value > 0);
  const uptimeLast30m =
    samples.length >= PROVIDER_UPTIME_MIN_SAMPLES
      ? roundPercent((successes.length / samples.length) * 100)
      : null;
  const latencyPublished =
    latencySeconds.length >= PROVIDER_PERFORMANCE_MIN_SAMPLES;
  const throughputPublished =
    throughputSamples.length >= PROVIDER_PERFORMANCE_MIN_SAMPLES;

  // The OpenRouter-compatible endpoint shape uses percentile windows. We derive
  // them from local gateway usage so model pages and routing preflight reflect
  // observed provider behavior instead of static catalog claims.
  return {
    latencyLast30m: {
      p50: latencyPublished ? percentile(latencySeconds, 0.5) : null,
      p75: latencyPublished ? percentile(latencySeconds, 0.75) : null,
      p90: latencyPublished ? percentile(latencySeconds, 0.9) : null,
      p99: latencyPublished ? percentile(latencySeconds, 0.99) : null,
    },
    sampleCount: samples.length,
    // OpenRouter encodes endpoint availability as numeric status codes. Use -1
    // for a generic provider outage so the public endpoint catalog and routing
    // policy speak the same contract as client SDKs.
    // Do not trip public status from probes or a small sample.
    status: uptimeLast30m !== null && uptimeLast30m < 30 ? -1 : 0,
    throughputLast30m: {
      p50: throughputPublished ? percentile(throughputSamples, 0.5) : null,
      p75: throughputPublished ? percentile(throughputSamples, 0.75) : null,
      p90: throughputPublished ? percentile(throughputSamples, 0.9) : null,
      p99: throughputPublished ? percentile(throughputSamples, 0.99) : null,
    },
    uptimeLast30m,
  };
}

function percentile(values: Array<number>, quantile: number) {
  if (values.length === 0) {
    return null;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * quantile) - 1),
  );

  return roundMetric(sorted[index] ?? 0);
}

function roundMetric(value: number) {
  return Number(value.toFixed(3));
}

function roundPercent(value: number) {
  return Number(value.toFixed(1));
}

function isSuccessfulStatus(input: string | number) {
  const status = Number(input);

  return Number.isFinite(status) && status >= 200 && status < 400;
}

export async function getUsageQuotaForUser(
  userId: string,
): Promise<UsageQuota> {
  const dailyRequestLimit = readPositiveInt(
    process.env.FREE_DAILY_REQUEST_LIMIT,
    DEFAULT_DAILY_REQUEST_LIMIT,
  );
  const monthlyCostLimitMicroUsd = readPositiveInt(
    process.env.FREE_MONTHLY_COST_LIMIT_MICRO_USD,
    DEFAULT_MONTHLY_COST_LIMIT_MICRO_USD,
  );
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);

  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [daily] = await db
    .select({
      requests: sql<number>`count(*)::int`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.userId, userId),
        gte(usageEvent.createdAt, dayStart),
        currentUsageLedgerScope(),
      ),
    );

  const [monthly] = await db
    .select({
      costMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.userId, userId),
        gte(usageEvent.createdAt, since),
        currentUsageLedgerScope(),
      ),
    );

  const requestsToday = daily?.requests ?? 0;
  const costMicroUsd30d = monthly?.costMicroUsd ?? 0;
  const unknownCostRequests = monthly?.unknownCostRequests ?? 0;
  const reason =
    requestsToday >= dailyRequestLimit
      ? "daily_request_limit"
      : unknownCostRequests > 0 || costMicroUsd30d >= monthlyCostLimitMicroUsd
        ? "monthly_cost_limit"
        : null;

  return {
    allowed: !reason,
    costMicroUsd30d,
    unknownCostRequests,
    dailyRequestLimit,
    dailyRequestsRemaining: Math.max(0, dailyRequestLimit - requestsToday),
    monthlyCostLimitMicroUsd,
    monthlyCostRemainingMicroUsd:
      unknownCostRequests > 0
        ? 0
        : Math.max(0, monthlyCostLimitMicroUsd - costMicroUsd30d),
    reason,
    requestsToday,
  };
}

export async function getApiKeyRateLimit(
  apiKeyId: string,
  requestsPerMinute?: number | null,
): Promise<ApiKeyRateLimit> {
  const limit =
    requestsPerMinute && requestsPerMinute > 0
      ? requestsPerMinute
      : readPositiveInt(
          process.env.PER_KEY_REQUESTS_PER_MINUTE,
          DEFAULT_PER_KEY_REQUESTS_PER_MINUTE,
        );
  const since = new Date(Date.now() - 60_000);

  const summaries = await db.execute<{ requests: number }>(sql`
    select count(*)::int as requests from (
      select distinct coalesce(r.admission_id,r.id) as id from api_key_token_reservation r
      where r.api_key_id=${apiKeyId} and r.created_at >= ${since}
      union all
      select u.id from usage_event u where u.api_key_id=${apiKeyId} and u.created_at >= ${since}
        and not exists (select 1 from api_key_token_reservation r where r.generation_id=u.id)
    ) admitted`);
  const requestsInWindow = summaries.rows[0]?.requests ?? 0;

  return {
    allowed: requestsInWindow < limit,
    limit,
    remaining: Math.max(0, limit - requestsInWindow),
    resetSeconds: 60,
    requestsInWindow,
    windowSeconds: 60,
  };
}

export async function getApiKeySpendLimit(
  apiKeyId: string,
  monthlyBudgetMicroUsd?: number | null,
  budgetResetInterval?: string | null,
  includeByokUsageInLimits = true,
): Promise<ApiKeySpendLimit> {
  const resetInterval = normalizeBudgetResetInterval(budgetResetInterval);
  const since = getBudgetWindowStart(resetInterval);

  const [summary] = await db
    .select({
      costMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.apiKeyId, apiKeyId),
        gte(usageEvent.createdAt, since),
        includeByokUsageInLimits ? undefined : eq(usageEvent.isByok, false),
      ),
    );

  const costMicroUsd30d = summary?.costMicroUsd ?? 0;
  const unknownCostRequests = summary?.unknownCostRequests ?? 0;
  const remainingMicroUsd =
    monthlyBudgetMicroUsd && monthlyBudgetMicroUsd > 0
      ? unknownCostRequests > 0
        ? 0
        : Math.max(0, monthlyBudgetMicroUsd - costMicroUsd30d)
      : null;

  return {
    allowed:
      !monthlyBudgetMicroUsd ||
      monthlyBudgetMicroUsd <= 0 ||
      (unknownCostRequests === 0 && costMicroUsd30d < monthlyBudgetMicroUsd),
    budgetMicroUsd:
      monthlyBudgetMicroUsd && monthlyBudgetMicroUsd > 0
        ? monthlyBudgetMicroUsd
        : null,
    costMicroUsd30d,
    unknownCostRequests,
    remainingMicroUsd,
    resetInterval,
  };
}

// Budget-independent shared workspace spend aggregate. The request-time
// workspace snapshot remains stable if a key is later moved or deleted.
export async function sumWorkspaceSpendMicroUsd(input: {
  workspaceId: string;
  since?: Date | null;
}): Promise<number> {
  const [summary] = await db
    .select({
      costMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.workspaceId, input.workspaceId),
        eq(usageEvent.isByok, false),
        input.since ? gte(usageEvent.createdAt, input.since) : undefined,
      ),
    );

  return summary?.costMicroUsd ?? 0;
}

export async function getWorkspaceSpendLimit(input: {
  workspaceId?: string | null;
}): Promise<WorkspaceSpendLimit> {
  if (!input.workspaceId) {
    return {
      allowed: true,
      budgetMicroUsd: null,
      costMicroUsd: 0,
      remainingMicroUsd: null,
      resetInterval: null,
      workspaceId: null,
    };
  }

  const [workspaceRow] = await db
    .select({
      dailyBudgetMicroUsd: workspace.dailyBudgetMicroUsd,
      lifetimeBudgetMicroUsd: workspace.lifetimeBudgetMicroUsd,
      monthlyBudgetMicroUsd: workspace.monthlyBudgetMicroUsd,
      weeklyBudgetMicroUsd: workspace.weeklyBudgetMicroUsd,
    })
    .from(workspace)
    .where(eq(workspace.id, input.workspaceId))
    .limit(1);

  const configuredBudgets = workspaceRow
    ? (
        [
          ["daily", workspaceRow.dailyBudgetMicroUsd],
          ["weekly", workspaceRow.weeklyBudgetMicroUsd],
          ["monthly", workspaceRow.monthlyBudgetMicroUsd],
          ["lifetime", workspaceRow.lifetimeBudgetMicroUsd],
        ] as const
      ).filter(
        (entry): entry is readonly [WorkspaceBudgetInterval, number] =>
          typeof entry[1] === "number" && entry[1] > 0,
      )
    : [];

  if (configuredBudgets.length === 0) {
    return {
      allowed: true,
      budgetMicroUsd: null,
      costMicroUsd: 0,
      remainingMicroUsd: null,
      resetInterval: null,
      workspaceId: input.workspaceId,
    };
  }

  const evaluations = await Promise.all(
    configuredBudgets.map(async ([resetInterval, budgetMicroUsd]) => {
      const costMicroUsd = await sumWorkspaceSpendMicroUsd({
        workspaceId: input.workspaceId!,
        since: getWorkspaceBudgetWindowStart(resetInterval),
      });

      return {
        allowed: costMicroUsd < budgetMicroUsd,
        budgetMicroUsd,
        costMicroUsd,
        remainingMicroUsd: Math.max(0, budgetMicroUsd - costMicroUsd),
        resetInterval,
      };
    }),
  );
  const intervalRank: Record<WorkspaceBudgetInterval, number> = {
    daily: 0,
    weekly: 1,
    monthly: 2,
    lifetime: 3,
  };
  const exceededBudgets = evaluations.filter((budget) => !budget.allowed);
  const limitingBudget =
    exceededBudgets.length > 0
      ? exceededBudgets.reduce((current, candidate) =>
          intervalRank[candidate.resetInterval] >
          intervalRank[current.resetInterval]
            ? candidate
            : current,
        )
      : evaluations.reduce((current, candidate) =>
          candidate.remainingMicroUsd < current.remainingMicroUsd
            ? candidate
            : current,
        );

  return {
    ...limitingBudget,
    workspaceId: input.workspaceId,
  };
}

export async function getApiKeyUsageWindows(apiKeyId: string) {
  const now = new Date();
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);

  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - 7);

  const monthStart = new Date(now);
  monthStart.setDate(monthStart.getDate() - 30);

  const [allTime, daily, weekly, monthly] = await Promise.all([
    getApiKeyUsageWindow(apiKeyId),
    getApiKeyUsageWindow(apiKeyId, dayStart),
    getApiKeyUsageWindow(apiKeyId, weekStart),
    getApiKeyUsageWindow(apiKeyId, monthStart),
  ]);

  return {
    all_time: allTime,
    daily,
    weekly,
    monthly,
  };
}

export async function getApiKeyUsageBreakdown(apiKeyId: string) {
  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [models, providers] = await Promise.all([
    db
      .select({
        costMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
        errors: sql<number>`count(*) filter (where ${usageEvent.statusCode}::int >= 400)::int`,
        model: usageEvent.model,
        requests: sql<number>`count(*)::int`,
        tokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(
        and(
          eq(usageEvent.apiKeyId, apiKeyId),
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, since),
        ),
      )
      .groupBy(usageEvent.model)
      .orderBy(desc(sql`count(*)`))
      .limit(10),
    db
      .select({
        costMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
        errors: sql<number>`count(*) filter (where ${usageEvent.statusCode}::int >= 400)::int`,
        provider: usageEvent.provider,
        requests: sql<number>`count(*)::int`,
        tokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(
        and(
          eq(usageEvent.apiKeyId, apiKeyId),
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, since),
        ),
      )
      .groupBy(usageEvent.provider)
      .orderBy(desc(sql`count(*)`))
      .limit(10),
  ]);

  return {
    top_models: models,
    top_providers: providers,
  };
}

async function getApiKeyUsageWindow(
  apiKeyId: string,
  since?: Date,
): Promise<ApiKeyUsageWindow> {
  const conditions = [eq(usageEvent.apiKeyId, apiKeyId), currentUsageLedgerScope()];

  if (since) {
    conditions.push(gte(usageEvent.createdAt, since));
  }

  const [summary] = await db
    .select({
      byokCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}) filter (where ${usageEvent.isByok}), 0)::int`,
      unknownByokCostRequests: sql<number>`count(*) filter (where ${usageEvent.isByok} and ${usageEvent.costMicroUsd} is null)::int`,
      costMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
      errors: sql<number>`count(*) filter (where ${usageEvent.statusCode}::int >= 400)::int`,
      requests: sql<number>`count(*)::int`,
      tokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
    })
    .from(usageEvent)
    .where(and(...conditions));

  return {
    byokCostMicroUsd: summary?.byokCostMicroUsd ?? 0,
    unknownCostRequests: summary?.unknownCostRequests ?? 0,
    unknownByokCostRequests: summary?.unknownByokCostRequests ?? 0,
    costMicroUsd: summary?.costMicroUsd ?? 0,
    errors: summary?.errors ?? 0,
    requests: summary?.requests ?? 0,
    tokens: summary?.tokens ?? 0,
  };
}

export function applyLimitHeaders(
  response: Response,
  input: {
    quota: UsageQuota | null;
    rateLimit: ApiKeyRateLimit | null;
  },
) {
  if (input.rateLimit) {
    response.headers.set("x-ratelimit-limit", String(input.rateLimit.limit));
    response.headers.set(
      "x-ratelimit-remaining",
      String(input.rateLimit.remaining),
    );
    response.headers.set(
      "x-ratelimit-reset",
      String(input.rateLimit.resetSeconds),
    );
    if (!input.rateLimit.allowed) {
      response.headers.set(
        "retry-after",
        String(Math.max(1, input.rateLimit.resetSeconds)),
      );
    }
  }

  if (input.quota) {
    response.headers.set(
      "x-quota-daily-limit",
      String(input.quota.dailyRequestLimit),
    );
    response.headers.set(
      "x-quota-daily-remaining",
      String(input.quota.dailyRequestsRemaining),
    );
    response.headers.set(
      "x-quota-monthly-cost-limit-micro-usd",
      String(input.quota.monthlyCostLimitMicroUsd),
    );
    response.headers.set(
      "x-quota-monthly-cost-remaining-micro-usd",
      String(input.quota.monthlyCostRemainingMicroUsd),
    );
  }
}

export async function getUsageQuotaForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return getUsageQuotaForUser(session.user.id);
}

export async function getUsageSummaryForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return getUsageSummaryForUser(session.user.id);
}

export async function getUsageSummaryForUser(userId: string) {
  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [summary] = await db
    .select({
      requests: sql<number>`count(*)::int`,
      totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
      totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
    })
    .from(usageEvent)
    .where(
      and(eq(usageEvent.userId, userId), gte(usageEvent.createdAt, since), currentUsageLedgerScope()),
    );

  return {
    requests30d: summary?.requests ?? 0,
    totalCostMicroUsd30d: summary?.totalCostMicroUsd ?? 0,
    unknownCostRequests: summary?.unknownCostRequests ?? 0,
    totalTokens30d: summary?.totalTokens ?? 0,
  };
}

export async function listUsageEventsForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const rows = await db
    .select({
      id: usageEvent.id,
      generationId: usageEvent.id,
      sessionId: usageEvent.sessionId,
      apiKeyName: usageEvent.apiKeyName,
      apiType: usageEvent.apiType,
      appId: usageEvent.appId,
      model: usageEvent.model,
      provider: usageEvent.provider,
      statusCode: usageEvent.statusCode,
      promptTokens: usageEvent.promptTokens,
      completionTokens: usageEvent.completionTokens,
      cachedTokens: usageEvent.cachedTokens,
      cacheWriteTokens: usageEvent.cacheWriteTokens,
      cacheDiscountMicroUsd: usageEvent.cacheDiscountMicroUsd,
      totalTokens: usageEvent.totalTokens,
      costMicroUsd: usageEvent.costMicroUsd,
      latencyMs: usageEvent.latencyMs,
      providerRequestId: usageEvent.providerRequestId,
      responseCacheSourceId: usageEvent.responseCacheSourceId,
      appUrl: usageEvent.appUrl,
      appTitle: usageEvent.appTitle,
      errorMessage: usageEvent.errorMessage,
      workspaceId: usageEvent.workspaceId,
      workspaceName: sql<string | null>`coalesce(${workspace.name}, null)`,
      workspaceSlug: workspace.slug,
      createdAt: usageEvent.createdAt,
    })
    .from(usageEvent)
    .leftJoin(apiKey, eq(usageEvent.apiKeyId, apiKey.id))
    .leftJoin(workspace, eq(usageEvent.workspaceId, workspace.id))
    .where(and(eq(usageEvent.userId, session.user.id), currentUsageLedgerScope()))
    .orderBy(desc(usageEvent.createdAt))
    .limit(20);

  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listUsageEventsPageForCurrentUser(input: {
  from?: string;
  generation?: string;
  limit?: number;
  page?: number;
  provider?: string;
  query?: string;
  status?: string;
  to?: string;
  workspace?: string;
}) {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const limit = clampPositiveInt(input.limit, 20, 100);
  const page = clampPositiveInt(input.page, 1, 10_000);
  const offset = (page - 1) * limit;
  const where = buildUsageFilter(session.user.id, input);
  const [summary] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(usageEvent)
    .leftJoin(workspace, eq(usageEvent.workspaceId, workspace.id))
    .where(where);
  const rows = await db
    .select({
      id: usageEvent.id,
      generationId: usageEvent.id,
      sessionId: usageEvent.sessionId,
      apiKeyName: usageEvent.apiKeyName,
      apiType: usageEvent.apiType,
      appId: usageEvent.appId,
      model: usageEvent.model,
      provider: usageEvent.provider,
      statusCode: usageEvent.statusCode,
      promptTokens: usageEvent.promptTokens,
      completionTokens: usageEvent.completionTokens,
      cachedTokens: usageEvent.cachedTokens,
      cacheWriteTokens: usageEvent.cacheWriteTokens,
      cacheDiscountMicroUsd: usageEvent.cacheDiscountMicroUsd,
      totalTokens: usageEvent.totalTokens,
      costMicroUsd: usageEvent.costMicroUsd,
      latencyMs: usageEvent.latencyMs,
      providerRequestId: usageEvent.providerRequestId,
      responseCacheSourceId: usageEvent.responseCacheSourceId,
      appUrl: usageEvent.appUrl,
      appTitle: usageEvent.appTitle,
      errorMessage: usageEvent.errorMessage,
      workspaceId: usageEvent.workspaceId,
      workspaceName: sql<string | null>`coalesce(${workspace.name}, null)`,
      workspaceSlug: workspace.slug,
      createdAt: usageEvent.createdAt,
    })
    .from(usageEvent)
    .leftJoin(apiKey, eq(usageEvent.apiKeyId, apiKey.id))
    .leftJoin(workspace, eq(usageEvent.workspaceId, workspace.id))
    .where(where)
    .orderBy(desc(usageEvent.createdAt))
    .limit(limit)
    .offset(offset);

  const total = summary?.total ?? 0;

  return {
    hasMore: offset + rows.length < total,
    limit,
    page,
    total,
    rows: rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

export async function listActivitySummaryForApiKey(input: {
  apiKeyId: string;
  date?: string | null;
  endpoint?: string | null;
  limit?: number;
  page?: number;
  userId: string;
}) {
  const limit = clampPositiveInt(input.limit, 25, 100);
  const page = clampPositiveInt(input.page, 1, 10_000);
  const offset = (page - 1) * limit;
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const where = buildApiActivityFilter({
    apiKeyId: input.apiKeyId,
    date: input.date,
    endpoint: input.endpoint,
    since,
    userId: input.userId,
  });
  const endpointExpression = buildActivityEndpointExpression();
  const dateExpression = sql<string>`(${usageEvent.createdAt} at time zone 'UTC')::date::text`;
  const rows = await db
    .select({
      date: dateExpression,
      endpoint: endpointExpression,
      model: usageEvent.model,
      provider: usageEvent.provider,
      requests: sql<number>`count(*)::int`,
      promptTokens: sql<number>`coalesce(sum(${usageEvent.promptTokens}), 0)::int`,
      completionTokens: sql<number>`coalesce(sum(${usageEvent.completionTokens}), 0)::int`,
      costMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
      byokCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}) filter (where ${usageEvent.isByok}), 0)::int`,
      unknownByokCostRequests: sql<number>`count(*) filter (where ${usageEvent.isByok} and ${usageEvent.costMicroUsd} is null)::int`,
    })
    .from(usageEvent)
    .where(where)
    .groupBy(
      dateExpression,
      endpointExpression,
      usageEvent.model,
      usageEvent.provider,
    )
    .orderBy(desc(sql`max(${usageEvent.createdAt})`))
    .limit(limit)
    .offset(offset);
  const providerNames = new Map<string, string>(
    gatewayProviders.map((provider) => [provider.id, provider.name]),
  );

  return {
    data: rows.map((row) => ({
      byok_usage_inference:
        row.unknownByokCostRequests > 0
          ? null
          : microUsdToUsd(row.byokCostMicroUsd),
      unknown_cost_requests: row.unknownCostRequests,
      unknown_byok_cost_requests: row.unknownByokCostRequests,
      completion_tokens: row.completionTokens,
      date: row.date,
      endpoint_id: row.endpoint,
      model: row.model,
      model_permaslug: row.model,
      prompt_tokens: row.promptTokens,
      provider_name: providerNames.get(row.provider) ?? row.provider,
      reasoning_tokens: 0,
      requests: row.requests,
      usage: row.unknownCostRequests > 0 ? null : microUsdToUsd(row.costMicroUsd),
    })),
  };
}

export async function exportUsageCsvForCurrentUser(
  input: {
    from?: string;
    provider?: string;
    query?: string;
    status?: string;
    to?: string;
    workspace?: string;
  } = {},
) {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const rows = await db
    .select({
      id: usageEvent.id,
      apiKeyName: usageEvent.apiKeyName,
      apiType: usageEvent.apiType,
      appId: usageEvent.appId,
      model: usageEvent.model,
      provider: usageEvent.provider,
      statusCode: usageEvent.statusCode,
      promptTokens: usageEvent.promptTokens,
      completionTokens: usageEvent.completionTokens,
      cachedTokens: usageEvent.cachedTokens,
      cacheWriteTokens: usageEvent.cacheWriteTokens,
      cacheDiscountMicroUsd: usageEvent.cacheDiscountMicroUsd,
      totalTokens: usageEvent.totalTokens,
      costMicroUsd: usageEvent.costMicroUsd,
      latencyMs: usageEvent.latencyMs,
      providerRequestId: usageEvent.providerRequestId,
      responseCacheSourceId: usageEvent.responseCacheSourceId,
      appUrl: usageEvent.appUrl,
      appTitle: usageEvent.appTitle,
      errorMessage: usageEvent.errorMessage,
      workspaceId: usageEvent.workspaceId,
      workspaceName: sql<string | null>`coalesce(${workspace.name}, null)`,
      workspaceSlug: workspace.slug,
      createdAt: usageEvent.createdAt,
    })
    .from(usageEvent)
    .leftJoin(workspace, eq(usageEvent.workspaceId, workspace.id))
    .where(buildUsageFilter(session.user.id, input, { defaultLastDays: 30 }))
    .orderBy(desc(usageEvent.createdAt))
    .limit(1000);

  return formatUsageCsvRows(rows);
}

export function formatUsageCsvRows(
  rows: Array<{
    apiKeyName: string | null;
    apiType: string;
    appId: string | null;
    appTitle: string | null;
    appUrl: string | null;
    cacheDiscountMicroUsd: number;
    cachedTokens: number;
    cacheWriteTokens: number;
    completionTokens: number;
    costMicroUsd: number | null;
    createdAt: Date;
    errorMessage: string | null;
    id: string;
    latencyMs: number | null;
    model: string;
    promptTokens: number;
    provider: string;
    providerRequestId: string | null;
    responseCacheSourceId: string | null;
    statusCode: string;
    totalTokens: number;
    workspaceId: string | null;
    workspaceName: string | null;
    workspaceSlug: string | null;
  }>,
) {
  const header = [
    "created_at",
    "id",
    "api_key_name",
    "api_type",
    "app_id",
    "model",
    "provider",
    "status_code",
    "prompt_tokens",
    "completion_tokens",
    "cached_tokens",
    "cache_write_tokens",
    "total_tokens",
    "cost_micro_usd",
    "cache_discount_micro_usd",
    "latency_ms",
    "provider_request_id",
    "response_cache_source_id",
    "app_url",
    "app_title",
    "error_message",
    "workspace_id",
    "workspace_name",
    "workspace_slug",
  ];
  const lines = [
    header.join(","),
    ...rows.map((row) =>
      [
        row.createdAt.toISOString(),
        row.id,
        row.apiKeyName ?? "",
        row.apiType,
        row.appId ?? "",
        row.model,
        row.provider,
        row.statusCode,
        row.promptTokens,
        row.completionTokens,
        row.cachedTokens,
        row.cacheWriteTokens,
        row.totalTokens,
        row.costMicroUsd ?? "",
        row.cacheDiscountMicroUsd,
        row.latencyMs ?? "",
        row.providerRequestId ?? "",
        row.responseCacheSourceId ?? "",
        row.appUrl ?? "",
        row.appTitle ?? "",
        row.errorMessage ?? "",
        row.workspaceId ?? "",
        row.workspaceName ?? "",
        row.workspaceSlug ?? "",
      ]
        .map(csvCell)
        .join(","),
    ),
  ];

  return lines.join("\n");
}

function buildApiActivityFilter(input: {
  apiKeyId: string;
  date?: string | null;
  endpoint?: string | null;
  since: Date;
  userId: string;
}) {
  const conditions = [
    currentUsageLedgerScope(),
    eq(usageEvent.userId, input.userId),
    eq(usageEvent.apiKeyId, input.apiKeyId),
    gte(usageEvent.createdAt, input.since),
  ];

  if (input.endpoint) {
    conditions.push(
      sql`${buildActivityEndpointExpression()} = ${input.endpoint}`,
    );
  }

  if (input.date) {
    conditions.push(
      sql`(${usageEvent.createdAt} at time zone 'UTC')::date::text = ${input.date}`,
    );
  }

  return and(...conditions);
}

function buildActivityEndpointExpression() {
  // OpenRouter's activity endpoint groups traffic by API endpoint. Usage events
  // store a normalized API type instead of the raw HTTP path. Keep the mapping
  // here so chat, Responses, embeddings, and future modalities reconcile to the
  // same activity endpoint names users see in OpenRouter-style dashboards.
  return sql<string>`case
    when ${usageEvent.apiType} = 'embeddings' then '/v1/embeddings:' || ${usageEvent.model}
    when ${usageEvent.apiType} = 'rerank' then '/rerank:' || ${usageEvent.model}
    when ${usageEvent.apiType} = 'tts' then '/audio/speech:' || ${usageEvent.model}
    when ${usageEvent.apiType} = 'stt' then '/audio/transcriptions:' || ${usageEvent.model}
    when ${usageEvent.apiType} = 'video' then '/videos/generations:' || ${usageEvent.model}
    else '/v1/chat/completions:' || ${usageEvent.model}
  end`;
}

function buildUsageFilter(
  userId: string,
  input: {
    from?: string;
    generation?: string;
    provider?: string;
    query?: string;
    status?: string;
    to?: string;
    workspace?: string;
  },
  options: { defaultLastDays?: number } = {},
) {
  const conditions = [eq(usageEvent.userId, userId), currentUsageLedgerScope()];
  const generation = input.generation?.trim();

  if (generation) {
    conditions.push(eq(usageEvent.id, generation));
  }

  if (input.provider && input.provider !== "all") {
    conditions.push(eq(usageEvent.provider, input.provider));
  }

  if (input.workspace && input.workspace !== "all") {
    conditions.push(eq(usageEvent.workspaceId, input.workspace));
  }

  const statusCondition = buildActivityStatusCondition(input.status);
  if (statusCondition) {
    conditions.push(statusCondition);
  }

  const fromDate = parseDateStart(input.from);
  const toDate = parseDateEnd(input.to);

  if (fromDate) {
    conditions.push(gte(usageEvent.createdAt, fromDate));
  } else if (options.defaultLastDays) {
    const since = new Date();
    since.setDate(since.getDate() - options.defaultLastDays);
    conditions.push(gte(usageEvent.createdAt, since));
  }

  if (toDate) {
    conditions.push(sql`${usageEvent.createdAt} <= ${toDate}`);
  }

  const query = input.query?.trim();
  if (query) {
    const pattern = `%${query}%`;
    conditions.push(sql`(
      ${usageEvent.id} ilike ${pattern}
      or
      ${usageEvent.model} ilike ${pattern}
      or ${usageEvent.provider} ilike ${pattern}
      or coalesce(${usageEvent.apiKeyName}, '') ilike ${pattern}
      or coalesce(${usageEvent.providerRequestId}, '') ilike ${pattern}
      or coalesce(${usageEvent.appUrl}, '') ilike ${pattern}
      or coalesce(${usageEvent.appTitle}, '') ilike ${pattern}
      or coalesce(${usageEvent.errorMessage}, '') ilike ${pattern}
      or coalesce(${workspace.name}, '') ilike ${pattern}
      or coalesce(${workspace.slug}, '') ilike ${pattern}
    )`);
  }

  return and(...conditions);
}

function parseDateStart(input: string | undefined) {
  if (!input) {
    return null;
  }

  const date = new Date(`${input}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseDateEnd(input: string | undefined) {
  if (!input) {
    return null;
  }

  const date = new Date(`${input}T23:59:59.999`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function listApiKeyUsageForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const since = new Date();
  since.setDate(since.getDate() - 30);

  const developerBillingRolesEnabled =
    parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    );

  if (developerBillingRolesEnabled) {
    return db.transaction(
      async (tx) => {
        const discoveredMemberships = await tx
          .select({ workspaceId: workspaceMember.workspaceId })
          .from(workspaceMember)
          .innerJoin(workspace, eq(workspace.id, workspaceMember.workspaceId))
          .where(eq(workspaceMember.userId, session.user.id))
          .orderBy(workspaceMember.workspaceId);
        const discoveredWorkspaceIds = discoveredMemberships.map(
          (row) => row.workspaceId,
        );

        const lockedWorkspaces =
          discoveredWorkspaceIds.length === 0
            ? []
            : await tx
                .select({ id: workspace.id, ownerUserId: workspace.userId })
                .from(workspace)
                .where(inArray(workspace.id, discoveredWorkspaceIds))
                .orderBy(workspace.id)
                .for("share");
        const lockedWorkspaceIds = lockedWorkspaces.map((row) => row.id);
        const lockedMemberships =
          lockedWorkspaceIds.length === 0
            ? []
            : await tx
                .select({
                  role: workspaceMember.role,
                  workspaceId: workspaceMember.workspaceId,
                })
                .from(workspaceMember)
                .where(
                  and(
                    eq(workspaceMember.userId, session.user.id),
                    inArray(workspaceMember.workspaceId, lockedWorkspaceIds),
                  ),
                )
                .orderBy(workspaceMember.workspaceId)
                .for("share");
        const developerWorkspaceIds = lockedMemberships
          .filter(
            (row) =>
              row.role === "developer" &&
              evaluateWorkspaceCapability(row.role, "own_usage_read", {
                developerBillingRolesEnabled,
              }).decision === "allow",
          )
          .map((row) => row.workspaceId);
        const lockedOwnKeys =
          developerWorkspaceIds.length === 0
            ? []
            : await tx
                .select({
                  apiKeyId: apiKey.id,
                  workspaceId: apiKey.workspaceId,
                })
                .from(apiKey)
                .where(
                  and(
                    eq(apiKey.creatorUserId, session.user.id),
                    inArray(apiKey.workspaceId, developerWorkspaceIds),
                    eq(apiKey.canManageKeys, false),
                    isNull(apiKey.revokedAt),
                    isNull(apiKey.disabledAt),
                    or(
                      isNull(apiKey.expiresAt),
                      sql`${apiKey.expiresAt} > now()`,
                    ),
                    sql`left(${apiKey.name}, 2) <> '__'`,
                  ),
                )
                .orderBy(apiKey.workspaceId, apiKey.id)
                .for("share");
        const ownerByWorkspaceId = new Map(
          lockedWorkspaces.map((row) => [row.id, row.ownerUserId]),
        );
        const ownWorkspaceUsageConditions = lockedOwnKeys.flatMap((row) => {
          const ownerUserId = row.workspaceId
            ? ownerByWorkspaceId.get(row.workspaceId)
            : undefined;
          return ownerUserId && row.workspaceId
            ? [
                and(
                  eq(usageEvent.userId, ownerUserId),
                  eq(usageEvent.workspaceId, row.workspaceId),
                  eq(usageEvent.apiKeyId, row.apiKeyId),
                ),
              ]
            : [];
        });

        return tx
          .select({
            apiKeyId: usageEvent.apiKeyId,
            apiKeyName: sql<string>`coalesce(${usageEvent.apiKeyName}, 'Unknown key')`,
            requests: sql<number>`count(*)::int`,
            totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
            totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
            unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
            lastUsedAt: sql<string>`max(${usageEvent.createdAt})::text`,
          })
          .from(usageEvent)
          .where(
            and(
              or(
                eq(usageEvent.userId, session.user.id),
                ...ownWorkspaceUsageConditions,
              ),
              currentUsageLedgerScope(),
              gte(usageEvent.createdAt, since),
            ),
          )
          .groupBy(usageEvent.apiKeyId, usageEvent.apiKeyName)
          .orderBy(desc(sql`max(${usageEvent.createdAt})`));
      },
      { accessMode: "read only", isolationLevel: "repeatable read" },
    );
  }

  return db
    .select({
      apiKeyId: usageEvent.apiKeyId,
      apiKeyName: sql<string>`coalesce(${usageEvent.apiKeyName}, 'Unknown key')`,
      requests: sql<number>`count(*)::int`,
      totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
      lastUsedAt: sql<string>`max(${usageEvent.createdAt})::text`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.userId, session.user.id),
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, since),
      ),
    )
    .groupBy(usageEvent.apiKeyId, usageEvent.apiKeyName)
    .orderBy(desc(sql`max(${usageEvent.createdAt})`));
}

export async function listProviderHealthForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const since = new Date();
  since.setHours(since.getHours() - 24);

  const rows = await db
    .select({
      provider: usageEvent.provider,
      requests: sql<number>`count(*)::int`,
      errors: sql<number>`count(*) filter (where ${usageEvent.statusCode}::int >= 500)::int`,
      avgLatencyMs: sql<number | null>`avg(${usageEvent.latencyMs})::int`,
      lastSeenAt: sql<string>`max(${usageEvent.createdAt})::text`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.userId, session.user.id),
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, since),
      ),
    )
    .groupBy(usageEvent.provider)
    .orderBy(desc(sql`max(${usageEvent.createdAt})`));

  return rows.map((row) => {
    const errorRate = row.requests > 0 ? row.errors / row.requests : 0;
    const status =
      row.requests === 0
        ? "unknown"
        : classifyProviderHealth({
            avgLatencyMs: row.avgLatencyMs,
            errorRate,
            requests: row.requests,
          });

    return {
      ...row,
      errorRate,
      status,
    };
  });
}

export async function listPublicProviderStatus() {
  const providers = Array.from(
    new Set(gatewayModels.map((model) => model.provider)),
  );
  const window = getLatestCompletedUtcDayWindow();

  const rows = await catchPublicAnalyticsDrift(
    db
      .select({
        provider: usageEvent.provider,
        requests: sql<number>`count(*)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
        errors: sql<number>`count(*) filter (where ${usageEvent.statusCode}::int >= 500)::int`,
        avgLatencyMs: sql<number | null>`avg(${usageEvent.latencyMs})::int`,
        lastSeenAt: sql<string>`max(${usageEvent.createdAt})::text`,
      })
      .from(usageEvent)
      .where(
        and(
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, window.start),
          lt(usageEvent.createdAt, window.endExclusive),
        ),
      )
      .groupBy(usageEvent.provider),
    [],
    "listPublicProviderStatus",
  );

  return providers.map((provider) => {
    const row = rows.find((item) => item.provider === provider);
    const requests = row?.requests ?? 0;
    const errors = row?.errors ?? 0;
    const errorRate = requests > 0 ? errors / requests : 0;
    const avgLatencyMs = row?.avgLatencyMs ?? null;
    const status = classifyProviderHealth({
      avgLatencyMs,
      errorRate,
      requests,
    });

    return {
      avgLatencyMs,
      errorRate,
      lastSeenAt: row?.lastSeenAt ?? null,
      provider,
      requests,
      status,
      totalTokens: row?.totalTokens ?? 0,
    };
  });
}

export async function listPublicProviderIncidents(): Promise<
  Array<PublicProviderIncident>
> {
  const since = new Date();
  since.setDate(since.getDate() - 30);

  const rows = await catchPublicAnalyticsDrift(
    db
      .select({
        body: providerIncident.body,
        provider: providerIncident.provider,
        resolvedAt: sql<string | null>`${providerIncident.resolvedAt}::text`,
        severity: providerIncident.severity,
        source: providerIncident.source,
        startedAt: sql<string>`${providerIncident.startedAt}::text`,
        title: providerIncident.title,
      })
      .from(providerIncident)
      .where(gte(providerIncident.startedAt, since))
      // Public status should surface unresolved incidents before history so an
      // active outage cannot be pushed below recently resolved events.
      .orderBy(
        sql`case when ${providerIncident.resolvedAt} is null then 0 else 1 end`,
        desc(providerIncident.startedAt),
      )
      .limit(10),
    [],
    "listPublicProviderIncidents",
  );

  return rows.flatMap((row) => {
    if (!isPublicProviderIncidentSeverity(row.severity)) {
      return [];
    }

    return [
      {
        ...row,
        severity: row.severity,
      },
    ];
  });
}

export async function listModelUsageForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const since = new Date();
  since.setDate(since.getDate() - 30);

  return db
    .select({
      model: usageEvent.model,
      provider: usageEvent.provider,
      requests: sql<number>`count(*)::int`,
      errors: sql<number>`count(*) filter (where ${usageEvent.statusCode}::int >= 400)::int`,
      totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
      avgLatencyMs: sql<number | null>`avg(${usageEvent.latencyMs})::int`,
      lastUsedAt: sql<string>`max(${usageEvent.createdAt})::text`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.userId, session.user.id),
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, since),
      ),
    )
    .groupBy(usageEvent.model, usageEvent.provider)
    .orderBy(desc(sql`count(*)`))
    .limit(10);
}

export async function getBillingUsageAttributionForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return getBillingUsageAttributionForUser(session.user.id);
}

export async function getWorkspaceUsageAggregateForUser(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceUsageAggregateResult> {
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const developerBillingRolesEnabled =
    parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    );

  return db.transaction(
    async (tx) => {
      const [workspaceRow] = await tx
        .select({
          id: workspace.id,
          name: workspace.name,
          userId: workspace.userId,
        })
        .from(workspace)
        .where(eq(workspace.id, workspaceId))
        .for("share")
        .limit(1);
      if (!workspaceRow) return { error: "not_found" } as const;

      const persistedRole =
        workspaceRow.userId === userId
          ? "owner"
          : (
              await tx
                .select({ role: workspaceMember.role })
                .from(workspaceMember)
                .where(
                  and(
                    eq(workspaceMember.workspaceId, workspaceRow.id),
                    eq(workspaceMember.userId, userId),
                  ),
                )
                .for("share")
                .limit(1)
            )[0]?.role;
      const requiredCapabilities = [
        "workspace_read",
        "workspace_aggregate_usage_read",
      ] as const;
      if (
        requiredCapabilities.some(
          (capability) =>
            evaluateWorkspaceCapability(persistedRole, capability, {
              developerBillingRolesEnabled,
            }).decision !== "allow",
        )
      ) {
        return { error: "not_found" } as const;
      }

      const [usage] = await tx
        .select({
          requests: sql<number>`count(*)::int`,
          totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
          unknownCostRequests: sql<number>`count(*) filter (where ${usageCostForTotals} is null)::int`,
          totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
        })
        .from(usageEvent)
        .where(
          and(
            eq(usageEvent.workspaceId, workspaceRow.id),
            eq(usageEvent.isByok, false),
            currentUsageLedgerScope(),
            gte(usageEvent.createdAt, since),
          ),
        );

      return {
        requests30d: usage?.requests ?? 0,
        totalCostMicroUsd30d: usage?.totalCostMicroUsd ?? 0,
        totalTokens30d: usage?.totalTokens ?? 0,
        unknownCostRequests: usage?.unknownCostRequests ?? 0,
        workspaceId: workspaceRow.id,
        workspaceName: workspaceRow.name,
      };
    },
    { accessMode: "read only", isolationLevel: "repeatable read" },
  );
}

export async function getWorkspaceBillingAggregateForUser(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceBillingAggregateResult> {
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const developerBillingRolesEnabled =
    parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    );

  return db.transaction(async (tx) => {
    const [workspaceRow] = await tx
      .select({
        id: workspace.id,
        monthlyBudgetMicroUsd: workspace.monthlyBudgetMicroUsd,
        name: workspace.name,
        userId: workspace.userId,
      })
      .from(workspace)
      .where(eq(workspace.id, workspaceId))
      .for("share")
      .limit(1);
    if (!workspaceRow) return { error: "not_found" } as const;

    const persistedRole =
      workspaceRow.userId === userId
        ? "owner"
        : (
            await tx
              .select({ role: workspaceMember.role })
              .from(workspaceMember)
              .where(
                and(
                  eq(workspaceMember.workspaceId, workspaceRow.id),
                  eq(workspaceMember.userId, userId),
                ),
              )
              .for("share")
              .limit(1)
          )[0]?.role;
    const requiredCapabilities = [
      "billing_read",
      "workspace_aggregate_usage_read",
      "budgets_read",
    ] as const;
    if (
      requiredCapabilities.some(
        (capability) =>
          evaluateWorkspaceCapability(persistedRole, capability, {
            developerBillingRolesEnabled,
          }).decision !== "allow",
      )
    ) {
      return { error: "not_found" } as const;
    }

    const [usage] = await tx
      .select({
        requests: sql<number>`count(*)::int`,
        totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageCostForTotals} is null)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(
        and(
          eq(usageEvent.workspaceId, workspaceRow.id),
          eq(usageEvent.isByok, false),
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, since),
        ),
      );

    return {
      monthlyBudgetMicroUsd: workspaceRow.monthlyBudgetMicroUsd,
      requests30d: usage?.requests ?? 0,
      totalCostMicroUsd30d: usage?.totalCostMicroUsd ?? 0,
      totalTokens30d: usage?.totalTokens ?? 0,
      unknownCostRequests: usage?.unknownCostRequests ?? 0,
      workspaceId: workspaceRow.id,
      workspaceName: workspaceRow.name,
    };
  });
}

export async function getWorkspaceBillingAggregateForCurrentUser(
  workspaceId: string,
) {
  const session = await readCurrentSession();
  if (!session) throw new Response("Unauthorized", { status: 401 });

  const aggregate = await getWorkspaceBillingAggregateForUser(
    session.user.id,
    workspaceId,
  );
  if ("error" in aggregate) {
    throw new Response("Workspace not found", { status: 404 });
  }
  return aggregate;
}

export async function getBillingUsageAttributionForUser(userId: string) {
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const visibility = await buildBillingUsageVisibilityFilter(userId);

  const [models, providers, workspaces, totals] = await Promise.all([
    db
      .select({
        model: usageEvent.model,
        provider: usageEvent.provider,
        requests: sql<number>`count(*)::int`,
        totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(and(visibility, gte(usageEvent.createdAt, since)))
      .groupBy(usageEvent.model, usageEvent.provider)
      .orderBy(desc(sql`coalesce(sum(${usageCostForTotals}), 0)`))
      .limit(8),
    db
      .select({
        provider: usageEvent.provider,
        requests: sql<number>`count(*)::int`,
        totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(and(visibility, gte(usageEvent.createdAt, since)))
      .groupBy(usageEvent.provider)
      .orderBy(desc(sql`coalesce(sum(${usageCostForTotals}), 0)`))
      .limit(8),
    db
      .select({
        requests: sql<number>`count(*)::int`,
        totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
        workspaceId: usageEvent.workspaceId,
        workspaceName: sql<string>`coalesce(${workspace.name}, 'Unassigned workspace')`,
        workspaceSlug: workspace.slug,
      })
      .from(usageEvent)
      .leftJoin(workspace, eq(usageEvent.workspaceId, workspace.id))
      .where(and(visibility, gte(usageEvent.createdAt, since)))
      .groupBy(usageEvent.workspaceId, workspace.name, workspace.slug)
      .orderBy(desc(sql`coalesce(sum(${usageCostForTotals}), 0)`)),
    // Completeness must cover every request, including providers outside the top 8.
    db
      .select({
        totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
        requests: sql<number>`count(*)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(and(visibility, gte(usageEvent.createdAt, since))),
  ]);

  const totalCostMicroUsd = totals[0]?.totalCostMicroUsd ?? 0;
  const unknownCostRequests = totals[0]?.unknownCostRequests ?? 0;
  const totalRequests = totals[0]?.requests ?? 0;
  const totalTokens = totals[0]?.totalTokens ?? 0;

  // Billing attribution is grouped from immutable usage events, not ledger
  // entries. Ledger rows explain wallet movement; usage events explain which
  // model/provider caused the debit. Keeping those concerns separate prevents
  // refunds or manual adjustments from corrupting cost analytics.
  return {
    models: models.map((row) => ({
      ...row,
      costShare:
        unknownCostRequests > 0
          ? null
          : totalCostMicroUsd > 0
            ? row.totalCostMicroUsd / totalCostMicroUsd
            : 0,
    })),
    providers: providers.map((row) => ({
      ...row,
      costShare:
        unknownCostRequests > 0
          ? null
          : totalCostMicroUsd > 0
            ? row.totalCostMicroUsd / totalCostMicroUsd
            : 0,
    })),
    totalCostMicroUsd,
    unknownCostRequests,
    totalRequests,
    totalTokens,
    workspaces: workspaces.map((row) => ({
      ...row,
      costShare:
        unknownCostRequests > 0
          ? null
          : totalCostMicroUsd > 0
            ? row.totalCostMicroUsd / totalCostMicroUsd
            : 0,
    })),
  };
}

async function buildBillingUsageVisibilityFilter(userId: string) {
  const [ownedWorkspaces, administeredWorkspaces] = await Promise.all([
    db
      .select({ workspaceId: workspace.id })
      .from(workspace)
      .where(eq(workspace.userId, userId)),
    db
      .select({ workspaceId: workspaceMember.workspaceId })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.userId, userId),
          eq(workspaceMember.role, "admin"),
        ),
      ),
  ]);
  const workspaceIds = Array.from(
    new Set(
      [...ownedWorkspaces, ...administeredWorkspaces].map(
        (row) => row.workspaceId,
      ),
    ),
  );

  if (workspaceIds.length === 0) {
    return and(eq(usageEvent.userId, userId), currentUsageLedgerScope());
  }

  // Members retain their own account usage. Owners and workspace admins also
  // see the shared spend they are responsible for managing.
  return and(
    currentUsageLedgerScope(),
    or(
      eq(usageEvent.userId, userId),
      inArray(usageEvent.workspaceId, workspaceIds),
    ),
  );
}

export async function listPublicModelRankings() {
  const window = getPublicCompletedUtcWindow();

  const rows = await catchPublicAnalyticsDrift(
    db
      .select({
        model: usageEvent.model,
        provider: usageEvent.provider,
        requests: sql<number>`count(*)::int`,
        errors: sql<number>`count(*) filter (where ${usageEvent.statusCode}::int >= 400)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
        totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
        avgLatencyMs: sql<number | null>`avg(${usageEvent.latencyMs})::int`,
        lastUsedAt: sql<string>`max(${usageEvent.createdAt})::text`,
      })
      .from(usageEvent)
      .where(
        and(
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, window.start),
          lt(usageEvent.createdAt, window.endExclusive),
        ),
      )
      .groupBy(usageEvent.model, usageEvent.provider)
      .orderBy(desc(sql`count(*)`))
      .limit(25),
    [],
    "listPublicModelRankings",
  );

  return rows.map((row) => ({
    ...row,
    errorRate: row.requests > 0 ? row.errors / row.requests : 0,
  }));
}

// Daily aggregate usage across the public completed window — backs the rankings
// "usage over time" chart (Linear/Log). Public (all users), same window as the
// model rankings; gap-filled so the x-axis is continuous.
export async function listPublicRankingDailySeries() {
  const window = getPublicCompletedUtcWindow();
  const dayExpr = sql<string>`(date_trunc('day', ${usageEvent.createdAt} at time zone 'UTC'))::date::text`;

  const rows = await catchPublicAnalyticsDrift(
    db
      .select({
        date: dayExpr,
        requests: sql<number>`count(*)::int`,
        tokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(
        and(
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, window.start),
          lt(usageEvent.createdAt, window.endExclusive),
        ),
      )
      .groupBy(dayExpr)
      .orderBy(dayExpr),
    [],
    "listPublicRankingDailySeries",
  );

  // Gap-fill every day in [start, endExclusive) so sparse traffic still charts.
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const series: Array<{ date: string; requests: number; tokens: number }> = [];
  const cursor = new Date(window.start);
  while (cursor < window.endExclusive) {
    const key = cursor.toISOString().slice(0, 10);
    const row = byDate.get(key);
    series.push({
      date: key,
      requests: row?.requests ?? 0,
      tokens: row?.tokens ?? 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return series;
}

// Per-model weekly token series for the rankings "Top Models" stacked chart.
// Buckets the public window into 7-day weeks and returns the top models by
// total tokens as individual stacks plus an aggregated "Other" stack, mirroring
// OpenRouter's stacked weekly usage chart with our real (30-day) data.
export async function listPublicRankingModelWeeklySeries(topN = 8) {
  const window = getPublicCompletedUtcWindow();
  // Bucket by calendar week start. Using date_trunc (no bound parameter) keeps
  // the SELECT and GROUP BY expressions textually identical so Postgres accepts
  // the grouping — an epoch-subtraction against a JS Date gets parameterized
  // twice and fails the "must appear in GROUP BY" check.
  const weekExpr = sql<string>`(date_trunc('week', ${usageEvent.createdAt} at time zone 'UTC'))::date::text`;

  const rows = await catchPublicAnalyticsDrift(
    db
      .select({
        week: weekExpr,
        model: usageEvent.model,
        tokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(
        and(
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, window.start),
          lt(usageEvent.createdAt, window.endExclusive),
        ),
      )
      .groupBy(weekExpr, usageEvent.model)
      .orderBy(weekExpr),
    [],
    "listPublicRankingModelWeeklySeries",
  );

  // Distinct week-start dates present in the window, oldest first.
  const weekKeys = [...new Set(rows.map((row) => row.week))].sort();
  const weekIndex = new Map(weekKeys.map((week, index) => [week, index]));
  const weekCount = Math.max(1, weekKeys.length);
  const weekLabels = weekKeys.map((week) => week.slice(5)); // MM-DD

  // Totals per model to choose the top-N; the rest collapse into "Other".
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.model, (totals.get(row.model) ?? 0) + row.tokens);
  }
  const topModels = [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([model]) => model);
  const topSet = new Set(topModels);

  const zero = () => new Array<number>(weekCount).fill(0);
  const weekly = new Map<string, Array<number>>();
  for (const model of topModels) {
    weekly.set(model, zero());
  }
  let hasOther = false;
  for (const row of rows) {
    const bucket = weekIndex.get(row.week) ?? 0;
    if (topSet.has(row.model)) {
      weekly.get(row.model)![bucket] += row.tokens;
    } else {
      if (!hasOther) {
        weekly.set("__other__", zero());
        hasOther = true;
      }
      weekly.get("__other__")![bucket] += row.tokens;
    }
  }

  const models = topModels.map((model) => ({
    model,
    weekly: weekly.get(model)!,
  }));
  if (hasOther) {
    models.push({ model: "Other", weekly: weekly.get("__other__")! });
  }
  return { weekLabels, models };
}

// Per-model week-over-week token trend for the leaderboard's %-change arrows:
// current 7-day window vs the preceding 7-day window. Returns a percentage
// (null when there is no prior-window baseline to compare against).
export async function listPublicModelTrend() {
  const window = getPublicCompletedUtcWindow();
  const currentStart = new Date(window.endExclusive);
  currentStart.setUTCDate(currentStart.getUTCDate() - 7);
  const previousStart = new Date(window.endExclusive);
  previousStart.setUTCDate(previousStart.getUTCDate() - 14);

  const rows = await catchPublicAnalyticsDrift(
    db
      .select({
        model: usageEvent.model,
        current: sql<number>`coalesce(sum(${usageEvent.totalTokens}) filter (where ${usageEvent.createdAt} >= ${currentStart}), 0)::int`,
        previous: sql<number>`coalesce(sum(${usageEvent.totalTokens}) filter (where ${usageEvent.createdAt} < ${currentStart}), 0)::int`,
      })
      .from(usageEvent)
      .where(
        and(
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, previousStart),
          lt(usageEvent.createdAt, window.endExclusive),
        ),
      )
      .groupBy(usageEvent.model),
    [],
    "listPublicModelTrend",
  );

  return rows.map((row) => ({
    model: row.model,
    pct:
      row.previous > 0
        ? Math.round(((row.current - row.previous) / row.previous) * 100)
        : null,
  }));
}

export async function listPublicAppRankings() {
  const window = getPublicCompletedUtcWindow();
  const currentWindowStart = new Date(window.endExclusive);
  currentWindowStart.setUTCDate(currentWindowStart.getUTCDate() - 7);
  const previousWindowStart = new Date(window.endExclusive);
  previousWindowStart.setUTCDate(previousWindowStart.getUTCDate() - 14);
  const routeAttribution = await listPublicAppRouteAttribution(window);

  const rows = await catchPublicAnalyticsDrift(
    db
      .select({
        appId: developerApp.id,
        appTitle: sql<string>`coalesce(${developerApp.appTitle}, ${developerApp.name})`,
        appUrl: developerApp.appUrl,
        categories: developerApp.categories,
        requests: sql<number>`count(*)::int`,
        currentWindowRequests: sql<number>`count(*) filter (where ${usageEvent.createdAt} >= ${currentWindowStart})::int`,
        previousWindowRequests: sql<number>`count(*) filter (where ${usageEvent.createdAt} >= ${previousWindowStart} and ${usageEvent.createdAt} < ${currentWindowStart})::int`,
        topModel: sql<
          string | null
        >`mode() within group (order by ${usageEvent.model})`,
        topProvider: sql<
          string | null
        >`mode() within group (order by ${usageEvent.provider})`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
        totalCostMicroUsd: sql<number>`coalesce(sum(${usageCostForTotals}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
        lastUsedAt: sql<string>`max(${usageEvent.createdAt})::text`,
      })
      .from(usageEvent)
      .innerJoin(
        developerApp,
        and(
          eq(usageEvent.appId, developerApp.id),
          eq(usageEvent.userId, developerApp.userId),
        ),
      )
      .where(
        and(
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, window.start),
          lt(usageEvent.createdAt, window.endExclusive),
          eq(developerApp.isPublic, true),
          isNotNull(developerApp.publicOptInAt),
          eq(developerApp.verificationStatus, "verified"),
        ),
      )
      .groupBy(
        developerApp.id,
        developerApp.appTitle,
        developerApp.name,
        developerApp.appUrl,
        developerApp.categories,
      )
      .orderBy(desc(sql`count(*)`))
      .limit(25),
    [],
    "listPublicAppRankings",
  );

  return rows
    .filter((row) => row.appUrl)
    .map((row) => {
      const appKey = row.appUrl || row.appId || row.appTitle;
      const attribution =
        routeAttribution.get(appKey) ?? emptyPublicAppRouteAttribution();
      const appUrl = normalizeAppUrl(row.appUrl);

      return {
        ...row,
        appUrl: appUrl ?? "",
        categories: parseAppRankingCategories(row.categories),
        topModel: attribution.topModel,
        topModelTokens: attribution.topModelTokens.toString(),
        topProvider: attribution.topProvider,
        topProviderTokens: attribution.topProviderTokens.toString(),
      };
    });
}

async function listPublicAppRouteAttribution(window: {
  endExclusive: Date;
  start: Date;
}) {
  const appKeyExpression = sql<string>`coalesce(${developerApp.appUrl}, ${developerApp.id}, ${developerApp.appTitle}, ${developerApp.name})`;
  const modelQuery = db
    .select({
      appKey: appKeyExpression,
      model: usageEvent.model,
      totalTokens: sql<string>`coalesce(sum(${usageEvent.totalTokens}), 0)::text`,
    })
    .from(usageEvent)
    .innerJoin(
      developerApp,
      and(
        eq(usageEvent.appId, developerApp.id),
        eq(usageEvent.userId, developerApp.userId),
      ),
    )
    .where(
      and(
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, window.start),
        lt(usageEvent.createdAt, window.endExclusive),
        eq(developerApp.isPublic, true),
        isNotNull(developerApp.publicOptInAt),
        eq(developerApp.verificationStatus, "verified"),
      ),
    )
    .groupBy(appKeyExpression, usageEvent.model);
  const providerQuery = db
    .select({
      appKey: appKeyExpression,
      provider: usageEvent.provider,
      totalTokens: sql<string>`coalesce(sum(${usageEvent.totalTokens}), 0)::text`,
    })
    .from(usageEvent)
    .innerJoin(
      developerApp,
      and(
        eq(usageEvent.appId, developerApp.id),
        eq(usageEvent.userId, developerApp.userId),
      ),
    )
    .where(
      and(
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, window.start),
        lt(usageEvent.createdAt, window.endExclusive),
        eq(developerApp.isPublic, true),
        isNotNull(developerApp.publicOptInAt),
        eq(developerApp.verificationStatus, "verified"),
      ),
    )
    .groupBy(appKeyExpression, usageEvent.provider);
  const [modelRows, providerRows] = await catchPublicAnalyticsDrift<
    [PublicAppModelAttributionRow[], PublicAppProviderAttributionRow[]]
  >(
    Promise.all([modelQuery, providerQuery]),
    [[], []],
    "listPublicAppRouteAttribution",
  );

  const attribution = new Map<string, PublicAppRouteAttribution>();
  for (const row of modelRows) {
    const current =
      attribution.get(row.appKey) ?? emptyPublicAppRouteAttribution();
    const tokens = BigInt(row.totalTokens);

    if (
      isBetterPublicRouteDimension(
        row.model,
        tokens,
        current.topModel,
        current.topModelTokens,
      )
    ) {
      current.topModel = row.model;
      current.topModelTokens = tokens;
    }

    attribution.set(row.appKey, current);
  }

  for (const row of providerRows) {
    const current =
      attribution.get(row.appKey) ?? emptyPublicAppRouteAttribution();
    const tokens = BigInt(row.totalTokens);

    if (
      isBetterPublicRouteDimension(
        row.provider,
        tokens,
        current.topProvider,
        current.topProviderTokens,
      )
    ) {
      current.topProvider = row.provider;
      current.topProviderTokens = tokens;
    }

    attribution.set(row.appKey, current);
  }

  return attribution;
}

function isBetterPublicRouteDimension(
  candidate: string,
  candidateTokens: bigint,
  current: string | null,
  currentTokens: bigint,
) {
  return (
    candidateTokens > 0n &&
    (candidateTokens > currentTokens ||
      (candidateTokens === currentTokens &&
        (current === null || candidate < current)))
  );
}

function emptyPublicAppRouteAttribution(): PublicAppRouteAttribution {
  return {
    topModel: null,
    topModelTokens: 0n,
    topProvider: null,
    topProviderTokens: 0n,
  };
}

function parseAppRankingCategories(input: string | null) {
  if (!input) {
    return [];
  }

  try {
    const parsed = JSON.parse(input);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return input
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
}

function isPublicProviderIncidentSeverity(
  input: string,
): input is PublicProviderIncident["severity"] {
  return (
    input === "healthy" ||
    input === "slow" ||
    input === "degraded" ||
    input === "ready"
  );
}

function serializeAppCategories(input: Array<string> | undefined) {
  if (!input || input.length === 0) {
    return null;
  }

  // Store the normalized OpenRouter categories as JSON so usage rows can be
  // ranked even when an app has not been formally registered in developer_app.
  return JSON.stringify(input);
}

async function catchPublicAnalyticsDrift<T>(
  query: Promise<T>,
  fallback: T,
  operation: string,
) {
  try {
    return await query;
  } catch (error) {
    // Public discovery pages should keep rendering while a local/dev database is
    // catching up to analytics migrations or when read replicas are briefly
    // unavailable. Private dashboards still fail loudly because those flows need
    // exact user-owned accounting data.
    console.warn(`[usage] ${operation} degraded.`, error);
    return fallback;
  }
}

function csvCell(input: string | number) {
  const value = String(input);

  if (!/[",\n\r]/.test(value)) {
    return value;
  }

  return `"${value.replaceAll('"', '""')}"`;
}

function readPositiveInt(input: string | undefined, fallback: number) {
  if (!input) {
    return fallback;
  }

  const value = Number(input);

  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function microUsdToUsd(input: number) {
  return input / 1_000_000;
}

function normalizeBudgetResetInterval(input: string | null | undefined) {
  return input === "daily" || input === "weekly" || input === "monthly"
    ? input
    : "monthly";
}

export function getBudgetWindowStart(interval: "daily" | "weekly" | "monthly") {
  const since = new Date();

  if (interval === "daily") {
    since.setHours(0, 0, 0, 0);
    return since;
  }

  if (interval === "weekly") {
    since.setDate(since.getDate() - 7);
    return since;
  }

  since.setDate(since.getDate() - 30);
  return since;
}

function clampPositiveInt(
  input: number | undefined,
  fallback: number,
  max: number,
) {
  if (!Number.isFinite(input) || !input || input <= 0) {
    return fallback;
  }

  return Math.min(Math.floor(input), max);
}
