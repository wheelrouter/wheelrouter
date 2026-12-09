import {
  createFileRoute,
  Link,
  Outlet,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  ChevronDown,
  List,
  Scale,
  Search,
  Table2,
  Star,
  Info,
  Layers,
  Type,
  Image,
  Video,
  Mic,
  AudioLines,
  Boxes,
  Speech,
  LogIn,
  Gift,
  Cpu,
  CircleDollarSign,
  Shapes,
  Tags,
  Code,
  FlaskConical,
  ShieldCheck,
  Globe,
  Calendar,
  Copy,
} from "lucide-react";

import {
  parseCallableModelCatalogSnapshot,
  readEvidenceBackedEligibleModels,
} from "#/lib/ai/callable-model-catalog";
import { authClient } from "#/lib/auth-client";
import {
  findGatewayModel,
  gatewayModels,
  getModelPath,
  type GatewayModel,
  type ProviderId,
} from "#/lib/ai/models";
import {
  buildUnifiedModelCatalog,
  formatUnifiedModelCatalogPrice,
  type UnifiedModelCatalogRow,
} from "#/lib/ai/unified-model-catalog";
import { gatewayProviders } from "#/lib/ai/providers";
import { useI18n } from "#/lib/i18n";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";
import {
  parseOpenRouterDiscoverySnapshot,
  type OpenRouterDiscoverySnapshot,
} from "#/lib/openrouter-discovery-catalog";
import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";
import {
  continueToWebPage,
  wantsOpenRouterJson,
} from "#/lib/openrouter-root-negotiation";
import {
  createPlaygroundSearch,
  emptyExamplesSearch,
  emptyModelSearch,
  emptyProviderSearch,
  replaceModelDirectorySearch,
} from "#/lib/public-route-search";
import modelsReferenceCss from "#/components/models/models-reference.css?url";
import { listProviderStatus } from "#/lib/usage";

export const Route = createFileRoute("/models")({
  head: ({ matches }) =>
    matches.some((match) => match.pathname.startsWith("/models/"))
      ? { links: [{ rel: "stylesheet", href: modelsReferenceCss }] }
      : {
          links: [
            { rel: "stylesheet", href: modelsReferenceCss },
            {
              href: "/models",
              rel: "canonical",
            },
            ...createLocaleAlternateLinks("/models"),
            {
              href: "/api/v1/models",
              rel: "alternate",
              title: "WheelRouter Models API",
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
              title: "WheelRouter Models",
            },
            {
              name: "description",
              content:
                "Browse model pricing, context windows, modalities, provider routing, BYOK, and zero data retention support.",
            },
            {
              property: "og:title",
              content: "WheelRouter Models",
            },
            {
              property: "og:description",
              content:
                "Search and compare models by provider, pricing, context window, modalities, and routing capabilities.",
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
                  "Searchable AI model catalog with pricing, context windows, modalities, providers, and routing capabilities.",
                isPartOf: {
                  "@type": "WebSite",
                  name: "WheelRouter",
                },
                mainEntity: {
                  "@type": "ItemList",
                  numberOfItems: gatewayModels.length,
                },
                name: "WheelRouter Models",
                url: "/models",
              }),
            },
          ],
        },
  beforeLoad: async () => ({
    providerStatus: await listProviderStatus(),
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    capability: parseModelCapabilitySearch(search.capability),
    max_input_price: parseModelNumberSearch(search.max_input_price),
    max_output_price: parseModelNumberSearch(search.max_output_price),
    min_context: parseModelIntegerSearch(search.min_context),
    provider: parseModelProviderSearch(search.provider),
    q: parseSearchString(search.q),
    sort: parseModelSortSearch(search.sort),
  }),
  server: {
    handlers: {
      GET: (context) =>
        handleRootModelsGet(
          context as unknown as Parameters<typeof handleRootModelsGet>[0],
        ),
    },
  },
  component: ModelsPage,
});

async function handleRootModelsGet({
  next,
  request,
}: {
  next: () => Promise<Response>;
  request: Request;
}) {
  if (!wantsOpenRouterJson(request)) {
    return continueToWebPage(next);
  }

  const { handleOpenRouterModelListRequest } =
    await import("#/lib/ai/model-list.server");

  return handleOpenRouterModelListRequest(request);
}

