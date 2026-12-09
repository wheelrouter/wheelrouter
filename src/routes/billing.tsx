import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { createClientOnlyFn } from "@tanstack/react-start";

import {
  createFileRoute,
  Link,
  redirect,
  useRouter,
} from "@tanstack/react-router";
import {
  Activity,
  Archive,
  Bell,
  BookOpen,
  FileKey,
  List,
  Settings,
  UserRound,
  Wallet,
} from "lucide-react";

import { CreditsPaymentActions } from "#/components/billing/credits-payment-actions";
import { listApiKeys } from "#/lib/api-keys";
import { getBillingStatus } from "#/lib/billing";
import { CREDIT_TOPUP_PRESETS_USD } from "#/lib/billing-config";
import {
  formatAutoTopUpBlocker,
  formatAutoTopUpStatus,
  formatLedgerDisplay,
  formatLedgerType,
  formatUsdFromMicro,
  formatUsdInput,
} from "#/lib/billing-format";
import { getBillingAutoTopUpReadiness } from "#/lib/billing-readiness";
import { requestBillingJson as requestBillingJsonClient } from "#/lib/billing-request.client";
import { validateBillingWalletControlsDraft } from "#/lib/billing-wallet-controls";
import {
  CREDIT_LEDGER_TYPES,
  summarizeCreditLedger,
} from "#/lib/credit-ledger";
import { buildDashboardGenerationEvidenceHref } from "#/lib/dashboard-first-success-evidence";
import {
  getBillingGuardrails,
  getCreditWallet,
  listCreditLedger,
} from "#/lib/credits";
import { formatTimestamp } from "#/lib/format-datetime";
import { useI18n } from "#/lib/i18n";
import { formatKnownCostSubtotal } from "#/lib/usage-cost-display";
import { getCurrentSession } from "#/lib/session";
import { getBillingUsageAttribution, getUsageSummary } from "#/lib/usage";

const requestBillingJson = createClientOnlyFn(
  <T,>(...args: Parameters<typeof requestBillingJsonClient<T>>) =>
    requestBillingJsonClient<T>(...args),
);

const RECEIPT_EVIDENCE_STATUSES = [
  "pending_stripe_receipt",
  "ledger_only",
  "linked",
  "non_receipt_ledger",
] as const;
const RECEIPT_SUPPORT_ACTIONS = [
  "reconcile_stripe_receipt",
  "review_ledger_receipt",
  "view_stripe_receipt",
] as const;

