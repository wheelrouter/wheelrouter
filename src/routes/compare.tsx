import { createFileRoute, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";

import {
  gatewayModels,
  getModelPath,
  type GatewayModel,
} from "#/lib/ai/models";
import { gatewayProviders } from "#/lib/ai/providers";
import { useI18n } from "#/lib/i18n";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";
import type { OpenRouterDiscoveryModel } from "#/lib/openrouter-discovery-catalog";
import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";
import {
  createPlaygroundSearch,
  emptyModelSearch,
  emptyProviderSearch,
} from "#/lib/public-route-search";
import { listProviderStatus } from "#/lib/usage";

const maxSelectedModels = 4;
const defaultPickerModelLimit = 24;
const searchedPickerModelLimit = 48;

export const Route = createFileRoute("/compare")({
  head: () => ({
    links: [
      {
        href: "/compare",
        rel: "canonical",
      },
      ...createLocaleAlternateLinks("/compare"),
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
        title: "WheelRouter Model Compare",
      },
      {
        name: "description",
        content:
          "Compare AI models side by side by provider, input price, output price, context window, modalities, fallback routes, BYOK, and data policy.",
      },
      {
        property: "og:title",
        content: "WheelRouter Model Compare",
      },
      {
        property: "og:description",
        content:
          "Shareable model comparison for price, context, fallback, provider capabilities, and OpenAI-compatible routing decisions.",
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
          "@type": "WebPage",
          description:
            "Shareable AI model comparison for price, context window, provider capabilities, fallback routes, and data policy.",
          isPartOf: {
            "@type": "WebSite",
            name: "WheelRouter",
          },
          mainEntity: {
            "@type": "ItemList",
            name: "Comparable AI models",
            numberOfItems: comparableModels.length,
          },
          name: "WheelRouter Model Compare",
          url: "/compare",
        }),
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    models: parseCompareModelsSearch(search.models),
  }),
  beforeLoad: async () => ({
    providerStatus: await listProviderStatus(),
  }),
  component: ComparePage,
});

