import { randomUUID } from "node:crypto";

import { and, eq, gte, isNotNull, lt, sql } from "drizzle-orm";

import { db } from "#/db";
import { datasetRequestLog, developerApp, usageEvent } from "#/db/schema";
import {
  matchesAppRankingQuery,
  matchesAppRankingUrl,
  normalizeAppRankingUrl,
  sortAppRankingRows,
} from "#/lib/app-ranking-sort";
import {
  appSubcategoryBelongsToGroup,
  normalizeAppUrl,
  readAppCategoryGroup,
} from "#/lib/gateway-core/app-attribution";
import { authenticateApiRequest, openAIError } from "#/lib/openai-compatible";
import { currentUsageLedgerScope } from "#/lib/usage-ledger-scope.server";

const DATASET_START_DATE = "2025-01-01";
const DATASET_DAILY_ACCOUNT_LIMIT = 500;
const DATASET_PER_KEY_MINUTE_LIMIT = 30;
const DATASET_REQUEST_LOG_RETENTION_DAYS = 8;
const DATASET_SOURCE = "WheelRouter";
const DATASET_VERSION = "v1";
const DEFAULT_WINDOW_DAYS = 30;
const MAX_DATASET_LIMIT = 1_000;
const MAX_WINDOW_DAYS = 30;
const TOP_MODELS_PER_DAY = 50;
const datasetFormats = ["json", "jsonl", "csv"] as const;

type DatasetFormat = (typeof datasetFormats)[number];
type DatasetRow = Record<string, unknown>;

type RankingAggregateRow = {
  date: string;
  modelPermaslug: string;
  totalTokens: string;
};

type AppRankingAggregateRow = {
  appId: string | null;
  appCategories: string | null;
  appTitle: string;
  appUrl: string;
  date: string;
  requests: string;
  topModel: string | null;
  topModelTokens: string | null;
  topProvider: string | null;
  topProviderTokens: string | null;
  totalTokens: string;
};

type ProviderRankingAggregateRow = {
  avgLatencyMs: string | null;
  date: string;
  errors: string;
  provider: string;
  requests: string;
  totalTokens: string;
};

type AppRankingRow = {
  appId: string | null;
  appCategories: Array<string>;
  appName: string;
  appUrl: string;
  requests: number;
  topModel: string | null;
  topModelTokens: bigint;
  topProvider: string | null;
  topProviderTokens: bigint;
  totalTokens: bigint;
};

type AppRouteAttribution = {
  topModel: string | null;
  topModelTokens: bigint;
  topProvider: string | null;
  topProviderTokens: bigint;
};

export async function handleRankingsDailyRequest(request: Request) {
  const authResult = await authenticateApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const range = readDatasetDateRange(request);

  if (range instanceof Response) {
    return range;
  }

  const limit = readDatasetLimit(request) ?? TOP_MODELS_PER_DAY;

  if (limit instanceof Response) {
    return limit;
  }

  const rateLimit = await enforceDatasetRateLimit(
    authResult,
    "rankings-daily",
  );

  if (rateLimit instanceof Response) {
    return rateLimit;
  }

  const rows = await listDailyModelRankings(range, limit);

  const response = createDatasetResponse(
    request,
    "rankings-daily",
    rows,
    range,
  );

  applyDatasetLimitHeaders(response, rateLimit);

  return response;
}

export async function handleAppsDailyRequest(request: Request) {
  const authResult = await authenticateApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const range = readDatasetDateRange(request);

  if (range instanceof Response) {
    return range;
  }

  const limit = readDatasetLimit(request);

  if (limit instanceof Response) {
    return limit;
  }

  const rateLimit = await enforceDatasetRateLimit(authResult, "apps-daily");

  if (rateLimit instanceof Response) {
    return rateLimit;
  }

  const rows = await listDailyAppRankings(range, limit);

  const response = createDatasetResponse(request, "apps-daily", rows, range);

  applyDatasetLimitHeaders(response, rateLimit);

  return response;
}

