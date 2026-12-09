import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { getCurrentSession } from "#/lib/session";
import { listCreditLedgerPage } from "#/lib/credits";
import { useI18n } from "#/lib/i18n";
export const Route = createFileRoute("/billing_/history")({
  beforeLoad: async () => {
    if (!(await getCurrentSession())) throw redirect({ to: "/login" });
  },
  component: HistoryPage,
});
function HistoryPage() {
  const { t, locale } = useI18n();
  const [page, setPage] = useState(0);
  const [kind, setKind] = useState("all");
  const [data, setData] = useState<Awaited<
    ReturnType<typeof listCreditLedgerPage>
  > | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(false);
    void listCreditLedgerPage({
      data: { limit: 25, offset: page * 25, type: kind },
    })
      .then((value) => {
        if (!cancelled) setData(value);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [page, kind]);
  return (
    <div className="site-shell">
      <main className="credits-history-page">
        <a href="/billing">← {t("creditsFlow.back")}</a>
        <h1>{t("creditsFlow.history")}</h1>
        <div className="credits-history-controls">
          <label>
            {t("creditsFlow.type")}
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setPage(0);
              }}
            >
              {[
                "all",
                "topup",
                "debit",
                "grant",
                "adjustment",
                "refund",
                "dispute",
              ].map((value) => (
                <option key={value} value={value}>
                  {t(`creditsFlow.type.${value}`)}
                </option>
              ))}
            </select>
          </label>
          <a href={`/api/billing/export?format=csv&type=${kind}`}>
            {t("creditsFlow.export")}
          </a>
        </div>
        {error ? (
          <p role="alert">{t("creditsFlow.historyError")}</p>
        ) : !data ? (
          <p role="status">{t("creditsFlow.loading")}</p>
        ) : (
          <>
            <div className="request-log-scroll">
              <table className="request-log-table">
                <thead>
                  <tr>
                    {["date", "type", "description", "amount"].map((key) => (
                      <th key={key}>{t(`creditsFlow.${key}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((row) => (
                    <tr key={row.id}>
                      <td>{new Date(row.created_at).toLocaleString(locale)}</td>
                      <td>{row.type}</td>
                      <td>{row.description ?? "—"}</td>
                      <td>
                        {new Intl.NumberFormat(locale, {
                          style: "currency",
                          currency: "USD",
                          signDisplay: "always",
                        }).format(row.amount_micro_usd / 1_000_000)}
                      </td>
                    </tr>
                  ))}
                  {data.data.length === 0 && (
                    <tr>
                      <td colSpan={4} className="workspace-empty">
                        {t("requestLog.empty")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p>
              {data.total} {t("creditsFlow.transactions")}
            </p>
          </>
        )}
        <div className="credits-history-controls">
          <button
            disabled={page === 0 || !data}
            onClick={() => setPage(page - 1)}
          >
            {t("creditsFlow.previous")}
          </button>
          <span>{page + 1}</span>
          <button disabled={!data?.has_more} onClick={() => setPage(page + 1)}>
            {t("creditsFlow.next")}
          </button>
        </div>
      </main>
    </div>
  );
}