function ComparePage() {
  const { providerStatus } = Route.useRouteContext();
  const search = Route.useSearch();
  const { t } = useI18n();
  const providerMetricsByName = useMemo(
    () =>
      new Map<string, ProviderStatusRow>(
        providerStatus
          .filter(hasMeasuredProviderMetrics)
          .map((provider) => [provider.provider, provider]),
      ),
    [providerStatus],
  );
  const [selectedIds, setSelectedIds] = useState(() =>
    parseSelectedModelIds(search.models),
  );
  const [pickerQuery, setPickerQuery] = useState("");
  const selectedModels = useMemo(
    () =>
      selectedIds
        .map((modelId) => comparableModelsById.get(modelId))
        .filter((model): model is ComparedModel => Boolean(model)),
    [selectedIds],
  );
  const pickerModels = useMemo(
    () => buildPickerModels(selectedIds, pickerQuery),
    [pickerQuery, selectedIds],
  );
  const comparisonSummary = useMemo(
    () => buildComparisonSummary(selectedModels, providerMetricsByName),
    [providerMetricsByName, selectedModels],
  );

  function toggleModel(modelId: string) {
    setSelectedIds((current) => {
      if (current.includes(modelId)) {
        const next = current.filter((item) => item !== modelId);

        syncComparisonSearch(next);

        return next;
      }

      if (current.length >= maxSelectedModels) {
        return current;
      }

      const next = [...current, modelId];

      syncComparisonSearch(next);

      return next;
    });
  }

  function resetComparison() {
    setSelectedIds(defaultComparedModelIds);
    syncComparisonSearch(defaultComparedModelIds);
  }

  function clearComparison() {
    setSelectedIds([]);
    syncComparisonSearch([]);
  }

  const isDefaultSelection = isDefaultComparison(selectedIds);

  return (
    <main className="models-page">
      <section className="compare-page-header">
        <h1>{t("compare.title")}</h1>
        <p className="muted">{t("compare.subtitle")}</p>
      </section>

      <section className="compare-picker" aria-label="Model comparison picker">
        <div className="compare-picker-heading">
          <p className="eyebrow">{t("compare.selectModels")}</p>
          <p className="muted">{t("compare.selectHint")}</p>
          <label className="compare-picker-search">
            <span className="sr-only">{t("models.search")}</span>
            <Search aria-hidden="true" size={17} />
            <input
              data-compare-picker-search
              onChange={(event) => setPickerQuery(event.target.value)}
              placeholder={t("models.searchPlaceholder")}
              type="search"
              value={pickerQuery}
            />
          </label>
          <p className="compare-picker-result-count" aria-live="polite">
            {pickerResultLabel(pickerModels.length, comparableModels.length, t)}
          </p>
        </div>
        <div className="compare-picker-options">
          {pickerModels.length > 0 ? (
            pickerModels.map((model) => (
              <label
                data-compare-picker-model-id={model.id}
                data-selected={selectedIds.includes(model.id)}
                key={model.id}
              >
                <input
                  checked={selectedIds.includes(model.id)}
                  disabled={
                    selectedIds.length >= maxSelectedModels &&
                    !selectedIds.includes(model.id)
                  }
                  onChange={() => toggleModel(model.id)}
                  type="checkbox"
                />
                <span>
                  <strong>{model.name}</strong>
                  <small>{model.id}</small>
                </span>
              </label>
            ))
          ) : (
            <p className="compare-picker-empty">{t("models.emptyTitle")}</p>
          )}
        </div>
      </section>

      <section className="compare-selection-summary" aria-live="polite">
        <p>
          {t("compare.selectionSummary")
            .replace("{selected}", selectedModels.length.toString())
            .replace("{max}", maxSelectedModels.toString())}
        </p>
        {isDefaultSelection ? (
          <span>{t("compare.defaultSelection")}</span>
        ) : (
          <button
            data-compare-action="reset"
            onClick={resetComparison}
            type="button"
          >
            {t("compare.resetSelection")}
          </button>
        )}
        {selectedModels.length > 0 ? (
          <button
            data-compare-action="clear"
            onClick={clearComparison}
            type="button"
          >
            {compareActionLabel("clear", t)}
          </button>
        ) : null}
      </section>

      <section className="compare-summary-grid">
        <article>
          <span>{t("compare.selected")}</span>
          <strong>
            {selectedModels.length}/{maxSelectedModels}
          </strong>
          <p>{t("compare.selectedBody")}</p>
        </article>
        <article>
          <span>{t("compare.cheapestInput")}</span>
          <strong>{comparisonSummary.cheapestInput?.name ?? "n/a"}</strong>
          <p>
            {comparisonSummary.cheapestInput
              ? formatPrice(
                  comparisonSummary.cheapestInput.inputPricePerMillion,
                  comparisonSummary.cheapestInput,
                  t,
                )
              : t("compare.no")}
          </p>
        </article>
        <article>
          <span>{t("compare.largestContext")}</span>
          <strong>{comparisonSummary.largestContext?.name ?? "n/a"}</strong>
          <p>
            {comparisonSummary.largestContext
              ? formatContext(comparisonSummary.largestContext.contextWindow)
              : t("compare.no")}
          </p>
        </article>
        <article>
          <span>{t("compare.bestFallback")}</span>
          <strong>{comparisonSummary.bestFallback?.name ?? "n/a"}</strong>
          <p>
            {comparisonSummary.bestFallback
              ? t("compare.bestFallbackBody")
              : noLocalRouteData(t)}
          </p>
        </article>
        <article>
          <span>{t("compare.fastestProvider")}</span>
          <strong>{comparisonSummary.fastestProvider?.name ?? "n/a"}</strong>
          <p>
            {comparisonSummary.fastestProvider
              ? formatProviderLatency(
                  providerMetricsByName.get(
                    comparisonSummary.fastestProvider.gatewayModel!.provider,
                  )?.avgLatencyMs,
                  t,
                )
              : noLocalRouteData(t)}
          </p>
        </article>
      </section>

      <section className="compare-grid">
        {selectedModels.map((model) => {
          const providerMetrics = model.gatewayModel
            ? providerMetricsByName.get(model.gatewayModel.provider)
            : undefined;
          const providerStatus = providerMetrics?.status;

          return (
            <article
              className="compare-card"
              data-compare-model-id={model.id}
              key={model.id}
            >
              <div>
                {model.gatewayModel ? (
                  <Link
                    className="provider-discovery-link"
                    search={providerSearchForComparedModel(model.provider)}
                    to="/providers"
                  >
                    {model.provider}
                  </Link>
                ) : (
                  <span className="provider-discovery-link">
                    {model.provider}
                  </span>
                )}
                <h2>{model.name}</h2>
                <div className="model-provider-health compare-health">
                  {providerStatus ? (
                    <>
                      <span className={`status-pill compact ${providerStatus}`}>
                        {t(`status.${providerStatus}`)}
                      </span>
                      <span>
                        {t("compare.latency")}{" "}
                        {formatProviderLatency(providerMetrics.avgLatencyMs, t)}
                      </span>
                      <span>
                        {t("compare.errorRate")}{" "}
                        {(providerMetrics.errorRate * 100).toFixed(1)}%
                      </span>
                    </>
                  ) : (
                    <span className="status-pill compact">
                      {model.source === "discovery"
                        ? discoveryOnlyLabel(t)
                        : noLocalRouteData(t)}
                    </span>
                  )}
                </div>
                <code>{model.id}</code>
                <button
                  aria-label={`${compareActionLabel("remove", t)} ${model.name}`}
                  data-compare-action="remove"
                  onClick={() => toggleModel(model.id)}
                  type="button"
                >
                  {compareActionLabel("remove", t)}
                </button>
                {model.gatewayModel ? (
                  <>
                    <Link
                      className="model-detail-link"
                      to={getModelPath(model.gatewayModel)}
                    >
                      {t("compare.details")}
                    </Link>
                    <a
                      className="model-detail-link secondary"
                      href={endpointComparisonHref(model.id)}
                    >
                      {t("compare.endpointJson")}
                    </a>
                    <Link
                      className="model-detail-link"
                      search={playgroundSearchForComparedModel(
                        model.id,
                        model.gatewayModel.provider,
                      )}
                      to="/playground"
                    >
                      {t("common.playground")}
                    </Link>
                  </>
                ) : (
                  <Link
                    className="model-detail-link"
                    params={modelDetailParams(model.id)}
                    search={emptyModelSearch}
                    to="/models/$provider/$model"
                  >
                    {t("compare.details")}
                  </Link>
                )}
              </div>

              <div className="compare-tags">
                {getCompareTags(model).map((tag) => (
                  <span key={tag}>{t(tag)}</span>
                ))}
              </div>

              <dl>
                <CompareRow
                  label={t("compare.provider")}
                  value={model.provider}
                />
                <CompareRow
                  label={t("compare.inputPrice")}
                  value={formatPrice(model.inputPricePerMillion, model, t)}
                />
                <CompareRow
                  label={t("compare.outputPrice")}
                  value={formatPrice(model.outputPricePerMillion, model, t)}
                />
                <CompareRow
                  label={t("compare.context")}
                  value={
                    model.contextWindow === null
                      ? notPublished(t)
                      : formatContext(model.contextWindow)
                  }
                />
                <CompareRow
                  label={t("compare.latency")}
                  value={
                    providerMetrics
                      ? formatProviderLatency(providerMetrics.avgLatencyMs, t)
                      : noLocalRouteData(t)
                  }
                />
                <CompareRow
                  label={t("compare.errorRate")}
                  value={
                    providerMetrics
                      ? `${(providerMetrics.errorRate * 100).toFixed(1)}%`
                      : noLocalRouteData(t)
                  }
                />
                <CompareRow
                  label={t("compare.modalities")}
                  value={`${model.inputModalities.join(", ")} -> ${model.outputModalities.join(", ")}`}
                />
                <CompareRow
                  label={t("compare.streaming")}
                  value={
                    model.gatewayModel
                      ? t(
                          getProviderProfile(model.gatewayModel.provider)
                            ?.features.streaming
                            ? "compare.yes"
                            : "compare.planned",
                        )
                      : noLocalRouteData(t)
                  }
                />
                <CompareRow
                  label={t("compare.structured")}
                  value={
                    model.gatewayModel
                      ? t(
                          getProviderProfile(model.gatewayModel.provider)
                            ?.features.structuredOutputs
                            ? "compare.yes"
                            : "compare.planned",
                        )
                      : catalogSupportLabel(
                          model.supportedParameters.includes(
                            "structured_outputs",
                          ),
                          t,
                        )
                  }
                />
                <CompareRow
                  label={t("compare.byok")}
                  value={
                    model.gatewayModel
                      ? t(
                          getProviderProfile(model.gatewayModel.provider)
                            ?.features.byok
                            ? "compare.yes"
                            : "compare.no",
                        )
                      : noLocalRouteData(t)
                  }
                />
                <CompareRow
                  label={t("compare.dataPolicy")}
                  value={
                    model.gatewayModel
                      ? (getProviderProfile(model.gatewayModel.provider)
                          ?.dataPolicy ?? notPublished(t))
                      : noLocalRouteData(t)
                  }
                />
                <CompareRow
                  label={t("compare.fallback")}
                  value={
                    model.gatewayModel?.fallbacks?.length
                      ? model.gatewayModel.fallbacks
                          .map(
                            (fallback) =>
                              `${fallback.provider}/${fallback.upstreamModel}`,
                          )
                          .join(", ")
                      : model.gatewayModel
                        ? t("compare.no")
                        : noLocalRouteData(t)
                  }
                />
                <CompareRow
                  label={t("compare.upstream")}
                  value={
                    model.gatewayModel
                      ? model.gatewayModel.upstreamModel
                      : noLocalRouteData(t)
                  }
                />
              </dl>
            </article>
          );
        })}
      </section>
    </main>
  );
}