export async function handleAppRankingsRequest(request: Request) {
  const authResult = await authenticateApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const range = readDatasetDateRange(request);

  if (range instanceof Response) {
    return range;
  }

  const format = readDatasetFormat(request);

  if (format instanceof Response) {
    return format;
  }

  const options = readAppRankingsOptions(request);

  if (options instanceof Response) {
    return options;
  }

  const rateLimit = await enforceDatasetRateLimit(
    authResult,
    "app-rankings",
  );

  if (rateLimit instanceof Response) {
    return rateLimit;
  }

  const ranked = await listAppRankingsDataset(range, options);
  const response = createDatasetResponse(
    request,
    "app-rankings",
    ranked,
    range,
  );
  applyDatasetLimitHeaders(response, rateLimit);

  return response;
}

export async function handleProvidersDailyRequest(request: Request) {
  const authResult = await authenticateApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const range = readDatasetDateRange(request);

  if (range instanceof Response) {
    return range;
  }

  const limit = readDatasetLimit(request);

  if (limit instanceof Response) {
    return limit;
  }

  const rateLimit = await enforceDatasetRateLimit(
    authResult,
    "providers-daily",
  );

  if (rateLimit instanceof Response) {
    return rateLimit;
  }

  const rows = await listDailyProviderRankings(range, limit);

  const response = createDatasetResponse(
    request,
    "providers-daily",
    rows,
    range,
  );

  applyDatasetLimitHeaders(response, rateLimit);

  return response;
}

async function enforceDatasetRateLimit(
  auth: {
    apiKeyId: string;
    userId: string;
  },
  dataset: string,
) {
  const now = new Date();
  const minuteStart = new Date(now.getTime() - 60_000);
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);

  const [perKey, perAccount] = await Promise.all([
    db
      .select({ requests: sql<number>`count(*)::int` })
      .from(datasetRequestLog)
      .where(
        and(
          eq(datasetRequestLog.apiKeyId, auth.apiKeyId),
          gte(datasetRequestLog.createdAt, minuteStart),
        ),
      ),
    db
      .select({ requests: sql<number>`count(*)::int` })
      .from(datasetRequestLog)
      .where(
        and(
          eq(datasetRequestLog.userId, auth.userId),
          gte(datasetRequestLog.createdAt, dayStart),
        ),
      ),
  ]);

  const minuteRequests = perKey[0]?.requests ?? 0;
  const dailyRequests = perAccount[0]?.requests ?? 0;

  if (
    minuteRequests >= DATASET_PER_KEY_MINUTE_LIMIT ||
    dailyRequests >= DATASET_DAILY_ACCOUNT_LIMIT
  ) {
    return createDatasetQuotaExceededResponse({ dailyRequests, minuteRequests });
  }

  await db.insert(datasetRequestLog).values({
    id: randomUUID(),
    apiKeyId: auth.apiKeyId,
    dataset,
    userId: auth.userId,
  });

  await pruneOldDatasetRequestLogs(now);

  return {
    dailyRequests: dailyRequests + 1,
    minuteRequests: minuteRequests + 1,
  };
}

export function createDatasetQuotaExceededResponse(usage: {
  dailyRequests: number;
  minuteRequests: number;
}) {
  const isPerKeyMinuteLimit =
    usage.minuteRequests >= DATASET_PER_KEY_MINUTE_LIMIT;

  const response = openAIError(
    isPerKeyMinuteLimit
      ? "Dataset rate limit exceeded."
      : "Dataset daily quota exceeded.",
    429,
    isPerKeyMinuteLimit
      ? "dataset_rate_limit_exceeded"
      : "dataset_daily_quota_exceeded",
    "rate_limit_error",
  );

  applyDatasetLimitHeaders(response, usage);

  return response;
}