function ModelsPage() {
  const providerStatus = Route.useRouteContext().providerStatus ?? [];
  const search = Route.useSearch();
  const { t } = useI18n();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const isModelChildRoute = useRouterState({
    select: (state) =>
      state.matches.some(
        (match) =>
          match.routeId === "/models/$provider/$model" ||
          match.routeId === "/models/reference",
      ),
  });
  const [capability, setCapability] = useState<ModelCapabilityFilter>(
    search.capability ?? "all",
  );
  const [maxInputPrice, setMaxInputPrice] = useState(
    search.max_input_price?.toString() ?? "",
  );
  const [maxOutputPrice, setMaxOutputPrice] = useState(
    search.max_output_price?.toString() ?? "",
  );
  const [minContext, setMinContext] = useState(
    search.min_context?.toString() ?? "",
  );
  const [provider, setProvider] = useState(search.provider ?? "all");
  const [query, setQuery] = useState(search.q ?? "");
  const [selectedCompareIds, setSelectedCompareIds] = useState<Array<string>>(
    [],
  );
  const [sort, setSort] = useState<ModelSort>(search.sort ?? "input");
  const [catalogView, setCatalogView] = useState<"all" | "callable">(
    "callable",
  );
  const [callableModels, setCallableModels] = useState<Array<GatewayModel>>([]);
  const [callableStatus, setCallableStatus] = useState<
    "loading" | "ready" | "unavailable"
  >("loading");
  useEffect(() => {
    let cancelled = false;
    setCallableModels([]);
    if (sessionPending) {
      setCallableStatus("loading");
      return () => {
        cancelled = true;
      };
    }
    if (!session) {
      setCallableStatus("unavailable");
      return () => {
        cancelled = true;
      };
    }
    setCallableStatus("loading");

    void fetch("/api/models/callable", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Catalog failed: ${response.status}`);
        return parseCallableModelCatalogSnapshot(await response.json());
      })
      .then((snapshot) => {
        const eligibleModels = readEvidenceBackedEligibleModels(snapshot);
        if (!eligibleModels) {
          throw new Error("Workspace eligibility evidence is missing.");
        }
        if (!cancelled) {
          setCallableModels(eligibleModels);
          setCallableStatus("ready");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCallableModels([]);
          setCallableStatus("unavailable");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [session, sessionPending]);
  // Output-modality quick filter (OpenRouter-style chips with live counts).
  const [outputModality, setOutputModality] = useState<string>("all");
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});
  const toggleSection = (key: string) =>
    setCollapsedSections((current) => ({ ...current, [key]: !current[key] }));
  const modalityCounts = useMemo(() => {
    const mods = ["text", "image", "embeddings", "audio"] as const;
    return mods.map((mod) => ({
      mod,
      count: callableModels.filter((model) =>
        (model.capabilities.output as ReadonlyArray<string>).includes(mod),
      ).length,
    }));
  }, [callableModels]);
  const [inputModality, setInputModality] = useState<string>("all");
  const inputModalityCounts = useMemo(() => {
    const mods = ["text", "image", "file"] as const;
    return mods.map((mod) => ({
      mod,
      count: callableModels.filter((model) =>
        (model.capabilities.input as ReadonlyArray<string>).includes(mod),
      ).length,
    }));
  }, [callableModels]);
  const [category, setCategory] = useState<string>("all");
  const categoryCounts = useMemo(() => {
    const cats = ["reasoning", "coding", "multimodal", "fast", "text"] as const;
    return cats
      .map((cat) => ({
        cat,
        count: callableModels.filter((model) =>
          (model.categories as ReadonlyArray<string>).includes(cat),
        ).length,
      }))
      .filter((entry) => entry.count > 0);
  }, [callableModels]);
  const [supportedParam, setSupportedParam] = useState<string>("all");
  const supportedParamCounts = useMemo(() => {
    const params = [
      "tools",
      "structured_outputs",
      "reasoning",
      "response_format",
    ] as const;
    return params
      .map((param) => ({
        param,
        count: callableModels.filter((model) =>
          (model.supportedParameters as ReadonlyArray<string>).includes(param),
        ).length,
      }))
      .filter((entry) => entry.count > 0);
  }, [callableModels]);
  const providers = Array.from(
    new Set(callableModels.map((model) => model.provider)),
  );
  const modelSummary = useMemo(
    () => buildModelSummary(callableModels),
    [callableModels],
  );
  const providerStatusByName = useMemo(
    () =>
      new Map<string, (typeof providerStatus)[number]["status"]>(
        providerStatus.map((provider) => [provider.provider, provider.status]),
      ),
    [providerStatus],
  );
  const providerMetricsByName = useMemo(
    () =>
      new Map<string, (typeof providerStatus)[number]>(
        providerStatus.map((provider) => [provider.provider, provider]),
      ),
    [providerStatus],
  );
  const visibleModels = useMemo(() => {
    const maxInput = readOptionalNumberFilter(maxInputPrice);
    const maxOutput = readOptionalNumberFilter(maxOutputPrice);
    const minContextTokens = readOptionalPositiveIntegerFilter(minContext);

    return [...callableModels]
      .filter((model) => provider === "all" || model.provider === provider)
      .filter((model) => matchesCapabilityFilter(model, capability))
      .filter(
        (model) =>
          outputModality === "all" ||
          (model.capabilities.output as ReadonlyArray<string>).includes(
            outputModality,
          ),
      )
      .filter(
        (model) =>
          inputModality === "all" ||
          (model.capabilities.input as ReadonlyArray<string>).includes(
            inputModality,
          ),
      )
      .filter(
        (model) =>
          category === "all" ||
          (model.categories as ReadonlyArray<string>).includes(category),
      )
      .filter(
        (model) =>
          supportedParam === "all" ||
          (model.supportedParameters as ReadonlyArray<string>).includes(
            supportedParam,
          ),
      )
      .filter(
        (model) =>
          maxInput === undefined ||
          model.pricing.inputPerMillionUsd <= maxInput,
      )
      .filter(
        (model) =>
          maxOutput === undefined ||
          model.pricing.outputPerMillionUsd <= maxOutput,
      )
      .filter(
        (model) =>
          minContextTokens === undefined ||
          model.capabilities.contextWindow >= minContextTokens,
      )
      .filter((model) => {
        const search = query.trim().toLowerCase();

        return (
          !search ||
          model.id.toLowerCase().includes(search) ||
          model.name.toLowerCase().includes(search) ||
          model.upstreamModel.toLowerCase().includes(search)
        );
      })
      .sort((left, right) => {
        switch (sort) {
          case "output":
            return (
              left.pricing.outputPerMillionUsd -
              right.pricing.outputPerMillionUsd
            );
          case "context":
            return (
              right.capabilities.contextWindow - left.capabilities.contextWindow
            );
          case "latency":
            return (
              (providerMetricsByName.get(left.provider)?.avgLatencyMs ??
                Number.MAX_SAFE_INTEGER) -
              (providerMetricsByName.get(right.provider)?.avgLatencyMs ??
                Number.MAX_SAFE_INTEGER)
            );
          case "errors":
            return (
              (providerMetricsByName.get(left.provider)?.errorRate ??
                Number.MAX_SAFE_INTEGER) -
              (providerMetricsByName.get(right.provider)?.errorRate ??
                Number.MAX_SAFE_INTEGER)
            );
          default:
            return (
              left.pricing.inputPerMillionUsd - right.pricing.inputPerMillionUsd
            );
        }
      });
  }, [
    capability,
    callableModels,
    maxInputPrice,
    maxOutputPrice,
    category,
    inputModality,
    minContext,
    outputModality,
    provider,
    supportedParam,
    providerMetricsByName,
    query,
    sort,
  ]);
  const hasActiveFilters =
    capability !== "all" ||
    maxInputPrice.trim().length > 0 ||
    maxOutputPrice.trim().length > 0 ||
    minContext.trim().length > 0 ||
    provider !== "all" ||
    query.trim().length > 0 ||
    sort !== "input";

  function updateQuery(nextQuery: string) {
    setQuery(nextQuery);
    syncModelSearch({
      capability,
      maxInputPrice,
      maxOutputPrice,
      minContext,
      provider,
      q: nextQuery,
      sort,
    });
  }

  function updateProvider(nextProvider: string) {
    setProvider(nextProvider);
    syncModelSearch({
      capability,
      maxInputPrice,
      maxOutputPrice,
      minContext,
      provider: nextProvider,
      q: query,
      sort,
    });
  }

  function updateCapability(nextCapability: ModelCapabilityFilter) {
    setCapability(nextCapability);
    syncModelSearch({
      capability: nextCapability,
      maxInputPrice,
      maxOutputPrice,
      minContext,
      provider,
      q: query,
      sort,
    });
  }

  function updateSort(nextSort: ModelSort) {
    setSort(nextSort);
    syncModelSearch({
      capability,
      maxInputPrice,
      maxOutputPrice,
      minContext,
      provider,
      q: query,
      sort: nextSort,
    });
  }

  function updatePriceAndContextFilters(nextFilters: {
    maxInputPrice?: string;
    maxOutputPrice?: string;
    minContext?: string;
  }) {
    const nextMaxInputPrice = nextFilters.maxInputPrice ?? maxInputPrice;
    const nextMaxOutputPrice = nextFilters.maxOutputPrice ?? maxOutputPrice;
    const nextMinContext = nextFilters.minContext ?? minContext;

    setMaxInputPrice(nextMaxInputPrice);
    setMaxOutputPrice(nextMaxOutputPrice);
    setMinContext(nextMinContext);
    syncModelSearch({
      capability,
      maxInputPrice: nextMaxInputPrice,
      maxOutputPrice: nextMaxOutputPrice,
      minContext: nextMinContext,
      provider,
      q: query,
      sort,
    });
  }

  function clearFilters() {
    setCapability("all");
    setMaxInputPrice("");
    setMaxOutputPrice("");
    setMinContext("");
    setProvider("all");
    setQuery("");
    setSort("input");
    syncModelSearch({
      capability: "all",
      maxInputPrice: "",
      maxOutputPrice: "",
      minContext: "",
      provider: "all",
      q: "",
      sort: "input",
    });
  }

  function applyQuickFilter(filter: ModelQuickFilter) {
    const nextCapability = filter.capability ?? capability;
    const nextMaxInputPrice = filter.maxInputPrice ?? maxInputPrice;
    const nextMaxOutputPrice = filter.maxOutputPrice ?? maxOutputPrice;
    const nextMinContext = filter.minContext ?? minContext;
    const nextSort = filter.sort ?? sort;

    setCapability(nextCapability);
    setMaxInputPrice(nextMaxInputPrice);
    setMaxOutputPrice(nextMaxOutputPrice);
    setMinContext(nextMinContext);
    setSort(nextSort);
    syncModelSearch({
      capability: nextCapability,
      maxInputPrice: nextMaxInputPrice,
      maxOutputPrice: nextMaxOutputPrice,
      minContext: nextMinContext,
      provider,
      q: query,
      sort: nextSort,
    });
  }

  function isQuickFilterActive(filter: ModelQuickFilter) {
    return isModelQuickFilterActive(filter, {
      capability,
      maxInputPrice,
      maxOutputPrice,
      minContext,
      sort,
    });
  }

  function removeFilter(filter: ActiveModelFilterKey) {
    switch (filter) {
      case "capability":
        updateCapability("all");
        break;
      case "maxInputPrice":
        updatePriceAndContextFilters({ maxInputPrice: "" });
        break;
      case "maxOutputPrice":
        updatePriceAndContextFilters({ maxOutputPrice: "" });
        break;
      case "minContext":
        updatePriceAndContextFilters({ minContext: "" });
        break;
      case "provider":
        updateProvider("all");
        break;
      case "query":
        updateQuery("");
        break;
      case "sort":
        updateSort("input");
        break;
    }
  }

  function toggleCompareSelection(modelId: string) {
    setSelectedCompareIds((current) => {
      if (current.includes(modelId)) {
        return current.filter((item) => item !== modelId);
      }

      return [...current, modelId].slice(-maxCatalogComparedModels);
    });
  }

  const activeFilterChips = buildActiveModelFilterChips(
    {
      capability,
      maxInputPrice,
      maxOutputPrice,
      minContext,
      provider,
      query,
      sort,
    },
    t,
  );

  if (isModelChildRoute) {
    return <Outlet />;
  }

  const useUnifiedDirectory = true;
  if (useUnifiedDirectory) {
    return (
      <main className="models-page models-directory-page">
        <UnifiedDiscoveryCatalog
          callableStatus={callableStatus}
          initialSearch={search}
          localModels={callableModels}
        />
      </main>
    );
  }

  return (
    <main className="models-page">
      <section className="docs-hero">
        <p className="eyebrow">{t("models.eyebrow")}</p>
        <h1>{t("models.title")}</h1>
        <p className="muted">{t("models.subtitle")}</p>
        <div className="home-actions hero-compact-actions">
          <Link className="button-link" to="/dashboard">
            {t("common.dashboard")}
          </Link>
          <Link className="button-link secondary" to="/docs">
            {t("common.docs")}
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
            search={emptyProviderSearch}
            to="/providers"
          >
            {t("common.providers")}
          </Link>
          <Link
            className="button-link secondary"
            search={emptyExamplesSearch}
            to="/examples"
          >
            {t("common.examples")}
          </Link>
          <Link className="button-link secondary" to="/api-reference">
            {t("common.apiReference")}
          </Link>
          <Link className="button-link secondary" to="/pricing">
            {t("common.pricing")}
          </Link>
          <a className="button-link secondary" href="/openapi.json">
            OpenAPI JSON
          </a>
          <a className="button-link secondary" href="/openapi.yaml">
            OpenAPI YAML
          </a>
        </div>
      </section>

      <section
        aria-label={t("models.catalogView")}
        className="model-reference-controls"
        data-model-catalog-view={catalogView}
      >
        <button
          aria-pressed={catalogView === "all"}
          className={
            catalogView === "all" ? "button-link" : "button-link secondary"
          }
          onClick={() => setCatalogView("all")}
          type="button"
        >
          {t("models.catalogViewAll")}
        </button>
        <button
          aria-pressed={catalogView === "callable"}
          className={
            catalogView === "callable" ? "button-link" : "button-link secondary"
          }
          onClick={() => setCatalogView("callable")}
          type="button"
        >
          {t("models.catalogViewCallable").replace(
            "{count}",
            callableModels.length.toString(),
          )}
        </button>
      </section>

      {catalogView === "all" ? (
        <UnifiedDiscoveryCatalog />
      ) : (
        <>
          <section className="model-summary-grid">
            <article>
              <span>{t("models.summaryModels")}</span>
              <strong>{callableModels.length}</strong>
            </article>
            <article>
              <span>{t("models.summaryProviders")}</span>
              <strong>{providers.length}</strong>
            </article>
            <article>
              <span>{t("models.summaryLowestInput")}</span>
              <strong>${modelSummary.lowestInput}/M</strong>
            </article>
            <article>
              <span>{t("models.summaryLargestContext")}</span>
              <strong>{modelSummary.largestContext.toLocaleString()}</strong>
            </article>
          </section>

          <div className="models-layout">
            <aside className="models-sidebar" aria-label={t("models.filters")}>
              <div className="model-filter-section">
                <button
                  type="button"
                  className="model-filter-header"
                  aria-expanded={!collapsedSections.input}
                  onClick={() => toggleSection("input")}
                >
                  {t("models.inputModality")}
                  <ChevronDown
                    size={16}
                    className={collapsedSections.input ? "is-collapsed" : ""}
                  />
                </button>
                {!collapsedSections.input ? (
                  <div
                    className="model-modality-chips"
                    role="group"
                    aria-label={t("models.inputModality")}
                  >
                    <button
                      type="button"
                      className={`model-modality-chip${inputModality === "all" ? " is-active" : ""}`}
                      aria-pressed={inputModality === "all"}
                      onClick={() => setInputModality("all")}
                    >
                      {t("models.modalityAll")}
                      <span className="model-modality-count">
                        {callableModels.length}
                      </span>
                    </button>
                    {inputModalityCounts.map(({ mod, count }) => (
                      <button
                        key={mod}
                        type="button"
                        className={`model-modality-chip${inputModality === mod ? " is-active" : ""}`}
                        aria-pressed={inputModality === mod}
                        data-model-input-modality={mod}
                        onClick={() =>
                          setInputModality((current) =>
                            current === mod ? "all" : mod,
                          )
                        }
                      >
                        {t(`models.modality.${mod}`)}
                        <span className="model-modality-count">{count}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="model-filter-section">
                <button
                  type="button"
                  className="model-filter-header"
                  aria-expanded={!collapsedSections.categories}
                  onClick={() => toggleSection("categories")}
                >
                  {t("models.categories")}
                  <ChevronDown
                    size={16}
                    className={
                      collapsedSections.categories ? "is-collapsed" : ""
                    }
                  />
                </button>
                {!collapsedSections.categories ? (
                  <div
                    className="model-modality-chips"
                    role="group"
                    aria-label={t("models.categories")}
                  >
                    <button
                      type="button"
                      className={`model-modality-chip${category === "all" ? " is-active" : ""}`}
                      aria-pressed={category === "all"}
                      onClick={() => setCategory("all")}
                    >
                      {t("models.modalityAll")}
                      <span className="model-modality-count">
                        {callableModels.length}
                      </span>
                    </button>
                    {categoryCounts.map(({ cat, count }) => (
                      <button
                        key={cat}
                        type="button"
                        className={`model-modality-chip${category === cat ? " is-active" : ""}`}
                        aria-pressed={category === cat}
                        data-model-category={cat}
                        onClick={() =>
                          setCategory((current) =>
                            current === cat ? "all" : cat,
                          )
                        }
                      >
                        {t(`models.category.${cat}`)}
                        <span className="model-modality-count">{count}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              {supportedParamCounts.length > 0 ? (
                <div className="model-filter-section">
                  <button
                    type="button"
                    className="model-filter-header"
                    aria-expanded={!collapsedSections.params}
                    onClick={() => toggleSection("params")}
                  >
                    {t("models.supportedParams")}
                    <ChevronDown
                      size={16}
                      className={collapsedSections.params ? "is-collapsed" : ""}
                    />
                  </button>
                  {!collapsedSections.params ? (
                    <div
                      className="model-modality-chips"
                      role="group"
                      aria-label={t("models.supportedParams")}
                    >
                      <button
                        type="button"
                        className={`model-modality-chip${supportedParam === "all" ? " is-active" : ""}`}
                        aria-pressed={supportedParam === "all"}
                        onClick={() => setSupportedParam("all")}
                      >
                        {t("models.modalityAll")}
                        <span className="model-modality-count">
                          {callableModels.length}
                        </span>
                      </button>
                      {supportedParamCounts.map(({ param, count }) => (
                        <button
                          key={param}
                          type="button"
                          className={`model-modality-chip${supportedParam === param ? " is-active" : ""}`}
                          aria-pressed={supportedParam === param}
                          data-model-param={param}
                          onClick={() =>
                            setSupportedParam((current) =>
                              current === param ? "all" : param,
                            )
                          }
                        >
                          {t(`models.param.${param}`)}
                          <span className="model-modality-count">{count}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <section
                className="catalog-toolbar"
                aria-label={t("models.filters")}
              >
                <label>
                  {t("models.provider")}
                  <select
                    onChange={(event) => updateProvider(event.target.value)}
                    value={provider}
                  >
                    <option value="all">{t("models.allProviders")}</option>
                    {providers.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  {t("models.capability")}
                  <select
                    onChange={(event) =>
                      updateCapability(
                        event.target.value as ModelCapabilityFilter,
                      )
                    }
                    value={capability}
                  >
                    {modelCapabilityFilters.map((item) => (
                      <option key={item} value={item}>
                        {t(`models.capability.${item}`)}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  {t("models.maxInputPrice")}
                  <input
                    inputMode="decimal"
                    min="0"
                    onChange={(event) =>
                      updatePriceAndContextFilters({
                        maxInputPrice: event.currentTarget.value,
                      })
                    }
                    placeholder="2"
                    type="number"
                    value={maxInputPrice}
                  />
                </label>

                <label>
                  {t("models.maxOutputPrice")}
                  <input
                    inputMode="decimal"
                    min="0"
                    onChange={(event) =>
                      updatePriceAndContextFilters({
                        maxOutputPrice: event.currentTarget.value,
                      })
                    }
                    placeholder="8"
                    type="number"
                    value={maxOutputPrice}
                  />
                </label>

                <label>
                  {t("models.minContext")}
                  <input
                    inputMode="numeric"
                    min="1"
                    onChange={(event) =>
                      updatePriceAndContextFilters({
                        minContext: event.currentTarget.value,
                      })
                    }
                    placeholder="128000"
                    type="number"
                    value={minContext}
                  />
                </label>
              </section>

              <section
                className="catalog-quick-filters"
                aria-label={t("models.quickFilters")}
              >
                <span>{t("models.quickFilters")}</span>
                {modelQuickFilters.map((filter) => (
                  <button
                    aria-pressed={isQuickFilterActive(filter)}
                    className={
                      isQuickFilterActive(filter) ? "active" : undefined
                    }
                    key={filter.key}
                    onClick={() => applyQuickFilter(filter)}
                    type="button"
                  >
                    {t(filter.labelKey)}
                  </button>
                ))}
              </section>
            </aside>

            <div className="models-main">
              <div className="models-top-bar">
                <label className="models-top-search">
                  <span className="sr-only">{t("models.search")}</span>
                  <input
                    onChange={(event) => updateQuery(event.currentTarget.value)}
                    placeholder={t("models.searchPlaceholder")}
                    type="search"
                    value={query}
                  />
                </label>
                <label className="models-top-sort">
                  <span>{t("models.sort")}</span>
                  <select
                    onChange={(event) =>
                      updateSort(event.target.value as ModelSort)
                    }
                    value={sort}
                  >
                    <option value="input">{t("models.lowestInput")}</option>
                    <option value="output">{t("models.lowestOutput")}</option>
                    <option value="context">
                      {t("models.largestContext")}
                    </option>
                    <option value="latency">{t("models.lowestLatency")}</option>
                    <option value="errors">{t("models.lowestErrors")}</option>
                  </select>
                </label>
              </div>
              <div
                className="models-modality-tabs"
                role="tablist"
                aria-label={t("models.outputModality")}
              >
                <button
                  type="button"
                  role="tab"
                  className={`models-modality-tab${outputModality === "all" ? " is-active" : ""}`}
                  aria-selected={outputModality === "all"}
                  onClick={() => setOutputModality("all")}
                >
                  {t("models.modalityAll")}
                  <span className="models-modality-tab-count">
                    {callableModels.length}
                  </span>
                </button>
                {modalityCounts.map(({ mod, count }) => (
                  <button
                    key={mod}
                    type="button"
                    role="tab"
                    className={`models-modality-tab${outputModality === mod ? " is-active" : ""}`}
                    aria-selected={outputModality === mod}
                    data-model-modality={mod}
                    onClick={() =>
                      setOutputModality((current) =>
                        current === mod ? "all" : mod,
                      )
                    }
                  >
                    {t(`models.modality.${mod}`)}
                    <span className="models-modality-tab-count">{count}</span>
                  </button>
                ))}
              </div>
              <section className="catalog-filter-summary" aria-live="polite">
                <div>
                  <p>
                    {t("models.filterSummary")
                      .replace("{visible}", visibleModels.length.toString())
                      .replace("{total}", callableModels.length.toString())}
                  </p>
                  {activeFilterChips.length > 0 ? (
                    <div
                      className="catalog-active-filters"
                      aria-label={t("models.activeFilters")}
                    >
                      {activeFilterChips.map((filter) => (
                        <button
                          aria-label={t("models.removeFilter").replace(
                            "{filter}",
                            filter.label,
                          )}
                          key={filter.key}
                          onClick={() => removeFilter(filter.key)}
                          type="button"
                        >
                          {filter.label}
                          <span aria-hidden="true">x</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                {hasActiveFilters ? (
                  <button onClick={clearFilters} type="button">
                    {t("models.clearFilters")}
                  </button>
                ) : (
                  <span>{t("models.noActiveFilters")}</span>
                )}
              </section>

              {visibleModels.length > 0 ? (
                <section
                  className="catalog-comparison"
                  aria-label={t("models.comparisonTitle")}
                >
                  <div className="catalog-comparison-header">
                    <div>
                      <p className="eyebrow">{t("models.comparisonEyebrow")}</p>
                      <h2>{t("models.comparisonTitle")}</h2>
                      <p className="muted">{t("models.comparisonBody")}</p>
                    </div>
                    <div className="catalog-compare-tray" aria-live="polite">
                      <span>
                        {t("models.compareSelectionSummary")
                          .replace(
                            "{selected}",
                            selectedCompareIds.length.toString(),
                          )
                          .replace(
                            "{max}",
                            maxCatalogComparedModels.toString(),
                          )}
                      </span>
                      <Link
                        aria-disabled={selectedCompareIds.length === 0}
                        className={`model-detail-link ${
                          selectedCompareIds.length === 0 ? "disabled" : ""
                        }`}
                        search={compareSearchForCatalogSelection(
                          selectedCompareIds,
                        )}
                        to="/compare"
                      >
                        {t("models.compareSelected")}
                      </Link>
                    </div>
                  </div>
                  <div className="catalog-comparison-table">
                    <table>
                      <thead>
                        <tr>
                          <th>{t("models.tableSelect")}</th>
                          <th>{t("models.tableModel")}</th>
                          <th>{t("models.provider")}</th>
                          <th aria-sort={getModelTableSortState(sort, "input")}>
                            <button
                              className="catalog-table-sort"
                              onClick={() => updateSort("input")}
                              type="button"
                            >
                              {t("models.input")}
                              {sort === "input" ? (
                                <span aria-hidden="true">↓</span>
                              ) : null}
                            </button>
                          </th>
                          <th
                            aria-sort={getModelTableSortState(sort, "output")}
                          >
                            <button
                              className="catalog-table-sort"
                              onClick={() => updateSort("output")}
                              type="button"
                            >
                              {t("models.output")}
                              {sort === "output" ? (
                                <span aria-hidden="true">↓</span>
                              ) : null}
                            </button>
                          </th>
                          <th
                            aria-sort={getModelTableSortState(sort, "context")}
                          >
                            <button
                              className="catalog-table-sort"
                              onClick={() => updateSort("context")}
                              type="button"
                            >
                              {t("models.context")}
                              {sort === "context" ? (
                                <span aria-hidden="true">↓</span>
                              ) : null}
                            </button>
                          </th>
                          <th>{t("models.capability")}</th>
                          <th>{t("models.tableStatus")}</th>
                          <th
                            aria-sort={getModelTableSortState(sort, "latency")}
                          >
                            <button
                              className="catalog-table-sort"
                              onClick={() => updateSort("latency")}
                              type="button"
                            >
                              {t("models.providerLatency")}
                              {sort === "latency" ? (
                                <span aria-hidden="true">↓</span>
                              ) : null}
                            </button>
                          </th>
                          <th
                            aria-sort={getModelTableSortState(sort, "errors")}
                          >
                            <button
                              className="catalog-table-sort"
                              onClick={() => updateSort("errors")}
                              type="button"
                            >
                              {t("models.providerErrors")}
                              {sort === "errors" ? (
                                <span aria-hidden="true">↓</span>
                              ) : null}
                            </button>
                          </th>
                          <th>{t("models.tableAction")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleModels.map((model) => {
                          const localModel = findGatewayModel(model.id);
                          const status =
                            providerStatusByName.get(model.provider) ?? "ready";
                          const metrics = providerMetricsByName.get(
                            model.provider,
                          );

                          return (
                            <tr key={`table-${model.id}`}>
                              <td>
                                <label className="catalog-compare-select">
                                  <input
                                    checked={selectedCompareIds.includes(
                                      model.id,
                                    )}
                                    disabled={!localModel}
                                    onChange={() =>
                                      toggleCompareSelection(model.id)
                                    }
                                    type="checkbox"
                                  />
                                  <span>{t("models.tableSelect")}</span>
                                </label>
                              </td>
                              <td>
                                {localModel ? (
                                  <Link to={getModelPath(localModel)}>
                                    {model.name}
                                  </Link>
                                ) : (
                                  <span>{model.name}</span>
                                )}
                                <code>{model.id}</code>
                              </td>
                              <td>{model.provider}</td>
                              <td>${model.pricing.inputPerMillionUsd}/M</td>
                              <td>${model.pricing.outputPerMillionUsd}/M</td>
                              <td>
                                {model.capabilities.contextWindow.toLocaleString()}
                              </td>
                              <td>{model.capabilities.input.join(", ")}</td>
                              <td>
                                <span
                                  className={`status-pill compact ${status}`}
                                >
                                  {t(`status.${status}`)}
                                </span>
                              </td>
                              <td>
                                {metrics?.avgLatencyMs == null
                                  ? t("activity.latencyUnavailable")
                                  : `${metrics.avgLatencyMs}ms`}
                              </td>
                              <td>
                                {((metrics?.errorRate ?? 0) * 100).toFixed(1)}%
                              </td>
                              <td>
                                <div className="catalog-table-actions">
                                  <Link
                                    className="model-detail-link"
                                    search={playgroundSearchForCatalogModel(
                                      model.id,
                                      model.provider,
                                    )}
                                    to="/playground"
                                  >
                                    {t("common.playground")}
                                  </Link>
                                  {localModel ? (
                                    <Link
                                      className="model-detail-link secondary"
                                      search={{ models: model.id }}
                                      to="/compare"
                                    >
                                      {t("common.compare")}
                                    </Link>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : null}

              <section className="catalog-list">
                {visibleModels.map((model) => {
                  const localModel = findGatewayModel(model.id);
                  const providerMetrics = providerMetricsByName.get(
                    model.provider,
                  );
                  const providerStatus =
                    providerStatusByName.get(model.provider) ?? "ready";

                  return (
                    <article className="catalog-row" key={model.id}>
                      <div>
                        <Link
                          className="provider-discovery-link"
                          search={providerSearchForModelProvider(
                            model.provider,
                          )}
                          to="/providers"
                        >
                          {model.provider}
                        </Link>
                        <h2>{model.name}</h2>
                        <div className="model-provider-health">
                          <span
                            className={`status-pill compact ${providerStatus}`}
                          >
                            {t(`status.${providerStatus}`)}
                          </span>
                          <span>
                            {t("models.providerLatency")}{" "}
                            {providerMetrics?.avgLatencyMs == null
                              ? t("activity.latencyUnavailable")
                              : `${providerMetrics.avgLatencyMs}ms`}
                          </span>
                          <span>
                            {t("models.providerErrors")}{" "}
                            {((providerMetrics?.errorRate ?? 0) * 100).toFixed(
                              1,
                            )}
                            %
                          </span>
                        </div>
                        <code>{model.id}</code>
                        {model.categories.length > 0 ? (
                          <div className="model-row-categories">
                            {model.categories.map((cat) => (
                              <span
                                className="model-row-category"
                                key={cat}
                                data-model-row-category={cat}
                              >
                                {t(`models.category.${cat}`)}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {localModel ? (
                          <>
                            <Link
                              className="model-detail-link"
                              to={getModelPath(localModel)}
                            >
                              {t("models.viewDetails")}
                            </Link>
                            <a
                              className="model-detail-link secondary"
                              href={endpointCatalogHref(model.id)}
                            >
                              {t("models.endpointJson")}
                            </a>
                          </>
                        ) : null}
                        <Link
                          className="model-detail-link"
                          search={playgroundSearchForCatalogModel(
                            model.id,
                            model.provider,
                          )}
                          to="/playground"
                        >
                          {t("common.playground")}
                        </Link>
                      </div>

                      <dl>
                        <div>
                          <dt>{t("models.input")}</dt>
                          <dd>${model.pricing.inputPerMillionUsd}/M tokens</dd>
                        </div>
                        <div>
                          <dt>{t("models.output")}</dt>
                          <dd>${model.pricing.outputPerMillionUsd}/M tokens</dd>
                        </div>
                        <div>
                          <dt>{t("models.context")}</dt>
                          <dd>
                            {model.capabilities.contextWindow.toLocaleString()}{" "}
                            tokens
                          </dd>
                        </div>
                        <div>
                          <dt>{t("models.modalities")}</dt>
                          <dd>{model.capabilities.input.join(", ")} input</dd>
                        </div>
                      </dl>

                      <div className="catalog-route">
                        <span>
                          {t("models.primaryRoute")}: {model.upstreamModel}
                        </span>
                        {model.fallbacks?.map((fallback) => (
                          <span
                            key={`${fallback.provider}-${fallback.upstreamModel}`}
                          >
                            {t("models.fallbackRoute")}: {fallback.provider}/
                            {fallback.upstreamModel}
                          </span>
                        ))}
                        <Link
                          className="button-link secondary export-link"
                          search={{ models: model.id }}
                          to="/compare"
                        >
                          {t("common.compare")}
                        </Link>
                      </div>
                    </article>
                  );
                })}
                {visibleModels.length === 0 ? (
                  <article className="catalog-empty">
                    <p className="eyebrow">{t("models.emptyEyebrow")}</p>
                    <h2>{t("models.emptyTitle")}</h2>
                    <p className="muted">
                      {query.trim().length > 0
                        ? t("models.emptyWithQuery").replace(
                            "{query}",
                            query.trim(),
                          )
                        : t("models.emptyBody")}
                    </p>
                    <div className="home-actions">
                      <button
                        className="button-link"
                        onClick={clearFilters}
                        type="button"
                      >
                        {t("models.clearFilters")}
                      </button>
                      <Link
                        className="button-link secondary"
                        search={emptyProviderSearch}
                        to="/providers"
                      >
                        {t("common.providers")}
                      </Link>
                      <Link
                        className="button-link secondary"
                        search={emptyExamplesSearch}
                        to="/examples"
                      >
                        {t("common.examples")}
                      </Link>
                    </div>
                  </article>
                ) : null}
              </section>
            </div>
          </div>
        </>
      )}
    </main>
  );
}

export function UnifiedDiscoveryCatalog({
  callableStatus = "unavailable",
  initialSearch,
  localModels = [],
}: {
  callableStatus?: "loading" | "ready" | "unavailable";
  initialSearch?: UnifiedDiscoveryInitialSearch;
  localModels?: ReadonlyArray<GatewayModel>;
}) {
  const { locale, t } = useI18n();
  const [author, setAuthor] = useState(initialSearch?.provider ?? "all");
  const [capability, setCapability] = useState<ModelCapabilityFilter>(
    initialSearch?.capability ?? "all",
  );
  const [inputModalities, setInputModalities] = useState<string[]>([]);
  const [variant, setVariant] = useState("all");
  const [series, setSeries] = useState("all");
  const [maxAge, setMaxAge] = useState("all");
  const [mobileFiltersExpanded, setMobileFiltersExpanded] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [copyFeedback, setCopyFeedback] = useState<{
    id: string;
    status: "copied" | "failed";
  } | null>(null);
  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem("agw.pinned-models") ?? "[]",
      );
      if (Array.isArray(stored))
        setPinnedIds(
          stored.filter((id): id is string => typeof id === "string"),
        );
    } catch {
      /* A blocked storage area must not prevent catalog browsing. */
    }
  }, []);
  function togglePin(id: string) {
    const next = pinnedIds.includes(id)
      ? pinnedIds.filter((item) => item !== id)
      : [...pinnedIds, id];
    setPinnedIds(next);
    try {
      localStorage.setItem("agw.pinned-models", JSON.stringify(next));
    } catch {
      /* Session-only pins remain usable. */
    }
  }
  const [maxInputPrice, setMaxInputPrice] = useState(
    initialSearch?.max_input_price?.toString() ?? "all",
  );
  const [maxOutputPrice, setMaxOutputPrice] = useState(
    initialSearch?.max_output_price?.toString() ?? "all",
  );
  const [minContext, setMinContext] = useState(
    initialSearch?.min_context?.toString() ?? "all",
  );
  const [availability, setAvailability] = useState<
    "all" | "available" | "discovery"
  >("all");
  const [outputModality, setOutputModality] = useState("all");
  const [query, setQuery] = useState(initialSearch?.q ?? "");
  const [selectedParameters, setSelectedParameters] = useState<string[]>([]);
  const [catalogSort, setCatalogSort] = useState<UnifiedCatalogSort>(() =>
    mapModelSortToUnifiedCatalogSort(initialSearch?.sort),
  );
  const [displayMode, setDisplayMode] = useState<"list" | "table">("list");
  const [snapshot, setSnapshot] = useState<OpenRouterDiscoverySnapshot | null>(
    openRouterDiscoverySnapshot,
  );
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/discovery/models", {
      cache: "no-cache",
      headers: { accept: "application/json" },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Catalog failed: ${response.status}`);
        return parseOpenRouterDiscoverySnapshot(await response.json());
      })
      .then((nextSnapshot) => {
        if (!cancelled) {
          setSnapshot(nextSnapshot);
          setLoadFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const unifiedCatalog = useMemo(
    () =>
      buildUnifiedModelCatalog({
        discoveryModels: snapshot?.models ?? [],
        localModels,
      }),
    [localModels, snapshot],
  );
  const catalogModalities = useMemo(
    () =>
      Array.from(
        new Set(
          unifiedCatalog.rows.flatMap((model) =>
            model.outputModalities.length > 0
              ? model.outputModalities
              : model.inputModalities,
          ),
        ),
      ).sort((left, right) => {
        const order = [
          "text",
          "image",
          "video",
          "speech",
          "transcription",
          "embeddings",
          "rerank",
          "audio",
        ];
        return order.indexOf(left) - order.indexOf(right);
      }),
    [unifiedCatalog],
  );
  const authors = useMemo(
    () =>
      Array.from(
        new Set(unifiedCatalog.rows.map((model) => model.author)),
      ).sort(),
    [unifiedCatalog],
  );
  const discoveryById = useMemo(
    () => new Map(snapshot?.models.map((model) => [model.id, model]) ?? []),
    [snapshot],
  );
  const seriesOptions = useMemo(
    () =>
      Array.from(
        new Set(
          snapshot?.models
            .map((model) => model.architecture.tokenizer)
            .filter(Boolean),
        ),
      ).sort(),
    [snapshot],
  );
  const parameterOptions = useMemo(
    () =>
      Array.from(
        new Set(
          unifiedCatalog.rows.flatMap((model) => model.supportedParameters),
        ),
      ).sort(),
    [unifiedCatalog],
  );
  const modalityIcons = {
    text: Type,
    image: Image,
    video: Video,
    speech: Speech,
    transcription: Mic,
    embeddings: Boxes,
    rerank: ArrowUpDown,
    audio: AudioLines,
  };
  const visibleModels = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return unifiedCatalog.rows
      .filter(
        (model) =>
          (availability === "all" || model.status === availability) &&
          (author === "all" ||
            model.author === author ||
            localModels.some(
              (localModel) =>
                localModel.id === model.id && localModel.provider === author,
            )) &&
          matchesUnifiedCapabilityFilter(model, capability, localModels) &&
          (inputModalities.length === 0 ||
            inputModalities.every((modality) =>
              model.inputModalities.includes(modality),
            )) &&
          (!pinnedOnly || pinnedIds.includes(model.id)) &&
          (series === "all" ||
            discoveryById.get(model.id)?.architecture.tokenizer === series) &&
          (maxAge === "all" ||
            (model.created !== null &&
              model.created >= Date.now() / 1000 - Number(maxAge) * 86400)) &&
          (variant === "all" ||
            (variant === "standard"
              ? !model.id.includes(":")
              : variant === "free"
                ? model.inputPricePerMillionUsd === 0 &&
                  model.outputPricePerMillionUsd === 0
                : model.id.endsWith(`:${variant}`))) &&
          (outputModality === "all" ||
            model.outputModalities.includes(outputModality) ||
            (model.outputModalities.length === 0 &&
              model.inputModalities.includes(outputModality))) &&
          (minContext === "all" || model.contextLength >= Number(minContext)) &&
          (maxInputPrice === "all" ||
            (model.inputPricePerMillionUsd !== null &&
              model.inputPricePerMillionUsd <= Number(maxInputPrice))) &&
          (maxOutputPrice === "all" ||
            (model.outputPricePerMillionUsd !== null &&
              model.outputPricePerMillionUsd <= Number(maxOutputPrice))) &&
          selectedParameters.every((parameter) =>
            model.supportedParameters.includes(parameter),
          ) &&
          (!normalizedQuery ||
            model.id.toLowerCase().includes(normalizedQuery) ||
            model.name.toLowerCase().includes(normalizedQuery) ||
            model.author.toLowerCase().includes(normalizedQuery) ||
            model.description.toLowerCase().includes(normalizedQuery)),
      )
      .sort((left, right) => {
        if (catalogSort === "context") {
          return right.contextLength - left.contextLength;
        }
        if (catalogSort === "input") {
          return (
            (left.inputPricePerMillionUsd ?? Number.MAX_SAFE_INTEGER) -
            (right.inputPricePerMillionUsd ?? Number.MAX_SAFE_INTEGER)
          );
        }
        if (catalogSort === "output") {
          return (
            (left.outputPricePerMillionUsd ?? Number.MAX_SAFE_INTEGER) -
            (right.outputPricePerMillionUsd ?? Number.MAX_SAFE_INTEGER)
          );
        }
        return (right.created ?? -1) - (left.created ?? -1);
      });
  }, [
    author,
    availability,
    capability,
    catalogSort,
    inputModalities,
    pinnedOnly,
    pinnedIds,
    variant,
    series,
    maxAge,
    discoveryById,
    maxInputPrice,
    maxOutputPrice,
    minContext,
    localModels,
    outputModality,
    query,
    selectedParameters,
    unifiedCatalog,
  ]);
  const activeFilterCount =
    inputModalities.length +
    selectedParameters.length +
    Number(author !== "all") +
    Number(capability !== "all") +
    Number(availability !== "all") +
    Number(series !== "all") +
    Number(maxAge !== "all") +
    Number(minContext !== "all") +
    Number(maxInputPrice !== "all") +
    Number(maxOutputPrice !== "all") +
    Number(variant !== "all") +
    Number(outputModality !== "all") +
    Number(pinnedOnly) +
    Number(query.trim().length > 0);

  function updateShareableSearch(overrides: {
    author?: string;
    capability?: ModelCapabilityFilter;
    catalogSort?: UnifiedCatalogSort;
    maxInputPrice?: string;
    maxOutputPrice?: string;
    minContext?: string;
    query?: string;
  }) {
    replaceModelDirectorySearch({
      capability: overrides.capability ?? capability,
      max_input_price: overrides.maxInputPrice ?? maxInputPrice,
      max_output_price: overrides.maxOutputPrice ?? maxOutputPrice,
      min_context: overrides.minContext ?? minContext,
      provider: (overrides.author ?? author) as ProviderId | "all",
      q: overrides.query ?? query,
      sort: mapUnifiedCatalogSortToModelSort(
        overrides.catalogSort ?? catalogSort,
      ),
    });
  }

  function resetDirectoryFilters() {
    setInputModalities([]);
    setAvailability("all");
    setAuthor("all");
    setCapability("all");
    setSeries("all");
    setMaxAge("all");
    setMinContext("all");
    setMaxInputPrice("all");
    setMaxOutputPrice("all");
    setSelectedParameters([]);
    setVariant("all");
    setOutputModality("all");
    setPinnedOnly(false);
    setQuery("");
    setMobileFiltersExpanded(false);
    replaceModelDirectorySearch({});

    const results = document.getElementById("model-directory-results");
    results?.focus();
    results?.scrollIntoView({ block: "start" });
  }

  return (
    <div
      className="model-directory"
      data-model-catalog-unified={
        snapshot ? "discovery-and-callable" : "local-fallback"
      }
    >
      <header className="model-directory-header">
        <h1>{t("common.models")}</h1>
        <div className="model-directory-heading-actions">
          <Link
            className="button-link secondary model-directory-compare"
            search={emptyCompareSearch}
            to="/compare"
          >
            <Scale size={17} />
            {t("common.compare")}
          </Link>
          <details className="model-directory-discover">
            <summary>
              {t("models.directoryDiscover")} <Shapes size={17} />
            </summary>
            <div>
              {["text", "image", "video", "speech", "embeddings"].map(
                (modality) => (
                  <button
                    data-slot="model-directory-button"
                    key={modality}
                    type="button"
                    onClick={(event) => {
                      setOutputModality(modality);
                      event.currentTarget
                        .closest("details")
                        ?.removeAttribute("open");
                    }}
                  >
                    {t(`models.modality.${modality}`)}
                  </button>
                ),
              )}
            </div>
          </details>
        </div>
        <div className="model-directory-toolbar">
          <label className="model-directory-search">
            <span className="sr-only">{t("models.search")}</span>
            <Search aria-hidden="true" size={17} />
            <input
              onChange={(event) => {
                setQuery(event.target.value);
                updateShareableSearch({ query: event.target.value });
              }}
              placeholder={t("models.directorySearch")}
              type="search"
              value={query}
            />
          </label>
          <button
            aria-controls="model-directory-filters"
            aria-expanded={mobileFiltersExpanded}
            className="model-directory-filter-toggle"
            data-slot="model-directory-button"
            onClick={() => setMobileFiltersExpanded((expanded) => !expanded)}
            type="button"
          >
            {t("models.filters")}
            <span
              aria-label={`${t("models.activeFilters")}: ${activeFilterCount}`}
              aria-live="polite"
              className="model-directory-filter-count"
              data-active={activeFilterCount > 0}
            >
              {activeFilterCount}
            </span>
            <ChevronDown aria-hidden="true" size={16} />
          </button>
          <label className="model-directory-sort">
            <span className="sr-only">{t("models.sort")}</span>
            <ArrowUpDown aria-hidden="true" size={16} />
            <select
              onChange={(event) => {
                const nextSort = event.target.value as UnifiedCatalogSort;
                setCatalogSort(nextSort);
                updateShareableSearch({ catalogSort: nextSort });
              }}
              value={catalogSort}
            >
              <option value="newest">{t("models.catalogSortNewest")}</option>
              <option value="input">{t("models.lowestInput")}</option>
              <option value="output">{t("models.lowestOutput")}</option>
              <option value="context">{t("models.catalogSortContext")}</option>
            </select>
          </label>
          <label className="model-directory-variants">
            <Layers size={17} />
            <select
              aria-label={t("models.directoryVariants")}
              value={variant}
              onChange={(event) => setVariant(event.target.value)}
            >
              {["all", "standard", "free", "extended", "thinking", "batch"].map(
                (value) => (
                  <option key={value} value={value}>
                    {t(`models.variant.${value}`)}
                  </option>
                ),
              )}
            </select>
            <ChevronDown size={14} />
          </label>
          <label className="model-directory-variants">
            <ShieldCheck aria-hidden="true" size={17} />
            <select
              aria-label={t("models.availability")}
              onChange={(event) =>
                setAvailability(
                  event.target.value as "all" | "available" | "discovery",
                )
              }
              value={availability}
            >
              <option value="all">{t("models.catalogAvailabilityAll")}</option>
              <option value="available">
                {t("models.catalogAvailabilityAvailable")}
              </option>
              <option value="discovery">
                {t("models.catalogAvailabilityDiscovery")}
              </option>
            </select>
            <ChevronDown aria-hidden="true" size={14} />
          </label>
          <button
            data-slot="model-directory-button"
            className="model-directory-pinned"
            type="button"
            aria-pressed={pinnedOnly}
            onClick={() => setPinnedOnly(!pinnedOnly)}
          >
            <Star size={17} />
            {t("models.directoryPinned")}
          </button>
          <div className="model-directory-display" role="group">
            <button
              data-slot="model-directory-button"
              aria-pressed={displayMode === "list"}
              onClick={() => setDisplayMode("list")}
              type="button"
            >
              <List aria-hidden="true" size={16} />
              {t("models.directoryList")}
            </button>
            <button
              data-slot="model-directory-button"
              aria-pressed={displayMode === "table"}
              onClick={() => setDisplayMode("table")}
              type="button"
            >
              <Table2 aria-hidden="true" size={16} />
              {t("models.directoryTable")}
            </button>
          </div>
        </div>
      </header>

      <nav
        className="model-directory-modalities"
        aria-label={t("models.outputModality")}
      >
        {["all", ...catalogModalities].map((modality) => {
          const count =
            modality === "all"
              ? unifiedCatalog.totalCount
              : unifiedCatalog.rows.filter((model) =>
                  (model.outputModalities.length > 0
                    ? model.outputModalities
                    : model.inputModalities
                  ).includes(modality),
                ).length;
          const ModalityIcon =
            modalityIcons[modality as keyof typeof modalityIcons];
          return (
            <button
              data-slot="model-directory-button"
              aria-pressed={outputModality === modality}
              key={modality}
              onClick={() => setOutputModality(modality)}
              type="button"
            >
              {ModalityIcon ? <ModalityIcon size={17} /> : null}
              {modality === "all"
                ? t("models.modalityAll")
                : t(`models.modality.${modality}`)}
              {modality !== "all" ? <span>{count}</span> : null}
            </button>
          );
        })}
      </nav>

      <div className="model-directory-layout">
        <aside
          aria-label={t("models.filters")}
          className={`model-directory-filters${mobileFiltersExpanded ? " is-expanded" : ""}`}
          id="model-directory-filters"
        >
          <details open>
            <summary>
              <LogIn size={16} />
              <span>{t("models.directoryInputs")}</span>
              <ChevronDown aria-hidden="true" size={16} />
            </summary>
            <div className="model-filter-options">
              {["text", "image", "file", "audio", "video"].map((modality) => (
                <label key={modality}>
                  <input
                    checked={inputModalities.includes(modality)}
                    name="input-modality"
                    onChange={() =>
                      setInputModalities((previous) =>
                        previous.includes(modality)
                          ? previous.filter((item) => item !== modality)
                          : [...previous, modality],
                      )
                    }
                    type="checkbox"
                  />
                  <span>
                    {modality === "all"
                      ? t("models.modalityAll")
                      : t(`models.modality.${modality}`)}
                  </span>
                </label>
              ))}
            </div>
          </details>
          <details className="model-filter-unpublished">
            <summary>
              <Gift size={16} />
              <span>{t("models.directoryDiscounted")}</span>
              <ChevronDown size={16} />
            </summary>
            <p>{t("models.directoryUnpublished")}</p>
          </details>
          <details>
            <summary>
              <Cpu size={16} />
              <span>{t("models.directoryContext")}</span>
              <ChevronDown aria-hidden="true" size={16} />
            </summary>
            <label>
              <span className="sr-only">{t("models.referenceContext")}</span>
              <select
                onChange={(event) => {
                  setMinContext(event.target.value);
                  updateShareableSearch({ minContext: event.target.value });
                }}
                value={minContext}
              >
                <option value="all">{t("models.modalityAll")}</option>
                <option value="32768">32K+</option>
                <option value="131072">128K+</option>
                <option value="1000000">1M+</option>
              </select>
            </label>
          </details>
          <details>
            <summary>
              <CircleDollarSign size={16} />
              <span>{t("models.directoryPrompt")}</span>
              <ChevronDown aria-hidden="true" size={16} />
            </summary>
            <label>
              <span className="sr-only">{t("models.referenceInputPrice")}</span>
              <select
                onChange={(event) => {
                  setMaxInputPrice(event.target.value);
                  updateShareableSearch({ maxInputPrice: event.target.value });
                }}
                value={maxInputPrice}
              >
                <option value="all">{t("models.modalityAll")}</option>
                <option value="1">≤ $1 / M</option>
                <option value="5">≤ $5 / M</option>
                <option value="20">≤ $20 / M</option>
              </select>
            </label>
          </details>
          <details>
            <summary>
              <Shapes size={16} />
              <span>{t("models.directorySeries")}</span>
              <ChevronDown size={16} />
            </summary>
            <select
              aria-label={t("models.directorySeries")}
              value={series}
              onChange={(event) => setSeries(event.target.value)}
            >
              <option value="all">{t("models.modalityAll")}</option>
              {seriesOptions.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </details>
          <details className="model-filter-unpublished">
            <summary>
              <Tags size={16} />
              <span>{t("models.directoryCategories")}</span>
              <ChevronDown size={16} />
            </summary>
            <p>{t("models.directoryUnpublished")}</p>
          </details>
          <details>
            <summary>
              <Code size={16} />
              <span>{t("models.supportedParams")}</span>
              <ChevronDown aria-hidden="true" size={16} />
            </summary>
            <div className="model-directory-parameter-options">
              {parameterOptions.map((parameter) => (
                <label className="model-filter-check" key={parameter}>
                  <input
                    type="checkbox"
                    checked={selectedParameters.includes(parameter)}
                    onChange={() =>
                      setSelectedParameters((previous) =>
                        previous.includes(parameter)
                          ? previous.filter((item) => item !== parameter)
                          : [...previous, parameter],
                      )
                    }
                  />
                  <span>{parameter}</span>
                </label>
              ))}
            </div>
          </details>
          <details className="model-filter-unpublished">
            <summary>
              <FlaskConical size={16} />
              <span>{t("models.directoryDistillable")}</span>
              <ChevronDown size={16} />
            </summary>
            <p>{t("models.directoryUnpublished")}</p>
          </details>
          <details className="model-filter-unpublished">
            <summary>
              <ShieldCheck size={16} />
              <span>{t("models.directoryZdr")}</span>
              <ChevronDown size={16} />
            </summary>
            <p>{t("models.directoryUnpublished")}</p>
          </details>
          <details className="model-filter-unpublished">
            <summary>
              <Globe size={16} />
              <span>{t("models.directoryRegion")}</span>
              <ChevronDown size={16} />
            </summary>
            <p>{t("models.directoryUnpublished")}</p>
          </details>{" "}
          <details>
            <summary>
              <CircleDollarSign size={16} />
              <span>{t("models.directoryOutput")}</span>
              <ChevronDown aria-hidden="true" size={16} />
            </summary>
            <label>
              <span className="sr-only">
                {t("models.referenceOutputPrice")}
              </span>
              <select
                onChange={(event) => {
                  setMaxOutputPrice(event.target.value);
                  updateShareableSearch({ maxOutputPrice: event.target.value });
                }}
                value={maxOutputPrice}
              >
                <option value="all">{t("models.modalityAll")}</option>
                <option value="5">≤ $5 / M</option>
                <option value="20">≤ $20 / M</option>
                <option value="50">≤ $50 / M</option>
              </select>
            </label>
          </details>
          <details>
            <summary>
              <Calendar size={16} />
              <span>{t("models.directoryAge")}</span>
              <ChevronDown size={16} />
            </summary>
            <select
              aria-label={t("models.directoryAge")}
              value={maxAge}
              onChange={(event) => setMaxAge(event.target.value)}
            >
              <option value="all">{t("models.modalityAll")}</option>
              {[7, 30, 90, 365].map((days) => (
                <option key={days} value={days}>
                  {t("models.directoryDays").replace("{days}", String(days))}
                </option>
              ))}
            </select>
          </details>
          <details>
            <summary>
              <Shapes size={16} />
              <span>{t("models.catalogAuthor")}</span>
              <ChevronDown aria-hidden="true" size={16} />
            </summary>
            <label>
              <span className="sr-only">{t("models.catalogAuthor")}</span>
              <select
                onChange={(event) => {
                  setAuthor(event.target.value);
                  updateShareableSearch({ author: event.target.value });
                }}
                value={author}
              >
                <option value="all">{t("models.catalogAuthorAll")}</option>
                {authors.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          </details>
          <details>
            <summary>
              <ShieldCheck size={16} />
              <span>{t("models.capability")}</span>
              <ChevronDown aria-hidden="true" size={16} />
            </summary>
            <label>
              <span className="sr-only">{t("models.capability")}</span>
              <select
                onChange={(event) => {
                  const nextCapability = event.target
                    .value as ModelCapabilityFilter;
                  setCapability(nextCapability);
                  updateShareableSearch({ capability: nextCapability });
                }}
                value={capability}
              >
                {modelCapabilityFilters.map((item) => (
                  <option key={item} value={item}>
                    {t(`models.capability.${item}`)}
                  </option>
                ))}
              </select>
            </label>
          </details>
          <button
            data-slot="model-directory-button"
            className="model-directory-reset"
            type="button"
            onClick={resetDirectoryFilters}
          >
            {t("models.directoryReset")}
          </button>
        </aside>

        <div
          className="model-directory-results"
          id="model-directory-results"
          tabIndex={-1}
        >
          {callableStatus === "ready" ? (
            <div
              className="model-directory-notice"
              data-model-catalog-scope="eligibility"
            >
              {t("models.catalogUnifiedBody")
                .replace("{total}", unifiedCatalog.totalCount.toString())
                .replace(
                  "{available}",
                  unifiedCatalog.availableCount.toString(),
                )}
            </div>
          ) : null}
          {callableStatus !== "ready" ? (
            <div
              className="model-directory-notice"
              data-model-eligibility={callableStatus}
            >
              {callableStatus === "loading"
                ? t("models.catalogEligibilityLoading")
                : t("models.catalogEligibilityUnavailable")}
            </div>
          ) : null}
          {loadFailed ? (
            <div className="model-directory-notice" data-model-catalog-fallback>
              <span>{t("models.catalogLoadFailed")}</span>
              <button
                data-slot="model-directory-button"
                onClick={() => window.location.reload()}
                type="button"
              >
                {t("common.retry")}
              </button>
            </div>
          ) : null}
          {!snapshot && !loadFailed ? (
            <div className="model-directory-notice" data-model-catalog-loading>
              {t("models.catalogLoading")}
            </div>
          ) : null}

          <section
            className={`model-reference-list is-${displayMode}`}
            data-model-display={displayMode}
          >
            {visibleModels.length === 0 ? (
              <div className="model-directory-empty">
                {t("models.directoryEmpty")}
              </div>
            ) : null}
            {visibleModels.map((model) => {
              const internalDetailParams = splitUnifiedModelId(model.id);
              return (
                <article
                  className="model-reference-row"
                  data-model-id={model.id}
                  key={model.id}
                >
                  <div className="model-reference-identity">
                    <div className="model-reference-title">
                      <span aria-hidden="true" className="model-avatar">
                        {model.author
                          .replace(/^~/, "")
                          .slice(0, 1)
                          .toUpperCase()}
                      </span>
                      <Link
                        className="model-directory-title-link"
                        params={internalDetailParams}
                        search={emptyModelSearch}
                        to="/models/$provider/$model"
                      >
                        <strong>{model.name}</strong>
                      </Link>
                      <span
                        className="model-directory-modality-badge"
                        title={model.outputModalities.join(", ")}
                      >
                        {model.outputModalities.includes("text") ? (
                          <Type size={13} />
                        ) : (
                          <Layers size={13} />
                        )}
                      </span>
                      <span
                        className="model-directory-modality-badge model-directory-availability-badge"
                        data-model-availability={model.status}
                      >
                        {model.status === "available"
                          ? t("models.catalogEvidenceEligible")
                          : t("models.catalogEvidenceDiscovered")}
                      </span>
                      <div className="model-directory-row-tools">
                        <button
                          data-slot="model-directory-button"
                          aria-label={t("models.directoryCopy").replace(
                            "{model}",
                            model.name,
                          )}
                          title={
                            copyFeedback?.id === model.id &&
                            copyFeedback.status === "copied"
                              ? t("models.directoryCopied")
                              : model.id
                          }
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(model.id);
                              setCopyFeedback({
                                id: model.id,
                                status: "copied",
                              });
                            } catch {
                              setCopyFeedback({
                                id: model.id,
                                status: "failed",
                              });
                            }
                          }}
                        >
                          <Copy size={15} />
                        </button>
                        {copyFeedback?.id === model.id ? (
                          <span
                            className={`model-directory-copy-status is-${copyFeedback.status}`}
                            role="status"
                          >
                            {t(
                              copyFeedback.status === "copied"
                                ? "models.directoryCopySuccess"
                                : "models.directoryCopyFailed",
                            ).replace("{model}", model.name)}
                          </span>
                        ) : null}
                        <button
                          data-slot="model-directory-button"
                          aria-label={t("models.directoryPin").replace(
                            "{model}",
                            model.name,
                          )}
                          aria-pressed={pinnedIds.includes(model.id)}
                          type="button"
                          onClick={() => togglePin(model.id)}
                        >
                          <Star
                            size={16}
                            fill={
                              pinnedIds.includes(model.id)
                                ? "currentColor"
                                : "none"
                            }
                          />
                        </button>
                      </div>
                    </div>
                    <p>{model.description}</p>
                    <div className="model-reference-meta">
                      <span>
                        {t("models.byAuthor").replace("{author}", model.author)}
                      </span>
                      {model.created ? (
                        <time
                          dateTime={new Date(
                            model.created * 1000,
                          ).toISOString()}
                        >
                          {new Date(model.created * 1000).toLocaleDateString(
                            locale === "zh-CN" ? "zh-CN" : "en-US",
                            {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                              timeZone: "UTC",
                            },
                          )}
                        </time>
                      ) : null}
                      <span>{formatContextLength(model.contextLength, t)}</span>
                      <span>
                        {t("models.input")}:{" "}
                        {formatUnifiedModelCatalogPrice(model, "input", locale)}
                      </span>
                      <span>
                        {t("models.output")}:{" "}
                        {formatUnifiedModelCatalogPrice(
                          model,
                          "output",
                          locale,
                        )}
                      </span>
                    </div>
                  </div>
                  <details className="model-reference-actions">
                    <summary aria-label={t("models.directoryAvailability")}>
                      <Info size={14} />
                    </summary>{" "}
                    <span
                      data-model-evidence-tier={
                        model.status === "available" ? "eligible" : "discovered"
                      }
                    >
                      {model.status === "available"
                        ? t("models.catalogEvidenceEligible")
                        : t("models.catalogEvidenceDiscovered")}
                    </span>
                    <span data-model-live-verification="unknown">
                      {t("models.catalogEvidenceLiveUnknown")}
                    </span>
                    <Link
                      className="model-detail-link"
                      params={internalDetailParams}
                      search={emptyModelSearch}
                      to="/models/$provider/$model"
                    >
                      {t("models.viewDetails")}
                    </Link>
                  </details>
                </article>
              );
            })}
          </section>
          <details
            className="model-reference-count"
            data-model-count-basis="exact-id-union"
          >
            <summary>
              <Info size={14} />
              {visibleModels.length.toLocaleString()} /{" "}
              {unifiedCatalog.totalCount.toLocaleString()} {t("common.models")}
            </summary>
            <p className="muted">{t("models.catalogEvidenceScope")}</p>
            {snapshot ? (
              <p className="muted">
                {t("models.catalogEvidenceObserved").replace(
                  "{time}",
                  new Date(snapshot.fetchedAt)
                    .toISOString()
                    .replace("T", " ")
                    .replace(/\.\d{3}Z$/, " UTC"),
                )}
              </p>
            ) : null}
          </details>
        </div>
      </div>
    </div>
  );
}

