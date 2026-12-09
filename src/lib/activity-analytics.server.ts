import { and, asc, desc, eq, gte, sql } from "drizzle-orm";

import { db } from "#/db";
import { apiKey, usageEvent } from "#/db/schema";
import { readCurrentSession } from "#/lib/session.server";
import { buildActivityStatusCondition } from "./activity-status-filter.server";
import { currentUsageLedgerScope } from "./usage-ledger-scope.server";

// Consumer /activity analytics: owner-scoped time-series + grouped rollups for
// the front-mainline activity page. Every query is filtered by
// usage_event.user_id = session user (Security R1, same predicate the rest of
// usage.server.ts uses). Aggregation stays provider-neutral here; routes/server
// functions stay thin. All money is integer micro-USD.

export type ActivityWindow = "24h" | "7d" | "30d";

export type ActivityRollupMetric = "requests" | "tokens" | "cost" | "latency";

export type ActivityBucketUnit = "hour" | "day";

export type ActivityWindowSpec = {
  window: ActivityWindow;
  bucketUnit: ActivityBucketUnit;
  // Number of buckets the window spans, used to back-fill empty buckets so the
  // chart has a continuous x-axis even when traffic is sparse.
  bucketCount: number;
  // Window start (inclusive). Aligned to the bucket boundary so the first
  // bucket key matches what Postgres date_trunc returns.
  since: Date;
};

export type ActivityTimeSeriesPoint = {
  bucketStart: string;
  requests: number;
  totalTokens: number;
  // Sum of established amounts; unknown requests are counted separately.
  costMicroUsd: number;
  unknownCostRequests: number;
  avgLatencyMs: number | null;
  p50LatencyMs: number | null;
  latencySamples: number;
  // Token breakdown + spend split (OpenRouter-style charts). uncachedTokens is
  // derived in the UI as promptTokens - cachedTokens. There is no reasoning
  // token column in the schema, so the breakdown is prompt + completion only.
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  spendMicroUsd: number; // cost attributed to non-BYOK (gateway-billed) requests
  unknownByokCostRequests: number;
  unknownSpendCostRequests: number;
  byokMicroUsd: number; // cost attributed to BYOK requests
};

export type ActivityRollupRow = {
  label: string;
  requests: number;
  tokens: number;
  // Sum of established amounts; unknown requests are counted separately.
  costMicroUsd: number;
  unknownCostRequests: number;
  avgLatencyMs: number | null;
};

export type ActivityAnalytics = {
  window: ActivityWindow;
  rollupMetric: ActivityRollupMetric;
  bucketUnit: ActivityBucketUnit;
  rangeStart: string;
  totals: {
    requests: number;
    totalTokens: number;
    // Sum of established amounts; unknown requests are counted separately.
    costMicroUsd: number;
    unknownCostRequests: number;
    avgLatencyMs: number | null;
    latencySamples: number;
    promptTokens: number;
    completionTokens: number;
    cachedTokens: number;
    spendMicroUsd: number;
    unknownByokCostRequests: number;
    unknownSpendCostRequests: number;
    byokMicroUsd: number;
    // cachedTokens / promptTokens in [0, 1]; 0 when there were no prompt tokens.
    cacheHitRate: number;
  };
  timeSeries: Array<ActivityTimeSeriesPoint>;
  byModel: Array<ActivityRollupRow>;
  byProvider: Array<ActivityRollupRow>;
  byKey: Array<ActivityRollupRow>;
  byApp: Array<ActivityRollupRow>;
};

// Raw bucket row shape returned by the SQL time-series query. Exposed so the
// gap-filling helper can be unit tested without a database.
export type ActivityTimeSeriesRow = {
  bucketStart: string;
  requests: number;
  totalTokens: number;
  // Sum of established amounts; unknown requests are counted separately.
  costMicroUsd: number;
  unknownCostRequests: number;
  avgLatencyMs: number | null;
  p50LatencyMs: number | null;
  latencySamples: number;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  spendMicroUsd: number;
  unknownByokCostRequests: number;
  unknownSpendCostRequests: number;
  byokMicroUsd: number;
};

const WINDOW_SPECS: Record<
  ActivityWindow,
  { bucketUnit: ActivityBucketUnit; bucketMs: number; bucketCount: number }
> = {
  // 24h is bucketed hourly (24 points); 7d and 30d are bucketed daily.
  "24h": { bucketUnit: "hour", bucketMs: 60 * 60 * 1000, bucketCount: 24 },
  "7d": { bucketUnit: "day", bucketMs: 24 * 60 * 60 * 1000, bucketCount: 7 },
  "30d": { bucketUnit: "day", bucketMs: 24 * 60 * 60 * 1000, bucketCount: 30 },
};