async function pruneOldDatasetRequestLogs(now: Date) {
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - DATASET_REQUEST_LOG_RETENTION_DAYS);

  // Dataset request logs only power short-lived quota windows. Pruning them
  // opportunistically keeps the table bounded without adding a scheduler to the
  // MVP deployment path.
  await db
    .delete(datasetRequestLog)
    .where(lt(datasetRequestLog.createdAt, cutoff));
}

function applyDatasetLimitHeaders(
  response: Response,
  usage: {
    dailyRequests: number;
    minuteRequests: number;
  },
) {
  response.headers.set("cache-control", "no-store");
  response.headers.set(
    "x-dataset-ratelimit-limit",
    String(DATASET_PER_KEY_MINUTE_LIMIT),
  );
  response.headers.set(
    "x-dataset-ratelimit-remaining",
    String(Math.max(0, DATASET_PER_KEY_MINUTE_LIMIT - usage.minuteRequests)),
  );
  response.headers.set("x-dataset-ratelimit-reset", "60");
  response.headers.set(
    "x-dataset-daily-limit",
    String(DATASET_DAILY_ACCOUNT_LIMIT),
  );
  response.headers.set(
    "x-dataset-daily-remaining",
    String(Math.max(0, DATASET_DAILY_ACCOUNT_LIMIT - usage.dailyRequests)),
  );
}

function createDatasetMeta(range: { endDate: string; startDate: string }) {
  const asOf = new Date().toISOString();

  return {
    as_of: asOf,
    citation: `${DATASET_SOURCE}, as of ${asOf}`,
    end_date: range.endDate,
    source: DATASET_SOURCE,
    start_date: range.startDate,
    version: DATASET_VERSION,
  };
}

export function createDatasetResponse(
  request: Request,
  dataset: string,
  rows: Array<DatasetRow>,
  range: { endDate: string; startDate: string },
) {
  const meta = createDatasetMeta(range);
  const format = readDatasetFormat(request);

  if (format instanceof Response) {
    return format;
  }

  if (format === "jsonl") {
    const response = new Response(
      rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length > 0 ? "\n" : ""),
      {
        headers: {
          "content-disposition": datasetAttachmentName(dataset, range, "jsonl"),
          "content-type": "application/x-ndjson; charset=utf-8",
        },
      },
    );
    applyDatasetMetaHeaders(response, meta);

    return response;
  }

  if (format === "csv") {
    const response = new Response(serializeRowsToCsv(rows), {
      headers: {
        "content-disposition": datasetAttachmentName(dataset, range, "csv"),
        "content-type": "text/csv; charset=utf-8",
      },
    });
    applyDatasetMetaHeaders(response, meta);

    return response;
  }

  const response = Response.json({
    data: rows,
    meta,
  });
  applyDatasetMetaHeaders(response, meta);

  return response;
}

export function datasetAttachmentName(
  dataset: string,
  range: { endDate: string; startDate: string },
  extension: "csv" | "jsonl",
) {
  const safeDataset = dataset.replaceAll(/[^a-z0-9-]/gi, "-").toLowerCase();
  const filename = `${safeDataset}_${range.startDate}_${range.endDate}.${extension}`;

  return `attachment; filename="${filename}"`;
}

function applyDatasetMetaHeaders(
  response: Response,
  meta: ReturnType<typeof createDatasetMeta>,
) {
  response.headers.set("x-dataset-as-of", meta.as_of);
  response.headers.set("x-dataset-citation", meta.citation);
  response.headers.set("x-dataset-source", meta.source);
  response.headers.set("x-dataset-version", meta.version);
}

export function readDatasetFormat(request: Request): DatasetFormat | Response {
  const url = new URL(request.url);
  const format = url.searchParams.get("format") ?? "json";

  if (datasetFormats.includes(format as DatasetFormat)) {
    return format as DatasetFormat;
  }

  return openAIError(
    "format must be one of json, jsonl, or csv.",
    400,
    "invalid_request_error",
    "invalid_request_error",
    "format",
  );
}

