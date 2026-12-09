import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { getCurrentSession } from "#/lib/session";
import { redeemCreditPromo } from "#/lib/credit-promo";
import { useI18n } from "#/lib/i18n";
export const Route = createFileRoute("/redeem")({
  beforeLoad: async () => {
    const session = await getCurrentSession();
    if (!session) throw redirect({ to: "/login" });
    return { session };
  },
  component: RedeemPage,
});
function RedeemPage() {
  const { session } = Route.useRouteContext();
  const { t, locale } = useI18n();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  return (
    <div className="site-shell">
      <main className="credits-redeem-page">
        <p className="eyebrow">{t("creditsFlow.startBuilding")}</p>
        <h1>{t("creditsFlow.redeemTitle")}</h1>
        <p>{t("creditsFlow.redeemBody")}</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMessage("");
            try {
              const result = await redeemCreditPromo({ data: { code } });
              if ("error" in result)
                setMessage(t(`creditsFlow.${result.error}`));
              else {
                setDone(true);
                setMessage(
                  t("creditsFlow.redeemed").replace(
                    "{amount}",
                    new Intl.NumberFormat(locale, {
                      style: "currency",
                      currency: "USD",
                    }).format(result.amountMicroUsd / 1_000_000),
                  ),
                );
              }
            } catch {
              setMessage(t("creditsFlow.invalidPromo"));
            } finally {
              setBusy(false);
            }
          }}
        >
          <input
            aria-label={t("creditsFlow.promoCode")}
            placeholder="ABCDEFGH"
            autoComplete="off"
            minLength={8}
            maxLength={128}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            disabled={done}
          />
          <label>
            {t("creditsFlow.recipient")}
            <span className="credits-promo-recipient">
              {t("accountMenu.personal")} · {session.user.email}
            </span>
          </label>
          <button
            data-slot="credits-primary"
            className="credits-add-btn"
            disabled={busy || code.trim().length < 8 || done}
          >
            {t("creditsFlow.redeemButton")}
          </button>
        </form>
        {message && <p role="status">{message}</p>}
        {done && <a href="/dashboard#credits">{t("creditsFlow.back")}</a>}
      </main>
    </div>
  );
}