export function normalizeActivityWindow(input: string | null | undefined): ActivityWindow {
  return input === "24h" || input === "7d" || input === "30d" ? input : "24h";
}

export function normalizeActivityProvider(
  input: string | null | undefined,
): string | undefined {
  const provider = input?.trim();
  return provider && provider !== "all" ? provider : undefined;
}

export function normalizeActivityRollupMetric(
  input: string | null | undefined,
): ActivityRollupMetric {
  return input === "tokens" || input === "cost" || input === "latency"
    ? input
    : "requests";
}

// Pure: derive the query window and bucket alignment for a selectable range.
// `now` is injectable so window math is deterministic in tests.
export function buildActivityWindowSpec(
  window: ActivityWindow,
  now: Date = new Date(),
): ActivityWindowSpec {
  const spec = WINDOW_SPECS[window];
  const alignedNow = truncateToBucket(now, spec.bucketUnit);
  // The window covers `bucketCount` buckets ending at the current (in-progress)
  // bucket, so we step back bucketCount-1 boundaries from the aligned now.
  const since = new Date(alignedNow.getTime() - (spec.bucketCount - 1) * spec.bucketMs);

  return {
    window,
    bucketUnit: spec.bucketUnit,
    bucketCount: spec.bucketCount,
    since,
  };
}

// Pure: align a timestamp down to the start of its hour/day (UTC) so bucket
// keys match Postgres date_trunc(..., created_at at time zone 'UTC').
export function truncateToBucket(input: Date, unit: ActivityBucketUnit): Date {
  const d = new Date(input.getTime());
  d.setUTCMinutes(0, 0, 0);
  if (unit === "day") {
    d.setUTCHours(0);
  }
  return d;
}

// Pure: back-fill empty buckets with zeros so the time series is contiguous
// across the whole window. Aggregated rows from the DB only cover buckets that
// had traffic; the chart needs every bucket between `since` and now.
export function fillTimeSeriesBuckets(
  rows: Array<ActivityTimeSeriesRow>,
  spec: ActivityWindowSpec,
): Array<ActivityTimeSeriesPoint> {
  const bucketMs = WINDOW_SPECS[spec.window].bucketMs;
  const byKey = new Map<string, ActivityTimeSeriesRow>();
  for (const row of rows) {
    // Normalize the DB-returned timestamp to an ISO bucket key so lookups match
    // regardless of how the driver formats the value.
    byKey.set(new Date(row.bucketStart).toISOString(), row);
  }

  const points: Array<ActivityTimeSeriesPoint> = [];
  for (let i = 0; i < spec.bucketCount; i += 1) {
    const bucketStart = new Date(spec.since.getTime() + i * bucketMs);
    const key = bucketStart.toISOString();
    const row = byKey.get(key);
    points.push({
      bucketStart: key,
      requests: row?.requests ?? 0,
      totalTokens: row?.totalTokens ?? 0,
      costMicroUsd: row?.costMicroUsd ?? 0,
      unknownCostRequests: row?.unknownCostRequests ?? 0,
      unknownByokCostRequests: row?.unknownByokCostRequests ?? 0,
      unknownSpendCostRequests: row?.unknownSpendCostRequests ?? 0,
      avgLatencyMs: row?.avgLatencyMs ?? null,
      p50LatencyMs: row?.p50LatencyMs ?? null,
      latencySamples: row?.latencySamples ?? 0,
      promptTokens: row?.promptTokens ?? 0,
      completionTokens: row?.completionTokens ?? 0,
      cachedTokens: row?.cachedTokens ?? 0,
      spendMicroUsd: row?.spendMicroUsd ?? 0,
      byokMicroUsd: row?.byokMicroUsd ?? 0,
    });
  }
  return points;
}

