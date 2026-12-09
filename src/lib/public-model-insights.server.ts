import { and, eq, gte, isNotNull, lt, sql } from "drizzle-orm";

import { db } from "#/db";
import { developerApp, usageEvent } from "#/db/schema";
import {
  isSafePublicAppUrl,
  type PublicModelActivity,
  type PublicModelActivityPoint,
  type PublicModelApp,
  type PublicModelEffectivePricing,
  type PublicModelInsights,
  type PublicModelInsightWindow,
} from "#/lib/public-model-insights";
import { currentUsageLedgerScope } from "#/lib/usage-ledger-scope.server";

export type {
  PublicModelActivity,
  PublicModelActivityPoint,
  PublicModelApp,
  PublicModelEffectivePricing,
  PublicModelInsights,
  PublicModelInsightWindow,
} from "#/lib/public-model-insights";

type ActivityRow = {
  requests: number;
  successes: number;
  errors: number;
  totalTokens: number;
  totalCostMicroUsd: number | null;
  avgLatencyMs: number | null;
};

type DailyRow = {
  date: string;
  requests: number;
  tokens: number;
};

type RankingRow = {
  model: string;
  requests: number;
  totalTokens: number;
};

type AppRow = {
  id: string | null;
  name: string;
  url: string;
  categories: string | null;
  isPublic: boolean;
  verificationStatus: string;
  requests: number;
  totalTokens: number;
};

type PublicModelInsightsQueryInput = {
  modelId: string;
  start: Date;
  endExclusive: Date;
};

export type PublicModelInsightsQueryPort = {
  getActivity: (
    input: PublicModelInsightsQueryInput,
  ) => Promise<ActivityRow | null>;
  getDaily: (input: PublicModelInsightsQueryInput) => Promise<Array<DailyRow>>;
  getRankings: (
    input: Omit<PublicModelInsightsQueryInput, "modelId">,
  ) => Promise<Array<RankingRow>>;
  getApps: (input: PublicModelInsightsQueryInput) => Promise<Array<AppRow>>;
};

type CompletedUtcWindow = PublicModelInsightWindow & {
  start: Date;
  endExclusive: Date;
};

const PUBLIC_WINDOW_DAYS = 30;

export function getPublicModelInsightsWindow(
  now = new Date(),
): CompletedUtcWindow {
  const endExclusive = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const start = new Date(endExclusive);
  start.setUTCDate(start.getUTCDate() - PUBLIC_WINDOW_DAYS);
  const end = new Date(endExclusive);
  end.setUTCDate(end.getUTCDate() - 1);

  return {
    start,
    endExclusive,
    startDate: toUtcDate(start),
    endDate: toUtcDate(end),
    completed: true,
  };
}

export function createPublicModelInsightsReader(
  queries: PublicModelInsightsQueryPort,
) {
  return async function readPublicModelInsights(
    modelId: string,
    now = new Date(),
  ): Promise<PublicModelInsights> {
    const normalizedModelId = modelId.trim();
    const window = getPublicModelInsightsWindow(now);
    const publicWindow = serializeWindow(window);

    if (!normalizedModelId) {
      return emptyInsights(normalizedModelId, publicWindow, "unavailable");
    }

    const input = {
      modelId: normalizedModelId,
      start: window.start,
      endExclusive: window.endExclusive,
    };

    try {
      const [activityRow, dailyRows, rankingRows, appRows] = await Promise.all([
        queries.getActivity(input),
        queries.getDaily(input),
        queries.getRankings({
          start: window.start,
          endExclusive: window.endExclusive,
        }),
        queries.getApps(input),
      ]);

      const { activity, totalCostMicroUsd } = normalizeActivity(
        activityRow,
        dailyRows,
        window,
      );
      const sortedRankings = [...rankingRows].sort(compareRankingRows);
      const rankIndex = sortedRankings.findIndex(
        (row) => row.model === normalizedModelId,
      );

      return {
        status: "available",
        modelId: normalizedModelId,
        window: publicWindow,
        activity,
        effectivePricing: deriveEffectivePricing(
          activity,
          totalCostMicroUsd,
          "available",
        ),
        ranking: {
          rank: rankIndex === -1 ? null : rankIndex + 1,
          rankedModelCount: sortedRankings.length,
          trend7dPercent: calculateTrend7dPercent(activity.daily),
        },
        apps: appRows.filter(isPublicVerifiedApp).map(normalizeApp),
      };
    } catch (error) {
      console.warn(
        `[public-model-insights] Query unavailable for ${normalizedModelId}.`,
        error,
      );
      return emptyInsights(normalizedModelId, publicWindow, "unavailable");
    }
  };
}