export function serializeRowsToCsv(rows: Array<DatasetRow>) {
  if (rows.length === 0) {
    return "";
  }

  const columns = Object.keys(rows[0] ?? {});
  const lines = [
    columns.join(","),
    ...rows.map((row) =>
      columns.map((column) => encodeCsvCell(row[column])).join(","),
    ),
  ];

  return `${lines.join("\n")}\n`;
}

function encodeCsvCell(value: unknown) {
  const text = Array.isArray(value)
    ? JSON.stringify(value)
    : value === null || value === undefined
      ? ""
      : String(value);

  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

async function listDailyModelRankings(range: {
  endDate: string;
  startDate: string;
}, limit: number) {
  const start = new Date(`${range.startDate}T00:00:00.000Z`);
  const endExclusive = new Date(`${range.endDate}T00:00:00.000Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  const dateExpression = sql<string>`(${usageEvent.createdAt} at time zone 'UTC')::date::text`;

  const aggregates = await db
    .select({
      date: dateExpression,
      modelPermaslug: usageEvent.model,
      totalTokens: sql<string>`coalesce(sum(${usageEvent.totalTokens}), 0)::text`,
    })
    .from(usageEvent)
    .where(
      and(
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, start),
        lt(usageEvent.createdAt, endExclusive),
      ),
    )
    .groupBy(dateExpression, usageEvent.model);

  return collapseDailyRankings(aggregates, limit);
}

export function collapseDailyRankings(
  rows: Array<RankingAggregateRow>,
  limit = TOP_MODELS_PER_DAY,
) {
  const byDate = new Map<string, Array<RankingAggregateRow>>();

  for (const row of rows) {
    const entries = byDate.get(row.date) ?? [];
    entries.push(row);
    byDate.set(row.date, entries);
  }

  return [...byDate.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([date, entries]) => {
      const ranked = entries.sort((left, right) => {
        const tokenDiff =
          BigInt(right.totalTokens) - BigInt(left.totalTokens);

        if (tokenDiff !== 0n) {
          return tokenDiff > 0n ? 1 : -1;
        }

        return left.modelPermaslug.localeCompare(right.modelPermaslug);
      });
      const top = ranked.slice(0, limit);
      const remainder = ranked.slice(limit);
      const otherTokens = remainder.reduce(
        (sum, row) => sum + BigInt(row.totalTokens),
        0n,
      );
      const payload = top.map((row) => ({
        date,
        model_permaslug: row.modelPermaslug,
        total_tokens: row.totalTokens,
      }));

      // OpenRouter pins a synthetic `other` row after the top 50 so consumers can
      // calculate top-model share without a second request. Keep the same shape
      // even when local traffic has fewer than 51 models.
      payload.push({
        date,
        model_permaslug: "other",
        total_tokens: otherTokens.toString(),
      });

      return payload;
    });
}

async function listDailyProviderRankings(range: {
  endDate: string;
  startDate: string;
}, limit: number | null) {
  const start = new Date(`${range.startDate}T00:00:00.000Z`);
  const endExclusive = new Date(`${range.endDate}T00:00:00.000Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  const dateExpression = sql<string>`(${usageEvent.createdAt} at time zone 'UTC')::date::text`;

  const aggregates = await db
    .select({
      avgLatencyMs: sql<string | null>`round(avg(${usageEvent.latencyMs}))::text`,
      date: dateExpression,
      errors: sql<string>`count(*) filter (where ${usageEvent.statusCode} not like '2%')::text`,
      provider: usageEvent.provider,
      requests: sql<string>`count(*)::text`,
      totalTokens: sql<string>`coalesce(sum(${usageEvent.totalTokens}), 0)::text`,
    })
    .from(usageEvent)
    .where(
      and(
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, start),
        lt(usageEvent.createdAt, endExclusive),
      ),
    )
    .groupBy(dateExpression, usageEvent.provider);

  return collapseDailyProviderRankings(aggregates, limit);
}

export function collapseDailyProviderRankings(
  rows: Array<ProviderRankingAggregateRow>,
  limit: number | null = null,
) {
  return applyPerDayLimit(rows
    .sort((left, right) => {
      const dateSort = left.date.localeCompare(right.date);

      if (dateSort !== 0) {
        return dateSort;
      }

      const tokenDiff = BigInt(right.totalTokens) - BigInt(left.totalTokens);

      if (tokenDiff !== 0n) {
        return tokenDiff > 0n ? 1 : -1;
      }

      return left.provider.localeCompare(right.provider);
    }), limit)
    .map((row) => ({
      avg_latency_ms: row.avgLatencyMs,
      date: row.date,
      errors: row.errors,
      provider: row.provider,
      requests: row.requests,
      total_tokens: row.totalTokens,
    }));
}

async function listDailyAppRankings(range: {
  endDate: string;
  startDate: string;
}, limit: number | null) {
  const start = new Date(`${range.startDate}T00:00:00.000Z`);
  const endExclusive = new Date(`${range.endDate}T00:00:00.000Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  const dateExpression = sql<string>`(${usageEvent.createdAt} at time zone 'UTC')::date::text`;

  const aggregates = await db
    .select({
      appId: developerApp.id,
      appCategories: developerApp.categories,
      appTitle: sql<string>`coalesce(${developerApp.appTitle}, ${developerApp.name})`,
      appUrl: developerApp.appUrl,
      date: dateExpression,
      requests: sql<string>`count(*)::text`,
      topModel: sql<string | null>`null`,
      topModelTokens: sql<string | null>`null`,
      topProvider: sql<string | null>`null`,
      topProviderTokens: sql<string | null>`null`,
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
        gte(usageEvent.createdAt, start),
        lt(usageEvent.createdAt, endExclusive),
        eq(developerApp.isPublic, true),
        isNotNull(developerApp.publicOptInAt),
        eq(developerApp.verificationStatus, "verified"),
      ),
    )
    .groupBy(
      dateExpression,
      developerApp.appTitle,
      developerApp.name,
      developerApp.appUrl,
      developerApp.categories,
      developerApp.id,
    );

  return collapseDailyAppRankings(aggregates, limit);
}

export function collapseDailyAppRankings(
  rows: Array<AppRankingAggregateRow>,
  limit: number | null = null,
) {
  return applyPerDayLimit(rows
    .sort((left, right) => {
      const dateSort = left.date.localeCompare(right.date);

      if (dateSort !== 0) {
        return dateSort;
      }

      const tokenDiff = BigInt(right.totalTokens) - BigInt(left.totalTokens);

      if (tokenDiff !== 0n) {
        return tokenDiff > 0n ? 1 : -1;
      }

      return left.appUrl.localeCompare(right.appUrl);
    }), limit)
    .map((row) => ({
      app_id: row.appId,
      app_categories: parseAppCategories(row.appCategories),
      app_title: row.appTitle,
      app_url: normalizeAppUrl(row.appUrl) ?? row.appUrl,
      date: row.date,
      requests: row.requests,
      top_model: row.topModel,
      top_model_tokens: row.topModelTokens,
      top_provider: row.topProvider,
      top_provider_tokens: row.topProviderTokens,
      total_tokens: row.totalTokens,
    }));
}

async function listAppRankingsDataset(
  range: { endDate: string; startDate: string },
  options: {
    appUrl: string | null;
    category: string | null;
    limit: number;
    offset: number;
    q: string | null;
    sort: "popular" | "trending";
    subcategory: string | null;
  },
) {
  const dailyRows = await listDailyAppRankings(range, null);
  const previousRows =
    options.sort === "trending"
      ? await listDailyAppRankings(previousThreeWindows(range), null)
      : [];
  const routeAttribution = await listAppRouteAttribution(range);
  const byApp = new Map<string, AppRankingRow>();

  for (const row of dailyRows) {
    const key = row.app_url || row.app_id || row.app_title;
    const attribution = routeAttribution.get(key) ?? emptyAppRouteAttribution();
    const existing = byApp.get(key);

    if (existing) {
      existing.requests += Number(row.requests);
      existing.totalTokens += BigInt(row.total_tokens);
      continue;
    }

    byApp.set(key, {
      appCategories: row.app_categories,
      appId: row.app_id,
      appName: row.app_title,
      appUrl: row.app_url,
      requests: Number(row.requests),
      topModel: attribution.topModel,
      topModelTokens: attribution.topModelTokens,
      topProvider: attribution.topProvider,
      topProviderTokens: attribution.topProviderTokens,
      totalTokens: BigInt(row.total_tokens),
    });
  }

  const filtered = Array.from(byApp.values()).filter((row) =>
    matchesAppRankingFilters(row, options),
  );

  const previousTokensByApp = new Map<string, bigint>();
  for (const row of previousRows) {
    const key = row.app_url || row.app_id || row.app_title;
    previousTokensByApp.set(
      key,
      (previousTokensByApp.get(key) ?? 0n) + BigInt(row.total_tokens),
    );
  }
  const ranked = sortAppRankingRows(filtered, options.sort, previousTokensByApp);

  return ranked
    .slice(options.offset, options.offset + options.limit)
    .map((row, index) => ({
      app_id: numericAppId(row.appId, row.appUrl || row.appName),
      app_name: row.appName,
      rank: options.offset + index + 1,
      top_model: row.topModel,
      top_model_tokens: row.topModelTokens.toString(),
      top_provider: row.topProvider,
      top_provider_tokens: row.topProviderTokens.toString(),
      total_requests: row.requests,
      total_tokens: row.totalTokens.toString(),
    }));
}

function previousThreeWindows(range: { endDate: string; startDate: string }) {
  const dayMs = 86_400_000;
  const currentStart = new Date(`${range.startDate}T00:00:00.000Z`);
  const currentEnd = new Date(`${range.endDate}T00:00:00.000Z`);
  const windowDays = Math.floor((currentEnd.getTime() - currentStart.getTime()) / dayMs) + 1;
  const previousEnd = new Date(currentStart.getTime() - dayMs);
  const previousStart = new Date(currentStart.getTime() - windowDays * 3 * dayMs);

  return {
    endDate: previousEnd.toISOString().slice(0, 10),
    startDate: previousStart.toISOString().slice(0, 10),
  };
}

async function listAppRouteAttribution(range: { endDate: string; startDate: string }) {
  const start = new Date(`${range.startDate}T00:00:00.000Z`);
  const endExclusive = new Date(`${range.endDate}T00:00:00.000Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  const appKeyExpression = sql<string>`coalesce(${developerApp.appUrl}, ${developerApp.id}, ${developerApp.appTitle}, ${developerApp.name})`;

  const modelRows = await db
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
        gte(usageEvent.createdAt, start),
        lt(usageEvent.createdAt, endExclusive),
        eq(developerApp.isPublic, true),
        isNotNull(developerApp.publicOptInAt),
        eq(developerApp.verificationStatus, "verified"),
      ),
    )
    .groupBy(appKeyExpression, usageEvent.model);

  const providerRows = await db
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
        gte(usageEvent.createdAt, start),
        lt(usageEvent.createdAt, endExclusive),
        eq(developerApp.isPublic, true),
        isNotNull(developerApp.publicOptInAt),
        eq(developerApp.verificationStatus, "verified"),
      ),
    )
    .groupBy(appKeyExpression, usageEvent.provider);

  const attribution = new Map<string, AppRouteAttribution>();
  for (const row of modelRows) {
    const current = attribution.get(row.appKey) ?? emptyAppRouteAttribution();
    const tokens = BigInt(row.totalTokens);

    if (isBetterRouteDimension(row.model, tokens, current.topModel, current.topModelTokens)) {
      current.topModel = row.model;
      current.topModelTokens = tokens;
    }

    attribution.set(row.appKey, current);
  }

  for (const row of providerRows) {
    const current = attribution.get(row.appKey) ?? emptyAppRouteAttribution();
    const tokens = BigInt(row.totalTokens);

    if (isBetterRouteDimension(row.provider, tokens, current.topProvider, current.topProviderTokens)) {
      current.topProvider = row.provider;
      current.topProviderTokens = tokens;
    }

    attribution.set(row.appKey, current);
  }

  return attribution;
}

