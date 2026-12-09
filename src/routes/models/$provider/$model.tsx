import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  AppWindow,
  BarChart3,
  Check,
  CircleDollarSign,
  Copy,
  Gauge,
  KeyRound,
  Server,
  ShieldCheck,
  Star,
  Terminal,
  Volume2,
} from "lucide-react";
import { useEffect, useState } from "react";

import { listGatewayModelEndpointRows } from "#/lib/ai/model-endpoints";
import { useModelPickerPins } from "#/components/chat/use-model-picker-pins";
import { ChatModelIcon } from "#/components/chat/ChatModelIcon";
import "#/components/models/model-detail-reference.css";
import {
  isOpenRouterAliasId,
  readOpenRouterAliasFact,
  readOpenRouterEndpointFact,
  type OpenRouterEndpointFact,
  type OpenRouterAliasFact,
} from "#/lib/openrouter-model-detail";
import { ModelDescription } from "#/components/models/ModelDescription";
import { ModelAliasDetail } from "#/components/models/ModelAliasDetail";
import { ModelQuickStart } from "#/components/model-quick-start";
import {
  ModelBenchmarksSection,
  ModelDetailCatalogFacts,
} from "#/components/model-detail-catalog-facts";
import {
  buildModelProviderEndpointRows,
  formatProviderLinkLabel,
  ModelProviderEndpoints,
} from "#/components/model-provider-endpoints";
import {
  ModelActivitySection,
  ModelAppsSection,
  ModelEffectivePricingSection,
  useModelPublicInsights,
} from "#/components/model-public-insights";
import {
  parseCallableModelCatalogSnapshot,
  readEvidenceBackedEligibleModels,
  type CallableModelCatalogSnapshot,
} from "#/lib/ai/callable-model-catalog";
import {
  findGatewayModel,
  gatewayModels,
  getModelPath,
  modelAliases,
  type GatewayModel,
} from "#/lib/ai/models";
import { gatewayProviders } from "#/lib/ai/providers";
import { authClient } from "#/lib/auth-client";
import { useI18n } from "#/lib/i18n";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";
import {
  findOpenRouterDiscoveryModel,
  type OpenRouterDiscoveryModel,
} from "#/lib/openrouter-discovery-catalog";
import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";
import { getModelProviderOfficialLink } from "#/lib/model-provider-official-links";
import {
  formatOpenRouterModelPricing,
  getOpenRouterModelPricingFieldLabel,
} from "#/lib/openrouter-model-pricing";
import {
  createPlaygroundSearch,
  emptyExamplesSearch,
  emptyModelSearch,
  emptyProviderSearch,
} from "#/lib/public-route-search";

export const Route = createFileRoute("/models/$provider/$model")({
  head: ({ params }) => {
    const modelId = `${params.provider}/${params.model}`;
    const model = findGatewayModel(modelId);
    const discoveryModel = findOpenRouterDiscoveryModel(
      openRouterDiscoverySnapshot,
      modelId,
    );

    // Exact public identities (including Latest aliases) own their page metadata.
    // Runtime alias resolution must not rename the requested model in SEO.
    if (!model || discoveryModel) {
      if (!discoveryModel) {
        const canonicalPath = `/models/${modelId}`;
        return {
          links: [
            {
              href: canonicalPath,
              rel: "canonical",
            },
            ...createLocaleAlternateLinks(canonicalPath),
          ],
          meta: [
            {
              title: `${modelId} - WheelRouter Model`,
            },
            {
              name: "description",
              content: `${modelId} model details from the current authenticated gateway session.`,
            },
            {
              name: "robots",
              content: "noindex",
            },
          ],
        };
      }

      const canonicalPath = `/models/${discoveryModel.id}`;
      const discoveryDetailApiHref = `/api/discovery/models/${encodeURIComponent(params.provider)}/${encodeURIComponent(params.model)}`;
      const description =
        discoveryModel.description ||
        `${discoveryModel.name} model metadata from the public routing catalog.`;
      const discoveryAdditionalProperties = [
        ...(discoveryModel.contextLength > 0
          ? [
              {
                "@type": "PropertyValue",
                name: "Context window",
                value: discoveryModel.contextLength,
              },
            ]
          : []),
        ...(discoveryModel.architecture.inputModalities.length
          ? [
              {
                "@type": "PropertyValue",
                name: "Input modalities",
                value: discoveryModel.architecture.inputModalities.join(", "),
              },
            ]
          : []),
        ...(discoveryModel.architecture.outputModalities.length
          ? [
              {
                "@type": "PropertyValue",
                name: "Output modalities",
                value: discoveryModel.architecture.outputModalities.join(", "),
              },
            ]
          : []),
        ...(discoveryModel.supportedParameters.length
          ? [
              {
                "@type": "PropertyValue",
                name: "Supported parameters",
                value: discoveryModel.supportedParameters.join(", "),
              },
            ]
          : []),
      ];

      return {
        links: [
          {
            href: canonicalPath,
            rel: "canonical",
          },
          ...createLocaleAlternateLinks(canonicalPath),
          {
            href: discoveryDetailApiHref,
            rel: "alternate",
            title: `${discoveryModel.name} model facts`,
            type: "application/json",
          },
        ],
        meta: [
          {
            title: `${discoveryModel.name} - WheelRouter Model`,
          },
          {
            name: "description",
            content: description,
          },
          {
            property: "og:title",
            content: `${discoveryModel.name} - WheelRouter Model`,
          },
          {
            property: "og:description",
            content: description,
          },
          {
            property: "og:type",
            content: "product",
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
              "@type": "Product",
              ...(discoveryAdditionalProperties.length
                ? { additionalProperty: discoveryAdditionalProperties }
                : {}),
              description,
              name: discoveryModel.name,
              sku: discoveryModel.id,
              url: canonicalPath,
            }),
          },
        ],
      };
    }

    const canonicalPath = getModelPath(model);
    const providerProfile = gatewayProviders.find(
      (item) => item.id === model.provider,
    );
    const description = `${model.name} on WheelRouter: $${model.pricing.inputPerMillionUsd}/M input, $${model.pricing.outputPerMillionUsd}/M output, ${model.capabilities.contextWindow.toLocaleString()} token context, ${model.capabilities.input.join("/")} input.`;

    return {
      links: [
        {
          href: canonicalPath,
          rel: "canonical",
        },
        ...createLocaleAlternateLinks(canonicalPath),
        {
          href: `/api/v1/models/${model.id}/endpoints`,
          rel: "alternate",
          title: `${model.name} endpoint metadata`,
          type: "application/json",
        },
      ],
      meta: [
        {
          title: `${model.name} - WheelRouter Model`,
        },
        {
          name: "description",
          content: description,
        },
        {
          property: "og:title",
          content: `${model.name} - WheelRouter Model`,
        },
        {
          property: "og:description",
          content: description,
        },
        {
          property: "og:type",
          content: "product",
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
            "@type": "Product",
            additionalProperty: [
              {
                "@type": "PropertyValue",
                name: "Provider",
                value: providerProfile?.name ?? model.provider,
              },
              {
                "@type": "PropertyValue",
                name: "Context window",
                value: model.capabilities.contextWindow,
              },
              {
                "@type": "PropertyValue",
                name: "Input modalities",
                value: model.capabilities.input.join(", "),
              },
              {
                "@type": "PropertyValue",
                name: "Output modalities",
                value: model.capabilities.output.join(", "),
              },
            ],
            brand: {
              "@type": "Brand",
              name: model.ownedBy,
            },
            description,
            isRelatedTo: model.fallbacks?.map((fallback) => ({
              "@type": "Product",
              name: `${fallback.provider}/${fallback.upstreamModel}`,
            })),
            name: model.name,
            offers: {
              "@type": "AggregateOffer",
              priceCurrency: "USD",
              lowPrice: model.pricing.inputPerMillionUsd,
              highPrice: model.pricing.outputPerMillionUsd,
              offerCount: 2,
            },
            sku: model.id,
            url: canonicalPath,
          }),
        },
      ],
    };
  },
  component: ModelDetailPage,
});

type CallableModelResolution = {
  model: GatewayModel | null;
  modelId: string;
  source: CallableModelCatalogSnapshot["source"] | null;
  status: "loading" | "missing" | "resolved";
};

type LocalEndpointState = {
  endpoints: ReturnType<typeof listGatewayModelEndpointRows> | null;
  modelId: string;
  status: "failed" | "loading" | "success";
};