function splitUnifiedModelId(modelId: string) {
  const separator = modelId.indexOf("/");
  if (separator < 1 || separator === modelId.length - 1) {
    return { model: modelId, provider: "unknown" };
  }

  return {
    model: modelId.slice(separator + 1),
    provider: modelId.slice(0, separator),
  };
}

function formatContextLength(value: number, t: Translate) {
  if (value <= 0) {
    return t("models.contextNotPublished");
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toLocaleString(undefined, {
      maximumFractionDigits: 2,
    })}M context`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toLocaleString(undefined, {
      maximumFractionDigits: 1,
    })}K context`;
  }
  return `${value.toLocaleString()} context`;
}

const modelCapabilityFilters = [
  "all",
  "vision",
  "streaming",
  "structured",
  "byok",
  "zdr",
] as const;
type ModelCapabilityFilter = (typeof modelCapabilityFilters)[number];
type ModelSort = "input" | "output" | "context" | "latency" | "errors";
type UnifiedCatalogSort = "context" | "input" | "newest" | "output";
type UnifiedDiscoveryInitialSearch = {
  capability?: ModelCapabilityFilter;
  max_input_price?: number;
  max_output_price?: number;
  min_context?: number;
  provider?: string;
  q?: string;
  sort?: ModelSort;
};
type ActiveModelFilterKey =
  | "capability"
  | "maxInputPrice"
  | "maxOutputPrice"
  | "minContext"
  | "provider"
  | "query"
  | "sort";