function isBetterRouteDimension(
  candidate: string,
  candidateTokens: bigint,
  current: string | null,
  currentTokens: bigint,
) {
  return (
    candidateTokens > 0n &&
    (candidateTokens > currentTokens ||
      (candidateTokens === currentTokens && (current === null || candidate < current)))
  );
}

function emptyAppRouteAttribution(): AppRouteAttribution {
  return {
    topModel: null,
    topModelTokens: 0n,
    topProvider: null,
    topProviderTokens: 0n,
  };
}

function matchesAppRankingFilters(
  row: AppRankingRow,
  options: {
    category: string | null;
    appUrl: string | null;
    q: string | null;
    subcategory: string | null;
  },
) {
  if (!matchesAppRankingUrl(row, options.appUrl)) {
    return false;
  }

  if (!matchesAppRankingQuery(row, options.q)) {
    return false;
  }

  if (
    options.subcategory &&
    !row.appCategories.includes(options.subcategory)
  ) {
    return false;
  }

  if (options.category) {
    const categoryGroup = readAppCategoryGroup(options.category);

    if (categoryGroup) {
      return row.appCategories.some((subcategory) =>
        appSubcategoryBelongsToGroup(subcategory, categoryGroup),
      );
    }

    return row.appCategories.includes(options.category);
  }

  return true;
}