type Translation = ReturnType<typeof useI18n>["t"];

type ComparedModel = {
  contextWindow: number | null;
  discoveryModel: OpenRouterDiscoveryModel | null;
  gatewayModel: GatewayModel | null;
  id: string;
  inputModalities: Array<string>;
  inputPricePerMillion: number | null;
  name: string;
  outputModalities: Array<string>;
  outputPricePerMillion: number | null;
  provider: string;
  source: "discovery" | "gateway";
  supportedParameters: Array<string>;
};

type ProviderStatusRow = Awaited<ReturnType<typeof listProviderStatus>>[number];

const defaultComparedModelIds = gatewayModels
  .slice(0, 3)
  .map((model) => model.id);
const comparableModels = buildComparableModels();
const comparableModelsById = new Map(
  comparableModels.map((model) => [model.id, model]),
);
const availableModelIds = new Set(comparableModels.map((model) => model.id));

function buildPickerModels(selectedIds: Array<string>, query: string) {
  const selected = selectedIds
    .map((modelId) => comparableModelsById.get(modelId))
    .filter((model): model is ComparedModel => Boolean(model));
  const selectedSet = new Set(selectedIds);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const candidates = comparableModels.filter((model) => {
    if (selectedSet.has(model.id)) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    return [model.name, model.id, model.provider].some((value) =>
      value.toLocaleLowerCase().includes(normalizedQuery),
    );
  });
  const limit = normalizedQuery
    ? searchedPickerModelLimit
    : defaultPickerModelLimit;

  return [...selected, ...candidates.slice(0, limit)];
}

