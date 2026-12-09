import { BarChart } from "#/components/activity/activity-charts";
import type { PublicModelInsights } from "#/lib/public-model-insights";
import { isSafePublicAppUrl } from "#/lib/public-model-insights";
import {
  Activity,
  AppWindow,
  ChartNoAxesColumnIncreasing,
  CircleDollarSign,
} from "lucide-react";
import { useEffect, useState } from "react";

type ModelPublicInsightsLocale = "en" | "zh-CN";

export type ModelPublicInsightsState = {
  insights: PublicModelInsights | null;
  failed: boolean;
  loading: boolean;
};

type ModelPublicInsightsSectionProps = {
  locale: ModelPublicInsightsLocale;
  state: ModelPublicInsightsState;
};

type Copy = {
  activity: string;
  activityDescription: string;
  apps: string;
  appsDescription: string;
  appsEmpty: string;
  averageLatency: string;
  costUnavailable: string;
  databaseUnavailable: string;
  effectivePricing: string;
  effectivePricingDescription: string;
  loading: string;
  noActivity: string;
  noPricingUsage: string;
  observedBlendedCost: string;
  rank: string;
  requests: string;
  successRate: string;
  tokens: string;
  trafficChart: string;
  verifiedPublicApp: string;
  window: (start: string, end: string) => string;
};

const copy: Record<ModelPublicInsightsLocale, Copy> = {
  en: {
    activity: "Activity",
    activityDescription:
      "Gateway request and token totals from 30 completed UTC days.",
    apps: "Apps",
    appsDescription:
      "Verified public apps with persisted request attribution to this model.",
    appsEmpty: "No verified public app traffic in this completed window.",
    averageLatency: "Average latency",
    costUnavailable:
      "Persisted usage exists, but no positive persisted cost evidence is available for this completed window.",
    databaseUnavailable: "Public model insights are temporarily unavailable.",
    effectivePricing: "Effective Pricing",
    effectivePricingDescription:
      "Observed blended cost per 1M total tokens, derived only from persisted gateway usage. This is not an input/output price split or a cache-discount claim.",
    loading: "Loading persisted model activity…",
    noActivity: "No persisted requests in this completed window.",
    noPricingUsage:
      "No persisted token usage is available for effective pricing in this completed window.",
    observedBlendedCost: "Observed blended cost / 1M total tokens",
    rank: "Traffic rank",
    requests: "Requests",
    successRate: "Success rate",
    tokens: "Tokens",
    trafficChart: "Daily model requests",
    verifiedPublicApp: "Verified public app",
    window: (start, end) => `${start} to ${end}`,
  },
  "zh-CN": {
    activity: "活动",
    activityDescription: "来自 30 个已结束 UTC 日的网关请求与 token 汇总。",
    apps: "应用",
    appsDescription: "仅展示已验证公开应用及其持久化模型请求归因。",
    appsEmpty: "该完整统计窗口内没有已验证公开应用流量。",
    averageLatency: "平均延迟",
    costUnavailable:
      "该完整统计窗口内存在已持久化用量，但没有可用的正数持久化成本证据。",
    databaseUnavailable: "公开模型统计暂时不可用。",
    effectivePricing: "实际有效价格",
    effectivePricingDescription:
      "仅根据已持久化网关用量推导的每百万总 Token 观测混合成本；这不是输入/输出分价，也不代表缓存折扣。",
    loading: "正在读取已持久化的模型活动…",
    noActivity: "该完整统计窗口内没有已持久化请求。",
    noPricingUsage: "该完整统计窗口内没有可用于计算实际价格的已持久化 Token。",
    observedBlendedCost: "每百万总 Token 观测混合成本",
    rank: "流量排名",
    requests: "请求",
    successRate: "成功率",
    tokens: "Token",
    trafficChart: "模型每日请求",
    verifiedPublicApp: "已验证公开应用",
    window: (start, end) => `${start} 至 ${end}`,
  },
};