// Pure: sum the filled time series into headline totals. avgLatencyMs is
// weighted by non-null latency samples, not total requests, so requests without
// timing evidence cannot dilute the reported latency.
export function summarizeTimeSeries(points: Array<ActivityTimeSeriesPoint>) {
  let requests = 0;
  let totalTokens = 0;
  let costMicroUsd = 0;
  let unknownCostRequests = 0;
  let unknownByokCostRequests = 0;
  let unknownSpendCostRequests = 0;
  let latencyWeighted = 0;
  let latencySamples = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let cachedTokens = 0;
  let spendMicroUsd = 0;
  let byokMicroUsd = 0;
  for (const point of points) {
    requests += point.requests;
    totalTokens += point.totalTokens;
    costMicroUsd += point.costMicroUsd;
    unknownCostRequests += point.unknownCostRequests;
    unknownByokCostRequests += point.unknownByokCostRequests;
    unknownSpendCostRequests += point.unknownSpendCostRequests;
    if (point.avgLatencyMs !== null && point.latencySamples > 0) {
      latencyWeighted += point.avgLatencyMs * point.latencySamples;
      latencySamples += point.latencySamples;
    }
    promptTokens += point.promptTokens ?? 0;
    completionTokens += point.completionTokens ?? 0;
    cachedTokens += point.cachedTokens ?? 0;
    spendMicroUsd += point.spendMicroUsd ?? 0;
    byokMicroUsd += point.byokMicroUsd ?? 0;
  }
  return {
    requests,
    totalTokens,
    costMicroUsd,
    unknownCostRequests,
    unknownByokCostRequests,
    unknownSpendCostRequests,
    avgLatencyMs:
      latencySamples > 0 ? Math.round(latencyWeighted / latencySamples) : null,
    latencySamples,
    promptTokens,
    completionTokens,
    cachedTokens,
    spendMicroUsd,
    byokMicroUsd,
    cacheHitRate: promptTokens > 0 ? cachedTokens / promptTokens : 0,
  };
}

export async function getActivityAnalyticsForCurrentUser(
  window: ActivityWindow,
  workspaceId?: string,
  provider?: string,
  status?: string,
  rollupMetric: ActivityRollupMetric = "requests",
): Promise<ActivityAnalytics> {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  if (workspaceId) {
    const { getOpenRouterWorkspaceForUser } = await import("#/lib/workspaces.server");
    if (!await getOpenRouterWorkspaceForUser(session.user.id, workspaceId)) {
      throw new Response("Workspace not found", { status: 404 });
    }
  }
  return getActivityAnalyticsForUser(
    session.user.id,
    window,
    new Date(),
    workspaceId,
    provider,
    status,
    rollupMetric,
  );
}