type ModelQuickFilter = {
  capability?: ModelCapabilityFilter;
  key: string;
  labelKey: string;
  maxInputPrice?: string;
  maxOutputPrice?: string;
  minContext?: string;
  sort?: ModelSort;
};

const maxCatalogComparedModels = 4;

const modelQuickFilters: Array<ModelQuickFilter> = [
  {
    key: "budget",
    labelKey: "models.quickBudget",
    maxInputPrice: "0.5",
    maxOutputPrice: "2",
    sort: "input",
  },
  {
    key: "long-context",
    labelKey: "models.quickLongContext",
    minContext: "200000",
    sort: "context",
  },
  {
    capability: "vision",
    key: "vision",
    labelKey: "models.quickVision",
  },
];

type CatalogModel = GatewayModel;
type Translate = ReturnType<typeof useI18n>["t"];

function isModelQuickFilterActive(
  filter: ModelQuickFilter,
  state: {
    capability: ModelCapabilityFilter;
    maxInputPrice: string;
    maxOutputPrice: string;
    minContext: string;
    sort: ModelSort;
  },
) {
  const matchesCapability =
    filter.capability === undefined || filter.capability === state.capability;
  const matchesInputPrice =
    filter.maxInputPrice === undefined ||
    filter.maxInputPrice === normalizeNumericSearchValue(state.maxInputPrice);
  const matchesOutputPrice =
    filter.maxOutputPrice === undefined ||
    filter.maxOutputPrice === normalizeNumericSearchValue(state.maxOutputPrice);
  const matchesMinContext =
    filter.minContext === undefined ||
    filter.minContext === normalizePositiveIntegerSearchValue(state.minContext);
  const matchesSort = filter.sort === undefined || filter.sort === state.sort;

  // Quick filters are presets, not exclusive modes. A preset is active when all
  // of the decisions it owns are currently represented in the catalog state.
  return (
    matchesCapability &&
    matchesInputPrice &&
    matchesOutputPrice &&
    matchesMinContext &&
    matchesSort
  );
}