function readAppRankingsOptions(request: Request) {
  const url = new URL(request.url);
  const appUrl = url.searchParams.get("app_url")?.trim() || null;
  const category = url.searchParams.get("category")?.trim() || null;
  const query = url.searchParams.get("q")?.trim() || null;
  const subcategory = url.searchParams.get("subcategory")?.trim() || null;

  if (appUrl && (appUrl.length > 2048 || !normalizeAppRankingUrl(appUrl))) {
    return openAIError(
      "app_url must be a valid HTTP(S) URL containing at most 2048 characters.",
      400,
      "invalid_request_error",
      "invalid_request_error",
      "app_url",
    );
  }

  if (query && query.length > 200) {
    return openAIError(
      "q must contain at most 200 characters.",
      400,
      "invalid_request_error",
      "invalid_request_error",
      "q",
    );
  }

  const limit = readIntegerQueryParam(url, "limit", 50, 1, 100);

  if (limit instanceof Response) {
    return limit;
  }

  const offset = readIntegerQueryParam(url, "offset", 0, 0, 100);

  if (offset instanceof Response) {
    return offset;
  }

  const sortInput = url.searchParams.get("sort") ?? "popular";

  if (sortInput !== "popular" && sortInput !== "trending") {
    return openAIError(
      "sort must be popular or trending.",
      400,
      "invalid_request_error",
      "invalid_request_error",
      "sort",
    );
  }

  const sort: "popular" | "trending" = sortInput;
  const categoryGroup = readAppCategoryGroup(category);

  if (
    categoryGroup &&
    subcategory &&
    !appSubcategoryBelongsToGroup(subcategory, categoryGroup)
  ) {
    return openAIError(
      "subcategory must belong to the selected category group.",
      400,
      "invalid_request_error",
      "invalid_request_error",
      "subcategory",
    );
  }

  return {
    appUrl,
    category,
    limit,
    offset,
    q: query,
    sort,
    subcategory,
  };
}