function pickerResultLabel(visible: number, total: number, t: Translation) {
  return t("compare.pickerResultCount")
    .replace("{visible}", visible.toString())
    .replace("{total}", total.toString());
}

function providerSearchForComparedModel(provider: string) {
  // Keep compare cards connected to provider discovery, mirroring the model
  // catalog link behavior without introducing another provider-page param.
  return {
    ...emptyProviderSearch,
    q: provider,
  };
}

function playgroundSearchForComparedModel(model: string, provider: string) {
  // Compare is where users narrow options; handing the selected model to the
  // Playground preserves model and provider intent without sharing prompts or
  // secrets, keeping endpoint-aware evaluation inside this product.
  return createPlaygroundSearch({
    model,
    providerOnly: provider,
  });
}

function endpointComparisonHref(model: string) {
  // Compare cards already represent a model tradeoff decision. This JSON
  // preflight link lets developers inspect provider endpoints without moving
  // prompts, API keys, or attribution state into the URL.
  return `/api/v1/models/${model}/endpoints`;
}

function parseCompareModelsSearch(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }

  const selected = value
    .split(",")
    .map((item) => item.trim())
    .filter((modelId, index, modelIds) => {
      return (
        availableModelIds.has(modelId) && modelIds.indexOf(modelId) === index
      );
    })
    .slice(0, maxSelectedModels);

  return selected.length > 0 ? selected.join(",") : "";
}