function buildActiveModelFilterChips(
  filters: {
    capability: ModelCapabilityFilter;
    maxInputPrice: string;
    maxOutputPrice: string;
    minContext: string;
    provider: string;
    query: string;
    sort: ModelSort;
  },
  t: Translate,
) {
  const chips: Array<{ key: ActiveModelFilterKey; label: string }> = [];
  const normalizedMaxInput = normalizeNumericSearchValue(filters.maxInputPrice);
  const normalizedMaxOutput = normalizeNumericSearchValue(
    filters.maxOutputPrice,
  );
  const normalizedMinContext = normalizePositiveIntegerSearchValue(
    filters.minContext,
  );

  // Active chips mirror the URL parameters, so users can remove one catalog
  // decision without losing the rest of their comparison context.
  if (filters.query.trim().length > 0) {
    chips.push({
      key: "query",
      label: t("models.activeSearch").replace("{value}", filters.query.trim()),
    });
  }

  if (filters.provider !== "all") {
    chips.push({
      key: "provider",
      label: t("models.activeProvider").replace("{value}", filters.provider),
    });
  }

  if (filters.capability !== "all") {
    chips.push({
      key: "capability",
      label: t("models.activeCapability").replace(
        "{value}",
        t(`models.capability.${filters.capability}`),
      ),
    });
  }

  if (filters.sort !== "input") {
    chips.push({
      key: "sort",
      label: t("models.activeSort").replace(
        "{value}",
        t(modelSortLabelKeyByValue[filters.sort]),
      ),
    });
  }

  if (normalizedMaxInput) {
    chips.push({
      key: "maxInputPrice",
      label: t("models.activeMaxInput").replace("{value}", normalizedMaxInput),
    });
  }

  if (normalizedMaxOutput) {
    chips.push({
      key: "maxOutputPrice",
      label: t("models.activeMaxOutput").replace(
        "{value}",
        normalizedMaxOutput,
      ),
    });
  }

  if (normalizedMinContext) {
    chips.push({
      key: "minContext",
      label: t("models.activeMinContext").replace(
        "{value}",
        Number(normalizedMinContext).toLocaleString(),
      ),
    });
  }

  return chips;
}