export const Route = createFileRoute("/billing")({
  head: () => ({
    links: [
      { href: "/billing", rel: "canonical" },
      { href: "/pricing", rel: "related" },
      { href: "/activity", rel: "related" },
      {
        href: "/api/billing/status",
        rel: "alternate",
        title: "WheelRouter Billing Status API",
        type: "application/json",
      },
      {
        href: "/api/billing/ledger",
        rel: "alternate",
        title: "WheelRouter Billing Ledger API",
        type: "application/json",
      },
      {
        href: "/api/billing/guardrails",
        rel: "alternate",
        title: "WheelRouter Billing Guardrails API",
        type: "application/json",
      },
      {
        href: "/api/billing/alerts",
        rel: "alternate",
        title: "WheelRouter Billing Alerts API",
        type: "application/json",
      },
      {
        href: "/api/billing/receipts",
        rel: "alternate",
        title: "WheelRouter Billing Receipts API",
        type: "application/json",
      },
      {
        href: "/openapi.json",
        rel: "alternate",
        title: "WheelRouter OpenAPI JSON",
        type: "application/json",
      },
      {
        href: "/openapi.yaml",
        rel: "alternate",
        title: "WheelRouter OpenAPI YAML",
        type: "application/yaml",
      },
    ],
    meta: [
      { title: "WheelRouter Billing" },
      {
        name: "description",
        content:
          "Private billing console for credit balance, Stripe top-ups, wallet receipts, spend guardrails, attribution, and ledger export.",
      },
      // Billing is authenticated account state. It should expose machine-readable
      // contract links to signed-in users without becoming a public indexed page.
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  // Auth guard only — beforeLoad blocks navigation with no pending UI, so heavy
  // fetching here made every click to /billing hang on the previous page.
  beforeLoad: async () => {
    const session = await getCurrentSession();

    if (!session) {
      throw redirect({ to: "/login" });
    }

    return { session };
  },
  // Data lives in the loader (cached, pending-aware) and the seven calls run in
  // PARALLEL via Promise.all instead of one-after-another.
  loader: async () => {
    const [
      creditWallet,
      creditLedger,
      apiKeys,
      attribution,
      billing,
      guardrails,
      usage,
    ] = await Promise.all([
      getCreditWallet(),
      listCreditLedger(),
      listApiKeys(),
      getBillingUsageAttribution(),
      getBillingStatus(),
      getBillingGuardrails(),
      getUsageSummary(),
    ]);

    return {
      apiKeys,
      attribution,
      billing,
      creditLedger,
      creditWallet,
      guardrails,
      usage,
    };
  },
  validateSearch: (search: Record<string, unknown>) => ({
    credits:
      search.credits === "success" || search.credits === "cancelled"
        ? search.credits
        : undefined,
    generation:
      typeof search.generation === "string" ? search.generation : undefined,
    payment_method:
      search.payment_method === "success" ||
      search.payment_method === "cancelled"
        ? search.payment_method
        : undefined,
  }),
  component: BillingPage,
});

function BillingPage() {
  const { session } = Route.useRouteContext();
  const {
    apiKeys,
    attribution,
    billing,
    creditLedger,
    creditWallet: initialCreditWallet,
    guardrails,
    usage,
  } = Route.useLoaderData();
  const {
    credits,
    generation,
    payment_method: paymentMethod,
  } = Route.useSearch();
  const { t } = useI18n();
  const router = useRouter();
  const [creditWallet, setCreditWallet] = useState(initialCreditWallet);
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState("all");
  const [receiptDateRange, setReceiptDateRange] = useState(
    getDefaultReceiptDateRange,
  );
  const [lowBalanceAlertUsd, setLowBalanceAlertUsd] = useState(
    formatUsdInput(creditWallet.lowBalanceAlertMicroUsd),
  );
  const [autoTopUpAmountUsd, setAutoTopUpAmountUsd] = useState(
    formatUsdInput(creditWallet.autoTopUpAmountMicroUsd),
  );
  const [autoTopUpEnabled, setAutoTopUpEnabled] = useState(
    billing.purchasesEnabled !== false && creditWallet.autoTopUpEnabled,
  );
  const [checkoutStatus, setCheckoutStatus] = useState("");
  const [generationCopyStatus, setGenerationCopyStatus] = useState("");
  const [paymentMethodStatus, setPaymentMethodStatus] = useState("");
  const [settingsStatus, setSettingsStatus] = useState("");
  const [autoTopUpAttemptStatus, setAutoTopUpAttemptStatus] = useState("");
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [autoTopUpAttempting, setAutoTopUpAttempting] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const walletControlsValidation = validateBillingWalletControlsDraft({
    autoTopUpAmountUsd,
    autoTopUpEnabled,
    lowBalanceAlertUsd,
  });
  const hasLowCreditBalance =
    creditWallet.balanceMicroUsd <= creditWallet.lowBalanceAlertMicroUsd;
  const dailyBurnMicroUsd = Math.round(usage.totalCostMicroUsd30d / 30);
  const runwayDays =
    usage.unknownCostRequests === 0 && dailyBurnMicroUsd > 0
      ? Math.floor(creditWallet.balanceMicroUsd / dailyBurnMicroUsd)
      : null;
  const targetThirtyDayBalanceMicroUsd = dailyBurnMicroUsd * 30;
  const suggestedTopUpMicroUsd =
    targetThirtyDayBalanceMicroUsd > creditWallet.balanceMicroUsd
      ? Math.max(
          5_000_000,
          targetThirtyDayBalanceMicroUsd - creditWallet.balanceMicroUsd,
        )
      : 0;
  const balanceStatus = hasLowCreditBalance
    ? t("billing.budgetStatusLow")
    : t("billing.budgetStatusHealthy");
  const autoTopUpReadiness = getBillingAutoTopUpReadiness({
    autoTopUpAmountMicroUsd: creditWallet.autoTopUpAmountMicroUsd,
    autoTopUpEnabled: creditWallet.autoTopUpEnabled,
    paymentMethodConfigured: creditWallet.paymentMethodConfigured,
    stripeConfigured: billing.configured,
  });
  const settingsAutoTopUpAttempt = creditWallet.autoTopUpLastAttempt;
  const autoTopUpOps = guardrails.auto_top_up;
  const filteredCreditLedger = useMemo(
    () =>
      ledgerTypeFilter === "all"
        ? creditLedger
        : creditLedger.filter((entry) => entry.type === ledgerTypeFilter),
    [creditLedger, ledgerTypeFilter],
  );
  const highlightedGenerationId = generation ?? "";
  const highlightedLedgerEntry =
    highlightedGenerationId === ""
      ? null
      : (filteredCreditLedger.find(
          (entry) => entry.usageEventId === highlightedGenerationId,
        ) ?? null);
  const ledgerSummary = summarizeCreditLedger(creditLedger);
  const filteredLedgerSummary = summarizeCreditLedger(filteredCreditLedger);
  const receiptEvidence = useMemo(
    () => buildReceiptEvidence(filteredCreditLedger),
    [filteredCreditLedger],
  );
  const [receiptSummary, setReceiptSummary] = useState(receiptEvidence);
  const [receiptSummaryStatus, setReceiptSummaryStatus] = useState(
    t("billing.receiptSummarySynced"),
  );
  const billingReadiness = buildBillingReadiness({
    autoTopUpEnabled,
    creditLedger,
    hasLowCreditBalance,
  });
  const spendGuardrails = buildSpendGuardrails({
    apiKeys,
    attribution,
    balanceMicroUsd: creditWallet.balanceMicroUsd,
    t,
    usage30dMicroUsd: usage.totalCostMicroUsd30d,
    unknownCostRequests: usage.unknownCostRequests,
  });
  const billingTimeline = buildBillingTimeline(creditLedger, t);
  const billingExportQuery = buildBillingExportQuery({
    endDate: receiptDateRange.endDate,
    startDate: receiptDateRange.startDate,
    type: ledgerTypeFilter,
  });
  const receiptQueueRows = buildReceiptQueueRows(
    receiptSummary,
    billingExportQuery,
    t,
  );
  const billingLinks = billing.links;
  const billingStatusReadiness = billing.readiness;
  const billingStatusActionHref =
    billingStatusReadiness.code === "customer_not_configured" ||
    billingStatusReadiness.code === "ready_for_paid_usage"
      ? "#top-up-credits"
      : billingStatusReadiness.actionHref;
  const billingStatusActionLabel =
    billingStatusReadiness.code === "payment_method_missing"
      ? t("billing.paymentMethodSetup")
      : billingStatusReadiness.code === "customer_not_configured" ||
          billingStatusReadiness.code === "ready_for_paid_usage"
        ? t("billing.addCredits")
        : t("billing.statusApi");

  useEffect(() => {
    let cancelled = false;

    async function loadReceiptSummary() {
      const response = await fetch(
        `/api/billing/receipts?${billingExportQuery}`,
      );

      if (!response.ok) {
        if (!cancelled) {
          setReceiptSummary(receiptEvidence);
          setReceiptSummaryStatus(t("billing.receiptSummaryFailed"));
        }
        return;
      }

      const result = await response.json();
      const summary = readReceiptEvidenceSummary(
        result.summary,
        receiptEvidence,
      );

      if (!cancelled) {
        setReceiptSummary(summary);
        setReceiptSummaryStatus(t("billing.receiptSummarySynced"));
      }
    }

    void loadReceiptSummary();

    return () => {
      cancelled = true;
    };
  }, [billingExportQuery, receiptEvidence, t]);

  useEffect(() => {
    setCreditWallet(initialCreditWallet);
    setLowBalanceAlertUsd(
      formatUsdInput(initialCreditWallet.lowBalanceAlertMicroUsd),
    );
    setAutoTopUpAmountUsd(
      formatUsdInput(initialCreditWallet.autoTopUpAmountMicroUsd),
    );
    setAutoTopUpEnabled(billing.purchasesEnabled !== false && initialCreditWallet.autoTopUpEnabled);
  }, [initialCreditWallet, billing.purchasesEnabled]);

  useEffect(() => {
    const targetId = paymentMethod
      ? "auto-top-up-ops"
      : credits
        ? "receipt-center"
        : null;

    if (!targetId) {
      return;
    }

    requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ block: "start" });
    });
  }, [credits, paymentMethod]);

  async function onSaveWalletControls() {
    if (!walletControlsValidation.valid) {
      setSettingsStatus(t("billing.walletControlsInvalid"));
      return;
    }

    setSettingsSaving(true);
    setSettingsStatus(t("billing.saving"));
    try {
      const result = await requestBillingJson<typeof creditWallet>(
        "/api/billing/settings",
        {
          body: JSON.stringify({
            autoTopUpAmountUsd,
            autoTopUpEnabled,
            lowBalanceAlertUsd,
          }),
          headers: { "content-type": "application/json" },
          method: "PATCH",
        },
      );

      if (!result.ok) {
        setSettingsStatus(result.error ?? t("billing.saveFailed"));
        return;
      }

      setCreditWallet(result.data);
      setLowBalanceAlertUsd(formatUsdInput(result.data.lowBalanceAlertMicroUsd));
      setAutoTopUpAmountUsd(formatUsdInput(result.data.autoTopUpAmountMicroUsd));
      setAutoTopUpEnabled(result.data.autoTopUpEnabled);
      setSettingsStatus(t("billing.saved"));
    } finally {
      setSettingsSaving(false);
    }
  }

  function revealBudgetControls() {
    setShowAdvanced(true);
    requestAnimationFrame(() => {
      document.getElementById("budget-controls")?.scrollIntoView({
        block: "start",
      });
    });
  }

  async function onCheckout(amountUsd: number) {
    setCheckoutStatus(t("billing.checkoutStarting"));
    const response = await fetch("/api/billing/checkout", {
      body: JSON.stringify({ amountUsd }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
    const result = await response.json();

    if (response.ok && result.url) {
      window.location.href = result.url;
      return;
    }

    setCheckoutStatus(
      result.error?.message ?? result.error ?? t("billing.checkoutFailed"),
    );
  }

  async function onPaymentMethodSetup() {
    setPaymentMethodStatus(t("billing.paymentMethodSetupStarting"));
    const response = await fetch("/api/billing/payment-method/setup", {
      method: "POST",
    });
    const result = await response.json();

    if (response.ok && result.url) {
      window.location.href = result.url;
      return;
    }

    setPaymentMethodStatus(
      result.error?.message ??
        result.error ??
        t("billing.paymentMethodSetupFailed"),
    );
  }

  async function onAttemptAutoTopUp() {
    setAutoTopUpAttempting(true);
    setAutoTopUpAttemptStatus(t("billing.autoTopUpRetrying"));
    try {
      const result = await requestBillingJson<{
        amountMicroUsd: number;
        reason: string;
        settings?: typeof creditWallet;
        status: "pending_credit" | "skipped" | "succeeded";
      }>("/api/billing/auto-top-up/attempt", { method: "POST" });

      if (!result.ok) {
        setAutoTopUpAttemptStatus(
          result.error ?? t("billing.autoTopUpRetryFailed"),
        );
        return;
      }

      if (result.data.status === "succeeded") {
        if (result.data.settings) {
          setCreditWallet(result.data.settings);
        }
        await router.invalidate();
        setAutoTopUpAttemptStatus(
          [
            `${t("billing.autoTopUpRetrySucceeded")}: ${formatUsdFromMicro(result.data.amountMicroUsd)}`,
            t("billing.snapshotRefreshed"),
          ].join(" · "),
        );
        return;
      }

      if (result.data.status === "pending_credit") {
        await router.invalidate();
        setAutoTopUpAttemptStatus(t("billing.paymentPendingCredit"));
        return;
      }

      if (result.data.status === "skipped") {
        if (result.data.settings) {
          setCreditWallet(result.data.settings);
        }
        await router.invalidate();
        setAutoTopUpAttemptStatus(
          [
            `${t("billing.autoTopUpRetrySkipped")}: ${formatAutoTopUpBlocker(result.data.reason, t)}`,
            t("billing.snapshotRefreshed"),
          ].join(" · "),
        );
      }
    } finally {
      setAutoTopUpAttempting(false);
    }
  }

  async function copyHighlightedGenerationId() {
    if (!highlightedGenerationId) {
      return;
    }

    try {
      await navigator.clipboard.writeText(highlightedGenerationId);
      setGenerationCopyStatus(t("billing.generationCopied"));
    } catch {
      setGenerationCopyStatus(t("billing.generationCopyFailed"));
    }
  }

  return (
    <main className="billing-account-page">
      <aside className="billing-account-sidebar">
        <nav aria-label={t("billing.accountNavigation")}>
          <p className="billing-account-nav-label">
            {t("billing.accountNavigation")}
          </p>
          <a href="/dashboard#workspaces">
            <Archive aria-hidden="true" size={18} />
            <span>{t("dashboard.workspaces")}</span>
          </a>
          <a href="/dashboard#profile">
            <UserRound aria-hidden="true" size={18} />
            <span>{t("dashboard.profile")}</span>
          </a>
          <Link
            search={{
              generation: undefined,
              provider: undefined,
              q: undefined,
              status: undefined,
              workspace: undefined,
            }}
            to="/activity"
          >
            <Activity aria-hidden="true" size={18} />
            <span>{t("dashboard.activity")}</span>
          </Link>
          <a href="/dashboard#logs">
            <List aria-hidden="true" size={18} />
            <span>{t("dashboard.logs")}</span>
          </a>
          <Link
            aria-current="page"
            className="is-active"
            search={{
              credits: undefined,
              generation: undefined,
              payment_method: undefined,
            }}
            to="/billing"
          >
            <Wallet aria-hidden="true" size={18} />
            <span>{t("dashboard.credits")}</span>
          </Link>
          <a href="/dashboard#mgmt-keys">
            <FileKey aria-hidden="true" size={18} />
            <span>{t("dashboard.mgmtKeys")}</span>
          </a>
          <a href="/dashboard#notifications">
            <Bell aria-hidden="true" size={18} />
            <span>{t("section.prefNotifications")}</span>
          </a>
          <a href="/dashboard#privacy">
            <BookOpen aria-hidden="true" size={18} />
            <span>{t("dashboard.privacy")}</span>
          </a>
          <a href="/dashboard#preferences">
            <Settings aria-hidden="true" size={18} />
            <span>{t("dashboard.preferences")}</span>
          </a>
        </nav>
      </aside>

      <div className="billing-account-content">
        <header className="billing-account-heading">
          <div>
            <h1>{t("dashboard.credits")}</h1>
            <p>
              {t("dashboard.billingCreditsAccount")}: {session.user.email}
            </p>
          </div>
          <button
            aria-label={t("creditsFlow.refresh")}
            className="billing-refresh-button"
            onClick={() => void router.invalidate()}
            title={t("creditsFlow.refresh")}
            type="button"
          >
            ↻
          </button>
        </header>

        <section className="api-key-panel billing-account-panel">
        <div>
          <p className="eyebrow">{t("billing.totalAvailable")}</p>
          <h2>{formatUsdFromMicro(creditWallet.balanceMicroUsd)}</h2>
          <p className="billing-payg-label">{t("billing.paygBalance")}</p>
        </div>

        {credits ? (
          <div
            className={
              credits === "success"
                ? "billing-checkout-banner success"
                : "billing-checkout-banner"
            }
          >
            <strong>
              {credits === "success"
                ? t("billing.checkoutSuccess")
                : t("billing.checkoutCancelled")}
            </strong>
            <p>
              {credits === "success"
                ? t("billing.checkoutSuccessBody")
                : t("billing.checkoutCancelledBody")}
            </p>
          </div>
        ) : null}

        {paymentMethod ? (
          <div
            className={
              paymentMethod === "success"
                ? "billing-checkout-banner success"
                : "billing-checkout-banner"
            }
          >
            <strong>
              {paymentMethod === "success"
                ? t("billing.paymentMethodSetupSuccess")
                : t("billing.paymentMethodSetupCancelled")}
            </strong>
            <p>
              {paymentMethod === "success"
                ? t("billing.paymentMethodSetupSuccessBody")
                : t("billing.paymentMethodSetupCancelledBody")}
            </p>
          </div>
        ) : null}

        {hasLowCreditBalance && billing.purchasesEnabled !== false ? (
          <div aria-live="polite" className="billing-alert" role="status">
            <strong>{t("billing.lowBalance")}</strong>
            <p>
              {t("billing.lowBalanceBody")} {t("billing.lowBalanceThreshold")}
              : {" "}
              {formatUsdFromMicro(creditWallet.lowBalanceAlertMicroUsd)}.
            </p>
            <a className="button-link" href="#top-up-credits">
              {t("billing.topUp")}
            </a>
            <button
              className="button-link secondary"
              onClick={revealBudgetControls}
              type="button"
            >
              {t("billing.configureAutoTopUp")}
            </button>
          </div>
        ) : null}

        <div className="billing-payment-overview" id="top-up-credits">
          <CreditsPaymentActions
            paymentMethodConfigured={billing.paymentMethodConfigured}
            wallet={creditWallet}
            onRefresh={async () => {
              await router.invalidate();
            }}
          />
        </div>

        <section
          className="billing-insights billing-advanced-section"
          hidden={!showAdvanced}
          aria-label={t("billing.spendInsights")}
        >
          <article>
            <p className="eyebrow">{t("billing.spend30d")}</p>
            <h3>
              {formatKnownCostSubtotal(
                usage.totalCostMicroUsd30d,
                usage.unknownCostRequests,
                formatUsdFromMicro,
                t,
              )}
            </h3>
            <span>
              {usage.requests30d.toLocaleString()} {t("billing.requests30d")}
            </span>
          </article>
          <article>
            <p className="eyebrow">{t("billing.dailyBurn")}</p>
            <h3>
              {usage.unknownCostRequests > 0
                ? t("activity.costUnknown")
                : formatUsdFromMicro(dailyBurnMicroUsd)}
            </h3>
            <span>{t("billing.averageFromUsage")}</span>
          </article>
          <article>
            <p className="eyebrow">{t("billing.runway")}</p>
            <h3>
              {usage.unknownCostRequests > 0
                ? t("activity.costUnknown")
                : runwayDays === null
                  ? t("billing.noRunway")
                  : `${runwayDays.toLocaleString()} ${t("billing.days")}`}
            </h3>
            <span>{t("billing.runwayBody")}</span>
          </article>
          <article>
            <p className="eyebrow">{t("billing.suggestedTopUp")}</p>
            <h3>
              {usage.unknownCostRequests > 0
                ? t("activity.costUnknown")
                : suggestedTopUpMicroUsd > 0
                  ? formatUsdFromMicro(suggestedTopUpMicroUsd)
                  : t("billing.covered")}
            </h3>
            <span>{t("billing.suggestedTopUpBody")}</span>
          </article>
        </section>

        <section
          className="billing-topup-panel billing-advanced-section"
          hidden={!showAdvanced || billing.purchasesEnabled === false}
          aria-label={t("billing.topUp")}
        >
          <div>
            <p className="eyebrow">{t("billing.topUp")}</p>
            <h3>{t("billing.topUpTitle")}</h3>
            <p className="muted">
              {billing.configured
                ? t("billing.topUpReadyBody")
                : t("billing.topUpNotConfiguredBody")}
            </p>
          </div>
          <div
            className={`billing-readiness-callout ${billingStatusReadiness.tone}`}
          >
            <span>{t("billing.paidUsageReadiness")}</span>
            <strong>
              {t(`billing.statusReadiness.${billingStatusReadiness.code}`)}
            </strong>
            <p>
              {t(`billing.statusReadiness.${billingStatusReadiness.code}.body`)}
            </p>
            {billingStatusReadiness.blockers.length > 0 ? (
              <p>
                {t("billing.statusReadinessBlockers")}:{" "}
                {billingStatusReadiness.blockers
                  .map((blocker) =>
                    t(`billing.statusReadinessBlocker.${blocker}`),
                  )
                  .join(" · ")}
              </p>
            ) : null}
            {billingStatusReadiness.code === "payment_method_missing" ? (
              <button
                className="button-link secondary"
                onClick={onPaymentMethodSetup}
                type="button"
              >
                {billingStatusActionLabel}
              </button>
            ) : (
              <a
                className="button-link secondary"
                href={billingStatusActionHref}
              >
                {billingStatusActionLabel}
              </a>
            )}
          </div>
          <div className="billing-topup-grid">
            {CREDIT_TOPUP_PRESETS_USD.map((amount) => (
              <article key={amount}>
                <span>{t("billing.creditPack")}</span>
                <strong>{formatUsdFromMicro(amount * 1_000_000)}</strong>
                <p>{t("billing.creditPackBody")}</p>
                <button
                  className="button-link"
                  disabled={!billing.configured}
                  onClick={() => onCheckout(amount)}
                  type="button"
                >
                  {t(`billing.preset${amount}`)}
                </button>
              </article>
            ))}
          </div>
          <div
            className="home-actions"
            aria-label={t("billing.checkoutRecoveryLinks")}
          >
            <a className="button-link secondary" href={billingLinks.checkout}>
              {t("billing.checkoutApi")}
            </a>
            <a className="button-link secondary" href="/api/billing/status">
              {t("billing.statusApi")}
            </a>
            <a className="button-link secondary" href={billingLinks.receipts}>
              {t("billing.receiptsApi")}
            </a>
            <a className="button-link secondary" href={billingLinks.ledger}>
              Ledger API
            </a>
          </div>
          <p className="muted">{t("billing.checkoutRecoveryBody")}</p>
          {checkoutStatus ? <p className="muted">{checkoutStatus}</p> : null}
        </section>

        <section
          className="billing-settings billing-advanced-section"
          hidden={!showAdvanced}
          id="budget-controls"
        >
          <div>
            <p className="eyebrow">{t("billing.budgetControls")}</p>
            <h3>{balanceStatus}</h3>
            <p className="muted">{t(billing.purchasesEnabled === false ? "billing.purchasesDisabledBody" : "billing.budgetControlsBody")}</p>
          </div>
          <div className="billing-guardrail-summary">
            <article>
              <span>{t("billing.thresholdShortfall")}</span>
              <strong>
                {formatUsdFromMicro(
                  creditWallet.topUpRequiredToThresholdMicroUsd,
                )}
              </strong>
            </article>
            <article>
              <span>{t("billing.autoTopUpReadiness")}</span>
              <strong>
                {creditWallet.autoTopUpConfigured
                  ? t("billing.configured")
                  : t("billing.notConfigured")}
              </strong>
            </article>
          </div>
          <div
            hidden={billing.purchasesEnabled === false}
            className={`billing-readiness-callout ${autoTopUpReadiness.tone}`}
          >
            <span>{t("billing.autoTopUpRecovery")}</span>
            <strong>{t(autoTopUpReadiness.titleKey)}</strong>
            <p>{t(autoTopUpReadiness.bodyKey)}</p>
            <div className="billing-settings-attempt">
              <span>{t("billing.autoTopUpSettingsAttempt")}</span>
              <strong>
                {formatAutoTopUpStatus(
                  settingsAutoTopUpAttempt.currentStatus,
                  t,
                )}
              </strong>
              <p>
                {[
                  settingsAutoTopUpAttempt.lastAttemptAt
                    ? formatTimestamp(settingsAutoTopUpAttempt.lastAttemptAt)
                    : t("billing.autoTopUpNever"),
                  formatAutoTopUpBlocker(
                    settingsAutoTopUpAttempt.lastAttemptReason,
                    t,
                  ),
                  settingsAutoTopUpAttempt.lastAttemptStripeStatus
                    ? `${t("billing.autoTopUpOpsStripeStatus")}: ${settingsAutoTopUpAttempt.lastAttemptStripeStatus}`
                    : null,
                  settingsAutoTopUpAttempt.lastAttemptErrorCode
                    ? `${t("billing.autoTopUpOpsErrorCode")}: ${settingsAutoTopUpAttempt.lastAttemptErrorCode}`
                    : null,
                  settingsAutoTopUpAttempt.requiresSupportFollowUp
                    ? t("billing.autoTopUpRequiresSupportFollowUp")
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p>
                {t("billing.autoTopUpOpsSupportAction")}:{" "}
                <a href={settingsAutoTopUpAttempt.supportActionHref}>
                  {t(
                    `billing.autoTopUpSupportAction.${settingsAutoTopUpAttempt.supportAction}`,
                  )}
                </a>
              </p>
            </div>
            {autoTopUpReadiness.code === "payment_method_missing" ? (
              <button
                className="button-link secondary"
                onClick={onPaymentMethodSetup}
                type="button"
              >
                {t("billing.paymentMethodSetup")}
              </button>
            ) : (
              <a
                className="button-link secondary"
                href={autoTopUpReadiness.actionHref}
              >
                {t(autoTopUpReadiness.actionKey)}
              </a>
            )}
            {paymentMethodStatus ? <p>{paymentMethodStatus}</p> : null}
          </div>
          <label>
            {t("billing.lowBalanceThreshold")}
            <input
              aria-describedby={
                walletControlsValidation.errors.lowBalanceAlertUsd
                  ? "low-balance-threshold-error"
                  : undefined
              }
              aria-invalid={Boolean(
                walletControlsValidation.errors.lowBalanceAlertUsd,
              )}
              inputMode="decimal"
              max="10000"
              min="0"
              onChange={(event) => setLowBalanceAlertUsd(event.target.value)}
              type="number"
              value={lowBalanceAlertUsd}
            />
            {walletControlsValidation.errors.lowBalanceAlertUsd ? (
              <span
                className="billing-field-error"
                id="low-balance-threshold-error"
                role="alert"
              >
                {t("billing.lowBalanceThresholdInvalid")}
              </span>
            ) : null}
          </label>
          <label hidden={billing.purchasesEnabled === false}>
            {t("billing.autoTopUpAmount")}
            <input
              aria-describedby={
                walletControlsValidation.errors.autoTopUpAmountUsd
                  ? "auto-top-up-amount-error"
                  : undefined
              }
              aria-invalid={Boolean(
                walletControlsValidation.errors.autoTopUpAmountUsd,
              )}
              inputMode="decimal"
              max="1000"
              min="1"
              onChange={(event) => setAutoTopUpAmountUsd(event.target.value)}
              type="number"
              value={autoTopUpAmountUsd}
            />
            {walletControlsValidation.errors.autoTopUpAmountUsd ? (
              <span
                className="billing-field-error"
                id="auto-top-up-amount-error"
                role="alert"
              >
                {t("billing.autoTopUpAmountInvalid")}
              </span>
            ) : null}
          </label>
          <label className="billing-toggle" hidden={billing.purchasesEnabled === false}>
            <input
              checked={autoTopUpEnabled}
              onChange={(event) => setAutoTopUpEnabled(event.target.checked)}
              type="checkbox"
            />
            {t("billing.autoTopUpEnabled")}
          </label>
          <button
            className="button-link"
            disabled={settingsSaving || !walletControlsValidation.valid}
            onClick={onSaveWalletControls}
            type="button"
          >
            {t("billing.saveControls")}
          </button>
          {settingsStatus ? <p className="muted">{settingsStatus}</p> : null}
        </section>

        <section
          className="billing-ops-panel billing-advanced-section"
          hidden={!showAdvanced}
          id="billing-ops"
          aria-label={t("billing.opsChecklist")}
        >
          <div>
            <p className="eyebrow">{t("billing.opsChecklist")}</p>
            <h3>{t("billing.opsTitle")}</h3>
            <p className="muted">{t("billing.opsBody")}</p>
          </div>
          <div className="billing-ops-grid">
            {billingReadiness.map((item) => (
              <article
                className={
                  item.ready ? "billing-ops-item ready" : "billing-ops-item"
                }
                key={item.key}
              >
                <span>
                  {item.ready ? t("billing.opsReady") : t("billing.opsPending")}
                </span>
                <strong>{t(`billing.ops.${item.key}`)}</strong>
                <p>{t(`billing.ops.${item.key}.body`)}</p>
              </article>
            ))}
          </div>
          <div className="billing-guardrail-summary" id="auto-top-up-ops">
            <article>
              <span>{t("billing.autoTopUpOpsStatus")}</span>
              <strong>
                {formatAutoTopUpStatus(autoTopUpOps.current_status, t)}
              </strong>
            </article>
            <article>
              <span>{t("billing.autoTopUpOpsBlocker")}</span>
              <strong>
                {formatAutoTopUpBlocker(autoTopUpOps.blocker_reason, t)}
              </strong>
            </article>
            <article>
              <span>{t("billing.autoTopUpOpsPaymentMethod")}</span>
              <strong>
                {autoTopUpOps.payment_method_configured
                  ? t("billing.configured")
                  : t("billing.notConfigured")}
              </strong>
            </article>
            <article>
              <span>{t("billing.autoTopUpOpsSupportAction")}</span>
              <strong>
                {t(
                  `billing.autoTopUpSupportAction.${autoTopUpOps.support_action}`,
                )}
              </strong>
              <p>
                <a href={autoTopUpOps.support_action_href}>
                  {autoTopUpOps.support_action_href}
                </a>
              </p>
            </article>
            <article>
              <span>{t("billing.autoTopUpOpsLastRun")}</span>
              <strong>
                {autoTopUpOps.last_top_up_at
                  ? formatTimestamp(autoTopUpOps.last_top_up_at)
                  : t("billing.autoTopUpNever")}
              </strong>
            </article>
            <article>
              <span>{t("billing.autoTopUpOpsLastAttempt")}</span>
              <strong>
                {autoTopUpOps.last_attempt_at
                  ? formatTimestamp(autoTopUpOps.last_attempt_at)
                  : t("billing.autoTopUpNever")}
              </strong>
              <p>
                {[
                  formatAutoTopUpBlocker(autoTopUpOps.last_attempt_reason, t),
                  autoTopUpOps.last_attempt_stripe_status
                    ? `${t("billing.autoTopUpOpsStripeStatus")}: ${autoTopUpOps.last_attempt_stripe_status}`
                    : null,
                  autoTopUpOps.last_attempt_error_code
                    ? `${t("billing.autoTopUpOpsErrorCode")}: ${autoTopUpOps.last_attempt_error_code}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </article>
          </div>
          <div className="top-up-actions" hidden={billing.purchasesEnabled === false}>
            <button
              className="button-link"
              disabled={autoTopUpAttempting}
              onClick={onAttemptAutoTopUp}
              type="button"
            >
              {t("billing.autoTopUpRetry")}
            </button>
            <a
              className="button-link secondary"
              href={guardrails.links.auto_top_up_attempt}
            >
              {t("billing.autoTopUpOpsAttemptApi")}
            </a>
            <a
              className="button-link secondary"
              href={guardrails.links.payment_method_setup}
            >
              {t("billing.paymentMethodSetupApi")}
            </a>
          </div>
          {autoTopUpAttemptStatus ? (
            <p className="muted">{autoTopUpAttemptStatus}</p>
          ) : null}
        </section>

        <section
          className="billing-guardrails billing-advanced-section"
          hidden={!showAdvanced}
          id="spend-guardrails"
          aria-label={t("billing.guardrails")}
        >
          <div>
            <p className="eyebrow">{t("billing.guardrails")}</p>
            <h3>{t("billing.guardrailsTitle")}</h3>
            <p className="muted">{t("billing.guardrailsBody")}</p>
          </div>
          <div className="billing-guardrail-summary">
            <article>
              <span>{t("billing.guardedKeys")}</span>
              <strong>
                {spendGuardrails.limitedKeys}/{spendGuardrails.totalKeys}
              </strong>
            </article>
            <article>
              <span>{t("billing.unlimitedKeys")}</span>
              <strong>{spendGuardrails.unlimitedKeys}</strong>
            </article>
            <article>
              <span>{t("billing.disabledKeys")}</span>
              <strong>{spendGuardrails.disabledKeys}</strong>
            </article>
            <article>
              <span>{t("billing.totalKeyBudget")}</span>
              <strong>
                {spendGuardrails.totalBudgetMicroUsd > 0
                  ? formatUsdFromMicro(spendGuardrails.totalBudgetMicroUsd)
                  : t("billing.noBudget")}
              </strong>
            </article>
          </div>
          <div className="billing-guardrail-list">
            {spendGuardrails.keyRows.length === 0 ? (
              <p className="muted">{t("billing.noKeyGuardrails")}</p>
            ) : (
              spendGuardrails.keyRows.map((key) => (
                <article key={key.id}>
                  <div>
                    <strong>{key.name}</strong>
                    <span>{key.description}</span>
                  </div>
                  <small>{key.status}</small>
                </article>
              ))
            )}
          </div>
          <div className="billing-guardrail-list">
            {spendGuardrails.workspaceRows.length === 0 ? (
              <p className="muted">{t("billing.noWorkspaceGuardrails")}</p>
            ) : (
              spendGuardrails.workspaceRows.map((workspace) => (
                <article key={workspace.id}>
                  <div>
                    <strong>{workspace.name}</strong>
                    <span>{workspace.description}</span>
                  </div>
                  <small>{workspace.status}</small>
                </article>
              ))
            )}
          </div>
        </section>

        <section
          className="billing-attribution billing-advanced-section"
          hidden={!showAdvanced}
          aria-label={t("billing.attribution")}
        >
          <div>
            <p className="eyebrow">{t("billing.attribution")}</p>
            <h3>{t("billing.attributionTitle")}</h3>
            <p className="muted">{t("billing.attributionBody")}</p>
          </div>
          <div className="billing-attribution-grid">
            <article>
              <h4>{t("billing.byModel")}</h4>
              {attribution.models.length === 0 ? (
                <p className="muted">{t("billing.noAttribution")}</p>
              ) : (
                <div className="billing-attribution-list">
                  {attribution.models.map((row) => (
                    <BillingAttributionRow
                      key={`${row.provider}:${row.model}`}
                      label={row.model}
                      meta={`${row.provider} · ${row.requests.toLocaleString()} ${t(
                        "billing.requests",
                      )}`}
                      share={row.costShare}
                      value={formatKnownCostSubtotal(
                        row.totalCostMicroUsd,
                        row.unknownCostRequests,
                        formatUsdFromMicro,
                        t,
                      )}
                    />
                  ))}
                </div>
              )}
            </article>
            <article>
              <h4>{t("billing.byProvider")}</h4>
              {attribution.providers.length === 0 ? (
                <p className="muted">{t("billing.noAttribution")}</p>
              ) : (
                <div className="billing-attribution-list">
                  {attribution.providers.map((row) => (
                    <BillingAttributionRow
                      key={row.provider}
                      label={row.provider}
                      meta={`${row.requests.toLocaleString()} ${t(
                        "billing.requests",
                      )} · ${row.totalTokens.toLocaleString()} ${t("billing.tokens")}`}
                      share={row.costShare}
                      value={formatKnownCostSubtotal(
                        row.totalCostMicroUsd,
                        row.unknownCostRequests,
                        formatUsdFromMicro,
                        t,
                      )}
                    />
                  ))}
                </div>
              )}
            </article>
            <article>
              <h4>{t("billing.byWorkspace")}</h4>
              {attribution.workspaces.length === 0 ? (
                <p className="muted">{t("billing.noAttribution")}</p>
              ) : (
                <div className="billing-attribution-list">
                  {attribution.workspaces.map((row) => (
                    <BillingAttributionRow
                      key={row.workspaceId ?? "unassigned"}
                      label={row.workspaceName}
                      meta={`${row.requests.toLocaleString()} ${t(
                        "billing.requests",
                      )} · ${row.workspaceSlug ?? t("billing.unassignedWorkspace")}`}
                      share={row.costShare}
                      value={formatKnownCostSubtotal(
                        row.totalCostMicroUsd,
                        row.unknownCostRequests,
                        formatUsdFromMicro,
                        t,
                      )}
                    />
                  ))}
                </div>
              )}
            </article>
          </div>
        </section>

        <section
          className="billing-timeline"
          aria-label={t("billing.recentTransactions")}
        >
          <div className="billing-timeline-heading">
            <h3>{t("billing.recentTransactions")}</h3>
            <a className="credits-history-link" href="/billing/history">
              {t("creditsFlow.history")} ↗
            </a>
          </div>
          <div className="billing-timeline-list">
            {billingTimeline.length === 0 ? (
              <p className="muted">{t("billing.empty")}</p>
            ) : (
              billingTimeline.map((event) => (
                <article
                  className={`billing-timeline-item ${event.tone}`}
                  key={event.id}
                >
                  <div>
                    <span>{event.label}</span>
                    <strong>{event.amount}</strong>
                    <p>{event.description}</p>
                    <small>{event.reference}</small>
                  </div>
                  <time dateTime={event.createdAt}>{event.createdAtLabel}</time>
                </article>
              ))
            )}
          </div>
          <p className="billing-transaction-count">
            {billingTimeline.length.toLocaleString()} {t("creditsFlow.transactions")}
          </p>
        </section>

        <section className="billing-advanced-disclosure">
          <button
            aria-controls="billing-advanced-content"
            aria-expanded={showAdvanced}
            className="billing-advanced-toggle"
            onClick={() => setShowAdvanced((current) => !current)}
            type="button"
          >
            <span>
              <strong>{t("billing.advancedTools")}</strong>
              <small>{t("billing.advancedToolsBody")}</small>
            </span>
            <span aria-hidden="true">{showAdvanced ? "−" : "+"}</span>
          </button>
          <div
            className="billing-advanced-links"
            hidden={!showAdvanced}
            id="billing-advanced-content"
          >
            <Link className="button-link secondary" to="/dashboard">
              {t("common.dashboard")}
            </Link>
            <Link
              className="button-link secondary"
              search={{
                generation: undefined,
                provider: undefined,
                q: undefined,
                status: undefined,
                workspace: undefined,
              }}
              to="/activity"
            >
              {t("common.activity")}
            </Link>
            <a
              className="button-link secondary"
              href={`/api/billing/export?${billingExportQuery}`}
            >
              {t("billing.exportCsv")}
            </a>
            <a
              className="button-link secondary"
              href={`/api/billing/export?format=json&${billingExportQuery}`}
            >
              {t("billing.exportJson")}
            </a>
            <a
              className="button-link secondary"
              href="/api/billing/investigation?severity=all&escalation=follow_up&limit=10&format=markdown&receipt_evidence_status=all&receipt_support_action=all"
            >
              {t("billing.receiptSupportReport")}
            </a>
            <a className="button-link secondary" href={billingLinks.ledger}>
              Ledger API
            </a>
            <a className="button-link secondary" href="/api/billing/guardrails">
              Guardrails API
            </a>
            <a className="button-link secondary" href="/api/billing/alerts">
              Alerts API
            </a>
            <a className="button-link secondary" href={billingLinks.receipts}>
              Receipts API
            </a>
            <a className="button-link secondary" href="/api/billing/status">
              Billing API
            </a>
            <a className="button-link secondary" href="/openapi.json">
              OpenAPI JSON
            </a>
          </div>
        </section>

        <section
          className="receipt-center billing-advanced-section"
          hidden={!showAdvanced}
          id="receipt-center"
        >
          <div>
            <p className="eyebrow">{t("billing.receiptCenter")}</p>
            <h3>{t("billing.receiptTitle")}</h3>
            <p className="muted">{t("billing.receiptBody")}</p>
          </div>
          <dl>
            <div>
              <dt>{t("billing.totalCredits")}</dt>
              <dd>{formatUsdFromMicro(ledgerSummary.creditsMicroUsd)}</dd>
            </div>
            <div>
              <dt>{t("billing.totalDebits")}</dt>
              <dd>{formatUsdFromMicro(ledgerSummary.debitsMicroUsd)}</dd>
            </div>
            <div>
              <dt>{t("billing.ledgerEntries")}</dt>
              <dd>{creditLedger.length.toLocaleString()}</dd>
            </div>
          </dl>
          <dl>
            <div>
              <dt>{t("billing.filteredReceipts")}</dt>
              <dd>{filteredCreditLedger.length.toLocaleString()}</dd>
            </div>
            <div>
              <dt>{t("billing.filteredCredits")}</dt>
              <dd>
                {formatUsdFromMicro(filteredLedgerSummary.creditsMicroUsd)}
              </dd>
            </div>
            <div>
              <dt>{t("billing.filteredDebits")}</dt>
              <dd>
                {formatUsdFromMicro(filteredLedgerSummary.debitsMicroUsd)}
              </dd>
            </div>
          </dl>
          <dl>
            <div>
              <dt>{t("billing.stripeReceiptLinks")}</dt>
              <dd>{receiptSummary.receiptLinkCount.toLocaleString()}</dd>
            </div>
            <div>
              <dt>{t("billing.stripeInvoiceRefs")}</dt>
              <dd>{receiptSummary.invoiceReferenceCount.toLocaleString()}</dd>
            </div>
            <div>
              <dt>{t("billing.stripePaymentIntentRefs")}</dt>
              <dd>
                {receiptSummary.paymentIntentReferenceCount.toLocaleString()}
              </dd>
            </div>
            <div>
              <dt>{t("billing.pendingReceiptLinks")}</dt>
              <dd>{receiptSummary.pendingReceiptCount.toLocaleString()}</dd>
            </div>
          </dl>
          <p className="muted">
            {receiptSummary.pendingReceiptCount > 0
              ? t("billing.pendingReceiptLinksBody")
              : t("billing.receiptLinksReadyBody")}
          </p>
          <p className="muted">{receiptSummaryStatus}</p>
          <div className="receipt-queue-panel">
            <div>
              <strong>{t("billing.receiptQueues")}</strong>
              <p className="muted">{t("billing.receiptQueuesBody")}</p>
            </div>
            <div className="receipt-queue-links">
              {receiptQueueRows.map((row) => (
                <article key={row.key}>
                  <span>{row.label}</span>
                  <strong>{row.count.toLocaleString()}</strong>
                  <div>
                    <a href={row.href}>{t("billing.receiptQueueJson")}</a>
                    <a href={row.csvHref}>{t("billing.receiptQueueCsv")}</a>
                    <a href={row.reportHref}>
                      {t("billing.receiptQueueReport")}
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </div>
          <label>
            {t("billing.filterType")}
            <select
              onChange={(event) => setLedgerTypeFilter(event.target.value)}
              value={ledgerTypeFilter}
            >
              <option value="all">{t("billing.allTypes")}</option>
              {CREDIT_LEDGER_TYPES.map((type) => (
                <option key={type} value={type}>
                  {formatLedgerType(type, t)}
                </option>
              ))}
            </select>
          </label>
          <div className="receipt-export-controls">
            <label>
              {t("billing.startDate")}
              <input
                onChange={(event) =>
                  setReceiptDateRange((current) => ({
                    ...current,
                    startDate: event.target.value,
                  }))
                }
                type="date"
                value={receiptDateRange.startDate}
              />
            </label>
            <label>
              {t("billing.endDate")}
              <input
                onChange={(event) =>
                  setReceiptDateRange((current) => ({
                    ...current,
                    endDate: event.target.value,
                  }))
                }
                type="date"
                value={receiptDateRange.endDate}
              />
            </label>
            <div
              className="receipt-export-links"
              aria-label={t("billing.exportWindow")}
            >
              <a href={`/api/billing/export?${billingExportQuery}`}>
                {t("billing.exportCsv")}
              </a>
              <a href={`/api/billing/export?format=json&${billingExportQuery}`}>
                {t("billing.exportJson")}
              </a>
              <a href={`/api/billing/receipts?${billingExportQuery}`}>
                {t("billing.receiptsApi")}
              </a>
            </div>
          </div>
        </section>

        <div
          className="api-key-list billing-advanced-section"
          hidden={!showAdvanced}
          id="ledger"
        >
          {highlightedGenerationId ? (
            <div
              className={
                highlightedLedgerEntry
                  ? "billing-generation-focus found"
                  : "billing-generation-focus"
              }
              data-billing-generation-focus={
                highlightedLedgerEntry ? "found" : "pending"
              }
            >
              <div>
                <span>{t("billing.generationFocus")}</span>
                <strong>{highlightedGenerationId}</strong>
                <p>
                  {highlightedLedgerEntry
                    ? t("billing.generationFocusFound")
                    : t("billing.generationFocusPending")}
                </p>
              </div>
              <div className="generation-focus-actions">
                <button
                  className="button-link secondary"
                  onClick={() => void copyHighlightedGenerationId()}
                  type="button"
                >
                  {t("billing.copyGeneration")}
                </button>
                <a
                  className="button-link secondary"
                  href={`/activity?generation=${encodeURIComponent(
                    highlightedGenerationId,
                  )}&q=${encodeURIComponent(highlightedGenerationId)}`}
                >
                  {t("billing.openActivityEvidence")}
                </a>
                <a
                  className="button-link secondary"
                  href={buildDashboardGenerationEvidenceHref(
                    highlightedGenerationId,
                  )}
                >
                  {t("billing.openGeneration")}
                </a>
                {highlightedLedgerEntry ? (
                  <a
                    className="button-link secondary"
                    href={buildReceiptDetailHref(highlightedLedgerEntry.id)}
                  >
                    {t("billing.openReceiptDetail")}
                  </a>
                ) : null}
                {generationCopyStatus ? (
                  <p className="generation-focus-copy-status" role="status">
                    {generationCopyStatus}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
          {filteredCreditLedger.length === 0 ? (
            <p className="muted">{t("billing.empty")}</p>
          ) : (
            filteredCreditLedger.map((entry) => {
              const display = formatLedgerDisplay(entry, t);
              const receiptAudit = buildLedgerReceiptAudit(entry);

              return (
                <article
                  className={
                    entry.usageEventId === highlightedGenerationId
                      ? "api-key-row billing-highlight-target"
                      : "api-key-row"
                  }
                  data-billing-generation-row={
                    entry.usageEventId === highlightedGenerationId
                      ? "highlighted"
                      : undefined
                  }
                  key={entry.id}
                >
                  <div>
                    <strong>{display.amount}</strong>
                    <span>
                      {display.title} · {t("billing.balance")} {display.balance}
                    </span>
                    <small>
                      {t("billing.receiptId")}: {display.receiptId} ·{" "}
                      {display.subtitle}
                    </small>
                    {entry.usageEventId ? (
                      <small>
                        {t("billing.generationId")}: {entry.usageEventId}
                      </small>
                    ) : null}
                    <div className="ledger-links">
                      <span>
                        {t("billing.receiptEvidenceStatus")}:{" "}
                        {t(
                          `billing.receiptEvidenceStatus.${receiptAudit.evidenceStatus}`,
                        )}
                      </span>
                      <a href={buildReceiptDetailHref(entry.id)}>
                        {t("billing.openReceiptDetail")}
                      </a>
                      <a href={receiptAudit.supportActionHref}>
                        {t(
                          `billing.receiptSupportAction.${receiptAudit.supportAction}`,
                        )}
                      </a>
                      <a href={receiptAudit.supportReportHref}>
                        {t("billing.receiptSupportReport")}
                      </a>
                      {entry.stripeReceiptUrl ? (
                        <a
                          href={entry.stripeReceiptUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          {t("billing.viewReceipt")}
                        </a>
                      ) : null}
                      {entry.stripeReceiptUrl ? (
                        <a
                          href={buildReceiptReconciliationHref({
                            stripeReceiptUrl: entry.stripeReceiptUrl,
                          })}
                        >
                          {t("billing.matchReceipt")}
                        </a>
                      ) : null}
                      {entry.stripeInvoiceId ? (
                        <a
                          href={buildReceiptReconciliationHref({
                            stripeInvoiceId: entry.stripeInvoiceId,
                          })}
                        >
                          {t("billing.matchInvoice")}: {entry.stripeInvoiceId}
                        </a>
                      ) : null}
                      {entry.stripePaymentIntentId ? (
                        <a
                          href={buildReceiptReconciliationHref({
                            stripePaymentIntentId: entry.stripePaymentIntentId,
                          })}
                        >
                          {t("billing.matchPayment")}:{" "}
                          {entry.stripePaymentIntentId}
                        </a>
                      ) : null}
                      {!entry.stripeReceiptUrl ? (
                        <span>
                          {hasStripeBillingReference(entry)
                            ? t("billing.receiptPending")
                            : t("billing.ledgerOnlyReceipt")}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <time dateTime={entry.createdAt}>
                    {formatTimestamp(entry.createdAt)}
                  </time>
                </article>
              );
            })
          )}
        </div>
        </section>
      </div>
    </main>
  );
}

function BillingAttributionRow({
  label,
  meta,
  share,
  value,
}: {
  label: string;
  meta: string;
  share: number | null;
  value: string;
}) {
  return (
    <div className="billing-attribution-row">
      <div>
        <strong>{label}</strong>
        <span>{meta}</span>
      </div>
      <small>{value}</small>
      {share === null ? null : (
        <div
          aria-hidden="true"
          className="billing-attribution-bar"
          style={billingShareStyle(share)}
        />
      )}
    </div>
  );
}

function billingShareStyle(share: number) {
  return {
    "--share": `${Math.max(4, Math.min(100, share * 100))}%`,
  } as CSSProperties & Record<"--share", string>;
}

function getDefaultReceiptDateRange() {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0),
  );

  return {
    endDate: end.toISOString().slice(0, 10),
    startDate: start.toISOString().slice(0, 10),
  };
}

function buildBillingExportQuery(input: {
  endDate: string;
  startDate: string;
  type: string;
}) {
  // Keep UI links in the same query vocabulary as the Billing API so support
  // can copy an export URL and reproduce the exact ledger/receipt window.
  const params = new URLSearchParams({
    end_date: input.endDate,
    limit: "100",
    offset: "0",
    start_date: input.startDate,
    type: input.type,
  });

  return params.toString();
}

function buildReceiptReconciliationHref(input: {
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeReceiptUrl?: string | null;
}) {
  const params = new URLSearchParams({
    limit: "50",
    offset: "0",
    type: "all",
  });

  if (input.stripeInvoiceId) {
    params.set("stripe_invoice_id", input.stripeInvoiceId);
  }

  if (input.stripePaymentIntentId) {
    params.set("stripe_payment_intent_id", input.stripePaymentIntentId);
  }

  if (input.stripeReceiptUrl) {
    params.set("stripe_receipt_url", input.stripeReceiptUrl);
  }

  return `/api/billing/receipts?${params.toString()}`;
}

function buildReceiptDetailHref(ledgerId: string) {
  const params = new URLSearchParams({
    ledger_id: ledgerId,
    limit: "1",
    offset: "0",
    type: "all",
  });

  return `/api/billing/receipts?${params.toString()}`;
}

type ReceiptEvidenceStatus = (typeof RECEIPT_EVIDENCE_STATUSES)[number];
type ReceiptSupportAction = (typeof RECEIPT_SUPPORT_ACTIONS)[number];

function buildLedgerReceiptAudit(entry: CreditLedgerRow) {
  const evidenceStatus = readLedgerReceiptEvidenceStatus(entry);
  const supportAction: ReceiptSupportAction =
    evidenceStatus === "linked"
      ? "view_stripe_receipt"
      : evidenceStatus === "pending_stripe_receipt"
        ? "reconcile_stripe_receipt"
        : "review_ledger_receipt";

  return {
    evidenceStatus,
    supportAction,
    supportActionHref:
      supportAction === "view_stripe_receipt" && entry.stripeReceiptUrl
        ? entry.stripeReceiptUrl
        : buildReceiptReconciliationHref({
            stripeInvoiceId: entry.stripeInvoiceId,
            stripePaymentIntentId: entry.stripePaymentIntentId,
            stripeReceiptUrl: entry.stripeReceiptUrl,
          }),
    supportReportHref: buildReceiptSupportReportHref({
      evidenceStatus,
      supportAction,
    }),
  };
}

function buildReceiptSupportReportHref(input: {
  evidenceStatus: ReceiptEvidenceStatus;
  supportAction: ReceiptSupportAction;
}) {
  const requiresSupportFollowUp =
    input.supportAction === "reconcile_stripe_receipt" ||
    input.supportAction === "review_ledger_receipt" ||
    input.evidenceStatus === "pending_stripe_receipt" ||
    input.evidenceStatus === "ledger_only";
  const params = new URLSearchParams({
    escalation: requiresSupportFollowUp ? "follow_up" : "all",
    format: "markdown",
    limit: "10",
    receipt_evidence_status: input.evidenceStatus,
    receipt_support_action: input.supportAction,
    severity: "all",
    support_action: "all",
  });

  return `/api/billing/investigation?${params.toString()}`;
}

function readLedgerReceiptEvidenceStatus(
  entry: CreditLedgerRow,
): ReceiptEvidenceStatus {
  if (entry.stripeReceiptUrl) {
    return "linked";
  }

  if (hasStripeBillingReference(entry)) {
    return "pending_stripe_receipt";
  }

  return entry.amountMicroUsd > 0 ? "ledger_only" : "non_receipt_ledger";
}

type CreditLedgerRow = Awaited<ReturnType<typeof listCreditLedger>>[number];

type ReceiptEvidenceSummary = {
  byEvidenceStatus: Partial<Record<ReceiptEvidenceStatus, number>>;
  bySupportAction: Partial<Record<ReceiptSupportAction, number>>;
  invoiceReferenceCount: number;
  paymentIntentReferenceCount: number;
  pendingReceiptCount: number;
  receiptLinkCount: number;
};

function hasStripeBillingReference(entry: CreditLedgerRow) {
  return Boolean(
    entry.stripeCheckoutSessionId ||
    entry.stripeInvoiceId ||
    entry.stripePaymentIntentId ||
    entry.stripeReceiptUrl,
  );
}

function buildReceiptEvidence(creditLedger: Array<CreditLedgerRow>) {
  return creditLedger.reduce<ReceiptEvidenceSummary>(
    (summary, entry) => {
      const receiptAudit = buildLedgerReceiptAudit(entry);
      summary.byEvidenceStatus[receiptAudit.evidenceStatus] =
        (summary.byEvidenceStatus[receiptAudit.evidenceStatus] ?? 0) + 1;
      summary.bySupportAction[receiptAudit.supportAction] =
        (summary.bySupportAction[receiptAudit.supportAction] ?? 0) + 1;

      if (entry.stripeReceiptUrl) {
        summary.receiptLinkCount += 1;
      }

      if (entry.stripeInvoiceId) {
        summary.invoiceReferenceCount += 1;
      }

      if (entry.stripePaymentIntentId) {
        summary.paymentIntentReferenceCount += 1;
      }

      if (hasStripeBillingReference(entry) && !entry.stripeReceiptUrl) {
        summary.pendingReceiptCount += 1;
      }

      return summary;
    },
    {
      byEvidenceStatus: {},
      bySupportAction: {},
      invoiceReferenceCount: 0,
      paymentIntentReferenceCount: 0,
      pendingReceiptCount: 0,
      receiptLinkCount: 0,
    } satisfies ReceiptEvidenceSummary,
  );
}

function readReceiptEvidenceSummary(
  input: unknown,
  fallback: ReceiptEvidenceSummary,
): ReceiptEvidenceSummary {
  if (!input || typeof input !== "object") {
    return fallback;
  }

  const summary = input as Record<string, unknown>;

  return {
    byEvidenceStatus: readNumberRecordSummaryField(
      summary.by_evidence_status,
      fallback.byEvidenceStatus,
    ),
    bySupportAction: readNumberRecordSummaryField(
      summary.by_support_action,
      fallback.bySupportAction,
    ),
    invoiceReferenceCount: readNumberSummaryField(
      summary.invoice_reference_count,
      fallback.invoiceReferenceCount,
    ),
    paymentIntentReferenceCount: readNumberSummaryField(
      summary.payment_intent_reference_count,
      fallback.paymentIntentReferenceCount,
    ),
    pendingReceiptCount: readNumberSummaryField(
      summary.pending_receipt_link_count,
      fallback.pendingReceiptCount,
    ),
    receiptLinkCount: readNumberSummaryField(
      summary.receipt_link_count,
      fallback.receiptLinkCount,
    ),
  };
}

function readNumberRecordSummaryField<T extends string>(
  input: unknown,
  fallback: Partial<Record<T, number>>,
) {
  if (!input || typeof input !== "object") {
    return fallback;
  }

  return Object.fromEntries(
    Object.entries(input as Record<string, unknown>).filter(
      (entry): entry is [T, number] =>
        typeof entry[1] === "number" && Number.isFinite(entry[1]),
    ),
  ) as Partial<Record<T, number>>;
}

function readNumberSummaryField(input: unknown, fallback: number) {
  return typeof input === "number" && Number.isFinite(input) ? input : fallback;
}

function buildReceiptQueueRows(
  summary: ReceiptEvidenceSummary,
  baseQuery: string,
  t: (key: string) => string,
) {
  return [
    ...RECEIPT_EVIDENCE_STATUSES.map((status) => {
      const href = buildReceiptQueueHref(baseQuery, {
        receiptEvidenceStatus: status,
      });

      return {
        count: summary.byEvidenceStatus[status] ?? 0,
        csvHref: withReceiptQueueFormat(href, "csv"),
        href,
        key: `status-${status}`,
        label: t(`billing.receiptEvidenceStatus.${status}`),
        reportHref: buildReceiptQueueReportHref({
          receiptEvidenceStatus: status,
        }),
      };
    }),
    ...RECEIPT_SUPPORT_ACTIONS.map((action) => {
      const href = buildReceiptQueueHref(baseQuery, {
        receiptSupportAction: action,
      });

      return {
        count: summary.bySupportAction[action] ?? 0,
        csvHref: withReceiptQueueFormat(href, "csv"),
        href,
        key: `action-${action}`,
        label: t(`billing.receiptSupportAction.${action}`),
        reportHref: buildReceiptQueueReportHref({
          receiptSupportAction: action,
        }),
      };
    }),
  ];
}

function buildReceiptQueueHref(
  baseQuery: string,
  input: {
    receiptEvidenceStatus?: (typeof RECEIPT_EVIDENCE_STATUSES)[number];
    receiptSupportAction?: (typeof RECEIPT_SUPPORT_ACTIONS)[number];
  },
) {
  const params = new URLSearchParams(baseQuery);

  if (input.receiptEvidenceStatus) {
    params.set("receipt_evidence_status", input.receiptEvidenceStatus);
  }

  if (input.receiptSupportAction) {
    params.set("receipt_support_action", input.receiptSupportAction);
  }

  return `/api/billing/receipts?${params.toString()}`;
}

function withReceiptQueueFormat(href: string, format: "csv" | "json") {
  const separator = href.includes("?") ? "&" : "?";
  return `${href}${separator}format=${format}`;
}

function buildReceiptQueueReportHref(input: {
  receiptEvidenceStatus?: ReceiptEvidenceStatus;
  receiptSupportAction?: ReceiptSupportAction;
}) {
  const requiresSupportFollowUp =
    input.receiptSupportAction === "reconcile_stripe_receipt" ||
    input.receiptSupportAction === "review_ledger_receipt" ||
    input.receiptEvidenceStatus === "pending_stripe_receipt" ||
    input.receiptEvidenceStatus === "ledger_only";
  const params = new URLSearchParams({
    escalation: requiresSupportFollowUp ? "follow_up" : "all",
    format: "markdown",
    limit: "10",
    severity: "all",
    support_action: "all",
  });

  if (input.receiptEvidenceStatus) {
    params.set("receipt_evidence_status", input.receiptEvidenceStatus);
  }

  if (input.receiptSupportAction) {
    params.set("receipt_support_action", input.receiptSupportAction);
  }

  return `/api/billing/investigation?${params.toString()}`;
}

function buildBillingTimeline(
  creditLedger: Array<CreditLedgerRow>,
  t: (key: string) => string,
) {
  // Timeline events are presentation objects over the immutable ledger. The
  // ledger remains the source of truth for balance math; this layer only adds
  // support-friendly labels and Stripe reference visibility.
  return creditLedger.slice(0, 8).map((entry) => {
    const display = formatLedgerDisplay(entry, t);
    const reference = [
      entry.stripeInvoiceId
        ? `${t("billing.invoiceId")}: ${entry.stripeInvoiceId}`
        : null,
      entry.stripePaymentIntentId
        ? `${t("billing.paymentIntentId")}: ${entry.stripePaymentIntentId}`
        : null,
      entry.stripeCheckoutSessionId
        ? `${t("billing.checkoutSessionId")}: ${entry.stripeCheckoutSessionId}`
        : null,
      entry.externalId
        ? `${t("billing.externalId")}: ${entry.externalId}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");

    return {
      amount: display.amount,
      createdAt: entry.createdAt,
      createdAtLabel: formatTimestamp(entry.createdAt),
      description: display.subtitle,
      id: entry.id,
      label: display.title,
      reference: reference || t("billing.internalLedgerEvent"),
      tone: readTimelineTone(entry),
    };
  });
}

function readTimelineTone(entry: CreditLedgerRow) {
  if (entry.type === "refund") {
    return "refund";
  }

  if (entry.type === "dispute") {
    return "warning";
  }

  if (entry.amountMicroUsd < 0) {
    return "debit";
  }

  return "credit";
}

type BillingReadinessInput = {
  autoTopUpEnabled: boolean;
  creditLedger: Awaited<ReturnType<typeof listCreditLedger>>;
  hasLowCreditBalance: boolean;
};

type SpendGuardrailsInput = {
  apiKeys: Awaited<ReturnType<typeof listApiKeys>>;
  attribution: Awaited<ReturnType<typeof getBillingUsageAttribution>>;
  balanceMicroUsd: number;
  t: (key: string) => string;
  usage30dMicroUsd: number;
  unknownCostRequests: number;
};

function buildSpendGuardrails({
  apiKeys,
  attribution,
  balanceMicroUsd,
  t,
  usage30dMicroUsd,
  unknownCostRequests,
}: SpendGuardrailsInput) {
  const limitedKeys = apiKeys.filter((key) => {
    return (
      typeof key.monthlyBudgetMicroUsd === "number" &&
      key.monthlyBudgetMicroUsd > 0
    );
  });
  const disabledKeys = apiKeys.filter((key) => key.disabledAt !== null);
  const totalBudgetMicroUsd = limitedKeys.reduce((sum, key) => {
    return sum + (key.monthlyBudgetMicroUsd ?? 0);
  }, 0);
  const walletCoveragePercent =
    totalBudgetMicroUsd > 0
      ? Math.min(100, Math.round((balanceMicroUsd / totalBudgetMicroUsd) * 100))
      : null;
  const workspaceBudgets = new Map<string | null, number>();
  const workspaceKeyCounts = new Map<string | null, number>();
  for (const key of apiKeys) {
    const workspaceId = key.workspaceId ?? null;
    workspaceBudgets.set(
      workspaceId,
      (workspaceBudgets.get(workspaceId) ?? 0) +
        (key.monthlyBudgetMicroUsd ?? 0),
    );
    workspaceKeyCounts.set(
      workspaceId,
      (workspaceKeyCounts.get(workspaceId) ?? 0) + 1,
    );
  }
  const workspaceRows = attribution.workspaces.map((workspace) => {
    const budgetMicroUsd = workspaceBudgets.get(workspace.workspaceId) ?? 0;
    const remainingMicroUsd =
      budgetMicroUsd > 0
        ? Math.max(0, budgetMicroUsd - workspace.totalCostMicroUsd)
        : null;
    const keyCount = workspaceKeyCounts.get(workspace.workspaceId) ?? 0;

    return {
      description:
        budgetMicroUsd > 0
          ? `${formatKnownCostSubtotal(workspace.totalCostMicroUsd, workspace.unknownCostRequests, formatUsdFromMicro, t)} / ${formatUsdFromMicro(
              budgetMicroUsd,
            )} · ${keyCount.toLocaleString()} ${t("billing.keys")}`
          : `${formatKnownCostSubtotal(workspace.totalCostMicroUsd, workspace.unknownCostRequests, formatUsdFromMicro, t)} · ${keyCount.toLocaleString()} ${t(
              "billing.keys",
            )}`,
      id: workspace.workspaceId ?? "unassigned",
      name: workspace.workspaceName,
      status:
        budgetMicroUsd <= 0
          ? t("billing.workspaceMissingBudget")
          : workspace.unknownCostRequests > 0
            ? t("activity.costUnknown")
            : remainingMicroUsd === 0
              ? t("billing.workspaceBudgetExhausted")
              : `${t("billing.workspaceBudgetRemaining")} ${formatUsdFromMicro(
                  remainingMicroUsd ?? 0,
                )}`,
    };
  });

  // Guardrail rows are advisory product UX. Enforcement still lives in the API
  // key and gateway middleware so billing UI copy cannot accidentally become
  // the source of truth for spend limits.
  return {
    disabledKeys: disabledKeys.length,
    keyRows: apiKeys.map((key) => {
      const budget = key.monthlyBudgetMicroUsd;
      const hasBudget = typeof budget === "number" && budget > 0;
      const reset = key.budgetResetInterval ?? "monthly";

      return {
        description: hasBudget
          ? `${formatUsdFromMicro(budget)} · ${reset}`
          : t("billing.unlimitedMonthlyBudget"),
        id: key.id,
        name: key.name,
        status: key.disabledAt
          ? t("billing.keyDisabled")
          : hasBudget
            ? `${t("billing.keyGuarded")} · ${t("billing.walletCovers")} ${
                walletCoveragePercent ?? 0
              }%`
            : usage30dMicroUsd > 0 || unknownCostRequests > 0
              ? `${t("billing.keyUnlimited")} · ${t("billing.watchActivity")}`
              : `${t("billing.keyUnlimited")} · ${t("billing.noSpendYet")}`,
      };
    }),
    limitedKeys: limitedKeys.length,
    totalBudgetMicroUsd,
    totalKeys: apiKeys.length,
    unlimitedKeys: apiKeys.length - limitedKeys.length,
    workspaceRows,
  };
}

function buildBillingReadiness({
  autoTopUpEnabled,
  creditLedger,
  hasLowCreditBalance,
}: BillingReadinessInput) {
  const hasTopUp = creditLedger.some((entry) => entry.type === "topup");
  const hasStripeReceipt = creditLedger.some((entry) =>
    Boolean(entry.stripeReceiptUrl),
  );
  const hasStripeReference = creditLedger.some(hasStripeBillingReference);
  const hasRefundOrDispute = creditLedger.some((entry) => {
    return entry.type === "refund" || entry.type === "dispute";
  });

  // Readiness is intentionally derived from wallet and ledger facts instead of
  // environment variables. Product pages can then reflect the current account's
  // billing evidence without leaking deployment secrets or Stripe config.
  return [
    { key: "wallet", ready: true },
    { key: "topup", ready: hasTopUp },
    { key: "webhook", ready: hasStripeReference },
    { key: "receipts", ready: hasStripeReceipt },
    { key: "autoTopUp", ready: autoTopUpEnabled },
    { key: "lowBalance", ready: !hasLowCreditBalance },
    { key: "refunds", ready: hasRefundOrDispute },
  ] as const;
}