function parseSelectedModelIds(value: string | undefined) {
  if (value === undefined) {
    return defaultComparedModelIds;
  }

  return value.split(",").filter((modelId) => availableModelIds.has(modelId));
}

function syncComparisonSearch(modelIds: Array<string>) {
  if (typeof window === "undefined") {
    return;
  }

  const url = new URL(window.location.href);

  // Keep comparison state in the address bar so users can bookmark or share
  // exact model tradeoff decisions without introducing route-level mutation.
  if (isDefaultComparison(modelIds)) {
    url.searchParams.delete("models");
  } else if (modelIds.length === 0) {
    url.searchParams.set("models", "");
  } else {
    url.searchParams.set("models", modelIds.join(","));
  }
  window.history.replaceState(window.history.state, "", url);
}

function isDefaultComparison(modelIds: Array<string>) {
  return modelIds.join(",") === defaultComparedModelIds.join(",");
}

function hasMeasuredProviderMetrics(provider: ProviderStatusRow) {
  return provider.requests > 0 && provider.lastSeenAt !== null;
}

function buildComparisonSummary(
  models: Array<ComparedModel>,
  providerMetricsByName: Map<string, ProviderStatusRow>,
) {
  // The comparison page is a decision surface, so keep recommendation logic
  // deterministic and registry/health-derived instead of relying on hand-written copy.
  return {
    bestFallback:
      [...models]
        .filter((model) => (model.gatewayModel?.fallbacks?.length ?? 0) > 0)
        .sort(
          (left, right) =>
            (right.gatewayModel?.fallbacks?.length ?? 0) -
            (left.gatewayModel?.fallbacks?.length ?? 0),
        )[0] ?? null,
    cheapestInput:
      [...models]
        .filter(
          (model): model is ComparedModel & { inputPricePerMillion: number } =>
            model.inputPricePerMillion !== null,
        )
        .sort(
          (left, right) =>
            left.inputPricePerMillion - right.inputPricePerMillion,
        )[0] ?? null,
    largestContext:
      [...models]
        .filter(
          (model): model is ComparedModel & { contextWindow: number } =>
            model.contextWindow !== null,
        )
        .sort((left, right) => right.contextWindow - left.contextWindow)[0] ??
      null,
    fastestProvider:
      [...models]
        .filter(
          (model) =>
            model.gatewayModel !== null &&
            providerMetricsByName.has(model.gatewayModel.provider),
        )
        .sort(
          (left, right) =>
            (providerMetricsByName.get(left.gatewayModel!.provider)
              ?.avgLatencyMs ?? Number.MAX_SAFE_INTEGER) -
            (providerMetricsByName.get(right.gatewayModel!.provider)
              ?.avgLatencyMs ?? Number.MAX_SAFE_INTEGER),
        )[0] ?? null,
  };
}

function getCompareTags(model: ComparedModel) {
  const provider = model.gatewayModel
    ? getProviderProfile(model.gatewayModel.provider)
    : null;

  return [
    model.inputModalities.includes("image") ? "compare.tagVision" : null,
    provider?.features.streaming ? "compare.tagStreaming" : null,
    provider?.features.structuredOutputs ||
    model.supportedParameters.includes("structured_outputs")
      ? "compare.tagStructured"
      : null,
    provider?.features.byok ? "compare.tagByok" : null,
    provider?.features.zeroDataRetention ? "compare.tagZdr" : null,
  ].filter(Boolean) as Array<string>;
}

function getProviderProfile(providerId: GatewayModel["provider"]) {
  return gatewayProviders.find((provider) => provider.id === providerId);
}

