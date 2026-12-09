import { useEffect, useState } from "react";
import { useI18n } from "#/lib/i18n";
import { getActivityAnalytics } from "#/lib/usage";
import { formatKnownCostSubtotal } from "#/lib/usage-cost-display";

type Analytics = Awaited<ReturnType<typeof getActivityAnalytics>>;
export function ProfileUsageSummary() {
  const { t, locale } = useI18n();
  const [period, setPeriod] = useState<"7d" | "30d">("7d");
  const [metric, setMetric] = useState<"tokens" | "spend" | "requests">(
    "spend",
  );
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(false);
    void getActivityAnalytics({ data: { window: period } })
      .then((value) => {
        if (!cancelled) setData(value);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [period]);
  const format = (value: number, unknown = 0) =>
    metric === "spend"
      ? formatKnownCostSubtotal(
          value,
          unknown,
          (micro) =>
            new Intl.NumberFormat(locale, {
              style: "currency",
              currency: "USD",
              maximumFractionDigits: 6,
            }).format(micro / 1_000_000),
          t,
        )
      : value.toLocaleString(locale);
  const points =
    data?.timeSeries.map((row) => ({
      date: row.bucketStart,
      unknown: row.unknownCostRequests,
      value:
        metric === "tokens"
          ? row.totalTokens
          : metric === "requests"
            ? row.requests
            : row.costMicroUsd,
    })) ?? [];
  const max = Math.max(1, ...points.map((point) => point.value));
  const total = !data
    ? 0
    : metric === "tokens"
      ? data.totals.totalTokens
      : metric === "requests"
        ? data.totals.requests
        : data.totals.costMicroUsd;
  const models = [...(data?.byModel ?? [])]
    .sort((a, b) =>
      metric === "tokens"
        ? b.tokens - a.tokens
        : metric === "requests"
          ? b.requests - a.requests
          : b.costMicroUsd - a.costMicroUsd,
    )
    .slice(0, 5);
  return (
    <div className="or-profile-section profile-summary">
      <div className="or-profile-section-header">
        <h3>{t("section.profileUsageSummary")}</h3>
        <div className="profile-summary-controls">
          <select
            className="or-select"
            aria-label={t("profileSummary.period")}
            value={period}
            onChange={(event) =>
              setPeriod(event.target.value === "30d" ? "30d" : "7d")
            }
          >
            <option value="7d">{t("activity.period7d")}</option>
            <option value="30d">{t("activity.period30d")}</option>
          </select>
          <div
            className="or-tabs"
            role="tablist"
            aria-label={t("section.profileUsageSummary")}
          >
            {(["tokens", "spend", "requests"] as const).map((key) => (
              <button
                data-slot="profile-metric"
                role="tab"
                aria-selected={metric === key}
                key={key}
                className={`or-tab${metric === key ? " is-active" : ""}`}
                onClick={() => setMetric(key)}
              >
                {t(`profileSummary.${key}`)}
              </button>
            ))}
          </div>
          <a href="/dashboard#usage" className="credits-link">
            {t("profileSummary.fullActivity")} ↗
          </a>
        </div>
      </div>
      {error ? (
        <p role="alert">{t("profileSummary.error")}</p>
      ) : !data ? (
        <p role="status">{t("profileSummary.loading")}</p>
      ) : (
        <div className="profile-usage-body">
          <div className="profile-usage-left">
            <p className="or-usage-big">
              {format(total, data.totals.unknownCostRequests)}
            </p>
            <p className="or-muted">{t("profileSummary.daily")}</p>
            <div className="profile-summary-chart">
              {points.map((point) => (
                <div
                  key={point.date}
                  title={`${new Date(point.date).toLocaleDateString(locale)}: ${format(point.value, point.unknown)}`}
                >
                  <span style={{ height: `${(point.value / max) * 100}%` }} />
                  <small>{new Date(point.date).getDate()}</small>
                </div>
              ))}
            </div>
          </div>
          <div className="profile-usage-right">
            <h3>{t("profileSummary.topModels")}</h3>
            {models.length === 0 ? (
              <p className="or-muted">{t("profileSummary.empty")}</p>
            ) : (
              models.map((model) => (
                <div className="profile-top-model-row" key={model.label}>
                  <span className="profile-top-model-name">{model.label}</span>
                  <span>
                    {format(
                      metric === "tokens"
                        ? model.tokens
                        : metric === "requests"
                          ? model.requests
                          : model.costMicroUsd,
                      model.unknownCostRequests,
                    )}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function ProfileActivityHeatmap() {
  const { t, locale } = useI18n();
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void getActivityAnalytics({ data: { window: "30d" } })
      .then((value) => {
        if (!cancelled) setData(value);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  let streak = 0,
    longest = 0;
  for (const day of data?.timeSeries ?? []) {
    streak = day.requests ? streak + 1 : 0;
    longest = Math.max(longest, streak);
  }
  return (
    <div className="or-profile-section">
      <div className="or-profile-section-header">
        <h3>{t("section.profileActivity")}</h3>
        <span className="or-muted">{t("profileSummary.last30")}</span>
      </div>
      <div className="profile-activity-stats">
        <div>
          <span className="profile-stat-label">
            {t("section.profileLongestStreak")}
          </span>
          <strong>{data ? longest : "—"}</strong>
        </div>
        <div>
          <span className="profile-stat-label">
            {t("section.profileAvgDay")}
          </span>
          <strong>
            {data
              ? (
                  data.totals.requests / Math.max(1, data.timeSeries.length)
                ).toLocaleString(locale, { maximumFractionDigits: 1 })
              : "—"}
          </strong>
        </div>
        <div>
          <span className="profile-stat-label">
            {t("profileSummary.requests")}
          </span>
          <strong>{data?.totals.requests.toLocaleString(locale) ?? "—"}</strong>
        </div>
      </div>
      {error && <p role="alert">{t("profileSummary.error")}</p>}
      <div className="profile-real-heatmap">
        {data?.timeSeries.map((day) => (
          <div
            key={day.bucketStart}
            className={`profile-heatmap-cell${day.requests ? " has-data" : ""}`}
            title={`${new Date(day.bucketStart).toLocaleDateString(locale)}: ${day.requests} ${t("profileSummary.requests")}`}
          />
        ))}
      </div>
    </div>
  );
}