export async function getActivityAnalyticsForUser(
  userId: string,
  window: ActivityWindow,
  now: Date = new Date(),
  workspaceId?: string,
  provider?: string,
  status?: string,
  rollupMetric: ActivityRollupMetric = "requests",
): Promise<ActivityAnalytics> {
  const spec = buildActivityWindowSpec(window, now);
  const normalizedProvider = normalizeActivityProvider(provider);
  // Owner-scoping predicate reused by every aggregate below (Security R1).
  const ownerScoped = and(
    eq(usageEvent.userId, userId),
    currentUsageLedgerScope(),
    gte(usageEvent.createdAt, spec.since),
    workspaceId ? eq(usageEvent.workspaceId, workspaceId) : undefined,
    normalizedProvider
      ? eq(usageEvent.provider, normalizedProvider)
      : undefined,
    buildActivityStatusCondition(status),
  );

  const bucketExpression =
    spec.bucketUnit === "hour"
      ? sql<string>`date_trunc('hour', ${usageEvent.createdAt} at time zone 'UTC')`
      : sql<string>`date_trunc('day', ${usageEvent.createdAt} at time zone 'UTC')`;

  const [timeSeriesRows, byModel, byProvider, byKey, byApp] = await Promise.all([
    db
      .select({
        bucketStart: sql<string>`(${bucketExpression})::text`,
        requests: sql<number>`count(*)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
        costMicroUsd: sql<number>`coalesce(sum(${usageEvent.costMicroUsd}), 0)::int`,
        unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
        avgLatencyMs: sql<number | null>`avg(${usageEvent.latencyMs})::int`,
        p50LatencyMs: sql<number | null>`(percentile_cont(0.5) within group (order by ${usageEvent.latencyMs}))::int`,
        latencySamples: sql<number>`count(${usageEvent.latencyMs})::int`,
        promptTokens: sql<number>`coalesce(sum(${usageEvent.promptTokens}), 0)::int`,
        completionTokens: sql<number>`coalesce(sum(${usageEvent.completionTokens}), 0)::int`,
        cachedTokens: sql<number>`coalesce(sum(${usageEvent.cachedTokens}), 0)::int`,
        spendMicroUsd: sql<number>`coalesce(sum(${usageEvent.costMicroUsd}) filter (where not ${usageEvent.isByok}), 0)::int`,
        unknownByokCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null and ${usageEvent.isByok})::int`,
        unknownSpendCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null and not ${usageEvent.isByok})::int`,
        byokMicroUsd: sql<number>`coalesce(sum(${usageEvent.costMicroUsd}) filter (where ${usageEvent.isByok}), 0)::int`,
      })
      .from(usageEvent)
      .where(ownerScoped)
      .groupBy(bucketExpression)
      .orderBy(bucketExpression),
    selectRollup({ where: ownerScoped, label: usageEvent.model, group: usageEvent.model, rollupMetric }),
    selectRollup({
      where: ownerScoped,
      label: usageEvent.provider,
      group: usageEvent.provider,
      rollupMetric,
    }),
    selectKeyRollup(ownerScoped, rollupMetric),
    selectAppRollup(ownerScoped, rollupMetric),
  ]);

  const timeSeries = fillTimeSeriesBuckets(
    timeSeriesRows.map((row) => ({
      ...row,
      // Normalize the bucket key to ISO so gap-filling lookups line up with the
      // generated bucket keys regardless of Postgres text formatting.
      bucketStart: new Date(`${row.bucketStart}Z`).toISOString(),
    })),
    spec,
  );

  return {
    window,
    rollupMetric,
    bucketUnit: spec.bucketUnit,
    rangeStart: spec.since.toISOString(),
    totals: summarizeTimeSeries(timeSeries),
    timeSeries,
    byModel,
    byProvider,
    byKey,
    byApp,
  };
}

type RollupColumn = typeof usageEvent.model | typeof usageEvent.provider;

async function selectRollup(input: {
  where: ReturnType<typeof and>;
  label: RollupColumn;
  group: RollupColumn;
  rollupMetric: ActivityRollupMetric;
}): Promise<Array<ActivityRollupRow>> {
  return db
    .select({
      label: input.label,
      requests: sql<number>`count(*)::int`,
      tokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      costMicroUsd: sql<number>`coalesce(sum(${usageEvent.costMicroUsd}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
      avgLatencyMs: sql<number | null>`avg(${usageEvent.latencyMs})::int`,
    })
    .from(usageEvent)
    .where(input.where)
    .groupBy(input.group)
    .orderBy(rollupOrder(input.rollupMetric), asc(input.label))
    .limit(20);
}

async function selectKeyRollup(
  where: ReturnType<typeof and>,
  rollupMetric: ActivityRollupMetric,
): Promise<Array<ActivityRollupRow>> {
  // Group by API key. The stored apiKeyName is denormalized onto usage_event,
  // but fall back to the live api_key.name (left join) and finally a stable
  // placeholder so deleted/anonymous keys still show one row.
  const rows = await db
    .select({
      label: sql<string>`coalesce(${usageEvent.apiKeyName}, ${apiKey.name}, 'Unknown key')`,
      requests: sql<number>`count(*)::int`,
      tokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      costMicroUsd: sql<number>`coalesce(sum(${usageEvent.costMicroUsd}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
      avgLatencyMs: sql<number | null>`avg(${usageEvent.latencyMs})::int`,
    })
    .from(usageEvent)
    .leftJoin(apiKey, eq(usageEvent.apiKeyId, apiKey.id))
    .where(where)
    .groupBy(sql`coalesce(${usageEvent.apiKeyName}, ${apiKey.name}, 'Unknown key')`)
    .orderBy(
      rollupOrder(rollupMetric),
      asc(sql`coalesce(${usageEvent.apiKeyName}, ${apiKey.name}, 'Unknown key')`),
    )
    .limit(20);

  return rows;
}

async function selectAppRollup(
  where: ReturnType<typeof and>,
  rollupMetric: ActivityRollupMetric,
): Promise<Array<ActivityRollupRow>> {
  // Group by attributed app. Most requests arrive without an app attribution, so
  // fall back through appTitle -> appId -> a stable "Direct" bucket.
  const label = sql<string>`coalesce(${usageEvent.appTitle}, ${usageEvent.appId}, 'Direct')`;

  return db
    .select({
      label,
      requests: sql<number>`count(*)::int`,
      tokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      costMicroUsd: sql<number>`coalesce(sum(${usageEvent.costMicroUsd}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
      avgLatencyMs: sql<number | null>`avg(${usageEvent.latencyMs})::int`,
    })
    .from(usageEvent)
    .where(where)
    .groupBy(label)
    .orderBy(rollupOrder(rollupMetric), asc(label))
    .limit(20);
}

function rollupOrder(metric: ActivityRollupMetric) {
  if (metric === "tokens") {
    return desc(sql`coalesce(sum(${usageEvent.totalTokens}), 0)`);
  }
  if (metric === "cost") {
    // Unknown costs do not become invented spend; this ranks the known subtotal.
    return desc(sql`coalesce(sum(${usageEvent.costMicroUsd}), 0)`);
  }
  if (metric === "latency") {
    // PostgreSQL sorts NULL first for DESC unless explicitly told otherwise.
    return sql`avg(${usageEvent.latencyMs}) desc nulls last`;
  }
  return desc(sql`count(*)`);
}