function buildComparableModels() {
  const models = openRouterDiscoverySnapshot.models.map(
    toDiscoveryComparedModel,
  );
  const positions = new Map(models.map((model, index) => [model.id, index]));

  for (const gatewayModel of gatewayModels) {
    const comparableModel = toGatewayComparedModel(gatewayModel);
    const existingIndex = positions.get(gatewayModel.id);

    if (existingIndex === undefined) {
      positions.set(gatewayModel.id, models.length);
      models.push(comparableModel);
    } else {
      models[existingIndex] = comparableModel;
    }
  }

  return models.sort((left, right) => left.name.localeCompare(right.name));
}

function toGatewayComparedModel(model: GatewayModel): ComparedModel {
  return {
    contextWindow: model.capabilities.contextWindow,
    discoveryModel: null,
    gatewayModel: model,
    id: model.id,
    inputModalities: [...model.capabilities.input],
    inputPricePerMillion: model.pricing.inputPerMillionUsd,
    name: model.name,
    outputModalities: [...model.capabilities.output],
    outputPricePerMillion: model.pricing.outputPerMillionUsd,
    provider: model.provider,
    source: "gateway",
    supportedParameters: [...model.supportedParameters],
  };
}

function toDiscoveryComparedModel(
  model: OpenRouterDiscoveryModel,
): ComparedModel {
  return {
    contextWindow:
      model.contextLength > 0
        ? model.contextLength
        : (model.topProvider.contextLength ?? null),
    discoveryModel: model,
    gatewayModel: null,
    id: model.id,
    inputModalities: [...model.architecture.inputModalities],
    inputPricePerMillion: readDiscoveryPricePerMillion(model, "prompt"),
    name: model.name,
    outputModalities: [...model.architecture.outputModalities],
    outputPricePerMillion: readDiscoveryPricePerMillion(model, "completion"),
    provider: model.id.split("/")[0] ?? model.id,
    source: "discovery",
    supportedParameters: [...model.supportedParameters],
  };
}

function readDiscoveryPricePerMillion(
  model: OpenRouterDiscoveryModel,
  key: "completion" | "prompt",
) {
  const rawPrice = model.pricing[key];
  if (typeof rawPrice !== "number" && typeof rawPrice !== "string") {
    return null;
  }

  const price = Number(rawPrice);
  return Number.isFinite(price) && price >= 0 ? price * 1_000_000 : null;
}

function formatPrice(
  value: number | null,
  model: ComparedModel,
  t: Translation,
) {
  if (value === null) {
    return notPublished(t);
  }

  const formatted = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 6,
  }).format(value);

  const discoveryUnit =
    model.source === "discovery"
      ? t("compare.no") === "无"
        ? " 源计费单位"
        : " source units"
      : "";

  return `$${formatted}/M${discoveryUnit}`;
}

function formatContext(value: number | null) {
  return value === null ? "n/a" : value.toLocaleString();
}

function modelDetailParams(modelId: string) {
  const separator = modelId.indexOf("/");

  return {
    model: separator >= 0 ? modelId.slice(separator + 1) : modelId,
    provider: separator >= 0 ? modelId.slice(0, separator) : "unknown",
  };
}

function noLocalRouteData(t: Translation) {
  return t("compare.no") === "无" ? "无本站路由数据" : "No local route data";
}

function formatProviderLatency(
  latencyMs: number | null | undefined,
  t: Translation,
) {
  return latencyMs == null
    ? t("activity.latencyUnavailable")
    : `${latencyMs}ms`;
}

function notPublished(t: Translation) {
  return t("compare.no") === "无" ? "未发布" : "Not published";
}

function discoveryOnlyLabel(t: Translation) {
  return t("compare.no") === "无"
    ? "公开目录元数据"
    : "Public catalog metadata";
}

function catalogSupportLabel(supported: boolean, t: Translation) {
  if (!supported) {
    return t("compare.no") === "无" ? "目录未声明" : "Not listed in catalog";
  }

  return t("compare.no") === "无"
    ? "目录声明支持；无本站路由数据"
    : "Listed in catalog; no local route data";
}

function compareActionLabel(action: "clear" | "remove", t: Translation) {
  const chinese = t("compare.no") === "无";

  if (action === "clear") {
    return chinese ? "清空对比" : "Clear comparison";
  }

  return chinese ? "移除" : "Remove";
}

function CompareRow(props: { label: string; value: string }) {
  return (
    <div>
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
    </div>
  );
}