function readIntegerQueryParam(
  url: URL,
  name: string,
  defaultValue: number,
  min: number,
  max: number,
) {
  const input = url.searchParams.get(name);

  if (input === null) {
    return defaultValue;
  }

  const value = Number(input);

  if (
    !Number.isInteger(value) ||
    value < min ||
    value > max ||
    String(value) !== input
  ) {
    return openAIError(
      `${name} must be an integer between ${min} and ${max}.`,
      400,
      "invalid_request_error",
      "invalid_request_error",
      name,
    );
  }

  return value;
}

function numericAppId(appId: string | null, fallback: string) {
  if (appId) {
    const parsed = Number(appId);

    if (Number.isSafeInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }

  let hash = 0;

  for (const char of fallback) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }

  return hash || 1;
}

function applyPerDayLimit<Row extends { date: string }>(
  rows: Array<Row>,
  limit: number | null,
) {
  if (limit === null) {
    return rows;
  }

  const seenByDate = new Map<string, number>();

  return rows.filter((row) => {
    const seen = seenByDate.get(row.date) ?? 0;

    if (seen >= limit) {
      return false;
    }

    seenByDate.set(row.date, seen + 1);

    return true;
  });
}

export function readDatasetLimit(request: Request): number | null | Response {
  const url = new URL(request.url);
  const limitInput = url.searchParams.get("limit");

  if (limitInput === null) {
    return null;
  }

  const limit = Number(limitInput);

  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_DATASET_LIMIT ||
    String(limit) !== limitInput
  ) {
    return openAIError(
      `limit must be an integer between 1 and ${MAX_DATASET_LIMIT}.`,
      400,
      "invalid_request_error",
      "invalid_request_error",
      "limit",
    );
  }

  return limit;
}

