import { useState } from "react";
import { formatUsageCost } from "#/lib/usage-cost-display";
import { useI18n } from "#/lib/i18n";

type RequestRow = {
  id: string;
  createdAt: string;
  model: string;
  provider: string | null;
  generationId: string | null;
  sessionId: string | null;
  statusCode: string | number | null;
  apiKeyName: string | null;
  latencyMs: number | null;
  totalTokens: number | null;
  costMicroUsd: number | null;
};
export function RequestLogTable({ rows }: { rows: RequestRow[] }) {
  const { t, locale } = useI18n();
  const formatMoney = (micro: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 6,
    }).format(micro / 1_000_000);
  const [tab, setTab] = useState<"generations" | "sessions">("generations");
  const sessions = new Map<string, RequestRow[]>();
  for (const row of rows) {
    if (row.sessionId)
      sessions.set(row.sessionId, [
        ...(sessions.get(row.sessionId) ?? []),
        row,
      ]);
  }
  return (
    <>
      <div
        className="logs-tabs"
        role="tablist"
        aria-label={t("dashboard.logs")}
      >
        {(["generations", "sessions"] as const).map((value) => (
          <button
            key={value}
            data-slot="logs-tab"
            className={`logs-tab${tab === value ? " is-active" : ""}`}
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
          >
            {t(`requestLog.${value}`)}
          </button>
        ))}
      </div>
      <div className="request-log-scroll">
        <table className="request-log-table">
          <thead>
            <tr>
              {(tab === "generations"
                ? [
                    "date",
                    "model",
                    "provider",
                    "generation",
                    "status",
                    "key",
                    "tokens",
                    "cost",
                    "latency",
                  ]
                : ["session", "requests", "date"]
              ).map((key) => (
                <th key={key}>{t(`requestLog.${key}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tab === "generations"
              ? rows.map((row) => (
                  <tr key={row.id}>
                    <td>{new Date(row.createdAt).toLocaleString(locale)}</td>
                    <td>{row.model}</td>
                    <td>{row.provider ?? "—"}</td>
                    <td>{row.generationId ?? "—"}</td>
                    <td>
                      <span
                        className={
                          Number(row.statusCode ?? 200) >= 400
                            ? "log-error"
                            : "log-success"
                        }
                      >
                        {row.statusCode ?? 200}
                      </span>
                    </td>
                    <td>{row.apiKeyName ?? "—"}</td>
                    <td>{row.totalTokens?.toLocaleString(locale) ?? "—"}</td>
                    <td>{formatUsageCost(row.costMicroUsd, formatMoney, t)}</td>
                    <td>
                      {row.latencyMs === null ? "—" : `${row.latencyMs} ms`}
                    </td>
                  </tr>
                ))
              : Array.from(sessions, ([id, events]) => (
                  <tr key={id}>
                    <td>{id}</td>
                    <td>{events.length}</td>
                    <td>
                      {new Date(events[0].createdAt).toLocaleString(locale)}
                    </td>
                  </tr>
                ))}
            {(tab === "generations"
              ? rows.length === 0
              : sessions.size === 0) && (
              <tr>
                <td
                  colSpan={tab === "generations" ? 9 : 3}
                  className="workspace-empty"
                >
                  {t("requestLog.empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {tab === "sessions" && (
        <p className="or-muted">{t("requestLog.pageSessions")}</p>
      )}
    </>
  );
}