function useLocalModelEndpoints(
  modelId: string,
  enabled: boolean,
): LocalEndpointState {
  const [state, setState] = useState<LocalEndpointState>({
    endpoints: null,
    modelId,
    status: "loading",
  });

  useEffect(() => {
    let cancelled = false;

    if (!enabled) {
      setState({ endpoints: null, modelId, status: "failed" });
      return () => {
        cancelled = true;
      };
    }

    setState({ endpoints: null, modelId, status: "loading" });
    void fetch(`/api/v1/models/${modelId}/endpoints`, {
      headers: { accept: "application/json" },
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Endpoint facts failed: ${response.status}`);
        }

        const payload = readRecord(await response.json());
        const data = readRecord(payload.data);
        if (!Array.isArray(data.endpoints)) {
          throw new Error("Endpoint facts response is missing data.endpoints");
        }

        return data.endpoints as ReturnType<
          typeof listGatewayModelEndpointRows
        >;
      })
      .then((endpoints) => {
        if (!cancelled) {
          setState({ endpoints, modelId, status: "success" });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({ endpoints: null, modelId, status: "failed" });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, modelId]);

  return state.modelId === modelId
    ? state
    : { endpoints: null, modelId, status: "loading" };
}

function createInitialCallableModelResolution(
  modelId: string,
): CallableModelResolution {
  return {
    model: null,
    modelId,
    source: null,
    status: "loading",
  };
}

export function findExactCallableModel(
  models: ReadonlyArray<GatewayModel>,
  modelId: string,
) {
  return models.find((model) => model.id === modelId) ?? null;
}

export function findEvidenceBackedCallableModel(
  snapshot: CallableModelCatalogSnapshot,
  modelId: string,
) {
  const eligibleModels = readEvidenceBackedEligibleModels(snapshot);
  return eligibleModels
    ? findExactCallableModel(eligibleModels, modelId)
    : null;
}

function ModelDetailPage() {
  const { locale, t } = useI18n();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { provider, model: modelSlug } = Route.useParams();
  const modelId = `${provider}/${modelSlug}`;
  const staticModel = findGatewayModel(modelId);
  const discoveryModel = findOpenRouterDiscoveryModel(
    openRouterDiscoverySnapshot,
    modelId,
  );
  const [callableResolution, setCallableResolution] =
    useState<CallableModelResolution>(() =>
      createInitialCallableModelResolution(modelId),
    );
  const localEndpointState = useLocalModelEndpoints(
    modelId,
    callableResolution.modelId === modelId && callableResolution.model !== null,
  );

  useEffect(() => {
    let cancelled = false;
    setCallableResolution(createInitialCallableModelResolution(modelId));

    if (sessionPending) {
      return () => {
        cancelled = true;
      };
    }

    if (!session) {
      setCallableResolution({
        model: null,
        modelId,
        source: null,
        status: "missing",
      });
      return () => {
        cancelled = true;
      };
    }

    void fetch("/api/models/callable", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Callable catalog failed: ${response.status}`);
        }
        return parseCallableModelCatalogSnapshot(await response.json());
      })
      .then((snapshot) => {
        if (cancelled) return;
        const sessionModel = findEvidenceBackedCallableModel(snapshot, modelId);
        setCallableResolution({
          model: sessionModel,
          modelId,
          source: sessionModel ? snapshot.source : null,
          status: sessionModel ? "resolved" : "missing",
        });
      })
      .catch(() => {
        if (cancelled) return;
        setCallableResolution({
          model: null,
          modelId,
          source: null,
          status: "missing",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [modelId, session, sessionPending, staticModel]);

  const resolutionMatchesRoute = callableResolution.modelId === modelId;
  const callableModel = resolutionMatchesRoute
    ? callableResolution.model
    : null;
  const callableSource = resolutionMatchesRoute
    ? callableResolution.source
    : null;

  if (discoveryModel) {
    return (
      <DiscoveryModelDetailPage
        key={modelId}
        callableSource={callableSource}
        localEndpointState={localEndpointState}
        localModel={callableModel}
        model={discoveryModel}
      />
    );
  }

  if (callableModel && !staticModel) {
    return (
      <RuntimeModelDetailPage
        locale={locale}
        model={callableModel}
        source={callableSource ?? "session_byok"}
      />
    );
  }

  if (!staticModel) {
    const isLoading =
      !resolutionMatchesRoute || callableResolution.status === "loading";
    return (
      <main className="models-page">
        <section className="docs-hero">
          <p className="eyebrow">
            {isLoading
              ? locale === "zh-CN"
                ? "当前会话模型"
                : "Current session model"
              : t("modelDetail.notFoundEyebrow")}
          </p>
          <h1>
            {isLoading
              ? locale === "zh-CN"
                ? "正在读取可调用模型事实"
                : "Loading callable model facts"
              : t("modelDetail.notFoundTitle")}
          </h1>
          <div className="home-actions">
            <Link
              className="button-link"
              search={emptyModelSearch}
              to="/models"
            >
              {t("modelDetail.backToModels")}
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const model = staticModel;
  const providerProfile = gatewayProviders.find(
    (item) => item.id === model.provider,
  );
  const aliases = Object.entries(modelAliases)
    .filter(([, targetModelId]) => targetModelId === model.id)
    .map(([alias]) => alias);
  const siblingModels = getSiblingModels(model);
  const featureRows = buildFeatureRows(model, providerProfile);
  const endpoints = callableModel
    ? localEndpointState.status === "success" && localEndpointState.endpoints
      ? localEndpointState.endpoints
      : listGatewayModelEndpointRows(model)
    : [];
  const endpointStats = summarizeEndpointRows(endpoints);
  const preflightLinks = buildEndpointPreflightLinks(model.id);

  return (
    <main className="models-page">
      <section className="model-detail-hero">
        <div>
          <p className="eyebrow">{model.provider}</p>
          <h1>{model.name}</h1>
          <p className="muted">
            {t("modelDetail.subtitle")
              .replace("{modelId}", model.id)
              .replace("{upstreamModel}", model.upstreamModel)
              .replace("{provider}", providerProfile?.name ?? model.provider)}
          </p>
        </div>
        <div className="home-actions">
          <Link className="button-link" to="/dashboard">
            {t("modelDetail.useInDashboard")}
          </Link>
          <Link
            className="button-link secondary"
            search={playgroundSearchForModel(model.id)}
            to="/playground"
          >
            {t("common.playground")}
          </Link>
          <Link
            className="button-link secondary"
            search={emptyModelSearch}
            to="/models"
          >
            {t("modelDetail.allModels")}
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
        </div>
      </section>

      <section className="model-detail-summary">
        {[
          {
            label: t("models.input"),
            value: `$${model.pricing.inputPerMillionUsd}/M`,
            body: t("modelDetail.inputPriceBody"),
          },
          {
            label: t("models.output"),
            value: `$${model.pricing.outputPerMillionUsd}/M`,
            body: t("modelDetail.outputPriceBody"),
          },
          {
            label: t("models.context"),
            value: model.capabilities.contextWindow.toLocaleString(),
            body: t("modelDetail.contextBody"),
          },
          {
            label: t("modelDetail.providerPolicy"),
            value: providerProfile?.dataPolicy ?? "standard",
            body: t("modelDetail.providerPolicyBody"),
          },
        ].map((item) => (
          <article key={item.label}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <p>{item.body}</p>
          </article>
        ))}
      </section>

      <section className="model-detail-grid">
        <article>
          <p className="eyebrow">{t("modelDetail.pricing")}</p>
          <dl>
            <div>
              <dt>{t("models.input")}</dt>
              <dd>${model.pricing.inputPerMillionUsd}/M tokens</dd>
            </div>
            <div>
              <dt>{t("models.output")}</dt>
              <dd>${model.pricing.outputPerMillionUsd}/M tokens</dd>
            </div>
          </dl>
        </article>

        <article>
          <p className="eyebrow">{t("modelDetail.capabilities")}</p>
          <dl>
            <div>
              <dt>{t("modelDetail.contextWindow")}</dt>
              <dd>
                {model.capabilities.contextWindow.toLocaleString()} tokens
              </dd>
            </div>
            <div>
              <dt>{t("models.input")}</dt>
              <dd>{model.capabilities.input.join(", ")}</dd>
            </div>
            <div>
              <dt>{t("models.output")}</dt>
              <dd>{model.capabilities.output.join(", ")}</dd>
            </div>
            <div>
              <dt>{t("modelDetail.quantization")}</dt>
              <dd>{model.capabilities.quantization ?? "unknown"}</dd>
            </div>
          </dl>
        </article>

        <article className="model-detail-parameters">
          <p className="eyebrow">{t('modelDetail.supportedParameters')}</p>
          <p className="muted">{t('modelDetail.supportedParametersBody')}</p>
          {model.supportedParameters.length ? (
            <>
              <div className="model-parameter-chips">
                {model.supportedParameters.map((parameter) => (
                  <code className="model-parameter-chip" key={parameter}>
                    {parameter}
                  </code>
                ))}
              </div>
              <small className="model-parameter-count">
                {t('modelDetail.supportedParametersCount').replace(
                  '{count}',
                  String(model.supportedParameters.length),
                )}
              </small>
            </>
          ) : (
            <p className="model-parameter-empty">
              {t('modelDetail.supportedParametersEmpty')}
            </p>
          )}
        </article>

        <article>
          <p className="eyebrow">{t("modelDetail.routing")}</p>
          <dl>
            <div>
              <dt>{t("modelDetail.primaryUpstream")}</dt>
              <dd>{model.upstreamModel}</dd>
            </div>
            <div>
              <dt>{t("modelDetail.fallback")}</dt>
              <dd>
                {model.fallbacks?.length
                  ? model.fallbacks
                      .map(
                        (fallback) =>
                          `${fallback.provider}/${fallback.upstreamModel}`,
                      )
                      .join(", ")
                  : t("modelDetail.noneConfigured")}
              </dd>
            </div>
            <div>
              <dt>{t("modelDetail.aliases")}</dt>
              <dd>
                {aliases.length
                  ? aliases.join(", ")
                  : t("modelDetail.noneConfigured")}
              </dd>
            </div>
          </dl>
        </article>

        <article className="model-detail-endpoints">
          <p className="eyebrow">{t("modelDetail.endpoints")}</p>
          <div className="model-endpoint-summary">
            {[
              {
                label: t("modelDetail.availableEndpoints"),
                value: `${endpointStats.available}/${endpointStats.total}`,
              },
              {
                label: t("modelDetail.lowestInput"),
                value: `$${endpointStats.lowestInputPrice}/M`,
              },
              {
                label: t("modelDetail.lowestOutput"),
                value: `$${endpointStats.lowestOutputPrice}/M`,
              },
              {
                label: t("modelDetail.bestLatency"),
                value: formatLatencySeconds(endpointStats.bestLatencyP50),
              },
            ].map((item) => (
              <div key={item.label}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>
          <div className="model-endpoint-table-wrap">
            <table className="model-endpoint-table">
              <thead>
                <tr>
                  <th>{t("modelDetail.provider")}</th>
                  <th>{t("modelDetail.route")}</th>
                  <th>{t("modelDetail.price")}</th>
                  <th>{t("modelDetail.latency")}</th>
                  <th>{t("modelDetail.privacy")}</th>
                  <th>{t("modelDetail.billing")}</th>
                  <th>{t("modelDetail.api")}</th>
                </tr>
              </thead>
              <tbody>
                {endpoints.map((endpoint) => (
                  <tr key={endpoint.id}>
                    <td>
                      <Link
                        className="provider-discovery-link inline"
                        search={providerSearchForEndpoint(endpoint.provider_id)}
                        to="/providers"
                      >
                        {endpoint.provider_name}
                      </Link>
                      <span
                        className={`status-pill compact ${
                          endpoint.status === 0 &&
                          endpoint.telemetry_status === "observed"
                            ? "healthy"
                            : "ready"
                        }`}
                        data-endpoint-telemetry-status={
                          endpoint.telemetry_status
                        }
                      >
                        {endpoint.status !== 0
                          ? t("modelDetail.unavailable")
                          : endpoint.telemetry_status === "observed"
                            ? t("modelDetail.ready")
                            : t("modelDetail.configuredSampleInsufficient")}
                      </span>
                    </td>
                    <td>
                      <code>{endpoint.upstream_model}</code>
                      <span>
                        {endpoint.regions.join(", ") ||
                          t("modelDetail.globalRegion")}
                      </span>
                    </td>
                    <td>
                      <span>
                        ${endpoint.pricing.input_per_million_usd}/M{" "}
                        {t("modelDetail.inputShort")}
                      </span>
                      <span>
                        ${endpoint.pricing.output_per_million_usd}/M{" "}
                        {t("modelDetail.outputShort")}
                      </span>
                    </td>
                    <td>
                      <span>
                        {formatLatencySeconds(endpoint.latency_last_30m.p50)}{" "}
                        p50
                      </span>
                      <span>
                        {formatUptimePercent(endpoint.uptime_last_30m)}{" "}
                        {t("modelDetail.uptimeShort")}
                      </span>
                    </td>
                    <td>
                      <span className="endpoint-pill neutral">
                        {endpoint.data_policy}
                      </span>
                      <span
                        className={`endpoint-pill ${endpoint.zero_data_retention ? "positive" : "neutral"}`}
                      >
                        {endpoint.zero_data_retention
                          ? t("modelDetail.zdrReady")
                          : t("modelDetail.standardRetention")}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`endpoint-pill ${endpoint.byok ? "positive" : "neutral"}`}
                      >
                        {endpoint.byok
                          ? t("modelDetail.byokReady")
                          : t("modelDetail.sharedCredentials")}
                      </span>
                      <span
                        className={`endpoint-pill ${endpoint.shared_credits ? "positive" : "neutral"}`}
                      >
                        {endpoint.shared_credits
                          ? t("modelDetail.sharedCredits")
                          : t("modelDetail.directBilling")}
                      </span>
                    </td>
                    <td>
                      <a
                        className="endpoint-json-link"
                        href={endpointPreflightHref(
                          model.id,
                          endpoint.provider_id,
                        )}
                      >
                        {t("modelDetail.endpointJson")}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="model-endpoint-list">
            {endpoints.map((endpoint) => (
              <div key={endpoint.id}>
                <span
                  data-endpoint-telemetry-status={endpoint.telemetry_status}
                >
                  {endpoint.status !== 0
                    ? t("modelDetail.unavailable")
                    : endpoint.telemetry_status === "observed"
                      ? t("modelDetail.ready")
                      : t("modelDetail.configuredSampleInsufficient")}
                </span>
                <strong>{endpoint.provider_name}</strong>
                <p>{endpoint.upstream_model}</p>
                <small>
                  {endpoint.context_length.toLocaleString()}{" "}
                  {t("modelDetail.contextShort")} ·{" "}
                  {formatLatencySeconds(endpoint.latency_last_30m.p50)} p50 ·{" "}
                  {formatUptimePercent(endpoint.uptime_last_30m)}{" "}
                  {t("modelDetail.uptimeShort")}
                </small>
                <small>
                  ${endpoint.pricing.input_per_million_usd}/M{" "}
                  {t("modelDetail.inputShort")} · $
                  {endpoint.pricing.output_per_million_usd}/M{" "}
                  {t("modelDetail.outputShort")}
                </small>
                <small>
                  {endpoint.data_policy} ·{" "}
                  {endpoint.regions.join(", ") || t("modelDetail.globalRegion")}
                </small>
                <small>
                  {endpoint.byok
                    ? t("modelDetail.byokReady")
                    : t("modelDetail.sharedCredentials")}{" "}
                  ·{" "}
                  {endpoint.shared_credits
                    ? t("modelDetail.sharedCredits")
                    : t("modelDetail.directBilling")}{" "}
                  ·{" "}
                  {endpoint.zero_data_retention
                    ? t("modelDetail.zdrReady")
                    : t("modelDetail.standardRetention")}
                </small>
                <Link
                  className="endpoint-playground-link"
                  search={playgroundSearchForEndpoint(
                    model.id,
                    endpoint.provider_id,
                  )}
                  to="/playground"
                >
                  {t("modelDetail.tryProvider")}
                </Link>
              </div>
            ))}
          </div>
          <a
            className="model-endpoint-link"
            href={`/api/v1/models/${model.id}/endpoints`}
          >
            /api/v1/models/{model.id}/endpoints
          </a>
          <div className="model-endpoint-preflight">
            <span>{t("modelDetail.preflightShortcuts")}</span>
            {preflightLinks.map((link) => (
              <a href={link.href} key={link.labelKey}>
                {t(link.labelKey)}
              </a>
            ))}
          </div>
        </article>

        <article>
          <p className="eyebrow">{t("modelDetail.providerReadiness")}</p>
          <div className="model-feature-list">
            {featureRows.map((item) => (
              <div key={item.label}>
                <span>
                  {item.enabled
                    ? t("modelDetail.ready")
                    : t("modelDetail.planned")}
                </span>
                <strong>{t(item.label)}</strong>
                <p>{t(item.body)}</p>
              </div>
            ))}
          </div>
        </article>

        <article>
          <p className="eyebrow">{t("modelDetail.requestShape")}</p>
          <dl>
            <div>
              <dt>{t("modelDetail.modelId")}</dt>
              <dd>{model.id}</dd>
            </div>
            <div>
              <dt>{t("modelDetail.credits")}</dt>
              <dd>{t("modelDetail.creditsBody")}</dd>
            </div>
          </dl>
        </article>

        <article className="model-detail-sdk">
          <div className="model-detail-sdk-header">
            <div>
              <p className="eyebrow">{t("modelDetail.compatibleCall")}</p>
              <h2>{t("modelDetail.sdkTitle")}</h2>
            </div>
            <Link className="home-section-link" to="/api-reference">
              {t("common.apiReference")}
            </Link>
          </div>
          <div className="model-sdk-grid">
            <div>
              <span>{t("modelDetail.sdkCurl")}</span>
              <pre className="code-sample">
                <code>{`curl -X POST http://localhost:3000/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${model.id}",
    "messages": [
      {"role": "user", "content": "Say hi"}
    ],
    "max_tokens": 80
  }'`}</code>
              </pre>
            </div>
            <div>
              <span>{t("modelDetail.sdkPython")}</span>
              <pre className="code-sample">
                <code>{`from openai import OpenAI

client = OpenAI(
    api_key="sk-agw_...",
    base_url="http://localhost:3000/v1",
)

response = client.chat.completions.create(
    model="${model.id}",
    messages=[{"role": "user", "content": "Say hi"}],
    max_tokens=80,
)

print(response.choices[0].message.content)`}</code>
              </pre>
            </div>
            <div>
              <span>{t("modelDetail.sdkJavaScript")}</span>
              <pre className="code-sample">
                <code>{`import OpenAI from "openai";

const client = new OpenAI({
  apiKey: "sk-agw_...",
  baseURL: "http://localhost:3000/v1",
});

const response = await client.chat.completions.create({
  model: "${model.id}",
  messages: [{ role: "user", content: "Say hi" }],
  max_tokens: 80,
});

console.log(response.choices[0]?.message?.content);`}</code>
              </pre>
            </div>
          </div>
        </article>

        <article className="model-detail-related">
          <p className="eyebrow">{t("modelDetail.relatedModels")}</p>
          <div className="model-related-grid">
            {siblingModels.map((item) => (
              <a href={getModelPath(item)} key={item.id}>
                <span>{item.provider}</span>
                <strong>{item.name}</strong>
                <small>
                  ${item.pricing.inputPerMillionUsd}/M{" "}
                  {t("modelDetail.inputShort")} ·{" "}
                  {item.capabilities.contextWindow.toLocaleString()}{" "}
                  {t("modelDetail.contextShort")}
                </small>
              </a>
            ))}
          </div>
        </article>
      </section>
    </main>
  );
}

function RuntimeModelDetailPage({
  locale,
  model,
  source,
}: {
  locale: "en" | "zh-CN";
  model: GatewayModel;
  source: CallableModelCatalogSnapshot["source"];
}) {
  const { t } = useI18n();
  const chinese = locale === "zh-CN";
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const sourceLabel =
    source === "session_byok"
      ? chinese
        ? "当前会话 BYOK 目录"
        : "Current session BYOK catalog"
      : source === "managed_account"
        ? chinese
          ? "当前 Sub2API 账户目录"
          : "Current Sub2API account catalog"
      : chinese
        ? "本站内置可调用目录"
        : "Built-in callable catalog";

  async function copyModelId() {
    try {
      await navigator.clipboard.writeText(model.id);
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 1_800);
    } catch {
      setCopyStatus("failed");
    }
  }

  return (
    <main
      className="discovery-model-detail"
      data-model-callable="true"
      data-model-detail-id={model.id}
      data-model-source={source}
    >
      <section className="discovery-model-detail-hero">
        <div className="discovery-model-detail-heading">
          <div className="model-avatar" aria-hidden="true">
            {model.ownedBy.slice(0, 1).toUpperCase()}
          </div>
          <div>
            <h1>{model.name}</h1>
            <div className="discovery-model-id">
              <code>{model.id}</code>
              <button
                aria-label={chinese ? "复制模型 ID" : "Copy model ID"}
                onClick={copyModelId}
                title={chinese ? "复制模型 ID" : "Copy model ID"}
                type="button"
              >
                {copyStatus === "copied" ? (
                  <Check size={15} />
                ) : (
                  <Copy size={15} />
                )}
              </button>
              <span aria-live="polite" className="discovery-copy-status">
                {copyStatus === "copied"
                  ? chinese
                    ? "已复制"
                    : "Copied"
                  : copyStatus === "failed"
                    ? chinese
                      ? "复制失败"
                      : "Copy failed"
                    : ""}
              </span>
            </div>
          </div>
        </div>

        <div className="discovery-model-detail-actions">
          <Link
            className="button-link secondary"
            search={{ models: model.id }}
            to="/compare"
          >
            <BarChart3 aria-hidden="true" size={17} />
            {t("common.compare")}
          </Link>
          <Link
            className="button-link secondary"
            search={playgroundSearchForModel(model.id)}
            to="/playground"
          >
            <Gauge aria-hidden="true" size={17} />
            {t("common.playground")}
          </Link>
          <a className="button-link" href="#quick-start">
            <Terminal aria-hidden="true" size={17} />
            {chinese ? "快速开始" : "Quick Start"}
          </a>
        </div>

        <div className="discovery-model-description">
          <small>
            {chinese
              ? "会话目录未发布完整模型说明"
              : "Full description not published by the session catalog"}
          </small>
          <p>
            {chinese
              ? "此页面只展示当前认证会话返回的可调用事实；未从公开目录或第三方页面推测缺失字段。"
              : "This page shows only callable facts returned by the current authenticated session. Missing fields are not inferred from a public catalog or third-party page."}
          </p>
        </div>

        <div className="discovery-model-summary">
          <article>
            <span>{chinese ? "输入价格" : "Input price"}</span>
            <strong>
              ${model.pricing.inputPerMillionUsd.toLocaleString()} / M tokens
            </strong>
          </article>
          <article>
            <span>{chinese ? "输出价格" : "Output price"}</span>
            <strong>
              ${model.pricing.outputPerMillionUsd.toLocaleString()} / M tokens
            </strong>
          </article>
          <article>
            <span>{chinese ? "上下文" : "Context"}</span>
            <strong>
              {model.capabilities.contextWindow.toLocaleString()} tokens
            </strong>
          </article>
          <article>
            <span>{chinese ? "事实来源" : "Fact source"}</span>
            <strong>{sourceLabel}</strong>
          </article>
        </div>

        <div className="discovery-model-availability is-callable">
          <ShieldCheck aria-hidden="true" size={17} />
          <span>
            {chinese
              ? "此模型已由当前会话验证为可调用"
              : "Verified callable for the current session"}
          </span>
          <small>{sourceLabel}</small>
        </div>
      </section>

      <div className="discovery-model-detail-body">
        <nav
          aria-label={chinese ? "模型详情导航" : "Model detail navigation"}
          className="discovery-model-detail-nav"
        >
          <a href="#runtime-facts">
            <Server aria-hidden="true" size={18} />
            {chinese ? "运行时事实" : "Runtime facts"}
          </a>
          <a href="#parameters">
            <ShieldCheck aria-hidden="true" size={18} />
            {chinese ? "支持参数" : "Parameters"}
          </a>
          <a href="#quick-start">
            <Terminal aria-hidden="true" size={18} />
            {chinese ? "快速开始" : "Quick Start"}
          </a>
          <Link
            className="discovery-model-all-models"
            search={emptyModelSearch}
            to="/models"
          >
            {t("modelDetail.allModels")}
          </Link>
        </nav>

        <div className="discovery-model-detail-content">
          <section id="runtime-facts">
            <div className="discovery-detail-section-heading">
              <Server aria-hidden="true" size={20} />
              <div>
                <h2>
                  {chinese ? "运行时与路由事实" : "Runtime and route facts"}
                </h2>
                <p>
                  {chinese
                    ? "以下字段来自当前会话的可调用模型响应。"
                    : "The fields below come from the current session's callable-model response."}
                </p>
              </div>
            </div>
            <dl className="discovery-pricing-grid">
              <div>
                <dt>{chinese ? "Provider" : "Provider"}</dt>
                <dd>
                  <strong>{model.provider}</strong>
                  <small>{chinese ? "已发布" : "Published"}</small>
                </dd>
              </div>
              <div>
                <dt>{chinese ? "上游模型" : "Upstream model"}</dt>
                <dd>
                  <strong>{model.upstreamModel}</strong>
                  <small>{chinese ? "已发布" : "Published"}</small>
                </dd>
              </div>
              <div>
                <dt>{chinese ? "计费模式" : "Billing mode"}</dt>
                <dd>
                  <strong>{model.billingMode ?? "platform"}</strong>
                  <small>{sourceLabel}</small>
                </dd>
              </div>
              <div>
                <dt>{chinese ? "模型作者" : "Model owner"}</dt>
                <dd>
                  <strong>{model.ownedBy}</strong>
                  <small>
                    {chinese ? "会话目录字段" : "Session catalog field"}
                  </small>
                </dd>
              </div>
              <div>
                <dt>{chinese ? "输入模态" : "Input modalities"}</dt>
                <dd>
                  <strong>{model.capabilities.input.join(", ")}</strong>
                  <small>{chinese ? "已发布" : "Published"}</small>
                </dd>
              </div>
              <div>
                <dt>{chinese ? "输出模态" : "Output modalities"}</dt>
                <dd>
                  <strong>{model.capabilities.output.join(", ")}</strong>
                  <small>{chinese ? "已发布" : "Published"}</small>
                </dd>
              </div>
              <div>
                <dt>{chinese ? "量化" : "Quantization"}</dt>
                <dd>
                  <strong>
                    {model.capabilities.quantization === "unknown"
                      ? chinese
                        ? "未发布"
                        : "Not published"
                      : model.capabilities.quantization}
                  </strong>
                  <small>
                    {model.capabilities.quantization === "unknown"
                      ? chinese
                        ? "未推测"
                        : "Not inferred"
                      : chinese
                        ? "已发布"
                        : "Published"}
                  </small>
                </dd>
              </div>
              <div>
                <dt>{chinese ? "分类" : "Categories"}</dt>
                <dd>
                  <strong>
                    {model.categories.length
                      ? model.categories.join(", ")
                      : chinese
                        ? "未发布"
                        : "Not published"}
                  </strong>
                  <small>{sourceLabel}</small>
                </dd>
              </div>
            </dl>
          </section>

          <section id="parameters">
            <div className="discovery-detail-section-heading">
              <ShieldCheck aria-hidden="true" size={20} />
              <div>
                <h2>{chinese ? "支持参数" : "Supported parameters"}</h2>
                <p>
                  {chinese
                    ? "仅列出当前会话目录明确发布的参数。"
                    : "Only parameters explicitly published by the current session catalog are listed."}
                </p>
              </div>
            </div>
            <div className="discovery-chip-list">
              {model.supportedParameters.length ? (
                model.supportedParameters.map((parameter) => (
                  <code key={parameter}>{parameter}</code>
                ))
              ) : (
                <span>{chinese ? "未发布" : "Not published"}</span>
              )}
            </div>
          </section>

          <ModelQuickStart
            inputModalities={model.capabilities.input}
            isCallable
            locale={chinese ? "zh-CN" : "en"}
            modelId={model.id}
            outputModalities={model.capabilities.output}
          />

          <footer className="discovery-model-sources">
            <strong>{chinese ? "数据来源" : "Source"}</strong>
            <span>{sourceLabel}</span>
            <span>
              {chinese
                ? "无公开目录元数据时，缺失字段保持未发布"
                : "Without public catalog metadata, missing fields remain unpublished"}
            </span>
          </footer>
        </div>
      </div>
    </main>
  );
}

type OfficialEndpoint = {
  context_length?: number | null;
  latency_last_30m?: number | null;
  max_completion_tokens?: number | null;
  name?: string;
  pricing?: {
    completion?: string;
    discount?: number;
    prompt?: string;
  };
  provider_name?: string;
  quantization?: string;
  sample_count?: number | null;
  status?: number;
  supported_parameters?: Array<string>;
  telemetry_status?: "observed" | "sample_insufficient";
  throughput_last_30m?: number | null;
  uptime_last_30m?: number | null;
  uptime_last_1d?: number | null;
};

type OfficialModelDetail = {
  alias: OpenRouterAliasFact | null;
  endpointFacts: OpenRouterEndpointFact | null;
  imageEndpointFacts: OpenRouterEndpointFact | null;
  descriptionFact: {
    description: string;
    isSummary: boolean;
  } | null;
  endpoints: Array<OfficialEndpoint>;
  endpointsAvailable: boolean;
  fetchedAt: string;
  imageEndpoints: Array<OfficialImageEndpoint>;
  imageEndpointsAvailable: boolean;
  supportedVoices: Array<string>;
};

type OfficialImageEndpoint = {
  pricing?: Array<{
    billable?: string;
    cost_usd?: number;
    unit?: string;
  }>;
  provider_name?: string;
  provider_slug?: string;
};

function DiscoveryModelDetailPage({
  callableSource,
  localEndpointState,
  localModel,
  model,
}: {
  callableSource: CallableModelCatalogSnapshot["source"] | null;
  localEndpointState: LocalEndpointState;
  localModel: GatewayModel | null;
  model: OpenRouterDiscoveryModel;
}) {
  const { locale, t } = useI18n();
  const chinese = locale === "zh-CN";
  const pins = useModelPickerPins("agw.pinned-models");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [officialDetail, setOfficialDetail] =
    useState<OfficialModelDetail | null>(null);
  const [officialDetailFailed, setOfficialDetailFailed] = useState(false);
  const [activeSection, setActiveSection] = useState("providers");
  const publicInsightsState = useModelPublicInsights(model.id);

  useEffect(() => {
    let cancelled = false;
    const [provider, ...modelParts] = model.id.split("/");
    const modelSlug = modelParts.join("/");
    setOfficialDetail(null);
    setOfficialDetailFailed(false);
    setDescriptionExpanded(false);

    void fetch(
      `/api/discovery/models/${encodeURIComponent(provider ?? "")}/${encodeURIComponent(modelSlug)}`,
      { headers: { accept: "application/json" } },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error(`Detail failed: ${response.status}`);
        return parseOfficialModelDetail(await response.json(), model.id);
      })
      .then((detail) => {
        if (!cancelled) {
          setOfficialDetail(detail);
          setOfficialDetailFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) setOfficialDetailFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [model.id]);

  const localEndpoints =
    localModel && localEndpointState.status === "success"
      ? (localEndpointState.endpoints ?? []).map(toOfficialEndpoint)
      : [];
  const endpoints = localModel
    ? localEndpoints
    : (officialDetail?.endpoints ?? []);
  const imageEndpoints = localModel
    ? []
    : (officialDetail?.imageEndpoints ?? []);
  const pricingRows = formatOpenRouterModelPricing({
    locale: chinese ? "zh-CN" : "en",
    modelId: model.id,
    outputModalities: model.architecture.outputModalities,
    pricing: model.pricing,
    publishedUnitPricing: imageEndpoints.flatMap((endpoint) =>
      (endpoint.pricing ?? []).map((price) => ({
        billable: price.billable,
        costUsd: price.cost_usd,
        unit: price.unit,
      })),
    ),
  }).filter((row) => row.status !== "invalid" && row.status !== "not_applicable");
  const releaseDate = new Date(model.created * 1000);
  const isSpeech = model.architecture.outputModalities.includes("speech");
  const catalogFactsModel =
    officialDetail?.supportedVoices.length && !model.supportedVoices?.length
      ? {
          ...model,
          supportedVoices: officialDetail.supportedVoices,
        }
      : model;
  const resolvedDescription =
    officialDetail?.descriptionFact?.description || model.description;
  const descriptionIsSummary =
    officialDetail?.descriptionFact?.isSummary ??
    model.description.trim().endsWith("...");
  const author = model.id.split("/")[0] || "unknown";
  const providerOfficialLink = getModelProviderOfficialLink(model.id, {
    inputModalities: model.architecture.inputModalities,
    outputModalities: model.architecture.outputModalities,
  });
  const endpointCount = buildModelProviderEndpointRows({
    genericEndpoints: endpoints,
    imageEndpoints,
    locale: chinese ? "zh-CN" : "en",
    modelId: model.id,
    outputModalities: model.architecture.outputModalities,
  }).length;
  const primaryEndpointFact = localModel
    ? null
    : model.architecture.outputModalities.includes("image")
      ? (officialDetail?.imageEndpointFacts ?? officialDetail?.endpointFacts)
      : officialDetail?.endpointFacts;
  const endpointRequestStatus = localModel
    ? localEndpointState.status
    : officialDetailFailed
      ? "failed"
      : officialDetail === null
        ? "loading"
        : primaryEndpointFact?.state === "unavailable"
          ? "failed"
          : officialDetail.endpointsAvailable ||
              officialDetail.imageEndpointsAvailable
            ? "success"
            : "failed";
  const hasBenchmarks = Boolean(
    model.benchmarks && Object.keys(model.benchmarks).length,
  );
  const endpointStatus =
    primaryEndpointFact?.state === "unavailable"
      ? primaryEndpointFact.reason === "rate_limited"
        ? chinese
          ? "端点加载受限，请稍后重试"
          : "Endpoint loading is rate limited; try again shortly"
        : chinese
          ? "端点数据暂时无法加载"
          : "Endpoint data could not be loaded"
      : endpointCount
        ? chinese
          ? `${endpointCount} 个服务商端点`
          : `${endpointCount} provider endpoint${endpointCount === 1 ? "" : "s"}`
        : officialDetail?.endpointFacts?.reason === "rate_limited"
          ? chinese
            ? "端点加载受限，请稍后重试"
            : "Endpoint loading is rate limited; try again shortly"
          : officialDetailFailed
            ? chinese
              ? "端点事实暂时不可用"
              : "Endpoint facts temporarily unavailable"
            : officialDetail === null
              ? chinese
                ? "正在加载服务商端点"
                : "Loading provider endpoints"
              : !officialDetail.endpointsAvailable &&
                  !officialDetail.imageEndpointsAvailable
                ? chinese
                  ? "端点发现当前不可用"
                  : "Endpoint discovery unavailable"
                : chinese
                  ? "暂无已发布的服务商端点"
                  : "No published provider endpoints";

  async function copyModelId() {
    try {
      await navigator.clipboard.writeText(model.id);
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 1_800);
    } catch {
      setCopyStatus("failed");
    }
  }

  function selectSection(section: string) {
    setActiveSection(section);
  }

  useEffect(() => {
    const syncSectionFromHash = () => {
      const requestedSection = window.location.hash.slice(1);
      const section =
        requestedSection === "effective-pricing" ? "pricing" : requestedSection;

      if (requestedSection === "effective-pricing") {
        const url = new URL(window.location.href);
        url.hash = "pricing";
        window.history.replaceState(window.history.state, "", url);
      }

      if (section) setActiveSection(section);
    };

    syncSectionFromHash();
    window.addEventListener("hashchange", syncSectionFromHash);
    return () => window.removeEventListener("hashchange", syncSectionFromHash);
  }, []);

  const detailSections = [
    ["providers", Server, chinese ? "服务商" : "Providers"],
    [
      "pricing",
      CircleDollarSign,
      chinese ? "实际有效价格" : "Effective pricing",
    ],
    ["performance", Gauge, chinese ? "性能" : "Performance"],
    ["uptime", Activity, "Uptime"],
    ...(hasBenchmarks
      ? [
          [
            "benchmarks",
            BarChart3,
            chinese ? "基准测试" : "Benchmarks",
          ] as const,
        ]
      : []),
    ["apps", AppWindow, chinese ? "应用" : "Apps"],
    ["activity", Activity, chinese ? "活动" : "Activity"],
    ["parameters", ShieldCheck, chinese ? "支持参数" : "Parameters"],
    ["catalog-facts", BarChart3, chinese ? "目录事实" : "Catalog facts"],
    ...(isSpeech
      ? [["voices", Volume2, chinese ? "声音" : "Voices"] as const]
      : []),
    ["quick-start", Terminal, chinese ? "快速开始" : "Quick Start"],
  ] as const;

  const routerPage = [
    "openrouter/auto",
    "openrouter/auto-beta",
    "openrouter/bodybuilder",
    "openrouter/free",
    "openrouter/fusion",
    "openrouter/pareto-code",
  ].includes(model.id);
  if (isOpenRouterAliasId(model.id) || routerPage) {
    return (
      <ModelAliasDetail
        key={model.id}
        kind={routerPage ? "router" : "alias"}
        id={model.id}
        name={model.name}
        description={resolvedDescription}
        alias={officialDetail?.alias ?? null}
        locale={chinese ? "zh-CN" : "en"}
        isCallable={Boolean(localModel)}
      />
    );
  }

  return (
    <main className="discovery-model-detail" data-model-detail-id={model.id}>
      <section className="discovery-model-detail-hero">
        <div className="discovery-model-detail-heading">
          <div className="model-avatar" aria-hidden="true">
            <ChatModelIcon model={{ id: model.id }} size={23} />
          </div>
          <div>
            <h1>{model.name}</h1>
            <div className="discovery-model-id">
              <code>{model.id}</code>
              <button
                aria-label={chinese ? "复制模型 ID" : "Copy model ID"}
                onClick={copyModelId}
                title={chinese ? "复制模型 ID" : "Copy model ID"}
                type="button"
              >
                {copyStatus === "copied" ? (
                  <Check size={15} />
                ) : (
                  <Copy size={15} />
                )}
              </button>
              <button
                type="button"
                className="discovery-model-pin"
                aria-label={chinese ? "收藏模型" : "Pin model"}
                aria-pressed={pins.ids.includes(model.id)}
                onClick={() => pins.toggle(model.id)}
              >
                <Star
                  size={15}
                  fill={pins.ids.includes(model.id) ? "currentColor" : "none"}
                />
              </button>
              <span aria-live="polite" className="discovery-copy-status">
                {copyStatus === "copied"
                  ? chinese
                    ? "已复制"
                    : "Copied"
                  : copyStatus === "failed"
                    ? chinese
                      ? "复制失败"
                      : "Copy failed"
                    : ""}
              </span>
            </div>
          </div>
        </div>
        <div
          className="discovery-model-detail-actions"
          data-embeddings={
            model.architecture.outputModalities.includes("embeddings") ||
            undefined
          }
        >
          <Link
            className="button-link secondary"
            search={{ models: model.id }}
            to="/compare"
          >
            <BarChart3 aria-hidden="true" size={17} />
            {t("common.compare")}
          </Link>
          <Link
            className="button-link secondary"
            search={playgroundSearchForModel(model.id)}
            to="/playground"
          >
            <Gauge aria-hidden="true" size={17} />
            {t("common.playground")}
          </Link>
          <Link className="button-link" to="/dashboard" hash="api-keys">
            <KeyRound aria-hidden="true" size={17} />
            {chinese ? "获取 API Key" : "Get API Key"}
          </Link>
        </div>
        <div className="discovery-model-description">
          {descriptionIsSummary ? (
            <small>
              {chinese
                ? "公开目录摘要，原始来源以省略号截断"
                : "Public catalog summary; the source is truncated"}
            </small>
          ) : null}
          <ModelDescription
            expanded={descriptionExpanded}
            text={
              resolvedDescription ||
              (chinese
                ? "公开目录暂未提供模型描述。"
                : "The public catalog has not published a model description.")
            }
          />
          {resolvedDescription.length > 280 ? (
            <button
              aria-expanded={descriptionExpanded}
              onClick={() => setDescriptionExpanded((value) => !value)}
              type="button"
            >
              {descriptionExpanded
                ? chinese
                  ? "收起"
                  : "Show less"
                : chinese
                  ? "展开"
                  : "Show more"}
            </button>
          ) : null}
        </div>
        <div className="discovery-model-summary">
          <article>
            <span>{chinese ? "模态" : "Modalities"}</span>
            <strong>
              {model.architecture.inputModalities.join(" + ") || "—"}
              <b aria-hidden="true">→</b>
              {model.architecture.outputModalities.join(" + ") || "—"}
            </strong>
          </article>
          <article className="discovery-model-pricing-summary">
            <span>{chinese ? "价格" : "Price"}</span>
            {pricingRows.length > 0 ? (
              <dl>
                {pricingRows.slice(0, 2).map((row) => (
                  <div key={`${row.key}:${row.display}`}>
                    <dt>
                      {getOpenRouterModelPricingFieldLabel(
                        row.key,
                        chinese ? "zh-CN" : "en",
                      )}
                    </dt>
                    <dd>{row.display}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <strong>{chinese ? "费率未公布" : "Rate not published"}</strong>
            )}
            {pricingRows.length > 2 ? (
              <details className="discovery-extra-prices">
                <summary>{chinese ? "更多费率" : "More rates"}</summary>
                <dl>
                  {pricingRows.slice(2).map((row) => (
                    <div key={`${row.key}:${row.display}`}>
                      <dt>
                        {getOpenRouterModelPricingFieldLabel(
                          row.key,
                          chinese ? "zh-CN" : "en",
                        )}
                      </dt>
                      <dd>{row.display}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            ) : null}
          </article>
          {model.contextLength > 0 ? (
            <article>
              <span>{chinese ? "上下文" : "Context"}</span>
              <strong>{model.contextLength.toLocaleString(locale)}</strong>
            </article>
          ) : null}
          <article>
            <span>{chinese ? "发布日期" : "Released"}</span>
            <strong>
              {Number.isNaN(releaseDate.getTime())
                ? "—"
                : releaseDate.toLocaleDateString(locale)}
            </strong>
          </article>
          {model.knowledgeCutoff ? (
            <article>
              <span>{chinese ? "知识截止日期" : "Knowledge cutoff"}</span>
              <strong>{model.knowledgeCutoff}</strong>
            </article>
          ) : null}
        </div>
        <div
          className={`discovery-model-availability ${localModel ? "is-callable" : ""}`}
        >
          <ShieldCheck aria-hidden="true" size={17} />
          <span>
            {localModel
              ? chinese
                ? "本站已验证可调用"
                : "Verified callable on this gateway"
              : chinese
                ? "公开目录数据；本站尚未验证可调用"
                : "Public catalog data; not yet verified callable here"}
          </span>
          <small data-provider-endpoint-count-status>{endpointStatus}</small>
          {localModel && callableSource ? (
            <small>
              {callableSource === "session_byok"
                ? chinese
                  ? "可调用事实来自当前会话 BYOK 目录"
                  : "Callable fact from the current session BYOK catalog"
                : callableSource === "managed_account"
                  ? chinese
                    ? "可调用事实来自当前 Sub2API 账户目录"
                    : "Callable fact from the current Sub2API account catalog"
                : chinese
                  ? "可调用事实来自本站内置目录"
                  : "Callable fact from the built-in gateway catalog"}
            </small>
          ) : null}
        </div>
      </section>

      <div className="discovery-model-detail-body">
        <nav
          aria-label={chinese ? "模型详情导航" : "Model detail navigation"}
          className="discovery-model-detail-nav"
        >
          <label className="discovery-model-mobile-nav">
            <span className="sr-only">
              {chinese ? "模型详情章节" : "Model detail section"}
            </span>
            <select
              value={
                detailSections.some(([id]) => id === activeSection)
                  ? activeSection
                  : "providers"
              }
              onChange={(event) => {
                selectSection(event.target.value);
                window.location.hash = event.target.value;
              }}
            >
              {detailSections.map(([id, , label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {detailSections.map(([id, Icon, label]) => (
            <a
              aria-current={activeSection === id ? "location" : undefined}
              href={`#${String(id)}`}
              key={String(id)}
              onClick={() => selectSection(String(id))}
            >
              <Icon aria-hidden="true" size={18} />
              {String(label)}
            </a>
          ))}
          <Link
            className="discovery-model-all-models"
            search={emptyModelSearch}
            to="/models"
          >
            {t("modelDetail.allModels")}
          </Link>
        </nav>

        <div className="discovery-model-detail-content">
          <ModelProviderEndpoints
            genericEndpoints={endpoints}
            imageEndpoints={imageEndpoints}
            locale={chinese ? "zh-CN" : "en"}
            modelId={model.id}
            outputModalities={model.architecture.outputModalities}
            requestStatus={endpointRequestStatus}
          />

          <ModelEffectivePricingSection
            locale={chinese ? "zh-CN" : "en"}
            state={publicInsightsState}
          />

          <section id="performance">
            <div className="discovery-detail-section-heading">
              <Gauge aria-hidden="true" size={20} />
              <div>
                <h2>{chinese ? "性能" : "Performance"}</h2>
                <p>
                  {chinese
                    ? "仅展示公开端点数据当前提供的 30 分钟聚合指标；无历史序列时不绘制假图。"
                    : "Only current 30-minute endpoint aggregates are shown. No chart is drawn without a published time series."}
                </p>
              </div>
            </div>
            <div className="discovery-metric-grid">
              <MetricCard
                label={chinese ? "最佳延迟" : "Best latency"}
                value={formatSeconds(
                  minNullable(endpoints.map((item) => item.latency_last_30m)),
                )}
              />
              <MetricCard
                label={chinese ? "最高吞吐" : "Best throughput"}
                value={formatThroughput(
                  maxNullable(
                    endpoints.map((item) => item.throughput_last_30m),
                  ),
                )}
              />
            </div>
          </section>

          <section id="uptime">
            <div className="discovery-detail-section-heading">
              <Activity aria-hidden="true" size={20} />
              <div>
                <h2>Uptime</h2>
                <p>
                  {chinese
                    ? "数值来自公开端点事实；缺失值保持为空。"
                    : "Values come from public endpoint facts; missing data remains empty."}
                </p>
              </div>
            </div>
            <div className="discovery-metric-grid">
              {endpoints.length ? (
                endpoints.map((endpoint, index) => (
                  <MetricCard
                    key={`${endpoint.name ?? "uptime"}-${index}`}
                    label={endpoint.provider_name ?? endpoint.name ?? author}
                    value={formatPercent(
                      endpoint.uptime_last_30m ?? endpoint.uptime_last_1d,
                    )}
                  />
                ))
              ) : (
                <MetricCard label="Uptime" value="—" />
              )}
            </div>
          </section>

          <ModelBenchmarksSection
            locale={chinese ? "zh-CN" : "en"}
            model={catalogFactsModel}
          />

          <ModelAppsSection
            locale={chinese ? "zh-CN" : "en"}
            state={publicInsightsState}
          />

          <ModelActivitySection
            locale={chinese ? "zh-CN" : "en"}
            state={publicInsightsState}
          />

          <section id="parameters">
            <div className="discovery-detail-section-heading">
              <ShieldCheck aria-hidden="true" size={20} />
              <div>
                <h2>{chinese ? "支持参数" : "Supported parameters"}</h2>
                <p>
                  {chinese
                    ? "模型 API 与 endpoint API 的公开参数合集。"
                    : "Published model and endpoint parameter support."}
                </p>
              </div>
            </div>
            <div className="discovery-chip-list">
              {Array.from(
                new Set([
                  ...model.supportedParameters,
                  ...endpoints.flatMap(
                    (endpoint) => endpoint.supported_parameters ?? [],
                  ),
                ]),
              ).length ? (
                Array.from(
                  new Set([
                    ...model.supportedParameters,
                    ...endpoints.flatMap(
                      (endpoint) => endpoint.supported_parameters ?? [],
                    ),
                  ]),
                ).map((parameter) => <code key={parameter}>{parameter}</code>)
              ) : (
                <span>
                  {chinese ? "暂无公开参数" : "No published parameters"}
                </span>
              )}
            </div>
          </section>

          <ModelDetailCatalogFacts
            locale={chinese ? "zh-CN" : "en"}
            model={catalogFactsModel}
          />

          <ModelQuickStart
            inputModalities={model.architecture.inputModalities}
            isCallable={Boolean(localModel)}
            locale={chinese ? "zh-CN" : "en"}
            modelId={model.id}
            outputModalities={model.architecture.outputModalities}
          />

          <footer className="discovery-model-sources">
            <strong>{chinese ? "数据来源" : "Sources"}</strong>
            {providerOfficialLink ? (
              <a
                data-provider-source-kind={providerOfficialLink.kind}
                data-provider-source={providerOfficialLink.source}
                href={providerOfficialLink.href}
                rel="noreferrer"
                target="_blank"
              >
                {providerOfficialLink.displayName}:{" "}
                {formatProviderLinkLabel(
                  providerOfficialLink,
                  chinese ? "zh-CN" : "en",
                )}
              </a>
            ) : null}
            <span>
              {chinese ? "公开路由目录快照" : "Public routing catalog snapshot"}
            </span>
            {officialDetail?.fetchedAt ? (
              <time dateTime={officialDetail.fetchedAt}>
                {chinese ? "读取于" : "Fetched"}{" "}
                {new Date(officialDetail.fetchedAt).toLocaleString(locale)}
              </time>
            ) : null}
          </footer>
        </div>
      </div>
    </main>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <article>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function toOfficialEndpoint(
  endpoint: ReturnType<typeof listGatewayModelEndpointRows>[number],
): OfficialEndpoint {
  return {
    context_length: endpoint.context_length,
    latency_last_30m: endpoint.latency_last_30m.p50,
    max_completion_tokens: endpoint.max_completion_tokens,
    name: endpoint.name,
    pricing: {
      completion: endpoint.pricing.completion,
      discount: endpoint.pricing.discount,
      prompt: endpoint.pricing.prompt,
    },
    provider_name: endpoint.provider_name,
    quantization: endpoint.quantization ?? undefined,
    sample_count: endpoint.sample_count,
    status: endpoint.status,
    supported_parameters: endpoint.supported_parameters,
    telemetry_status: endpoint.telemetry_status,
    throughput_last_30m: endpoint.throughput_last_30m.p50,
    uptime_last_30m: endpoint.uptime_last_30m,
    uptime_last_1d: endpoint.uptime_last_1d,
  };
}

export function parseOfficialModelDetail(
  payload: unknown,
  modelId?: string,
): OfficialModelDetail {
  const root = readRecord(payload);
  const data = readRecord(root.data);
  const rawDescriptionFact = readRecord(data.descriptionFact);
  const description =
    typeof rawDescriptionFact.description === "string"
      ? rawDescriptionFact.description.trim()
      : "";
  const descriptionFact = description
    ? {
        description,
        isSummary: rawDescriptionFact.isSummary === true,
      }
    : null;
  const officialModel = readRecord(data.model);
  const endpoints = Array.isArray(data.endpoints)
    ? (data.endpoints.filter(
        (endpoint) => endpoint && typeof endpoint === "object",
      ) as Array<OfficialEndpoint>)
    : [];
  let invalidImageSchema = false;
  const imageEndpoints: OfficialImageEndpoint[] = [];
  if (Array.isArray(data.imageEndpoints)) {
    for (const value of data.imageEndpoints) {
      const row = readRecord(value);
      if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value) ||
        (row.pricing !== undefined && !Array.isArray(row.pricing))
      ) {
        invalidImageSchema = true;
        continue;
      }
      const prices: NonNullable<OfficialImageEndpoint["pricing"]> = [];
      for (const price of Array.isArray(row.pricing) ? row.pricing : []) {
        const fact = readRecord(price);
        if (
          !price ||
          typeof price !== "object" ||
          Array.isArray(price) ||
          (fact.cost_usd !== undefined &&
            (typeof fact.cost_usd !== "number" ||
              !Number.isFinite(fact.cost_usd))) ||
          (fact.unit !== undefined && typeof fact.unit !== "string") ||
          (fact.billable !== undefined && typeof fact.billable !== "string")
        ) {
          invalidImageSchema = true;
          continue;
        }
        prices.push({
          cost_usd:
            typeof fact.cost_usd === "number" ? fact.cost_usd : undefined,
          unit: typeof fact.unit === "string" ? fact.unit : undefined,
          billable:
            typeof fact.billable === "string" ? fact.billable : undefined,
        });
      }
      imageEndpoints.push({
        provider_name:
          typeof row.provider_name === "string" ? row.provider_name : undefined,
        provider_slug:
          typeof row.provider_slug === "string" ? row.provider_slug : undefined,
        pricing: prices,
      });
    }
  } else if (data.imageEndpoints !== undefined) {
    invalidImageSchema = true;
  }
  const supportedVoices = Array.isArray(officialModel.supported_voices)
    ? officialModel.supported_voices.filter(
        (voice): voice is string => typeof voice === "string",
      )
    : [];

  return {
    alias: readOpenRouterAliasFact(
      modelId ?? (typeof root.modelId === "string" ? root.modelId : ""),
      officialModel,
    ),
    endpointFacts: readOpenRouterEndpointFact(data.endpointFacts),
    imageEndpointFacts: invalidImageSchema
      ? { state: "unavailable", reason: "invalid_schema", upstreamStatus: null }
      : readOpenRouterEndpointFact(data.imageEndpointFacts),
    descriptionFact,
    endpoints,
    endpointsAvailable: data.endpointsAvailable === true,
    fetchedAt:
      typeof root.fetchedAt === "string"
        ? root.fetchedAt
        : new Date().toISOString(),
    imageEndpoints,
    imageEndpointsAvailable:
      data.imageEndpointsAvailable === true && !invalidImageSchema,
    supportedVoices,
  };
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function formatSeconds(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toFixed(2)}s`
    : "—";
}

function formatThroughput(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toFixed(1)} tps`
    : "—";
}

function formatPercent(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toFixed(2)}%`
    : "—";
}

function minNullable(values: Array<number | null | undefined>) {
  const finite = values.filter(
    (value): value is number =>
      typeof value === "number" && Number.isFinite(value),
  );
  return finite.length ? Math.min(...finite) : null;
}

function maxNullable(values: Array<number | null | undefined>) {
  const finite = values.filter(
    (value): value is number =>
      typeof value === "number" && Number.isFinite(value),
  );
  return finite.length ? Math.max(...finite) : null;
}

function playgroundSearchForModel(model: string) {
  // Model detail is the highest-intent discovery surface. Handoff only the
  // selected model to Playground; secrets and prompts remain user supplied.
  return createPlaygroundSearch({
    model,
  });
}

function playgroundSearchForEndpoint(model: string, provider: string) {
  // Endpoint rows carry provider intent into Playground without leaking any
  // private credentials, letting users reproduce route selection quickly.
  return createPlaygroundSearch({
    model,
    providerOnly: provider,
  });
}

function buildEndpointPreflightLinks(modelId: string) {
  // These links are intentionally public and secret-free. They help developers
  // validate routing constraints before moving traffic, while the actual API
  // key and prompt remain outside the URL.
  const endpointPath = `/api/v1/models/${modelId}/endpoints`;

  return [
    {
      href: `${endpointPath}?status=available`,
      labelKey: "modelDetail.preflightAvailable",
    },
    {
      href: `${endpointPath}?shared_credits=true`,
      labelKey: "modelDetail.preflightSharedCredits",
    },
    {
      href: `${endpointPath}?zdr=true`,
      labelKey: "modelDetail.preflightZdr",
    },
    {
      href: `${endpointPath}?data_policy=configurable`,
      labelKey: "modelDetail.preflightDataPolicy",
    },
  ];
}

function providerSearchForEndpoint(provider: string) {
  // Endpoint rows expose concrete provider routes. Linking back to provider
  // discovery keeps model selection, provider policy, and health investigation
  // in one public, non-authenticated loop.
  return {
    ...emptyProviderSearch,
    q: provider,
  };
}

function endpointPreflightHref(modelId: string, provider: string) {
  // Provider-specific endpoint JSON is safe to expose as a link: it contains
  // routing metadata only, while credentials and prompts stay in request-time
  // headers/bodies.
  return `/api/v1/models/${modelId}/endpoints?provider=${encodeURIComponent(provider)}`;
}

function summarizeEndpointRows(
  endpoints: ReturnType<typeof listGatewayModelEndpointRows>,
) {
  const available = endpoints.filter((endpoint) => endpoint.status === 0);

  // Keep the page summary derived from endpoint rows instead of duplicating
  // pricing, privacy, or operational data. The JSON endpoint and UI then drift
  // together only when the underlying provider registry changes.
  return {
    available: available.length,
    total: endpoints.length,
    lowestInputPrice: minEndpointValue(
      endpoints.map((endpoint) => endpoint.pricing.input_per_million_usd),
    ),
    lowestOutputPrice: minEndpointValue(
      endpoints.map((endpoint) => endpoint.pricing.output_per_million_usd),
    ),
    bestLatencyP50: minEndpointValue(
      available.map((endpoint) => endpoint.latency_last_30m.p50),
    ),
  };
}

function minEndpointValue(values: Array<number | null | undefined>) {
  const finiteValues = values.filter(
    (value): value is number =>
      typeof value === "number" && Number.isFinite(value),
  );

  return finiteValues.length > 0 ? Math.min(...finiteValues) : null;
}

function formatLatencySeconds(seconds: number | null | undefined) {
  if (
    typeof seconds !== "number" ||
    !Number.isFinite(seconds) ||
    seconds <= 0
  ) {
    return "—";
  }

  return seconds < 1
    ? `${Math.round(seconds * 1000)}ms`
    : `${seconds.toFixed(1)}s`;
}

function formatUptimePercent(percent: number | null | undefined) {
  if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0) {
    return "—";
  }

  return `${percent.toFixed(1)}%`;
}

function getSiblingModels(model: GatewayModel) {
  return gatewayModels
    .filter((item) => item.id !== model.id)
    .sort((left, right) => {
      if (
        left.provider === model.provider &&
        right.provider !== model.provider
      ) {
        return -1;
      }
      if (
        right.provider === model.provider &&
        left.provider !== model.provider
      ) {
        return 1;
      }

      return left.pricing.inputPerMillionUsd - right.pricing.inputPerMillionUsd;
    })
    .slice(0, 3);
}

function buildFeatureRows(
  model: GatewayModel,
  providerProfile: (typeof gatewayProviders)[number] | undefined,
) {
  // Model detail pages are a public product contract. Keep capability wording
  // derived from the registry/provider profile so catalog, routing, and docs
  // stay aligned as new providers are certified.
  return [
    {
      label: "modelDetail.featureStreaming",
      enabled: Boolean(providerProfile?.features.streaming),
      body: providerProfile?.features.streaming
        ? "modelDetail.featureStreamingReady"
        : "modelDetail.featureStreamingPlanned",
    },
    {
      label: "modelDetail.featureVision",
      enabled: (model.capabilities.input as readonly string[]).includes(
        "image",
      ),
      body: (model.capabilities.input as readonly string[]).includes("image")
        ? "modelDetail.featureVisionReady"
        : "modelDetail.featureVisionPlanned",
    },
    {
      label: "modelDetail.featureStructured",
      enabled: Boolean(providerProfile?.features.structuredOutputs),
      body: providerProfile?.features.structuredOutputs
        ? "modelDetail.featureStructuredReady"
        : "modelDetail.featureStructuredPlanned",
    },
    {
      label: "modelDetail.featureByok",
      enabled: Boolean(providerProfile?.features.byok),
      body: providerProfile?.features.byok
        ? "modelDetail.featureByokReady"
        : "modelDetail.featureByokPlanned",
    },
  ];
}
