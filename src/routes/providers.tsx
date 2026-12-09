import { createFileRoute, Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { ProviderDirectory } from "#/components/providers/ProviderDirectory";
import providerDirectoryStyles from "#/components/providers/provider-directory.css?url";

import { DatasetExportActions } from "#/components/dataset-export-actions";
import { listProviderCatalog } from "#/lib/ai/providers";
import { useI18n } from "#/lib/i18n";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";
import {
  continueToWebPage,
  wantsOpenRouterJson,
} from "#/lib/openrouter-root-negotiation";
import {
  emptyExamplesSearch,
  emptyModelSearch,
  emptyPlaygroundSearch,
  parseProviderDirectorySearch,
  providerCapabilityFilters,
  replaceProviderDirectorySearch,
  type ProviderCapabilityFilter,
} from "#/lib/public-route-search";
import { listProviderStatus } from "#/lib/usage";

export const Route = createFileRoute("/providers")({
  head: () => ({
    links: [
      { rel: "stylesheet", href: providerDirectoryStyles },
      {
        href: "/providers",
        rel: "canonical",
      },
      ...createLocaleAlternateLinks("/providers"),
      {
        href: "/api/v1/providers",
        rel: "alternate",
        title: "WheelRouter Providers API",
        type: "application/json",
      },
      {
        href: "/datasets/providers-daily",
        rel: "alternate",
        title: "WheelRouter Provider Dataset",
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
      {
        title: "WheelRouter Providers",
      },
      {
        name: "description",
        content:
          "Browse AI providers by model coverage, BYOK support, data policy, zero data retention, observed latency, traffic, and health.",
      },
      {
        property: "og:title",
        content: "WheelRouter Providers",
      },
      {
        property: "og:description",
        content:
          "Compare providers by price, model coverage, context window, traffic, latency, BYOK, and data retention policy.",
      },
      {
        property: "og:type",
        content: "website",
      },
      {
        name: "twitter:card",
        content: "summary",
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          description:
            "Searchable AI provider catalog with price, model coverage, latency, traffic, and data policy metadata.",
          isPartOf: {
            "@type": "WebSite",
            name: "WheelRouter",
          },
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: listProviderCatalog().length,
          },
          name: "WheelRouter Providers",
          url: "/providers",
        }),
      },
    ],
  }),
  beforeLoad: async () => ({
    providerStatus: await listProviderStatus(),
  }),
  validateSearch: parseProviderDirectorySearch,
  server: {
    handlers: {
      GET: (context) =>
        handleRootProvidersGet(
          context as unknown as Parameters<typeof handleRootProvidersGet>[0],
        ),
    },
  },
  component: ProvidersPage,
});

async function handleRootProvidersGet({
  next,
  request,
}: {
  next: () => Promise<Response>;
  request: Request;
}) {
  if (!wantsOpenRouterJson(request)) {
    return continueToWebPage(next);
  }

  const { handleProviderListRequest } =
    await import("#/lib/ai/provider-list.server");

  return handleProviderListRequest(request);
}

function ProvidersPage() {
  const { providerStatus } = Route.useRouteContext();
  const search = Route.useSearch();
  return <ProviderDirectory status={providerStatus} initialQuery={search.q} initialCapability={search.capability} initialSource={search.source} initialView={search.view} initialSort={search.sort} initialDirection={search.direction} resources={<GatewayProviderResources />} />;
}