const productionQueries: PublicModelInsightsQueryPort = {
  async getActivity(input) {
    const [row] = await db
      .select({
        requests: sql<number>`count(*)::int`,
        successes: sql<number>`count(*) filter (where ${usageEvent.statusCode}::int < 400)::int`,
        errors: sql<number>`count(*) filter (where ${usageEvent.statusCode}::int >= 400)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
        totalCostMicroUsd: sql<
          number | null
        >`case when count(*) filter (where ${usageEvent.costMicroUsd} is null) > 0 then null else sum(${usageEvent.costMicroUsd})::double precision end`,
        avgLatencyMs: sql<
          number | null
        >`avg(${usageEvent.latencyMs}) filter (where ${usageEvent.latencyMs} > 0)::int`,
      })
      .from(usageEvent)
      .where(
        and(
          eq(usageEvent.model, input.modelId),
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, input.start),
          lt(usageEvent.createdAt, input.endExclusive),
        ),
      );

    return row ?? null;
  },

  async getDaily(input) {
    const day = sql<string>`(date_trunc('day', ${usageEvent.createdAt} at time zone 'UTC'))::date::text`;

    return db
      .select({
        date: day,
        requests: sql<number>`count(*)::int`,
        tokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(
        and(
          eq(usageEvent.model, input.modelId),
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, input.start),
          lt(usageEvent.createdAt, input.endExclusive),
        ),
      )
      .groupBy(day)
      .orderBy(day);
  },

  async getRankings(input) {
    return db
      .select({
        model: usageEvent.model,
        requests: sql<number>`count(*)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      })
      .from(usageEvent)
      .where(
        and(
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, input.start),
          lt(usageEvent.createdAt, input.endExclusive),
        ),
      )
      .groupBy(usageEvent.model);
  },

  async getApps(input) {
    return db
      .select({
        id: developerApp.id,
        name: sql<string>`coalesce(${developerApp.appTitle}, ${developerApp.name})`,
        url: developerApp.appUrl,
        categories: developerApp.categories,
        isPublic: developerApp.isPublic,
        verificationStatus: developerApp.verificationStatus,
        requests: sql<number>`count(*)::int`,
        totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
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
          eq(usageEvent.model, input.modelId),
          currentUsageLedgerScope(),
          gte(usageEvent.createdAt, input.start),
          lt(usageEvent.createdAt, input.endExclusive),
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
      .orderBy(sql`count(*) desc`, developerApp.id);
  },
};

export const getPublicModelInsights =
  createPublicModelInsightsReader(productionQueries);

function normalizeActivity(
  row: ActivityRow | null,
  dailyRows: Array<DailyRow>,
  window: CompletedUtcWindow,
): {
  activity: PublicModelActivity;
  totalCostMicroUsd: number | null;
} {
  return {
    activity: {
      requests: row?.requests ?? 0,
      successes: row?.successes ?? 0,
      errors: row?.errors ?? 0,
      totalTokens: row?.totalTokens ?? 0,
      avgLatencyMs:
        row?.requests && row.avgLatencyMs !== null ? row.avgLatencyMs : null,
      daily: fillDailyRows(dailyRows, window),
    },
    totalCostMicroUsd: row?.totalCostMicroUsd ?? null,
  };
}

function fillDailyRows(
  rows: Array<DailyRow>,
  window: CompletedUtcWindow,
): Array<PublicModelActivityPoint> {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const result: Array<PublicModelActivityPoint> = [];
  const cursor = new Date(window.start);

  while (cursor < window.endExclusive) {
    const date = toUtcDate(cursor);
    const row = byDate.get(date);
    result.push({
      date,
      requests: row?.requests ?? 0,
      tokens: row?.tokens ?? 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return result;
}

function compareRankingRows(left: RankingRow, right: RankingRow) {
  return (
    right.requests - left.requests ||
    right.totalTokens - left.totalTokens ||
    left.model.localeCompare(right.model)
  );
}

function calculateTrend7dPercent(
  daily: Array<PublicModelActivityPoint>,
): number | null {
  const current = daily
    .slice(-7)
    .reduce((total, row) => total + row.requests, 0);
  const previous = daily
    .slice(-14, -7)
    .reduce((total, row) => total + row.requests, 0);

  return previous > 0
    ? Math.round(((current - previous) / previous) * 100)
    : null;
}

function normalizeApp(row: AppRow): PublicModelApp {
  return {
    id: row.id!,
    name: row.name,
    url: row.url,
    categories: parseCategories(row.categories),
    requests: row.requests,
    totalTokens: row.totalTokens,
  };
}

function isPublicVerifiedApp(row: AppRow): row is AppRow & { id: string } {
  return (
    row.id !== null &&
    row.isPublic &&
    row.verificationStatus === "verified" &&
    isSafePublicAppUrl(row.url)
  );
}

function parseCategories(input: string | null): Array<string> {
  if (!input) {
    return [];
  }

  try {
    const value: unknown = JSON.parse(input);
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return input
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
}

function emptyInsights(
  modelId: string,
  window: PublicModelInsightWindow,
  status: PublicModelInsights["status"],
): PublicModelInsights {
  const activity = {
    requests: 0,
    successes: 0,
    errors: 0,
    totalTokens: 0,
    avgLatencyMs: null,
    daily: emptyDaily(window),
  };

  return {
    status,
    modelId,
    window,
    activity,
    effectivePricing: deriveEffectivePricing(activity, null, status),
    ranking: {
      rank: null,
      rankedModelCount: 0,
      trend7dPercent: null,
    },
    apps: [],
  };
}

function deriveEffectivePricing(
  activity: PublicModelActivity,
  totalCostMicroUsd: number | null,
  insightsStatus: PublicModelInsights["status"],
): PublicModelEffectivePricing {
  if (insightsStatus === "unavailable") {
    return {
      status: "unavailable",
      observedCostPerMillionTotalTokensUsd: null,
    };
  }

  if (activity.totalTokens <= 0) {
    return {
      status: "no_usage",
      observedCostPerMillionTotalTokensUsd: null,
    };
  }

  if (totalCostMicroUsd === null || totalCostMicroUsd <= 0) {
    return {
      status: "cost_unavailable",
      observedCostPerMillionTotalTokensUsd: null,
    };
  }

  return {
    status: "available",
    observedCostPerMillionTotalTokensUsd:
      totalCostMicroUsd / activity.totalTokens,
  };
}

function emptyDaily(
  window: PublicModelInsightWindow,
): Array<PublicModelActivityPoint> {
  const start = new Date(`${window.startDate}T00:00:00.000Z`);
  return Array.from({ length: PUBLIC_WINDOW_DAYS }, (_, index) => {
    const cursor = new Date(start);
    cursor.setUTCDate(cursor.getUTCDate() + index);
    return {
      date: toUtcDate(cursor),
      requests: 0,
      tokens: 0,
    };
  });
}

function serializeWindow(window: CompletedUtcWindow): PublicModelInsightWindow {
  return {
    startDate: window.startDate,
    endDate: window.endDate,
    completed: true,
  };
}

function toUtcDate(date: Date) {
  return date.toISOString().slice(0, 10);
}