export function readDatasetDateRange(request: Request) {
  const url = new URL(request.url);
  const latestCompletedUtcDay = new Date();
  latestCompletedUtcDay.setUTCHours(0, 0, 0, 0);
  latestCompletedUtcDay.setUTCDate(latestCompletedUtcDay.getUTCDate() - 1);
  const defaultEndDate = formatUtcDate(latestCompletedUtcDay);
  const endDateInput = url.searchParams.get("end_date") ?? defaultEndDate;

  if (!isDateString(endDateInput)) {
    return openAIError("Invalid end_date.", 400, "invalid_request_error");
  }

  if (endDateInput < DATASET_START_DATE) {
    return openAIError(
      "end_date must be on or after 2025-01-01.",
      400,
      "invalid_request_error",
    );
  }

  if (endDateInput > defaultEndDate) {
    return openAIError(
      "end_date must be on or before the latest completed UTC day.",
      400,
      "invalid_request_error",
      "invalid_request_error",
      "end_date",
    );
  }

  const defaultStart = new Date(`${endDateInput}T00:00:00.000Z`);
  defaultStart.setUTCDate(defaultStart.getUTCDate() - DEFAULT_WINDOW_DAYS + 1);
  const startDateInput =
    url.searchParams.get("start_date") ??
    maxDateString(formatUtcDate(defaultStart), DATASET_START_DATE);

  if (!isDateString(startDateInput)) {
    return openAIError("Invalid start_date.", 400, "invalid_request_error");
  }

  const startDate = maxDateString(startDateInput, DATASET_START_DATE);

  if (startDate > endDateInput) {
    return openAIError(
      "start_date must be on or before end_date.",
      400,
      "invalid_request_error",
      "invalid_request_error",
      "start_date",
    );
  }

  if (daysBetweenInclusive(startDate, endDateInput) > MAX_WINDOW_DAYS) {
    return openAIError(
      `Dataset date windows may span at most ${MAX_WINDOW_DAYS} days.`,
      400,
      "invalid_request_error",
      "invalid_request_error",
      "start_date",
    );
  }

  return {
    endDate: endDateInput,
    startDate,
  };
}

function parseAppCategories(input: string | null) {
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

function isDateString(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function formatUtcDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function maxDateString(left: string, right: string) {
  return left > right ? left : right;
}

function daysBetweenInclusive(startDate: string, endDate: string) {
  const start = new Date(`${startDate}T00:00:00.000Z`).getTime();
  const end = new Date(`${endDate}T00:00:00.000Z`).getTime();

  return Math.floor((end - start) / 86_400_000) + 1;
}