export function ModelPublicInsights({
  locale,
  modelId,
}: {
  locale: ModelPublicInsightsLocale;
  modelId: string;
}) {
  const state = useModelPublicInsights(modelId);

  return <ModelPublicInsightsPanel locale={locale} state={state} />;
}

export function useModelPublicInsights(
  modelId: string,
): ModelPublicInsightsState {
  const [state, setState] = useState<ModelPublicInsightsState>({
    failed: false,
    insights: null,
    loading: true,
  });

  useEffect(() => {
    const controller = new AbortController();
    const [provider, ...modelParts] = modelId.split("/");
    const model = modelParts.join("/");
    setState({ failed: false, insights: null, loading: true });

    void fetch(
      `/api/models/${encodeURIComponent(provider ?? "")}/${encodeURIComponent(model)}/insights`,
      {
        headers: { accept: "application/json" },
        signal: controller.signal,
      },
    )
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Model insights failed: ${response.status}`);
        }
        const payload: unknown = await response.json();
        return parsePublicModelInsightsPayload(payload, modelId);
      })
      .then((insights) => setState({ failed: false, insights, loading: false }))
      .catch((error: unknown) => {
        if (
          (error instanceof DOMException && error.name === "AbortError") ||
          (isRecord(error) && error.name === "AbortError")
        ) {
          return;
        }
        setState({ failed: true, insights: null, loading: false });
      });

    return () => controller.abort();
  }, [modelId]);

  return state;
}

export function ModelPublicInsightsPanel({
  failed,
  insights,
  locale,
  state,
}: {
  failed?: boolean;
  insights?: PublicModelInsights | null;
  locale: ModelPublicInsightsLocale;
  state?: ModelPublicInsightsState;
}) {
  const resolvedState =
    state ??
    ({
      failed: failed ?? false,
      insights: insights ?? null,
      loading: insights == null && !(failed ?? false),
    } satisfies ModelPublicInsightsState);

  return (
    <>
      <ModelAppsSection locale={locale} state={resolvedState} />
      <ModelEffectivePricingSection
        id="effective-pricing"
        locale={locale}
        state={resolvedState}
      />
      <ModelActivitySection locale={locale} state={resolvedState} />
    </>
  );
}

export function ModelAppsSection({
  locale,
  state,
}: ModelPublicInsightsSectionProps) {
  const c = copy[locale];
  const { insights, loading } = state;
  const unavailable = isInsightsUnavailable(state);
  const safeApps =
    insights?.apps.filter((app) => isSafePublicAppUrl(app.url)) ?? [];

  return (
    <section className="model-public-insights" id="apps">
      <div className="discovery-detail-section-heading">
        <AppWindow aria-hidden="true" size={20} />
        <div>
          <h2>{c.apps}</h2>
          <p>{c.appsDescription}</p>
        </div>
      </div>
      {loading ? (
        <p className="model-public-insights-status">{c.loading}</p>
      ) : unavailable ? (
        <p className="model-public-insights-status">{c.databaseUnavailable}</p>
      ) : safeApps.length ? (
        <div className="model-public-apps">
          {safeApps.map((app) => (
            <article key={app.id}>
              <div>
                <strong>{app.name}</strong>
                <small>{c.verifiedPublicApp}</small>
              </div>
              <dl>
                <div>
                  <dt>{c.requests}</dt>
                  <dd>{app.requests.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{c.tokens}</dt>
                  <dd>{app.totalTokens.toLocaleString()}</dd>
                </div>
              </dl>
              <a href={app.url} rel="noreferrer" target="_blank">
                {new URL(app.url).hostname}
              </a>
            </article>
          ))}
        </div>
      ) : (
        <p className="model-public-insights-status">{c.appsEmpty}</p>
      )}
    </section>
  );
}

export function ModelEffectivePricingSection({
  id = "pricing",
  locale,
  state,
}: ModelPublicInsightsSectionProps & { id?: string }) {
  const c = copy[locale];
  const { insights, loading } = state;
  const unavailable =
    isInsightsUnavailable(state) ||
    insights?.effectivePricing.status === "unavailable";
  const windowLabel = getWindowLabel(insights, c);
  const effectivePricing = insights?.effectivePricing;
  const observedCostPerMillion =
    effectivePricing?.observedCostPerMillionTotalTokensUsd ?? null;
  const observedPricing =
    effectivePricing?.status === "available" &&
    observedCostPerMillion !== null &&
    observedCostPerMillion > 0 &&
    insights !== null &&
    insights.activity.totalTokens > 0
      ? {
          observedCostPerMillion,
          totalTokens: insights.activity.totalTokens,
        }
      : null;
  const hasInconsistentAvailablePricing =
    effectivePricing?.status === "available" && observedPricing === null;

  return (
    <section className="model-public-insights" id={id}>
      <div className="discovery-detail-section-heading">
        <CircleDollarSign aria-hidden="true" size={20} />
        <div>
          <h2>{c.effectivePricing}</h2>
          <p>{c.effectivePricingDescription}</p>
          {windowLabel ? <small>{windowLabel}</small> : null}
        </div>
      </div>
      {loading ? (
        <p className="model-public-insights-status">{c.loading}</p>
      ) : unavailable ? (
        <p className="model-public-insights-status">{c.databaseUnavailable}</p>
      ) : observedPricing ? (
        <div className="model-public-insights-metrics">
          <InsightMetric
            label={c.observedBlendedCost}
            value={formatUsd(observedPricing.observedCostPerMillion, locale)}
          />
          <InsightMetric
            label={c.tokens}
            value={observedPricing.totalTokens.toLocaleString(locale)}
          />
        </div>
      ) : effectivePricing?.status === "cost_unavailable" ||
        hasInconsistentAvailablePricing ? (
        <p className="model-public-insights-status">{c.costUnavailable}</p>
      ) : (
        <p className="model-public-insights-status">{c.noPricingUsage}</p>
      )}
    </section>
  );
}

export function ModelActivitySection({
  locale,
  state,
}: ModelPublicInsightsSectionProps) {
  const c = copy[locale];
  const { insights, loading } = state;
  const unavailable = isInsightsUnavailable(state);
  const hasActivity = Boolean(insights?.activity.requests);
  const successRate = insights?.activity.requests
    ? (insights.activity.successes / insights.activity.requests) * 100
    : null;
  const windowLabel = getWindowLabel(insights, c);

  return (
    <section className="model-public-insights" id="activity">
      <div className="discovery-detail-section-heading">
        <Activity aria-hidden="true" size={20} />
        <div>
          <h2>{c.activity}</h2>
          <p>{c.activityDescription}</p>
          {windowLabel ? <small>{windowLabel}</small> : null}
        </div>
      </div>
      {loading ? (
        <p className="model-public-insights-status">{c.loading}</p>
      ) : unavailable ? (
        <p className="model-public-insights-status">{c.databaseUnavailable}</p>
      ) : hasActivity && insights ? (
        <>
          <div className="model-public-insights-metrics">
            <InsightMetric
              label={c.requests}
              value={insights.activity.requests.toLocaleString()}
            />
            <InsightMetric
              label={c.tokens}
              value={insights.activity.totalTokens.toLocaleString()}
            />
            <InsightMetric
              label={c.successRate}
              value={successRate === null ? "—" : `${successRate.toFixed(2)}%`}
            />
            <InsightMetric
              label={c.averageLatency}
              value={
                insights.activity.avgLatencyMs === null
                  ? "—"
                  : `${insights.activity.avgLatencyMs.toLocaleString()} ms`
              }
            />
            <InsightMetric
              label={c.rank}
              value={
                insights.ranking.rank === null
                  ? "—"
                  : `${insights.ranking.rank} / ${insights.ranking.rankedModelCount}`
              }
            />
          </div>
          <div className="model-public-insights-chart">
            <ChartNoAxesColumnIncreasing aria-hidden="true" size={18} />
            <BarChart
              label={c.trafficChart}
              points={insights.activity.daily.map((point) => point.requests)}
            />
          </div>
        </>
      ) : (
        <p className="model-public-insights-status">{c.noActivity}</p>
      )}
    </section>
  );
}

function isInsightsUnavailable(state: ModelPublicInsightsState) {
  return state.failed || state.insights?.status === "unavailable";
}

function getWindowLabel(insights: PublicModelInsights | null, c: Copy) {
  return insights
    ? c.window(insights.window.startDate, insights.window.endDate)
    : null;
}

function formatUsd(value: number, locale: ModelPublicInsightsLocale) {
  if (value > 0 && value < 0.000001) {
    return "<$0.000001";
  }

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(value);
}

function InsightMetric({ label, value }: { label: string; value: string }) {
  return (
    <article>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

export function parsePublicModelInsightsPayload(
  payload: unknown,
  expectedModelId?: string,
): PublicModelInsights {
  if (
    !isRecord(payload) ||
    !("data" in payload) ||
    !isPublicModelInsights(payload.data) ||
    (expectedModelId !== undefined &&
      payload.data.modelId !== expectedModelId)
  ) {
    throw new Error("Invalid model insights payload.");
  }

  return payload.data;
}

function isPublicModelInsights(value: unknown): value is PublicModelInsights {
  if (!isRecord(value) || !isRecord(value.window)) {
    return false;
  }

  const { activity, apps, effectivePricing, ranking, window } = value;
  return (
    (value.status === "available" || value.status === "unavailable") &&
    typeof value.modelId === "string" &&
    typeof window.startDate === "string" &&
    typeof window.endDate === "string" &&
    window.completed === true &&
    isRecord(activity) &&
    isNonNegativeFiniteNumber(activity.requests) &&
    isNonNegativeFiniteNumber(activity.successes) &&
    isNonNegativeFiniteNumber(activity.errors) &&
    activity.successes + activity.errors === activity.requests &&
    isNonNegativeFiniteNumber(activity.totalTokens) &&
    isNullableNonNegativeFiniteNumber(activity.avgLatencyMs) &&
    Array.isArray(activity.daily) &&
    activity.daily.every(
      (point) =>
        isRecord(point) &&
        typeof point.date === "string" &&
        isNonNegativeFiniteNumber(point.requests) &&
        isNonNegativeFiniteNumber(point.tokens),
    ) &&
    isRecord(effectivePricing) &&
    ["available", "no_usage", "cost_unavailable", "unavailable"].includes(
      String(effectivePricing.status),
    ) &&
    isNullableNonNegativeFiniteNumber(
      effectivePricing.observedCostPerMillionTotalTokensUsd,
    ) &&
    isRecord(ranking) &&
    isNullablePositiveInteger(ranking.rank) &&
    isNonNegativeInteger(ranking.rankedModelCount) &&
    (ranking.rank === null || ranking.rank <= ranking.rankedModelCount) &&
    isNullableFiniteNumber(ranking.trend7dPercent) &&
    Array.isArray(apps) &&
    apps.every(
      (app) =>
        isRecord(app) &&
        typeof app.id === "string" &&
        typeof app.name === "string" &&
        typeof app.url === "string" &&
        isSafePublicAppUrl(app.url) &&
        Array.isArray(app.categories) &&
        app.categories.every((category) => typeof category === "string") &&
        isNonNegativeFiniteNumber(app.requests) &&
        isNonNegativeFiniteNumber(app.totalTokens),
    )
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return isNonNegativeFiniteNumber(value) && Number.isInteger(value);
}

function isNullablePositiveInteger(value: unknown): value is number | null {
  return value === null || (isNonNegativeInteger(value) && value >= 1);
}

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function isNullableNonNegativeFiniteNumber(
  value: unknown,
): value is number | null {
  return value === null || isNonNegativeFiniteNumber(value);
}
