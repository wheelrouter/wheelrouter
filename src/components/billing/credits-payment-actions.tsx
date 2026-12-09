import { useEffect, useRef, useState } from "react";
import {
  Bitcoin,
  CreditCard,
  ChevronDown,
  ExternalLink,
  X,
} from "lucide-react";
import type {
  StripeCheckoutLoadActionsSuccess,
  StripePaymentElement,
} from "@stripe/stripe-js";
import { createCreditsCheckout } from "#/lib/billing";
import { updateCreditWalletControls } from "#/lib/credits";
import { useI18n } from "#/lib/i18n";

type Wallet = {
  purchasesEnabled?: boolean;
  autoTopUpEnabled: boolean;
  autoTopUpAmountMicroUsd: number;
  lowBalanceAlertMicroUsd: number;
};
export function CreditsPaymentActions({
  paymentMethodConfigured,
  wallet,
  onRefresh,
}: {
  paymentMethodConfigured: boolean;
  wallet: Wallet;
  onRefresh: () => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const [crypto, setCrypto] = useState(false);
  const [amount, setAmount] = useState("10");
  const [modal, setModal] = useState<"setup" | "payment" | null>(null);
  const [checkoutStarted, setCheckoutStarted] = useState(false);
  const [enabled, setEnabled] = useState(wallet.autoTopUpEnabled);
  const [topUp, setTopUp] = useState(
    String(wallet.autoTopUpAmountMicroUsd / 1_000_000),
  );
  const [threshold, setThreshold] = useState(
    String(wallet.lowBalanceAlertMicroUsd / 1_000_000),
  );
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [paymentRecoveryState, setPaymentRecoveryState] = useState<
    "idle" | "pending" | "failed" | "ready"
  >("idle");
  const paymentRefreshInFlight = useRef(false);
  useEffect(() => {
    setEnabled(wallet.autoTopUpEnabled);
    setTopUp(String(wallet.autoTopUpAmountMicroUsd / 1_000_000));
    setThreshold(String(wallet.lowBalanceAlertMicroUsd / 1_000_000));
  }, [
    wallet.autoTopUpAmountMicroUsd,
    wallet.autoTopUpEnabled,
    wallet.lowBalanceAlertMicroUsd,
  ]);
  const validAmount =
    Number.isSafeInteger(Number(amount)) &&
    Number(amount) >= 5 &&
    Number(amount) <= 10000;
  const money = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
    }).format(value);
  const open = (mode: "setup" | "payment", start = false) => {
    setCheckoutStarted(start);
    setModal(mode);
    setStatus("");
    setPaymentRecoveryState("idle");
  };
  async function saveAutoTopUp() {
    setSaving(true);
    setStatus("");
    try {
      await updateCreditWalletControls({
        data: {
          autoTopUpEnabled: enabled,
          autoTopUpAmountUsd: topUp,
          lowBalanceAlertUsd: threshold,
        },
      });
      await onRefresh();
      setStatus(t("creditsFlow.saved"));
    } catch {
      setStatus(t("creditsFlow.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function refreshPaymentStatus() {
    if (paymentRefreshInFlight.current) return;

    paymentRefreshInFlight.current = true;
    setPaymentRecoveryState("pending");
    try {
      await onRefresh();
      setPaymentRecoveryState("ready");
    } catch {
      setPaymentRecoveryState("failed");
    } finally {
      paymentRefreshInFlight.current = false;
    }
  }
  if (wallet.purchasesEnabled === false) return (
    <section role="status" className="billing-readiness-callout">
      <strong>{t("billing.purchasesDisabledTitle")}</strong>
      <p>{t("billing.purchasesDisabledBody")}</p>
    </section>
  );

  return (
    <>
      <div className="credits-actions-row credits-payment-actions">
        <section className="credits-buy-card">
          <header>
            <h2>{t("creditsFlow.buy")}</h2>
            <label>
              {t("dashboard.billingCreditsUseCrypto")}
              <button
                data-slot="crypto-toggle"
                className={`or-toggle${crypto ? " is-on" : ""}`}
                role="switch"
                aria-checked={crypto}
                aria-label={t("dashboard.billingCreditsUseCrypto")}
                onClick={() => setCrypto(!crypto)}
                type="button"
              />
            </label>
          </header>
          <div className="credits-action-content">
            {crypto ? (
              <>
                <label className="credits-amount-field">
                  {t("creditsFlow.amount")}
                  <input
                    type="number"
                    min={5}
                    max={10000}
                    step={1}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <p className="credits-total">
                  <span>{t("creditsFlow.total")}</span>
                  <strong>{validAmount ? money(Number(amount)) : "—"}</strong>
                </p>
                <button
                  data-slot="credits-primary"
                  className="credits-add-btn"
                  disabled={!validAmount}
                  onClick={() => open("payment", true)}
                  type="button"
                >
                  {t("creditsFlow.purchase")}
                </button>
                <p className="or-field-hint">
                  {t("creditsFlow.cryptoPending")}
                </p>
              </>
            ) : (
              <button
                data-slot="credits-primary"
                className="credits-add-btn"
                onClick={() =>
                  open(paymentMethodConfigured ? "payment" : "setup")
                }
                type="button"
              >
                {t("creditsFlow.add")}
              </button>
            )}
            <div className="credits-buy-links">
              <a href="/dashboard#usage">
                {t("creditsFlow.usage")} <ExternalLink size={13} />
              </a>
              <a href="/redeem">{t("creditsFlow.redeem")}</a>
            </div>
          </div>
        </section>
        <section className="credits-topup-card">
          <header>
            <h2>{t("creditsFlow.auto")}</h2>
          </header>
          <div className="credits-action-content">
            {!paymentMethodConfigured ? (
              <button
                className="credits-method-button"
                data-slot="payment-setup"
                onClick={() => open("setup")}
                type="button"
              >
                {t("creditsFlow.addMethod")}
              </button>
            ) : (
              <>
                <label className="auto-top-up-toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                  />
                  {t("dashboard.billingCreditsAutoTopUpEnable")}
                </label>
                <label className="credits-amount-field">
                  {t("creditsFlow.threshold")}
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={threshold}
                    onChange={(e) => setThreshold(e.target.value)}
                  />
                </label>
                <label className="credits-amount-field">
                  {t("dashboard.billingCreditsAutoTopUpAmount")}
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={topUp}
                    onChange={(e) => setTopUp(e.target.value)}
                  />
                </label>
                <button
                  data-slot="credits-primary"
                  className="credits-add-btn"
                  disabled={saving}
                  onClick={saveAutoTopUp}
                  type="button"
                >
                  {saving
                    ? t("dashboard.billingCreditsSaving")
                    : t("dashboard.billingCreditsSave")}
                </button>
                <button
                  className="credits-text-button"
                  data-slot="payment-setup"
                  onClick={() => open("setup")}
                  type="button"
                >
                  {t("creditsFlow.changeMethod")}
                </button>
              </>
            )}
            <p className="or-field-hint">{t("creditsFlow.autoHint")}</p>
          </div>
        </section>
      </div>
      {status && <p role="status">{status}</p>}
      {paymentRecoveryState !== "idle" && (
        <div
          aria-live="polite"
          data-billing-payment-recovery={paymentRecoveryState}
          role={paymentRecoveryState === "failed" ? "alert" : "status"}
        >
          <p>
            {t(
              paymentRecoveryState === "pending"
                ? "creditsFlow.paymentStatusChecking"
                : paymentRecoveryState === "failed"
                  ? "creditsFlow.paymentStatusFailed"
                  : "creditsFlow.paymentStatusReady",
            )}
          </p>
          {(paymentRecoveryState === "failed" ||
            paymentRecoveryState === "pending") && (
            <button
              data-slot="payment-status-retry"
              disabled={paymentRecoveryState === "pending"}
              onClick={() => void refreshPaymentStatus()}
              type="button"
            >
              {t("creditsFlow.checkPaymentStatus")}
            </button>
          )}
        </div>
      )}
      {modal && (
        <CreditsDialog
          title={t(
            modal === "setup" ? "creditsFlow.addMethod" : "creditsFlow.add",
          )}
          onClose={() => setModal(null)}
        >
          {modal === "payment" && !checkoutStarted ? (
            <div className="credits-checkout-amount">
              <label className="credits-amount-field">
                {t("creditsFlow.amount")}
                <input
                  type="number"
                  min={5}
                  max={10000}
                  step={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <div className="credits-amount-presets">
                {[5, 10, 25, 50, 100].map((value) => (
                  <button
                    data-slot="amount-preset"
                    key={value}
                    aria-pressed={Number(amount) === value}
                    onClick={() => setAmount(String(value))}
                    type="button"
                  >
                    {money(value)}
                  </button>
                ))}
              </div>
              <p className="or-field-hint">{t("creditsFlow.amountRange")}</p>
              <p className="credits-total">
                <span>{t("creditsFlow.total")}</span>
                <strong>{validAmount ? money(Number(amount)) : "—"}</strong>
              </p>
              <button
                data-slot="credits-primary"
                className="credits-add-btn"
                disabled={!validAmount}
                onClick={() => setCheckoutStarted(true)}
                type="button"
              >
                {t("creditsFlow.continue")}
              </button>
            </div>
          ) : (
            <StripeCheckoutForm
              key={`${modal}-${crypto}`}
              onCryptoPurchase={() => {
                setCrypto(true);
                open("payment");
              }}
              onCardSelect={() => setCrypto(false)}
              mode={modal}
              amountUsd={Number(amount)}
              crypto={crypto && modal === "payment"}
              onComplete={() => {
                setModal(null);
                void refreshPaymentStatus();
              }}
            />
          )}
          {modal === "setup" && (
            <label className="credits-one-time">
              {t("creditsFlow.oneTime")}
              <button
                type="button"
                data-slot="one-time-toggle"
                className="or-toggle"
                role="switch"
                aria-checked={false}
                aria-label={t("creditsFlow.oneTime")}
                onClick={() => {
                  setCrypto(false);
                  open("payment");
                }}
              />
            </label>
          )}
        </CreditsDialog>
      )}
    </>
  );
}

export function StripeCheckoutForm({
  mode,
  amountUsd,
  crypto,
  onComplete,
  onCryptoPurchase,
  onCardSelect,
}: {
  mode: "setup" | "payment";
  amountUsd: number;
  crypto: boolean;
  onComplete: () => void;
  onCryptoPurchase?: () => void;
  onCardSelect?: () => void;
}) {
  const { t, locale } = useI18n();
  const mount = useRef<HTMLDivElement>(null);
  const completion = useRef(onComplete);
  completion.current = onComplete;
  const actions = useRef<StripeCheckoutLoadActionsSuccess | null>(null);
  const active = useRef(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [providerError, setProviderError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [canConfirm, setCanConfirm] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [retry, setRetry] = useState(0);
  const [method, setMethod] = useState<PaymentChoice>(
    crypto ? "crypto" : "card",
  );
  const [otherMethod, setOtherMethod] = useState<"cashapp" | "crypto">(
    crypto ? "crypto" : "cashapp",
  );
  useEffect(() => {
    let cancelled = false;
    let element: StripePaymentElement | undefined;
    active.current = true;
    actions.current = null;
    setError("");
    setProviderError("");
    setLoading(true);
    setCanConfirm(false);
    void (async () => {
      const result = await createCreditsCheckout({
        data: { mode, amountUsd: mode === "setup" ? 10 : amountUsd, crypto },
      });
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error ?? "payment_unavailable");
        setLoading(false);
        return;
      }
      if (!result.clientSecret || !result.publishableKey)
        throw new Error("Missing checkout configuration");
      const { loadStripe } = await import("@stripe/stripe-js/pure");
      const stripe = await loadStripe(result.publishableKey, {
        locale: locale === "zh-CN" ? "zh" : "en",
      });
      if (cancelled) return;
      if (!stripe) throw new Error("Stripe failed to load");
      const checkout = stripe.initCheckoutElementsSdk({
        clientSecret: result.clientSecret,
        elementsOptions: {
          appearance: {
            theme: "stripe",
            variables: {
              colorPrimary: "#7c22fa",
              borderRadius: "6px",
              fontFamily: "Arial, sans-serif",
              spacingUnit: "4px",
            },
          },
        },
      });
      const loaded = await checkout.loadActions();
      if (cancelled) return;
      if (loaded.type !== "success") throw new Error("Checkout failed to load");
      actions.current = loaded.actions;
      const session = loaded.actions.getSession();
      setTestMode(!session.livemode);
      setCanConfirm(session.canConfirm);
      checkout.on("change", (next) => {
        if (!cancelled) setCanConfirm(next.canConfirm);
      });
      element = checkout.createPaymentElement({
        layout: "tabs",
        paymentMethodOrder: ["card", "google_pay", "apple_pay", "link"],
        wallets: { googlePay: "auto", applePay: "auto", link: "auto" },
      });
      element.on("ready", () => {
        if (!cancelled) setLoading(false);
      });
      element.on("loaderror", () => {
        if (!cancelled) {
          setError("payment_unavailable");
          setLoading(false);
          setCanConfirm(false);
        }
      });
      if (mount.current) element.mount(mount.current);
    })().catch(() => {
      if (!cancelled) {
        setError("payment_unavailable");
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
      active.current = false;
      actions.current = null;
      element?.destroy();
    };
  }, [mode, amountUsd, crypto, retry, locale]);

  async function confirm() {
    if (!actions.current || submitting.current) return;
    const currentActions = actions.current;
    submitting.current = true;
    setBusy(true);
    setProviderError("");
    try {
      const result = await currentActions.confirm({ redirect: "if_required" });
      if (!active.current || actions.current !== currentActions) return;
      if (result.type === "error") setProviderError(result.error.message);
      else if (result.session.status.type === "complete") completion.current();
    } catch {
      if (active.current) setProviderError(t("creditsFlow.confirmFailed"));
    } finally {
      submitting.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function openSecureCheckout() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setProviderError("");
    try {
      const result = await createCreditsCheckout({
        data: {
          mode,
          amountUsd: mode === "setup" ? 10 : amountUsd,
          crypto: false,
          hosted: true,
        },
      });
      if (!active.current) return;
      if ("url" in result && result.url) window.location.assign(result.url);
      else
        setProviderError(
          t(
            `creditsFlow.${"error" in result ? result.error : "payment_unavailable"}`,
          ),
        );
    } catch {
      if (active.current)
        setProviderError(t("creditsFlow.payment_unavailable"));
    } finally {
      submitting.current = false;
      if (active.current) setBusy(false);
    }
  }

  return (
    <div className={`credits-stripe-form${error ? " has-error" : ""}`}>
      <PaymentMethodSelector
        method={method}
        otherMethod={otherMethod}
        disabled={busy}
        onSelect={(choice) => {
          setMethod(choice);
          setProviderError("");
          if (choice === "card" && crypto) onCardSelect?.();
        }}
        onOther={(choice) => {
          setOtherMethod(choice);
          setMethod(choice);
          setProviderError("");
        }}
      />
      {method === "google_pay" && (
        <div className="credits-selected-method">
          <p>{t("creditsFlow.googlePayHint")}</p>
          <button
            className="credits-add-btn"
            data-slot="credits-primary"
            disabled={busy}
            onClick={() => void openSecureCheckout()}
          >
            {busy ? t("creditsFlow.loading") : t("creditsFlow.secureCheckout")}
          </button>
        </div>
      )}
      {method === "cashapp" && (
        <div className="credits-selected-method" role="status">
          <span className="credits-unavailable">
            {t("creditsFlow.notAvailable")}
          </span>
          <p>{t("creditsFlow.cashAppUnavailable")}</p>
        </div>
      )}
      {method === "crypto" && !crypto && (
        <div className="credits-selected-method">
          <p>{t("creditsFlow.cryptoOneTime")}</p>
          {onCryptoPurchase && (
            <button
              className="credits-add-btn"
              data-slot="credits-primary"
              onClick={onCryptoPurchase}
            >
              {t("creditsFlow.cryptoContinue")}
            </button>
          )}
        </div>
      )}
      <div hidden={method !== "card" && !(method === "crypto" && crypto)}>
        {testMode && (
          <p className="credits-test-mode">{t("creditsFlow.testMode")}</p>
        )}
        {loading && <p role="status">{t("creditsFlow.loading")}</p>}
        {error && (
          <div role="alert">
            <p>{t(`creditsFlow.${error}`)}</p>
            {error === "payment_unavailable" && (
              <button
                className="credits-method-button"
                data-slot="retry-payment"
                onClick={() => setRetry(retry + 1)}
              >
                {t("creditsFlow.retry")}
              </button>
            )}
          </div>
        )}
        <div ref={mount} />
        {!error && !loading && (
          <button
            className="credits-add-btn credits-confirm-button"
            data-slot="credits-primary"
            disabled={!canConfirm || busy}
            onClick={() => void confirm()}
          >
            {busy
              ? t("creditsFlow.loading")
              : t(
                  mode === "setup"
                    ? "creditsFlow.saveMethod"
                    : "creditsFlow.purchase",
                )}
          </button>
        )}
      </div>
      {providerError && <p role="alert">{providerError}</p>}
    </div>
  );
}

type PaymentChoice = "card" | "google_pay" | "cashapp" | "crypto";

function PaymentMethodSelector({
  method,
  otherMethod,
  disabled,
  onSelect,
  onOther,
}: {
  method: PaymentChoice;
  otherMethod: "cashapp" | "crypto";
  disabled: boolean;
  onSelect: (method: PaymentChoice) => void;
  onOther: (method: "cashapp" | "crypto") => void;
}) {
  const { t } = useI18n();
  const labels = {
    card: t("creditsFlow.card"),
    google_pay: "Google Pay",
    cashapp: "Cash App Pay",
    crypto: t("creditsFlow.crypto"),
  };
  return (
    <div
      className="credits-payment-selector"
      role="group"
      aria-label={t("creditsFlow.methods")}
    >
      {(["card", "google_pay", otherMethod] as const).map((choice) => (
        <button
          type="button"
          data-slot="payment-choice"
          key={choice}
          aria-pressed={method === choice}
          disabled={disabled}
          onClick={() => onSelect(choice)}
        >
          <span className="credits-payment-choice-icon" aria-hidden="true">
            {choice === "card" ? (
              <CreditCard size={19} />
            ) : choice === "crypto" ? (
              <Bitcoin size={20} />
            ) : choice === "cashapp" ? (
              <span className="credits-cash-icon">$</span>
            ) : (
              <span className="credits-google-icon">
                <b>G</b> Pay
              </span>
            )}
          </span>
          <span>{labels[choice]}</span>
        </button>
      ))}
      <div className="credits-payment-more">
        <ChevronDown size={18} aria-hidden="true" />
        <select
          aria-label={t("creditsFlow.moreMethods")}
          value={otherMethod}
          disabled={disabled}
          onChange={(event) =>
            onOther(event.target.value === "crypto" ? "crypto" : "cashapp")
          }
        >
          <option value="cashapp">Cash App Pay</option>
          <option value="crypto">{t("creditsFlow.crypto")}</option>
        </select>
      </div>
    </div>
  );
}

export function CreditsDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="credits-payment-dialog"
      ref={ref}
      aria-label={title}
      onCancel={onClose}
    >
      <button
        data-slot="dialog-close"
        className="credits-dialog-close"
        aria-label={t("profileSummary.close")}
        onClick={onClose}
      >
        <X size={18} />
      </button>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}
