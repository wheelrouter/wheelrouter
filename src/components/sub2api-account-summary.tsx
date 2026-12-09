import { useCallback, useEffect, useState } from "react";

import {
  Sub2ApiAuthError,
  sub2ApiUserAuthClient,
} from "#/lib/sub2api-user-auth";
import { useI18n } from "#/lib/i18n";

type Summary = Awaited<
  ReturnType<typeof sub2ApiUserAuthClient.getAccountSummary>
>;

const providerLabels: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
};

function routingStatusKey(
  status: Extract<Summary, { connected: true }>["routing"]["status"],
) {
  return {
    account_disabled: "sub2apiSummary.routingAccountDisabled",
    disabled: "sub2apiSummary.routingDisabled",
    no_provider_groups: "sub2apiSummary.routingNoProviderGroups",
    readiness_unavailable: "sub2apiSummary.routingUnavailable",
    ready_for_controlled_test: "sub2apiSummary.routingReadyForTest",
  }[status];
}

export function Sub2ApiAccountSummary() {
  const { t } = useI18n();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setErrorCode("");
    try {
      setSummary(await sub2ApiUserAuthClient.getAccountSummary());
    } catch (error) {
      setSummary(null);
      setErrorCode(
        error instanceof Sub2ApiAuthError ? error.code : "core_summary_failed",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="sub2api-summary-card" data-sub2api-account-summary="true">
      <div>
        <span className="credits-balance-label">
          {t("sub2apiSummary.title")}
        </span>
        {loading ? (
          <p className="or-muted">{t("sub2apiSummary.loading")}</p>
        ) : summary?.connected ? (
          <>
            <strong className="sub2api-summary-balance">
              ${summary.account.balance.toFixed(2)}
            </strong>
            <p className="or-muted">
              {summary.account.email} · {t("sub2apiSummary.concurrency")}{" "}
              {summary.account.concurrency}
              {" · "}
              {summary.account.status === "active"
                ? t("sub2apiSummary.active")
                : t("sub2apiSummary.disabled")}
            </p>
            <p
              className="or-muted"
              data-sub2api-routing-status={summary.routing.status}
            >
              {t("sub2apiSummary.routing")}:{" "}
              {t(routingStatusKey(summary.routing.status))}
            </p>
            {summary.routing.providers.length > 0 && (
              <p className="or-muted">
                {t("sub2apiSummary.providers")}:{" "}
                {summary.routing.providers
                  .map((provider) => providerLabels[provider] ?? provider)
                  .join(" · ")}
              </p>
            )}
            <p className="or-muted">
              {t("sub2apiSummary.supplierVerificationRequired")}
            </p>
          </>
        ) : (
          <p className="or-muted">
            {["unauthorized", "session_expired", "core_auth_required"].includes(
              errorCode,
            )
              ? t("sub2apiSummary.reconnect")
              : errorCode
                ? t("sub2apiSummary.error")
                : t("sub2apiSummary.notLinked")}
          </p>
        )}
      </div>
      <button
        className="or-outline-btn"
        type="button"
        disabled={loading}
        onClick={() => void refresh()}
      >
        {t("creditsFlow.refresh")}
      </button>
    </div>
  );
}