const modelSortLabelKeyByValue: Record<ModelSort, string> = {
  context: "models.largestContext",
  errors: "models.lowestErrors",
  input: "models.lowestInput",
  latency: "models.lowestLatency",
  output: "models.lowestOutput",
};

function getModelTableSortState(activeSort: ModelSort, columnSort: ModelSort) {
  // Each catalog metric has a single product-approved direction: prices,
  // latency, and errors are lowest-first; context is largest-first.
  if (activeSort !== columnSort) {
    return "none";
  }

  return columnSort === "context" ? "descending" : "ascending";
}

const emptyCompareSearch = {
  models: undefined,
};

function compareSearchForCatalogSelection(modelIds: Array<string>) {
  return {
    models: modelIds.length > 0 ? modelIds.join(",") : undefined,
  };
}

function providerSearchForModelProvider(provider: string) {
  // The provider catalog already searches id/name/description, so q gives us a
  // stable reverse link without adding another provider-page search parameter.
  return {
    ...emptyProviderSearch,
    q: provider,
  };
}

function playgroundSearchForCatalogModel(model: string, provider: string) {
  // Catalog rows are high-intent comparison surfaces. Send model and provider
  // intent to Playground without exposing prompts, attribution headers, or keys.
  return createPlaygroundSearch({
    model,
    providerOnly: provider,
  });
}