function GatewayProviderResources() {
  const { providerStatus } = Route.useRouteContext();
  const search = Route.useSearch();
  const { t } = useI18n();
  const [capability, setCapability] = useState<ProviderCapabilityFilter>(
    search.capability ?? "all",
  );
  const [query, setQuery] = useState(search.q ?? "");
  const [sort, setSort] = useState<ProviderSort>(
    search.sort === "models" || search.sort === "tokens" ? search.sort : "tokens",
  );
  const providerCatalog = useMemo(() => listProviderCatalog(), []);
  const statusByProvider = useMemo(
    () =>
      new Map<string, (typeof providerStatus)[number]["status"]>(
        providerStatus.map((provider) => [provider.provider, provider.status]),
      ),
    [providerStatus],
  );
  const metricsByProvider = useMemo(
    () =>
      new Map<string, (typeof providerStatus)[number]>(
        providerStatus.map((provider) => [provider.provider, provider]),
      ),
    [providerStatus],
  );
  const summary = useMemo(
    () => buildProviderSummary(providerCatalog, providerStatus),
    [providerCatalog, providerStatus],
  );
  const providers = useMemo(
    () =>
      providerCatalog
        .filter((provider) => matchesProviderCapability(provider, capability))
        .filter((provider) => {
          const normalizedQuery = query.trim().toLowerCase();

          return (
            normalizedQuery.length === 0 ||
            provider.id.includes(normalizedQuery) ||
            provider.name.toLowerCase().includes(normalizedQuery) ||
            provider.description.toLowerCase().includes(normalizedQuery)
          );
        })
        .sort((left, right) =>
          compareProviders(left, right, sort, metricsByProvider),
        ),
    [capability, metricsByProvider, providerCatalog, query, sort],
  );
  const hasActiveFilters =
    capability !== "all" || query.trim().length > 0 || sort !== "tokens";
  const maxVisibleRequests = Math.max(
    ...providers.map((provider) => {
      return metricsByProvider.get(provider.id)?.requests ?? 0;
    }),
    1,
  );
  const maxVisibleTokens = Math.max(
    ...providers.map((provider) => {
      return metricsByProvider.get(provider.id)?.totalTokens ?? 0;
    }),
    1,
  );

  function updateQuery(nextQuery: string) {
    setQuery(nextQuery);
    syncProviderSearch({ capability, q: nextQuery, sort });
  }

  function updateCapability(nextCapability: ProviderCapabilityFilter) {
    setCapability(nextCapability);
    syncProviderSearch({ capability: nextCapability, q: query, sort });
  }

  function updateSort(nextSort: ProviderSort) {
    setSort(nextSort);
    syncProviderSearch({ capability, q: query, sort: nextSort });
  }

  function clearProviderFilters() {
    setCapability("all");
    setQuery("");
    setSort("tokens");
    syncProviderSearch({ capability: "all", q: "", sort: "tokens" });
  }

  return (
    <div className="models-page">
      <section className="docs-hero">
        <p className="eyebrow">{t("providers.eyebrow")}</p>
        <h1>{t("providers.title")}</h1>
        <p className="muted">{t("providers.subtitle")}</p>
        <div className="home-actions hero-compact-actions">
          <Link className="button-link" search={emptyModelSearch} to="/models">
            {t("common.models")}
          </Link>
          <Link
            className="button-link secondary"
            search={emptyCompareSearch}
            to="/compare"
          >
            {t("common.compare")}
          </Link>
          <Link
            className="button-link secondary"
            search={emptyPlaygroundSearch}
            to="/playground"
          >
            {t("common.playground")}
          </Link>
          <Link
            className="button-link secondary"
            search={emptyExamplesSearch}
            to="/examples"
          >
            {t("common.examples")}
          </Link>
          <Link className="button-link secondary" to="/pricing">
            {t("common.pricing")}
          </Link>
          <Link className="button-link secondary" to="/api-reference">
            {t("common.apiReference")}
          </Link>
          <Link className="button-link secondary" to="/status">
            {t("common.status")}
          </Link>
          <Link className="button-link secondary" to="/docs">
            {t("common.docs")}
          </Link>
          <a className="button-link secondary" href="/openapi.json">
            OpenAPI JSON
          </a>
          <a className="button-link secondary" href="/openapi.yaml">
            OpenAPI YAML
          </a>
          <DatasetExportActions
            endpoint="/datasets/providers-daily"
            limit={20}
          />
        </div>
      </section>

      <section className="provider-summary-grid">
        <article>
          <span>{t("providers.summaryProviders")}</span>
          <strong>{summary.providers}</strong>
          <p>{t("providers.summaryProvidersBody")}</p>
        </article>
        <article>
          <span>{t("providers.summaryByok")}</span>
          <strong>{summary.byokReady}</strong>
          <p>{t("providers.summaryByokBody")}</p>
        </article>
        <article>
          <span>{t("providers.summaryRequests")}</span>
          <strong>{summary.completedDayRequests.toLocaleString()}</strong>
          <p>{t("providers.summaryRequestsBody")}</p>
        </article>
        <article>
          <span>{t("providers.summaryTokens")}</span>
          <strong>{formatCompactNumber(summary.completedDayTokens)}</strong>
          <p>{t("providers.summaryTokensBody")}</p>
        </article>
        <article>
          <span>{t("providers.summaryHealthy")}</span>
          <strong>
            {summary.healthy}/{summary.providers}
          </strong>
          <p>{t("providers.summaryHealthyBody")}</p>
        </article>
        <article>
          <span>{t("providers.summaryAvgLatency")}</span>
          <strong>
            {summary.avgLatencyMs === null
              ? t("activity.latencyUnavailable")
              : `${summary.avgLatencyMs}ms`}
          </strong>
          <p>{t("providers.summaryAvgLatencyBody")}</p>
        </article>
      </section>

      <section className="catalog-toolbar" aria-label={t("providers.filters")}>
        <label>
          {t("providers.search")}
          <input
            onChange={(event) => updateQuery(event.currentTarget.value)}
            placeholder={t("providers.searchPlaceholder")}
            type="search"
            value={query}
          />
          <span
            className="catalog-search-hints"
            aria-label={t("providers.searchExamples")}
          >
            {providerSearchExamples.map((example) => (
              <button
                key={example}
                onClick={() => updateQuery(example)}
                type="button"
              >
                {example}
              </button>
            ))}
          </span>
        </label>
        <label>
          {t("providers.capability")}
          <select
            onChange={(event) =>
              updateCapability(event.target.value as ProviderCapabilityFilter)
            }
            value={capability}
          >
            {providerCapabilityFilters.map((item) => (
              <option key={item} value={item}>
                {t(`providers.capability.${item}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("models.sort")}
          <select
            onChange={(event) => updateSort(event.target.value as ProviderSort)}
            value={sort}
          >
            <option value="tokens">{t("providers.sortTokens")}</option>
            <option value="models">{t("providers.sortModels")}</option>
            <option value="input">{t("providers.sortInput")}</option>
            <option value="context">{t("providers.sortContext")}</option>
            <option value="traffic">{t("providers.sortTraffic")}</option>
            <option value="latency">{t("providers.sortLatency")}</option>
          </select>
        </label>
      </section>

      <section className="catalog-filter-summary" aria-live="polite">
        <p>
          {t("providers.filterSummary")
            .replace("{visible}", providers.length.toString())
            .replace("{total}", providerCatalog.length.toString())}
        </p>
        {hasActiveFilters ? (
          <button onClick={clearProviderFilters} type="button">
            {t("providers.clearFilters")}
          </button>
        ) : (
          <span>{t("providers.noActiveFilters")}</span>
        )}
      </section>

      <section className="catalog-list">
        {providers.map((provider) => {
          const status = statusByProvider.get(provider.id) ?? "ready";
          const metrics = metricsByProvider.get(provider.id);
          const requestShare =
            ((metrics?.requests ?? 0) / maxVisibleRequests) * 100;
          const tokenShare =
            ((metrics?.totalTokens ?? 0) / maxVisibleTokens) * 100;

          return (
            <article className="catalog-row provider-row" key={provider.id}>
              <div>
                <p className="eyebrow">{t("providers.provider")}</p>
                <h2>{provider.name}</h2>
                <span className={`status-pill compact ${status}`}>
                  {t(`status.${status}`)}
                </span>
                <p className="muted">{provider.description}</p>
                <div className="provider-traffic">
                  <div>
                    <span>{t("providers.tokenShare")}</span>
                    <strong>{tokenShare.toFixed(0)}%</strong>
                  </div>
                  <div
                    aria-hidden="true"
                    className="provider-traffic-bar"
                    style={shareBarStyle(tokenShare)}
                  />
                </div>
                <div className="provider-traffic secondary">
                  <div>
                    <span>{t("providers.requestShare")}</span>
                    <strong>{requestShare.toFixed(0)}%</strong>
                  </div>
                  <div
                    aria-hidden="true"
                    className="provider-traffic-bar"
                    style={shareBarStyle(requestShare)}
                  />
                </div>
                <div className="provider-card-actions">
                  <Link
                    className="model-detail-link"
                    search={modelSearchForProvider(provider.id)}
                    to="/models"
                  >
                    {t("providers.viewModels")}
                  </Link>
                  <Link
                    className="model-detail-link secondary"
                    search={modelSearchForProvider(provider.id)}
                    to="/models"
                  >
                    {t("providers.endpointPreflight")}
                  </Link>
                  <Link
                    className="model-detail-link secondary"
                    params={{ provider: provider.id }}
                    to="/providers/$provider"
                  >
                    {t("providers.viewProvider")}
                  </Link>
                </div>
              </div>

              <dl>
                <div>
                  <dt>{t("providers.models")}</dt>
                  <dd>{provider.modelCount}</dd>
                </div>
                <div>
                  <dt>{t("providers.inputFrom")}</dt>
                  <dd>${provider.inputPriceMinUsd}/M</dd>
                </div>
                <div>
                  <dt>{t("providers.outputTo")}</dt>
                  <dd>${provider.outputPriceMaxUsd}/M</dd>
                </div>
                <div>
                  <dt>{t("providers.contextMax")}</dt>
                  <dd>{provider.contextWindowMax.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{t("providers.completedDayTokens")}</dt>
                  <dd>{formatCompactNumber(metrics?.totalTokens ?? 0)}</dd>
                </div>
                <div>
                  <dt>{t("providers.completedDayRequests")}</dt>
                  <dd>{(metrics?.requests ?? 0).toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{t("rankings.avgLatency")}</dt>
                  <dd>
                    {metrics?.avgLatencyMs == null
                      ? t("activity.latencyUnavailable")
                      : `${metrics.avgLatencyMs}ms`}
                  </dd>
                </div>
                <div>
                  <dt>{t("rankings.errorRate")}</dt>
                  <dd>{((metrics?.errorRate ?? 0) * 100).toFixed(1)}%</dd>
                </div>
              </dl>

              <div className="provider-feature-grid">
                <span>{provider.regions.join(", ")}</span>
                <span>{t(`providers.policy.${provider.dataPolicy}`)}</span>
                <span>
                  {provider.features.streaming
                    ? t("providers.streaming")
                    : t("providers.noStreaming")}
                </span>
                <span>
                  {provider.features.byok
                    ? t("providers.byok")
                    : t("providers.byokSoon")}
                </span>
                <span>
                  {provider.features.sharedCredits
                    ? t("providers.sharedCredits")
                    : t("providers.sharedCreditsPlanned")}
                </span>
                <span>
                  {provider.features.structuredOutputs
                    ? t("providers.structured")
                    : t("providers.structuredPlanned")}
                </span>
                <span>
                  {provider.features.tools
                    ? t("providers.tools")
                    : t("providers.noTools")}
                </span>
                <span>
                  {provider.features.zeroDataRetention
                    ? t("providers.zdr")
                    : t("providers.zdrPlanned")}
                </span>
                <span>
                  {provider.dataPolicy === "standard"
                    ? t("providers.trainingUnknown")
                    : t("providers.noTrainingPolicy")}
                </span>
              </div>
            </article>
          );
        })}
        {providers.length === 0 ? (
          <article className="catalog-empty">
            <p className="eyebrow">{t("providers.emptyEyebrow")}</p>
            <h2>{t("providers.emptyTitle")}</h2>
            <p className="muted">
              {query.trim().length > 0
                ? t("providers.emptyWithQuery").replace("{query}", query.trim())
                : t("providers.emptyBody")}
            </p>
            <div className="home-actions">
              <button
                className="button-link"
                onClick={clearProviderFilters}
                type="button"
              >
                {t("providers.clearFilters")}
              </button>
              <Link
                className="button-link secondary"
                search={emptyModelSearch}
                to="/models"
              >
                {t("common.models")}
              </Link>
              <Link className="button-link secondary" to="/status">
                {t("common.status")}
              </Link>
            </div>
          </article>
        ) : null}
      </section>
    </div>
  );
}

const providerSearchExamples = ["openai", "gemini", "anthropic", "zdr"];
type ProviderSort =
  | "tokens"
  | "models"
  | "input"
  | "context"
  | "traffic"
  | "latency";
type ProviderCatalogRow = ReturnType<typeof listProviderCatalog>[number];
type ProviderStatusRow = Awaited<ReturnType<typeof listProviderStatus>>[number];

const emptyCompareSearch = {
  models: undefined,
};

function modelSearchForProvider(provider: string) {
  // Keep provider discovery connected to the model catalog so users can move
  // from routing policy to concrete model choices without rebuilding filters.
  return {
    ...emptyModelSearch,
    provider,
  };
}

function syncProviderSearch(filters: {
  capability: ProviderCapabilityFilter;
  q: string;
  sort: ProviderSort;
}) {
  if (typeof window === "undefined") {
    return;
  }

  const current = parseProviderDirectorySearch(
    Object.fromEntries(new URLSearchParams(window.location.search)),
  );
  replaceProviderDirectorySearch({
    ...current,
    capability: filters.capability,
    q: filters.q,
    // The reference directory and legacy resource view have different sort
    // schemas. Publish only their shared, validated sort values.
    sort: filters.sort === "models" ? "models" : undefined,
  });
}

function matchesProviderCapability(
  provider: ProviderCatalogRow,
  filter: ProviderCapabilityFilter,
) {
  switch (filter) {
    case "byok":
      return provider.features.byok;
    case "streaming":
      return provider.features.streaming;
    case "structured":
      return provider.features.structuredOutputs;
    case "zdr":
      return provider.features.zeroDataRetention;
    case "noTraining":
      return provider.dataPolicy !== "standard";
    case "all":
    default:
      return true;
  }
}

function buildProviderSummary(
  providers: Array<ProviderCatalogRow>,
  providerStatus: Array<ProviderStatusRow>,
) {
  const completedDayRequests = providerStatus.reduce(
    (sum, provider) => sum + provider.requests,
    0,
  );
  const completedDayTokens = providerStatus.reduce(
    (sum, provider) => sum + provider.totalTokens,
    0,
  );
  const latencyProviders = providerStatus.filter(
    (provider) => provider.avgLatencyMs !== null,
  );
  const latencyRequests = latencyProviders.reduce(
    (sum, provider) => sum + provider.requests,
    0,
  );
  const weightedLatency =
    latencyRequests > 0
      ? Math.round(
          latencyProviders.reduce(
            (sum, provider) =>
              sum + provider.avgLatencyMs! * provider.requests,
            0,
          ) / latencyRequests,
        )
      : null;

  // Public provider numbers are derived from our registry plus observed gateway
  // health. This mirrors OpenRouter's provider discovery shape without copying
  // or inventing external traffic, token, or uptime figures.
  return {
    avgLatencyMs: weightedLatency,
    byokReady: providers.filter((provider) => provider.features.byok).length,
    healthy: providerStatus.filter((provider) => provider.status === "healthy")
      .length,
    providers: providers.length,
    completedDayRequests,
    completedDayTokens,
  };
}

function compareProviders(
  left: ProviderCatalogRow,
  right: ProviderCatalogRow,
  sort: ProviderSort,
  metricsByProvider: Map<string, ProviderStatusRow>,
) {
  switch (sort) {
    case "tokens":
      return (
        (metricsByProvider.get(right.id)?.totalTokens ?? 0) -
        (metricsByProvider.get(left.id)?.totalTokens ?? 0)
      );
    case "input":
      return left.inputPriceMinUsd - right.inputPriceMinUsd;
    case "context":
      return right.contextWindowMax - left.contextWindowMax;
    case "traffic":
      return (
        (metricsByProvider.get(right.id)?.requests ?? 0) -
        (metricsByProvider.get(left.id)?.requests ?? 0)
      );
    case "latency":
      return (
        (metricsByProvider.get(left.id)?.avgLatencyMs ??
          Number.MAX_SAFE_INTEGER) -
        (metricsByProvider.get(right.id)?.avgLatencyMs ??
          Number.MAX_SAFE_INTEGER)
      );
    case "models":
    default:
      return right.modelCount - left.modelCount;
  }
}

function shareBarStyle(share: number) {
  return {
    "--share": `${Math.max(4, Math.min(100, share))}%`,
  } as CSSProperties & {
    "--share": string;
  };
}

function formatCompactNumber(value: number) {
  return new Intl.NumberFormat("en", {
    compactDisplay: "short",
    maximumFractionDigits: value >= 1_000 ? 1 : 0,
    notation: "compact",
  }).format(value);
}
