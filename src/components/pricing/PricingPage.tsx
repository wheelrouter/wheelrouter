import { Check, ChevronDown, X } from "lucide-react";
import { gatewayModels } from "#/lib/ai/models";
import { gatewayProviders } from "#/lib/ai/providers";
import { CREDIT_TOPUP_PRESETS_USD } from "#/lib/billing-config";
import {
  BYOK_FREE_MONTHLY_REQUESTS,
  BYOK_PLATFORM_FEE_RATE,
} from "#/lib/byok-platform-fee";
import { useI18n } from "#/lib/i18n";
import { pricingCopy } from "./pricing-copy";

type PriceCell = boolean | string;
type PriceRow = {
  key: string;
  label: string;
  free: PriceCell;
  payg: PriceCell;
  href?: string;
};

export function PricingPage() {
  const { locale, t } = useI18n();
  const copy = pricingCopy[locale];
  // AUTO_ROUTER_MODEL is separate from this registry and is not a free model.
  const models = gatewayModels;
  const freeModels = models.filter(
    (model) =>
      model.pricing.inputPerMillionUsd === 0 &&
      model.pricing.outputPerMillionUsd === 0,
  );
  const providers = gatewayProviders;
  const count = new Intl.NumberFormat(locale).format(
    BYOK_FREE_MONTHLY_REQUESTS,
  );
  const fee = String(BYOK_PLATFORM_FEE_RATE * 100);
  const fill = (text: string) =>
    text
      .replaceAll("{count}", count)
      .replaceAll("{fee}", fee)
      .replaceAll(
        "{packs}",
        CREDIT_TOPUP_PRESETS_USD.map((amount) => `$${amount}`).join(" / "),
      );
  const href = (path: string) => {
    const [pathname, hash] = path.split("#");
    return `${pathname}?locale=${locale}${hash ? `#${hash}` : ""}`;
  };
  const rows: PriceRow[] = [
    {
      key: "fees",
      label: copy.platformFees,
      free: copy.notApplicable,
      payg: copy.noAdditionalFee,
      href: "#billing",
    },
    {
      key: "models",
      label: copy.models,
      free: `${freeModels.length} ${copy.freeModelSuffix}`,
      payg: `${models.length} ${copy.modelSuffix}`,
      href: "/models",
    },
    {
      key: "providers",
      label: copy.providers,
      free: `${new Set(freeModels.map((model) => model.provider)).size} ${copy.providerSuffix}`,
      payg: `${providers.length} ${copy.providerSuffix}`,
      href: "/providers",
    },
    { key: "chat", label: copy.chat, free: true, payg: true, href: "/chat" },
    {
      key: "activity",
      label: copy.activity,
      free: true,
      payg: true,
      href: "/dashboard#usage",
    },
    {
      key: "routing",
      label: copy.routing,
      free: true,
      payg: true,
      href: "/dashboard#router-sim",
    },
    {
      key: "budgets",
      label: copy.budgets,
      free: true,
      payg: true,
      href: "/dashboard#workspaces",
    },
    {
      key: "caching",
      label: copy.caching,
      free: copy.providerDependent,
      payg: copy.providerDependent,
      href: "#models-faq",
    },
    {
      key: "management",
      label: copy.management,
      free: true,
      payg: true,
      href: "/dashboard#mgmt-keys",
    },
    {
      key: "admin",
      label: copy.admin,
      free: copy.accountControls,
      payg: copy.accountControls,
      href: "/enterprise",
    },
    {
      key: "dataPolicy",
      label: copy.dataPolicy,
      free: copy.providerDependent,
      payg: copy.providerDependent,
      href: "/dashboard#privacy",
    },
    { key: "eu", label: copy.eu, free: false, payg: false },
    { key: "us", label: copy.us, free: false, payg: false },
    {
      key: "workspaces",
      label: copy.workspaces,
      free: copy.noPublishedLimit,
      payg: copy.noPublishedLimit,
    },
    { key: "dpa", label: copy.dpa, free: false, payg: false },
    { key: "policy", label: copy.policy, free: false, payg: false },
    { key: "sso", label: copy.sso, free: false, payg: false },
    { key: "sla", label: copy.sla, free: false, payg: false },
    {
      key: "payment",
      label: copy.payment,
      free: copy.notApplicable,
      payg: copy.supportedMethods,
      href: "/dashboard#credits",
    },
    {
      key: "byok",
      label: copy.byok,
      free: fill(copy.byokAllowance),
      payg: fill(copy.byokAllowance),
      href: "/dashboard#byok",
    },
    {
      key: "limits",
      label: copy.limits,
      free: copy.configured,
      payg: copy.configured,
      href: "#usage-faq",
    },
    {
      key: "support",
      label: copy.support,
      free: copy.docs,
      payg: copy.docs,
      href: "/support",
    },
  ];
  function cell(value: PriceCell) {
    return typeof value === "boolean" ? (
      <span
        className={`price-availability ${value ? "price-yes" : "price-no"}`}
      >
        {value ? (
          <Check size={17} aria-hidden="true" />
        ) : (
          <X size={17} aria-hidden="true" />
        )}
        <span className="sr-only">{value ? copy.included : copy.excluded}</span>
      </span>
    ) : (
      <span>{value}</span>
    );
  }
  return (
    <main className="price-page">
      <header className="price-hero">
        <h1>{copy.title}</h1>
        <p>{copy.subtitle}</p>
        <div className="price-actions">
          <a className="price-primary" href={href("/register")}>
            {copy.getStarted}
          </a>
          <a className="price-secondary" href={href("/enterprise")}>
            {copy.talkSales}
          </a>
        </div>
      </header>
      <section className="price-comparison" aria-label={copy.title}>
        <div
          className="price-table-scroll"
          tabIndex={0}
          role="region"
          aria-label={copy.feature}
        >
          <table className="price-table">
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">{copy.feature}</span>
                </th>
                <th scope="col">{copy.free}</th>
                <th scope="col" className="price-payg">
                  {copy.payg}
                </th>
                <th scope="col">
                  {copy.business}
                  <span className="price-unavailable">{copy.notOffered}</span>
                </th>
                <th scope="col">
                  {copy.enterprise}
                  <span className="price-unavailable">{copy.notOffered}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} data-pricing-feature={row.key} id={row.key === "byok" ? "byok" : undefined}>
                  <th scope="row">
                    {row.label}
                    {row.href && (
                      <a
                        href={
                          row.href.startsWith("#") ? row.href : href(row.href)
                        }
                      >
                        {row.key === "models"
                          ? copy.viewModels
                          : row.key === "providers"
                            ? copy.viewProviders
                            : copy.learnMore}
                      </a>
                    )}
                  </th>
                  <td>{cell(row.free)}</td>
                  <td className="price-payg">{cell(row.payg)}</td>
                  <td className="price-future">
                    <span aria-label={copy.notOffered}>—</span>
                  </td>
                  <td className="price-future">
                    <span aria-label={copy.notOffered}>—</span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">
                  <span className="sr-only">{copy.getStarted}</span>
                </th>
                <td>
                  <a className="price-secondary" href={href("/register")}>
                    {copy.freeCta}
                  </a>
                </td>
                <td className="price-payg">
                  <a
                    className="price-primary"
                    href={href("/dashboard#credits")}
                  >
                    {copy.paygCta}
                  </a>
                </td>
                <td>
                  <a className="price-secondary" href={href("/enterprise")}>
                    {copy.salesCta}
                  </a>
                </td>
                <td>
                  <a className="price-secondary" href={href("/enterprise")}>
                    {copy.salesCta}
                  </a>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="price-catalog-note">{copy.footnote}</p>
      </section>
      <section className="price-faq" aria-labelledby="price-faq-title">
        <h2 id="price-faq-title">{copy.faq}</h2>
        {copy.groups.map((group) => (
          <section
            key={group.id}
            className="price-faq-group"
            id={group.id === "billing" ? "billing" : `${group.id}-faq`}
            aria-labelledby={`price-group-${group.id}`}
          >
            <h3 id={`price-group-${group.id}`}>{group.title}</h3>
            <div>
              {group.items.map(([question, answer]) => (
                <details key={question}>
                  <summary>
                    {question}
                    <ChevronDown size={17} aria-hidden="true" />
                  </summary>
                  <p>{fill(answer)}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </section>
      <section className="price-final">
        <h2>{copy.final}</h2>
        <p>{copy.finalBody}</p>
        <div className="price-actions">
          <a className="price-primary" href={href("/register")}>
            {copy.signup}
          </a>
          <a className="price-secondary" href={href("/enterprise")}>
            {copy.talkSales}
          </a>
        </div>
        <nav aria-label={copy.docs}>
          <a href={href("/docs")}>{copy.docs}</a>
          <a href="/api/v1/models">{copy.models}</a>
          <a href={href("/playground")}>{t("common.playground")}</a>
          <a href={href("/examples")}>{t("common.examples")}</a>
          <a href={href("/api-reference")}>{t("common.apiReference")}</a>
          <a href="/openapi.json">OpenAPI JSON</a>
          <a href="/openapi.yaml">OpenAPI YAML</a>
        </nav>
      </section>
    </main>
  );
}