function endpointCatalogHref(model: string) {
  // Catalog endpoint links expose routing metadata only. Keep them secret-free
  // so public model discovery can hand developers directly to JSON preflight.
  return `/api/v1/models/${model}/endpoints`;
}

function syncModelSearch(filters: {
  capability: ModelCapabilityFilter;
  maxInputPrice: string;
  maxOutputPrice: string;
  minContext: string;
  provider: string;
  q: string;
  sort: ModelSort;
}) {
  replaceModelDirectorySearch({
    capability: filters.capability,
    max_input_price: normalizeNumericSearchValue(filters.maxInputPrice),
    max_output_price: normalizeNumericSearchValue(filters.maxOutputPrice),
    min_context: normalizePositiveIntegerSearchValue(filters.minContext),
    provider: filters.provider as ProviderId | "all",
    q: filters.q,
    sort: filters.sort,
  });
}

function parseSearchString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0
    ? value.slice(0, 120)
    : undefined;
}

function parseModelNumberSearch(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") {
    return undefined;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function parseModelIntegerSearch(value: unknown) {
  const parsed = parseModelNumberSearch(value);

  return parsed !== undefined && Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : undefined;
}

function readOptionalNumberFilter(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const parsed = Number(trimmed);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function normalizeNumericSearchValue(value: string) {
  return readOptionalNumberFilter(value)?.toString();
}

function readOptionalPositiveIntegerFilter(value: string) {
  const parsed = readOptionalNumberFilter(value);

  return parsed !== undefined && Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : undefined;
}

function normalizePositiveIntegerSearchValue(value: string) {
  return readOptionalPositiveIntegerFilter(value)?.toString();
}

function parseModelCapabilitySearch(
  value: unknown,
): ModelCapabilityFilter | undefined {
  return modelCapabilityFilters.includes(value as ModelCapabilityFilter)
    ? (value as ModelCapabilityFilter)
    : undefined;
}

function parseModelProviderSearch(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }

  return gatewayProviders.some((provider) => provider.id === value)
    ? value
    : undefined;
}

function parseModelSortSearch(value: unknown): ModelSort | undefined {
  return value === "input" ||
    value === "output" ||
    value === "context" ||
    value === "latency" ||
    value === "errors"
    ? value
    : undefined;
}

function mapUnifiedCatalogSortToModelSort(
  sort: UnifiedCatalogSort,
): ModelSort | undefined {
  return sort === "newest" ? undefined : sort;
}

function matchesCapabilityFilter(
  model: CatalogModel,
  filter: ModelCapabilityFilter,
) {
  const provider = gatewayProviders.find((item) => item.id === model.provider);

  switch (filter) {
    case "vision":
      return (model.capabilities.input as readonly string[]).includes("image");
    case "streaming":
      return provider?.features.streaming ?? false;
    case "structured":
      return provider?.features.structuredOutputs ?? false;
    case "byok":
      return provider?.features.byok ?? false;
    case "zdr":
      return provider?.features.zeroDataRetention ?? false;
    case "all":
    default:
      return true;
  }
}

function mapModelSortToUnifiedCatalogSort(
  sort: ModelSort | undefined,
): UnifiedCatalogSort {
  switch (sort) {
    case "output":
      return "output";
    case "context":
      return "context";
    case "latency":
    case "errors":
      return "newest";
    case "input":
      return "input";
    default:
      return "newest";
  }
}

function matchesUnifiedCapabilityFilter(
  model: UnifiedModelCatalogRow,
  filter: ModelCapabilityFilter,
  localModels: ReadonlyArray<GatewayModel>,
) {
  if (filter === "all") return true;
  if (filter === "vision") return model.inputModalities.includes("image");

  const localProvider = localModels.find(
    (localModel) => localModel.id === model.id,
  )?.provider;
  const provider = gatewayProviders.find(
    (candidate) =>
      candidate.id === localProvider || candidate.id === model.author,
  );

  switch (filter) {
    case "streaming":
      return provider?.features.streaming ?? false;
    case "structured":
      return provider?.features.structuredOutputs ?? false;
    case "byok":
      return provider?.features.byok ?? false;
    case "zdr":
      return provider?.features.zeroDataRetention ?? false;
    default:
      return false;
  }
}

function buildModelSummary(catalog: ReadonlyArray<GatewayModel>) {
  // The catalog summary is derived from the model registry instead of hardcoded
  // marketing numbers, so it stays accurate as providers and prices change.
  return {
    largestContext: Math.max(
      ...catalog.map((model) => model.capabilities.contextWindow),
    ),
    lowestInput: Math.min(
      ...catalog.map((model) => model.pricing.inputPerMillionUsd),
    ),
  };
}
