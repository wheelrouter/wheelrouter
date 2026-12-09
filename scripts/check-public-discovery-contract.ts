import { containsSourceFragment } from './lib/source-contract'
import { readFile } from "node:fs/promises";

import { createPublicSitemapXml } from "#/lib/public-discovery.server";

const failures: Array<string> = [];

function expect(condition: unknown, message: string) {
  if (!condition) {
    failures.push(message);
  }
}

async function read(path: string) {
  return new ContractSource(
    await readFile(new URL(`../${path}`, import.meta.url), "utf8"),
  );
}

class ContractSource extends String {
  includes(searchString: string, position?: number) {
    if (containsSourceFragment(String(this).slice(position ?? 0), searchString)) return true;
    return normalizeContractText(String(this)).includes(
      normalizeContractText(searchString),
      position,
    );
  }
}

function normalizeContractText(value: string) {
  return value.replaceAll("'", '"').replace(/\s+/g, " ");
}

const [
  homeRoute,
  modelsRoute,
  modelDetailRoute,
  providersRoute,
  rankingsRoute,
  compareRoute,
  appsRoute,
  appDetailRoute,
  examplesRoute,
  sdkRoute,
  pricingRoute,
  statusRoute,
  datasetsRoute,
  docsRoute,
  apiReferenceRoute,
  playgroundRoute,
  chatRoute,
  providerPreflightRoute,
  providerPreflightSource,
  openApiContractSource,
  activityRoute,
  billingRoute,
  loginRoute,
  registerRoute,
  announcementsRoute,
  roadmapRoute,
  enterpriseRoute,
  fusionRoute,
  dataRoute,
  labsRoute,
  supportRoute,
  billingReadinessSource,
  i18nSource,
  localeDiscoverySource,
  publicAnnouncementsSource,
  sitemapRoute,
  robotsTxt,
] = await Promise.all([
  read("src/routes/index.tsx"),
  read("src/routes/models.tsx"),
  read("src/routes/models/$provider/$model.tsx"),
  read("src/routes/providers.tsx"),
  read("src/routes/rankings.tsx"),
  read("src/routes/compare.tsx"),
  read("src/routes/apps.tsx"),
  read("src/routes/apps_.$appId.tsx"),
  read("src/routes/examples.tsx"),
  read("src/routes/sdk.tsx"),
  read("src/routes/pricing.tsx"),
  read("src/routes/status.tsx"),
  read("src/routes/datasets.tsx"),
  read("src/routes/docs.tsx"),
  read("src/routes/api-reference.tsx"),
  read("src/routes/playground.tsx"),
  read("src/routes/chat.tsx"),
  read("src/routes/api/providers/preflight.ts"),
  read("src/lib/provider-runtime-preflight.server.ts"),
  read("src/lib/openapi-contract.server.ts"),
  read("src/routes/activity.tsx"),
  read("src/routes/billing.tsx"),
  read("src/routes/login.tsx"),
  read("src/routes/register.tsx"),
  read("src/routes/announcements.tsx"),
  read("src/routes/roadmap.tsx"),
  read("src/routes/enterprise.tsx"),
  read("src/routes/fusion.tsx"),
  read("src/routes/data.tsx"),
  read("src/routes/labs.tsx"),
  read("src/routes/support.tsx"),
  read("src/lib/billing-readiness.ts"),
  read("src/lib/i18n.tsx"),
  read("src/lib/locale-discovery.ts"),
  read("src/lib/public-announcements.ts"),
  read("src/routes/sitemap[.]xml.ts"),
  read("public/robots.txt"),
]);
// Chat component files: these hold UI that was extracted from src/routes/chat.tsx
// during the chat refactor into components/hooks.
const [
  chatSidebarSource,
  chatEmptyStateSource,
  chatModelPickerSource,
  useChatCompletionSource,
  useChatRoomsSource,
] = await Promise.all([
  read("src/components/chat/ChatSidebar.tsx"),
  read("src/components/chat/EmptyState.tsx"),
  read("src/components/chat/ModelPickerModal.tsx"),
  read("src/lib/chat/use-chat-completion.ts"),
  read("src/lib/chat/use-chat-rooms.ts"),
]);
const [rankingsUi, enterpriseUi, pricingUi, chatModelTabsSource, pickerFiltersSource] = await Promise.all([
  read("src/components/rankings/RankingsReference.tsx"),
  read("src/components/enterprise/EnterprisePage.tsx"),
  read("src/components/pricing/PricingPage.tsx"),
  read("src/components/chat/ModelTabs.tsx"),
  read("src/components/chat/model-picker-filters.ts"),
]);
const sitemapXml = createPublicSitemapXml("https://gateway.example");
const [fusionSidebarSource, fusionModelPickerSource, costSimulatorRoute, spawnRoute] =
  await Promise.all([
    read("src/components/fusion/FusionSidebar.tsx"),
    read("src/components/fusion/FusionModelPicker.tsx"),
    read("src/routes/labs_.simulate-price.tsx"),
    read("src/routes/spawn.tsx"),
  ]);
const modelsReferenceRoute = await read("src/routes/models/reference.tsx");
const llmsTxt = (await import("#/lib/llms-docs.server")).createLlmsTxt(
  "https://gateway.example",
);
const llmsFullTxt = (await import("#/lib/llms-docs.server")).createLlmsFullTxt(
  "https://gateway.example",
);

expect(
  sitemapRoute.includes("createFileRoute('/sitemap.xml')"),
  "/sitemap.xml should be exposed as a TanStack Start route",
);
expect(
  robotsTxt.includes("Sitemap: /sitemap.xml"),
  "robots.txt should advertise the sitemap route",
);

for (const publicPath of [
  "/",
  "/models",
  "/providers",
  "/rankings",
  "/docs",
  "/api-reference",
  "/examples",
  "/sdk",
  "/chat",
  "/playground",
  "/pricing",
  "/datasets",
  "/status",
  "/announcements",
  "/roadmap",
  "/enterprise",
  "/fusion",
  "/data",
  "/labs",
  "/support",
  "/openapi.json",
  "/openapi.yaml",
  "/llms.txt",
  "/llms-full.txt",
  "/api/status",
  "/api/status/rss",
]) {
  expect(
    sitemapXml.includes(`https://gateway.example${publicPath}`),
    `sitemap should include ${publicPath}`,
  );
}

for (const privateEntryPath of [
  "/login",
  "/register",
  "/activity",
  "/billing",
]) {
  expect(
    !sitemapXml.includes(`https://gateway.example${privateEntryPath}`),
    `sitemap should not include private or account-entry page ${privateEntryPath}`,
  );
}

expect(
  sitemapXml.includes(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ) &&
    sitemapXml.includes("<lastmod>") &&
    sitemapXml.includes("<priority>"),
  "sitemap should include standard urlset, lastmod, and priority fields",
);
expect(
  llmsTxt.includes("https://gateway.example/sitemap.xml") &&
    llmsFullTxt.includes("https://gateway.example/sitemap.xml"),
  "llms docs should advertise sitemap discovery",
);
expect(
  localeDiscoverySource.includes("createLocaleAlternateLinks") &&
    localeDiscoverySource.includes("hrefLang: 'zh-CN'") &&
    localeDiscoverySource.includes("hrefLang: 'x-default'") &&
    localeDiscoverySource.includes("search.set('locale', locale)"),
  "locale discovery helper should publish English, Simplified Chinese, and x-default hreflang links",
);
expect(
  publicAnnouncementsSource.includes("date: 'v0.12'") &&
    publicAnnouncementsSource.includes("href: '/playground'") &&
    publicAnnouncementsSource.includes("home.announcementPlaygroundTitle") &&
    publicAnnouncementsSource.indexOf("date: 'v0.12'") <
      publicAnnouncementsSource.indexOf("date: 'v0.11'"),
  "public announcements should surface the latest Playground discovery milestone first",
);
expect(
  llmsTxt.includes("https://gateway.example/chat") &&
    llmsTxt.includes("https://gateway.example/playground") &&
    llmsTxt.includes("https://gateway.example/enterprise") &&
    llmsTxt.includes("https://gateway.example/fusion") &&
    llmsTxt.includes("https://gateway.example/data") &&
    llmsTxt.includes("https://gateway.example/labs") &&
    llmsTxt.includes("https://gateway.example/support") &&
    llmsFullTxt.includes("https://gateway.example/chat") &&
    llmsFullTxt.includes("https://gateway.example/playground") &&
    llmsFullTxt.includes("https://gateway.example/enterprise") &&
    llmsFullTxt.includes("https://gateway.example/fusion") &&
    llmsFullTxt.includes("https://gateway.example/data") &&
    llmsFullTxt.includes("https://gateway.example/labs") &&
    llmsFullTxt.includes("https://gateway.example/support"),
  "llms docs should advertise chat, playground, commercial, and support entry points",
);
expect(
  homeRoute.includes("property: 'og:title'") &&
    homeRoute.includes("rel: 'canonical'") &&
    homeRoute.includes("href: '/'") &&
    homeRoute.includes("createLocaleAlternateLinks('/')") &&
    homeRoute.includes("href: '/openapi.json'") &&
    homeRoute.includes("href: '/openapi.yaml'") &&
    homeRoute.includes("href: '/llms.txt'") &&
    homeRoute.includes("rel: 'sitemap'") &&
    homeRoute.includes('to="/api-reference"') &&
    homeRoute.includes('to="/status"') &&
    homeRoute.includes('to="/providers"') &&
    homeRoute.includes('to="/playground"') &&
    homeRoute.includes("emptyPlaygroundSearch") &&
    homeRoute.includes("home-trust-section") &&
    homeRoute.includes("buildTrustLinks") &&
    homeRoute.includes("to: '/datasets'") &&
    homeRoute.includes("to: '/pricing'") &&
    homeRoute.includes("name: 'twitter:card'") &&
    homeRoute.includes("type: 'application/ld+json'") &&
    homeRoute.includes("'@type': 'WebSite'") &&
    homeRoute.includes("'@type': 'SearchAction'"),
  "homepage should publish public product navigation plus social, agent-readable, sitemap, and structured discovery metadata",
);
expect(
  modelsRoute.includes("validateSearch") &&
    modelsRoute.includes("parseModelCapabilitySearch") &&
    modelsRoute.includes("syncModelSearch") &&
    modelsRoute.includes("replaceModelDirectorySearch") &&
    modelsRoute.includes("catalog-filter-summary") &&
    modelsRoute.includes("clearFilters") &&
    modelsRoute.includes("models.filterSummary") &&
    modelsRoute.includes("providerSearchForModelProvider(") &&
    modelsRoute.includes("playgroundSearchForCatalogModel(") &&
    modelsRoute.includes("endpointCatalogHref(model.id)") &&
    modelsRoute.includes("createPlaygroundSearch") &&
    modelsRoute.includes("providerOnly: provider") &&
    modelsRoute.includes('createLocaleAlternateLinks("/models")') &&
    modelsRoute.includes("models.endpointJson") &&
    modelsRoute.includes("createPlaygroundSearch") &&
    modelsRoute.includes("emptyExamplesSearch") &&
    modelsRoute.includes('to="/examples"') &&
    modelsRoute.includes('to="/api-reference"') &&
    modelsRoute.includes('to="/pricing"') &&
    modelsRoute.includes("provider-discovery-link") &&
    modelsRoute.includes("model-provider-health") &&
    modelsRoute.includes("models.providerLatency") &&
    modelsRoute.includes("models.providerErrors") &&
    modelsRoute.includes("models.lowestLatency") &&
    modelsRoute.includes("models.lowestErrors") &&
    modelsRoute.includes('value === "latency"') &&
    modelsRoute.includes('value === "errors"') &&
    modelsRoute.includes('href: "/models"') &&
    modelsRoute.includes('href: "/api/v1/models"') &&
    modelsRoute.includes('href: "/openapi.json"') &&
    modelsRoute.includes('href: "/openapi.yaml"') &&
    modelsRoute.includes('href="/openapi.json"') &&
    modelsRoute.includes('href="/openapi.yaml"') &&
    modelsRoute.includes('property: "og:title"') &&
    modelsRoute.includes('name: "twitter:card"') &&
    modelsRoute.includes('type: "application/ld+json"') &&
    modelsRoute.includes('"@type": "CollectionPage"') &&
    modelsRoute.includes('"@type": "ItemList"'),
  "models page should publish searchable catalog metadata and read search params",
);
expect(
  modelsRoute.includes("data-model-catalog-unified={") &&
    modelsRoute.includes(
      'snapshot ? "discovery-and-callable" : "local-fallback"',
    ) &&
    modelsRoute.includes("data-model-catalog-fallback") &&
    modelsRoute.includes("data-model-catalog-view={catalogView}") &&
    modelsRoute.includes('fetch("/api/discovery/models"') &&
    modelsRoute.includes('fetch("/api/models/callable"') &&
    modelsRoute.includes("parseOpenRouterDiscoverySnapshot") &&
    modelsRoute.includes("parseCallableModelCatalogSnapshot") &&
    modelsRoute.includes(
      "useState<Array<GatewayModel>>([])",
    ) &&
    modelsRoute.includes("readEvidenceBackedEligibleModels") &&
    modelsRoute.includes("setCallableModels([])") &&
    modelsRoute.includes('setCallableStatus("unavailable")') &&
    modelsRoute.includes("data-model-eligibility={callableStatus}") &&
    modelsRoute.includes("buildUnifiedModelCatalog") &&
    modelsRoute.includes('"all" | "callable"') &&
    modelsRoute.includes("setCatalogSort(") &&
    modelsRoute.includes("UnifiedCatalogSort") &&
    modelsReferenceRoute.includes(
      'redirect({ href: "/models", replace: true })',
    ),
  "models page should unify discovery and callable inventory while preserving the legacy reference redirect",
);
expect(
  modelDetailRoute.includes("head: ({ params })") &&
    modelDetailRoute.includes("findGatewayModel(modelId)") &&
    modelDetailRoute.includes("findOpenRouterDiscoveryModel(") &&
    modelDetailRoute.includes("name: 'robots'") &&
    modelDetailRoute.includes("createLocaleAlternateLinks(canonicalPath)") &&
    modelDetailRoute.includes("discoveryDetailApiHref") &&
    modelDetailRoute.includes("discoveryAdditionalProperties") &&
    modelDetailRoute.includes("title: `${discoveryModel.name} model facts`") &&
    modelDetailRoute.includes("href: `/api/v1/models/${model.id}/endpoints`") &&
    modelDetailRoute.includes('fetch("/api/models/callable"') &&
    modelDetailRoute.includes("findExactCallableModel") &&
    modelDetailRoute.includes("findEvidenceBackedCallableModel") &&
    modelDetailRoute.includes("readEvidenceBackedEligibleModels") &&
    modelDetailRoute.includes("model: null") &&
    modelDetailRoute.includes("<RuntimeModelDetailPage") &&
    modelDetailRoute.includes("<DiscoveryModelDetailPage") &&
    modelDetailRoute.includes("const discoveryDetailApiHref") &&
    modelDetailRoute.includes("href: discoveryDetailApiHref") &&
    modelDetailRoute.includes("const discoveryAdditionalProperties") &&
    modelDetailRoute.includes("discoveryModel.contextLength > 0") &&
    modelDetailRoute.includes("/api/discovery/models/${encodeURIComponent(") &&
    modelDetailRoute.includes("<ModelDetailCatalogFacts") &&
    modelDetailRoute.includes("<ModelQuickStart") &&
    modelDetailRoute.includes("search={{ models: model.id }}") &&
    modelDetailRoute.includes('to="/compare"') &&
    modelDetailRoute.includes("model-detail-sdk") &&
    modelDetailRoute.includes("model-sdk-grid") &&
    modelDetailRoute.includes('base_url="http://localhost:3000/v1"') &&
    modelDetailRoute.includes('baseURL: "http://localhost:3000/v1"') &&
    modelDetailRoute.includes("playgroundSearchForModel(model.id)") &&
    modelDetailRoute.includes("playgroundSearchForEndpoint(") &&
    modelDetailRoute.includes("modelDetail.tryProvider") &&
    modelDetailRoute.includes("createPlaygroundSearch") &&
    modelDetailRoute.includes("emptyExamplesSearch") &&
    modelDetailRoute.includes('to="/examples"') &&
    modelDetailRoute.includes('to="/pricing"') &&
    modelDetailRoute.includes("model-endpoint-link") &&
    modelDetailRoute.includes("model-endpoint-summary") &&
    modelDetailRoute.includes("model-endpoint-table") &&
    modelDetailRoute.includes("endpoint-pill") &&
    modelDetailRoute.includes("status-pill compact") &&
    modelDetailRoute.includes("buildEndpointPreflightLinks(model.id)") &&
    modelDetailRoute.includes(
      "providerSearchForEndpoint(endpoint.provider_id)",
    ) &&
    modelDetailRoute.includes("endpointPreflightHref(") &&
    modelDetailRoute.includes("endpoint-json-link") &&
    modelDetailRoute.includes('to="/providers"') &&
    modelDetailRoute.includes("model-endpoint-preflight") &&
    modelDetailRoute.includes("?status=available") &&
    modelDetailRoute.includes("?shared_credits=true") &&
    modelDetailRoute.includes("?zdr=true") &&
    modelDetailRoute.includes("?data_policy=configurable") &&
    modelDetailRoute.includes("t('modelDetail.privacy')") &&
    modelDetailRoute.includes("t('modelDetail.billing')") &&
    modelDetailRoute.includes("summarizeEndpointRows(endpoints)") &&
    modelDetailRoute.includes("endpoint.data_policy") &&
    modelDetailRoute.includes("endpoint.zero_data_retention") &&
    modelDetailRoute.includes("endpoint.shared_credits") &&
    modelDetailRoute.includes(
      "formatLatencySeconds(endpoint.latency_last_30m.p50)",
    ) &&
    modelDetailRoute.includes("property: 'og:title'") &&
    modelDetailRoute.includes("name: 'twitter:card'") &&
    modelDetailRoute.includes("type: 'application/ld+json'") &&
    modelDetailRoute.includes("'@type': 'Product'") &&
    modelDetailRoute.includes("'@type': 'AggregateOffer'"),
  "model detail pages should publish dynamic product metadata, endpoint alternate links, and noindex missing states",
);
expect(
  providersRoute.includes("validateSearch") &&
    providersRoute.includes("parseProviderDirectorySearch") &&
    providersRoute.includes("syncProviderSearch") &&
    providersRoute.includes("replaceProviderDirectorySearch") &&
    providersRoute.includes("catalog-filter-summary") &&
    providersRoute.includes("clearProviderFilters") &&
    providersRoute.includes("modelSearchForProvider(provider.id)") &&
    providersRoute.includes("provider-card-actions") &&
    providersRoute.includes("providers.endpointPreflight") &&
    providersRoute.includes("emptyPlaygroundSearch") &&
    providersRoute.includes("emptyExamplesSearch") &&
    providersRoute.includes('to="/playground"') &&
    providersRoute.includes('to="/examples"') &&
    providersRoute.includes('to="/pricing"') &&
    providersRoute.includes('to="/api-reference"') &&
    providersRoute.includes("href: '/providers'") &&
    providersRoute.includes("href: '/api/v1/providers'") &&
    providersRoute.includes("href: '/datasets/providers-daily'") &&
    providersRoute.includes("createLocaleAlternateLinks('/providers')") &&
    providersRoute.includes("href: '/openapi.json'") &&
    providersRoute.includes("href: '/openapi.yaml'") &&
    providersRoute.includes('href="/openapi.json"') &&
    providersRoute.includes('href="/openapi.yaml"') &&
    providersRoute.includes("property: 'og:title'") &&
    providersRoute.includes("name: 'twitter:card'") &&
    providersRoute.includes("type: 'application/ld+json'") &&
    providersRoute.includes("'@type': 'CollectionPage'") &&
    providersRoute.includes("'@type': 'ItemList'"),
  "providers page should publish searchable catalog metadata, conversion links, and dataset/API alternates",
);
// The reference rankings page persists source/modality and normalized chart
// filters in router search; unsupported legacy facet fields are discarded.
expect(
  rankingsRoute.includes('<RankingsReference') &&
    rankingsRoute.includes('validateSearch: parseRankingsSearch') &&
    rankingsRoute.includes('modalities.includes(search.modality') &&
    rankingsRoute.includes('search.source === "gateway"') &&
    rankingsRoute.includes('onSelectionChange={(modality, source)') &&
    rankingsRoute.includes('onFiltersChange={(filters)') &&
    rankingsRoute.includes('initialFilter={search.q}') &&
    rankingsRoute.includes('initialOpenness={search.openness}') &&
    rankingsRoute.includes('initialMetric={search.metric}') &&
    rankingsRoute.includes('initialPeriod={search.period}') &&
    rankingsRoute.includes('void navigate({') && rankingsRoute.includes('replace: true') &&
    rankingsUi.includes('onSelectionChange?.(nextModality, nextSource)') &&
    rankingsUi.includes('onFiltersChange?.({ openness: next })') &&
    rankingsUi.includes('onFiltersChange?.({ filter: e.target.value })') &&
    rankingsUi.includes('snapshot.modelLinks[id]?.href') &&
    rankingsUi.includes('`/models?q=${encodeURIComponent(local?.id ?? id)}`') &&
    rankingsUi.includes('href="/datasets#rankings-daily"') &&
    ['/playground', '/examples', '/pricing', '/api-reference', '/openapi.json', '/openapi.yaml'].every(path => rankingsUi.includes(`href="${path}"`)) &&
    rankingsRoute.includes("href: '/rankings'") &&
    rankingsRoute.includes("href: '/datasets/rankings-daily'") &&
    rankingsRoute.includes("createLocaleAlternateLinks('/rankings')") &&
    rankingsRoute.includes("property: 'og:title'") &&
    rankingsRoute.includes("name: 'twitter:card'") &&
    rankingsRoute.includes("type: 'application/ld+json'") &&
    rankingsRoute.includes("'@type': 'CollectionPage'") &&
    rankingsRoute.includes("'@type': 'ItemList'"),
  "rankings page should publish shareable modality/source, selectable charts, model links, export handoff and discovery metadata",
);
expect(
  compareRoute.includes("validateSearch") &&
    compareRoute.includes("parseCompareModelsSearch") &&
    compareRoute.includes("syncComparisonSearch") &&
    compareRoute.includes("compare-selection-summary") &&
    compareRoute.includes("resetComparison") &&
    compareRoute.includes("isDefaultComparison") &&
    compareRoute.includes("listProviderStatus") &&
    compareRoute.includes("fastestProvider") &&
    compareRoute.includes("compare.latency") &&
    compareRoute.includes("compare.errorRate") &&
    compareRoute.includes("model-provider-health compare-health") &&
    compareRoute.includes("providerSearchForComparedModel(model.provider)") &&
    compareRoute.includes("playgroundSearchForComparedModel(") &&
    compareRoute.includes("endpointComparisonHref(model.id)") &&
    compareRoute.includes("compare.endpointJson") &&
    compareRoute.includes("createPlaygroundSearch") &&
    compareRoute.includes("providerOnly: provider") &&
    compareRoute.includes("buildPickerModels(selectedIds, pickerQuery)") &&
    compareRoute.includes("defaultPickerModelLimit = 24") &&
    compareRoute.includes("data-compare-picker-search") &&
    compareRoute.includes("data-compare-picker-model-id") &&
    compareRoute.includes('to="/playground"') &&
    compareRoute.includes("provider-discovery-link") &&
    compareRoute.includes('href: "/compare"') &&
    compareRoute.includes('href: "/api/v1/models"') &&
    compareRoute.includes('createLocaleAlternateLinks("/compare")') &&
    compareRoute.includes('href: "/openapi.json"') &&
    compareRoute.includes('href: "/openapi.yaml"') &&
    compareRoute.includes('property: "og:title"') &&
    compareRoute.includes('name: "twitter:card"') &&
    compareRoute.includes('type: "application/ld+json"') &&
    compareRoute.includes('"@type": "WebPage"') &&
    compareRoute.includes('"@type": "ItemList"'),
  "compare page should publish shareable model selections and structured metadata",
);
expect(
  appsRoute.includes("validateSearch") &&
    appsRoute.includes("parseAppCategorySearch") &&
    appsRoute.includes("syncAppSearch") &&
    appsRoute.includes("window.history.replaceState") &&
    appsRoute.includes("catalog-filter-summary") &&
    appsRoute.includes("clearAppFilters") &&
    appsRoute.includes("apps.filterSummary") &&
    appsRoute.includes("renderCategoryChips") &&
    appsRoute.includes("app-category-link") &&
    appsRoute.includes("app-external-title-link") &&
    appsRoute.includes("emptyModelSearch") &&
    appsRoute.includes("emptyPlaygroundSearch") &&
    appsRoute.includes("emptyExamplesSearch") &&
    appsRoute.includes('to="/models"') &&
    appsRoute.includes('to="/playground"') &&
    appsRoute.includes('to="/examples"') &&
    appsRoute.includes('to="/pricing"') &&
    appsRoute.includes('to="/api-reference"') &&
    appsRoute.includes("href: '/apps'") &&
    appsRoute.includes("href: '/datasets/apps-daily'") &&
    appsRoute.includes("createLocaleAlternateLinks('/apps')") &&
    appsRoute.includes("href: '/openapi.json'") &&
    appsRoute.includes("href: '/openapi.yaml'") &&
    appsRoute.includes('href="/openapi.json"') &&
    appsRoute.includes('href="/openapi.yaml"') &&
    appsRoute.includes("property: 'og:title'") &&
    appsRoute.includes("name: 'twitter:card'") &&
    appsRoute.includes("type: 'application/ld+json'") &&
    appsRoute.includes("'@type': 'CollectionPage'") &&
    appsRoute.includes("'@type': 'ItemList'"),
  "apps page should publish shareable filters, conversion links, social metadata, and dataset alternate discovery",
);
expect(
  appDetailRoute.includes("head: ({ params })") &&
    appDetailRoute.includes("const canonicalPath = `/apps/${params.appId}`") &&
    appDetailRoute.includes("createLocaleAlternateLinks(canonicalPath)") &&
    appDetailRoute.includes("href: '/datasets/apps-daily'") &&
    appDetailRoute.includes("apps.attributionDocs") &&
    appDetailRoute.includes("apps.datasetLink") &&
    appDetailRoute.includes("app-profile-actions") &&
    appDetailRoute.includes("providerSearchForAppModel") &&
    appDetailRoute.includes(
      "playgroundSearchForAppModel(catalogModel.id, model.provider)",
    ) &&
    appDetailRoute.includes("endpointAppModelHref(catalogModel.id)") &&
    appDetailRoute.includes("createPlaygroundSearch") &&
    appDetailRoute.includes("providerOnly: provider") &&
    appDetailRoute.includes("apps.endpointJson") &&
    appDetailRoute.includes("emptyPlaygroundSearch") &&
    appDetailRoute.includes("emptyModelSearch") &&
    appDetailRoute.includes("findGatewayModel(model.model)") &&
    appDetailRoute.includes("getModelPath(catalogModel)") &&
    appDetailRoute.includes('to="/playground"') &&
    appDetailRoute.includes('to="/models"') &&
    appDetailRoute.includes('to="/api-reference"') &&
    appDetailRoute.includes("property: 'og:title'") &&
    appDetailRoute.includes("name: 'twitter:card'") &&
    appDetailRoute.includes("type: 'application/ld+json'") &&
    appDetailRoute.includes("'@type': 'SoftwareApplication'") &&
    appDetailRoute.includes("identifier: params.appId"),
  "app detail pages should publish stable profile metadata, model handoff links, and structured app discovery",
);
expect(
  examplesRoute.includes("validateSearch") &&
    examplesRoute.includes("parseExampleCategorySearch") &&
    examplesRoute.includes("syncExampleSearch") &&
    examplesRoute.includes("window.history.replaceState") &&
    examplesRoute.includes("catalog-filter-summary") &&
    examplesRoute.includes("clearExampleFilters") &&
    examplesRoute.includes("examples.filterSummary") &&
    examplesRoute.includes("playgroundSearchForExample") &&
    examplesRoute.includes("emptyPlaygroundSearch") &&
    examplesRoute.includes("examples.tryInPlayground") &&
    examplesRoute.includes("endpointExampleHref(example.model)") &&
    examplesRoute.includes("examples.endpointJson") &&
    examplesRoute.includes("example-actions") &&
    examplesRoute.includes("createPlaygroundSearch") &&
    examplesRoute.includes("getRoutingPreset(example.routingPreset)") &&
    examplesRoute.includes("routingPreset: 'privacy'") &&
    examplesRoute.includes("routingPreset: 'cheapest'") &&
    examplesRoute.includes("providerSort: example.providerSort") &&
    examplesRoute.includes("providerOnly: example.providerOnly") &&
    examplesRoute.includes("dataCollection: example.dataCollection") &&
    examplesRoute.includes("zeroDataRetention: example.zeroDataRetention") &&
    examplesRoute.includes("examples.preset") &&
    examplesRoute.includes("/presets/support-agent/responses") &&
    examplesRoute.includes("not stored") &&
    examplesRoute.includes("href: '/examples'") &&
    examplesRoute.includes("createLocaleAlternateLinks('/examples')") &&
    examplesRoute.includes("href: '/openapi.json'") &&
    examplesRoute.includes("href: '/openapi.yaml'") &&
    examplesRoute.includes("property: 'og:title'") &&
    examplesRoute.includes("name: 'twitter:card'") &&
    examplesRoute.includes("type: 'application/ld+json'") &&
    examplesRoute.includes("'@type': 'TechArticle'") &&
    examplesRoute.includes("category: 'attribution'") &&
    examplesRoute.includes("category: 'routing'"),
  "examples page should publish shareable category filters, OpenAPI discovery, and structured metadata",
);
const sdkArticle = await readFile("src/components/docs/ClientSdkDocument.tsx", "utf8");
const normalizedSdkRoute = sdkRoute.replaceAll('"', "'");
expect(
  normalizedSdkRoute.includes("href: '/sdk'") &&
    normalizedSdkRoute.includes("createLocaleAlternateLinks('/sdk')") &&
    normalizedSdkRoute.includes("href: '/openapi.json'") &&
    normalizedSdkRoute.includes("href: '/openapi.yaml'") &&
    ["/models", "/playground", "/examples", "/api-reference", "/datasets", "/openapi.json", "/openapi.yaml"].every(path => sdkArticle.includes(`href="${path}"`)) &&
    normalizedSdkRoute.includes("property: 'og:title'") &&
    normalizedSdkRoute.includes("name: 'twitter:card'") &&
    normalizedSdkRoute.includes("type: 'application/ld+json'") &&
    normalizedSdkRoute.includes("'@type': 'TechArticle'") &&
    `${sdkRoute} ${sdkArticle}`.includes("OpenAI SDK") &&
    `${sdkRoute} ${sdkArticle}`.includes("Vercel AI SDK"),
  "sdk page should publish canonical, OpenAPI alternate, SDK integration links, social, and structured metadata",
);
expect(
  playgroundRoute.includes("createFileRoute('/playground')") &&
    playgroundRoute.includes("href: '/playground'") &&
    playgroundRoute.includes("href: '/api-reference'") &&
    playgroundRoute.includes("createLocaleAlternateLinks('/playground')") &&
    playgroundRoute.includes("href: '/openapi.json'") &&
    playgroundRoute.includes("href: '/openapi.yaml'") &&
    playgroundRoute.includes('href="/openapi.json"') &&
    playgroundRoute.includes('href="/openapi.yaml"') &&
    playgroundRoute.includes("property: 'og:title'") &&
    playgroundRoute.includes("name: 'twitter:card'") &&
    playgroundRoute.includes("'@type': 'WebApplication'") &&
    playgroundRoute.includes("validateSearch") &&
    playgroundRoute.includes("parsePlaygroundModel") &&
    playgroundRoute.includes("syncPlaygroundSearch") &&
    playgroundRoute.includes("window.history.replaceState") &&
    playgroundRoute.includes("copyShareLink") &&
    playgroundRoute.includes("playground.copyShareLink") &&
    playgroundRoute.includes("parseDataCollection") &&
    playgroundRoute.includes("parseProviderOnly") &&
    playgroundRoute.includes("routingPresets") &&
    playgroundRoute.includes("applyRoutingPreset") &&
    playgroundRoute.includes("playground.routingPreset") &&
    playgroundRoute.includes("allow_fallbacks") &&
    playgroundRoute.includes("data_collection") &&
    playgroundRoute.includes("provider_only") &&
    playgroundRoute.includes("createRoutingPresetProviderPayload") &&
    playgroundRoute.includes("providerOnly: providerOnly || undefined") &&
    playgroundRoute.includes("zdr") &&
    playgroundRoute.includes("playground-policy-toggles") &&
    playgroundRoute.includes("zeroDataRetention") &&
    playgroundRoute.includes("emptyModelSearch") &&
    playgroundRoute.includes('to="/models"') &&
    playgroundRoute.includes('to="/docs"') &&
    playgroundRoute.includes('to="/api-reference"') &&
    playgroundRoute.includes("copySnippet") &&
    playgroundRoute.includes("createRequestBody") &&
    playgroundRoute.includes("data-playground-dashboard-first-run") &&
    playgroundRoute.includes("data-playground-first-success-evidence") &&
    playgroundRoute.includes("copyFirstSuccessEvidenceJson") &&
    playgroundRoute.includes("dashboardKeyHandoffReady"),
  "playground should keep model, docs, API reference paths, Dashboard handoff, and first-success evidence close to copyable request snippets",
);
// NOTE — chat refactor moved UI into components/hooks. Re-pointed needles below.
// Flagged lost features (no exact UI equivalent; functionality redesigned):
//   - data-chat-api-key-guide: inline key-guide panel removed; key-readiness now
//     surfaces via data-chat-session-readiness in chat.tsx.
//   - data-chat-model-card-grid / data-chat-model-card={group.id}: model card grid
//     removed; replaced by EmptyState category cards (data-chat-category-card).
//   - data-chat-prompt-suggestions="true" (plural container): renamed to per-card
//     data-chat-prompt-suggestion="true" in EmptyState.tsx.
//   - data-chat-api-key-source="playground-local-storage": removed; chat now uses
//     a platform-provisioned key via use-session-chat-key.ts / PLATFORM_CHAT_KEY_STORAGE.
//   - data-chat-send="true": send button now uses boolean attr data-chat-send (no value).
//   - window.localStorage.setItem(playgroundKeyStorageKey: playground key storage no
//     longer written by chat; chat room storage moved to use-chat-rooms.ts.
//   - to="/playground" / createPlaygroundSearch in chatRoute: chat no longer renders
//     a Link to /playground; route head still carries href: '/playground' as a meta link.
expect(
  // Route-level: SEO / meta / route identity stays in chat.tsx
  chatRoute.includes("createFileRoute('/chat')") &&
    chatRoute.includes("href: '/chat'") &&
    chatRoute.includes("href: '/playground'") &&
    chatRoute.includes("createLocaleAlternateLinks('/chat')") &&
    chatRoute.includes("href: '/openapi.json'") &&
    chatRoute.includes("href: '/openapi.yaml'") &&
    chatRoute.includes("property: 'og:title'") &&
    chatRoute.includes("name: 'twitter:card'") &&
    chatRoute.includes("'@type': 'WebApplication'") &&
    // Workbench shell and session readiness (replaces old key-guide panel)
    chatRoute.includes('data-chat-workbench="ready"') &&
    chatRoute.includes("data-chat-session-readiness") &&
    // Sidebar (moved to ChatSidebar.tsx)
    chatSidebarSource.includes('data-chat-room-sidebar="true"') &&
    chatSidebarSource.includes('data-chat-new-room="true"') &&
    // Add-model button (moved to EmptyState.tsx)
    chatModelTabsSource.includes('data-chat-add-model-tab="true"') && chatModelTabsSource.includes('onClick={onAdd}') && chatRoute.includes('<ModelTabs') &&
    // Model picker (moved to ModelPickerModal.tsx)
    chatModelPickerSource.includes('data-chat-model-picker="true"') &&
    chatModelPickerSource.includes('data-chat-model-picker-search="true"') &&
    chatModelPickerSource.includes(
      "data-chat-model-picker-option={model.id}",
    ) &&
    chatModelPickerSource.includes("data-chat-model-picker-selected") &&
    // Key-guide i18n preserved even though inline panel was redesigned away
    i18nSource.includes('"chat.keyGuideMissingTitle"') &&
    i18nSource.includes('"chat.keyGuideReadyTitle"') &&
    // Dashboard api-key-create href moved to use-chat-completion.ts
    useChatCompletionSource.includes("href: '/dashboard#api-key-create'") &&
    // Dashboard handoff stays in chat.tsx
    chatRoute.includes("chatDashboardHandoffStorageKey") &&
    chatRoute.includes("ai-gateway-chat-dashboard-key-handoff") &&
    chatRoute.includes("readStoredDashboardHandoff") &&
    chatRoute.includes('data-chat-dashboard-key-handoff="true"') &&
    chatRoute.includes('data-chat-dashboard-handoff-use-prompt="true"') &&
    chatRoute.includes('data-chat-dashboard-handoff-send="true"') &&
    // Room initialisation moved to use-chat-rooms.ts
    useChatRoomsSource.includes("buildInitialRooms") &&
    // Empty state: category cards replace old model-card-grid; prompt suggestions renamed
    chatEmptyStateSource.includes('data-chat-empty-state="true"') &&
    chatEmptyStateSource.includes("data-chat-category-card") &&
    chatEmptyStateSource.includes('data-chat-prompt-suggestion="true"') &&
    // Composer shell stays in chat.tsx
    chatRoute.includes('data-chat-composer="true"') &&
    // Send button moved to Composer.tsx (boolean attr, no ="true" value)
    // Platform key written by use-session-chat-key.ts (PLATFORM_CHAT_KEY_STORAGE)
    // First-success evidence attributes stay in chat.tsx
    chatRoute.includes('data-chat-first-success-evidence="true"') &&
    chatRoute.includes('data-chat-first-success-copy="true"') &&
    // Failure recovery attributes stay in chat.tsx
    chatRoute.includes('data-chat-failure-recovery="true"') &&
    chatRoute.includes('data-chat-failure-recovery-copy="true"') &&
    // Provider preflight attributes stay in chat.tsx
    chatRoute.includes('data-chat-provider-preflight="true"') &&
    chatRoute.includes('data-chat-provider-preflight-refresh="true"') &&
    chatRoute.includes("data-chat-provider-preflight-status") &&
    chatRoute.includes("/api/providers/preflight") &&
    // Failure recovery storage + logic moved to use-chat-completion.ts
    useChatCompletionSource.includes("chatFailureRecoveryStorageKey") &&
    useChatCompletionSource.includes("ai-gateway-chat-failure-recovery") &&
    useChatCompletionSource.includes("createChatFailureRecovery") &&
    useChatCompletionSource.includes("model_scope") &&
    // Browser Chat uses the session-authenticated route. The copyable SDK
    // evidence keeps /v1/chat/completions as the public API path.
    useChatCompletionSource.includes("'/api/chat/completions'") &&
    useChatCompletionSource.includes(
      '`/api/chat/completions?workspace_id=${encodeURIComponent(workspaceId)}`',
    ) &&
    // First-success evidence storage + logic moved to use-chat-completion.ts
    useChatCompletionSource.includes("chatFirstSuccessEvidenceStorageKey") &&
    useChatCompletionSource.includes(
      "ai-gateway-chat-first-success-evidence",
    ) &&
    useChatCompletionSource.includes("createFirstSuccessEvidence") &&
    useChatCompletionSource.includes("has_usage") &&
    // Failure / success shape identifiers stay in chat.tsx
    chatRoute.includes("chat_failure_recovery") &&
    chatRoute.includes("recovery_kind") &&
    chatRoute.includes("upstream_unreachable") &&
    chatRoute.includes("chat_first_success_evidence") &&
    chatRoute.includes("activity_href") &&
    chatRoute.includes("billing_href") &&
    // Room storage moved to use-chat-rooms.ts
    useChatRoomsSource.includes("chatRoomsStorageKeyForScope") &&
    useChatRoomsSource.includes("window.localStorage.setItem(") &&
    useChatRoomsSource.includes("ai-gateway-chat-rooms") &&
    // Model picker model search stays in chat.tsx; formatting moved to ModelPickerModal.tsx
    chatRoute.includes("modelPickerSearch") &&
    chatRoute.includes("modelPickerResults") &&
    chatRoute.includes("modelSearchText") &&
    chatModelPickerSource.includes("filterPickerModels") &&
    chatModelPickerSource.includes("pickAndRestoreFocus(model.id)") &&
    chatModelPickerSource.includes("onPick(modelId)") &&
    pickerFiltersSource.includes("input") && pickerFiltersSource.includes("output") &&
    pickerFiltersSource.includes("provider") && pickerFiltersSource.includes("filters.free") &&
    // Provider preflight API contract
    providerPreflightRoute.includes(
      "createFileRoute('/api/providers/preflight')",
    ) &&
    providerPreflightSource.includes("provider_runtime_preflight") &&
    providerPreflightSource.includes("upstream_unreachable") &&
    openApiContractSource.includes("/api/providers/preflight") &&
    openApiContractSource.includes("ProviderRuntimePreflightResponse") &&
    // Chat i18n keys
    i18nSource.includes('"chat.missingKeyMessage"') &&
    i18nSource.includes('"chat.keyGuideMissingBody"') &&
    i18nSource.includes('"chat.keyGuideCreateKey"') &&
    i18nSource.includes('"chat.dashboardHandoffTitle"') &&
    i18nSource.includes('"chat.dashboardHandoffSend"') &&
    i18nSource.includes('"chat.modelPickerChooserTitle"') &&
    i18nSource.includes('"chat.modelPickerSearchPlaceholder"') &&
    i18nSource.includes('"chat.modelPickerSelectedCount"') &&
    i18nSource.includes('"chat.modelPickerPrice"') &&
    i18nSource.includes('"chat.flagshipModels"') &&
    i18nSource.includes('"chat.messagePlaceholder"') &&
    i18nSource.includes('"chat.firstSuccessEvidence"') &&
    i18nSource.includes('"chat.copyEvidence"') &&
    i18nSource.includes('"chat.failureRecoveryTitle"') &&
    i18nSource.includes('"chat.failureTitle.upstream_unreachable"') &&
    i18nSource.includes('"chat.copyFailureRecovery"') &&
    i18nSource.includes('"chat.providerPreflightTitle"') &&
    i18nSource.includes('"chat.providerPreflightUnreachable"'),
  "chat entry point should be a usable OpenRouter-style workspace with local rooms, model cards, API-key handoff, /v1/chat/completions execution, copyable first-success evidence, actionable failure recovery, and provider runtime preflight",
);
expect(
  activityRoute.includes("href: '/activity'") &&
    activityRoute.includes("href: '/api/v1/activity'") &&
    activityRoute.includes("href: '/v1/activity'") &&
    activityRoute.includes("href: '/openapi.json'") &&
    activityRoute.includes("href: '/openapi.yaml'") &&
    activityRoute.includes("name: 'robots'") &&
    activityRoute.includes("noindex,nofollow") &&
    activityRoute.includes('href="/api/v1/activity?limit=20&page=1"') &&
    activityRoute.includes('href="/openapi.json"') &&
    activityRoute.includes("href={exportHref}") &&
    activityRoute.includes("wantsOpenRouterJson") &&
    activityRoute.includes("handleActivitySummaryRequest"),
  "activity console should stay private while advertising API, export, and OpenAPI contract links",
);
expect(
  billingRoute.includes("href: '/billing'") &&
    billingRoute.includes("href: '/pricing'") &&
    billingRoute.includes("href: '/activity'") &&
    billingRoute.includes("href: '/api/billing/status'") &&
    billingRoute.includes("href: '/openapi.json'") &&
    billingRoute.includes("href: '/openapi.yaml'") &&
    billingRoute.includes("name: 'robots'") &&
    billingRoute.includes("noindex,nofollow") &&
    billingRoute.includes(
      "href={`/api/billing/export?${billingExportQuery}`}",
    ) &&
    billingRoute.includes(
      "href={`/api/billing/export?format=json&${billingExportQuery}`}",
    ) &&
    billingRoute.includes(
      'href="/api/billing/investigation?severity=all&escalation=follow_up&limit=10&format=markdown&receipt_evidence_status=all&receipt_support_action=all"',
    ) &&
    billingRoute.includes("t('billing.receiptSupportReport')") &&
    billingRoute.includes('href="/api/billing/alerts"') &&
    billingRoute.includes('href="/api/billing/guardrails"') &&
    billingRoute.includes("const billingLinks = billing.links") &&
    billingRoute.includes("href={billingLinks.ledger}") &&
    billingRoute.includes("href={billingLinks.receipts}") &&
    billingRoute.includes('href="/api/billing/status"') &&
    billingRoute.includes('href="/openapi.json"') &&
    billingRoute.includes("summarizeCreditLedger") &&
    billingRoute.includes("buildSpendGuardrails"),
  "billing console should stay private while advertising billing status, export, and OpenAPI contract links",
);
expect(
  loginRoute.includes("href: '/login'") &&
    loginRoute.includes("href: '/docs'") &&
    loginRoute.includes("href: '/openapi.json'") &&
    loginRoute.includes("href: '/openapi.yaml'") &&
    loginRoute.includes("name: 'robots'") &&
    loginRoute.includes("noindex,nofollow") &&
    loginRoute.includes("Sign in to WheelRouter"),
  "login page should stay noindex while advertising docs and OpenAPI contract links",
);
expect(
  registerRoute.includes("href: '/register'") &&
    registerRoute.includes("href: '/docs'") &&
    registerRoute.includes("href: '/openapi.json'") &&
    registerRoute.includes("href: '/openapi.yaml'") &&
    registerRoute.includes("name: 'robots'") &&
    registerRoute.includes("noindex,nofollow") &&
    registerRoute.includes("Create a WheelRouter account"),
  "register page should stay noindex while advertising docs and OpenAPI contract links",
);
expect(
  announcementsRoute.includes("href: '/announcements'") &&
    announcementsRoute.includes(
      "createLocaleAlternateLinks('/announcements')",
    ) &&
    announcementsRoute.includes("href: '/roadmap'") &&
    announcementsRoute.includes("property: 'og:title'") &&
    announcementsRoute.includes("name: 'twitter:card'") &&
    announcementsRoute.includes("type: 'application/ld+json'") &&
    announcementsRoute.includes("'@type': 'CollectionPage'") &&
    announcementsRoute.includes("'@type': 'ItemList'") &&
    announcementsRoute.includes("publicAnnouncements.length") &&
    announcementsRoute.includes("publicAnnouncements.map"),
  "announcements page should publish canonical, roadmap relation, social metadata, and structured changelog discovery",
);
expect(
  roadmapRoute.includes("href: '/roadmap'") &&
    roadmapRoute.includes("href: '/announcements'") &&
    roadmapRoute.includes("href: '/docs'") &&
    roadmapRoute.includes("createLocaleAlternateLinks('/roadmap')") &&
    roadmapRoute.includes("href: '/openapi.json'") &&
    roadmapRoute.includes("href: '/openapi.yaml'") &&
    roadmapRoute.includes('href="/openapi.json"') &&
    roadmapRoute.includes('href="/openapi.yaml"') &&
    roadmapRoute.includes("property: 'og:title'") &&
    roadmapRoute.includes("name: 'twitter:card'") &&
    roadmapRoute.includes("type: 'application/ld+json'") &&
    roadmapRoute.includes("'@type': 'CollectionPage'") &&
    roadmapRoute.includes("'@type': 'ItemList'") &&
    roadmapRoute.includes("releases.length") &&
    roadmapRoute.includes("releases.map") &&
    roadmapRoute.includes("provider endpoint summaries") &&
    roadmapRoute.includes("API preflight links") &&
    roadmapRoute.includes("endpoint JSON preflight links") &&
    roadmapRoute.includes("OpenRouter-compatible preset creation endpoints") &&
    roadmapRoute.includes("excluding user messages and one-off inputs") &&
    roadmapRoute.includes("active, disabled, and archived states") &&
    roadmapRoute.includes("dashboard-visible audit events") &&
    roadmapRoute.includes("OpenAPI parity, release gate, and smoke checks") &&
    roadmapRoute.includes("2026-05-28"),
  "roadmap page should publish canonical, related release/docs links, social metadata, and structured milestone discovery",
);
expect(
  enterpriseRoute.includes("href: '/enterprise'") &&
    enterpriseRoute.includes("createLocaleAlternateLinks('/enterprise')") &&
    enterpriseRoute.includes("href: '/pricing'") &&
    enterpriseRoute.includes("href: '/roadmap'") &&
    enterpriseRoute.includes("href: '/openapi.json'") &&
    enterpriseRoute.includes("href: '/openapi.yaml'") &&
    enterpriseUi.includes('href="/openapi.json"') &&
    enterpriseUi.includes('href="/openapi.yaml"') &&
    enterpriseRoute.includes("property: 'og:title'") &&
    enterpriseRoute.includes("name: 'twitter:card'") &&
    enterpriseRoute.includes("type: 'application/ld+json'") &&
    enterpriseRoute.includes("'@type': 'WebPage'") &&
    enterpriseRoute.includes("'@type': 'Service'") &&
    enterpriseRoute.includes("component: EnterprisePage") && enterpriseUi.includes("copy.features") &&
    enterpriseUi.includes("copy.agreementCards") && enterpriseUi.includes('href("/roadmap")'),
  "enterprise page should publish commercial readiness metadata and generated-client contract links",
);
expect(
  fusionRoute.includes("href: '/fusion'") &&
    fusionRoute.includes("createLocaleAlternateLinks('/fusion')") &&
    fusionRoute.includes("href: '/playground'") &&
    fusionRoute.includes("href: '/compare'") &&
    fusionRoute.includes("href: '/docs'") &&
    fusionRoute.includes("href: '/openapi.json'") &&
    fusionRoute.includes("href: '/openapi.yaml'") &&
    fusionRoute.includes('href="/openapi.json"') &&
    fusionRoute.includes('href="/openapi.yaml"') &&
    fusionRoute.includes("property: 'og:title'") &&
    fusionRoute.includes("name: 'twitter:card'") &&
    fusionRoute.includes("type: 'application/ld+json'") &&
    fusionRoute.includes("'@type': 'WebApplication'") &&
    fusionRoute.includes("fusionSteps") &&
    fusionRoute.includes('"allow_fallbacks": true') &&
    fusionRoute.includes('"data_collection": "deny"'),
  "fusion application should publish metadata, routing-policy guidance, and generated-client contract links",
);
expect(
  fusionRoute.includes("<FusionSidebar") &&
    fusionRoute.includes("<FusionModelPicker") &&
    fusionSidebarSource.includes("export function FusionSidebar") &&
    fusionSidebarSource.includes("onSelect(run.id)") &&
    fusionModelPickerSource.includes("export function FusionModelPicker") &&
    fusionModelPickerSource.includes("onChoose(model.id)"),
  "fusion application should wire its extracted run-history and model-selection controls",
);
expect(
  dataRoute.includes("href: '/data'") &&
    dataRoute.includes("createLocaleAlternateLinks('/data')") &&
    dataRoute.includes("href: '/providers'") &&
    dataRoute.includes("href: '/enterprise'") &&
    dataRoute.includes("href: '/docs'") &&
    dataRoute.includes("href: '/openapi.json'") &&
    dataRoute.includes("href: '/openapi.yaml'") &&
    dataRoute.includes('href="/openapi.json"') &&
    dataRoute.includes('href="/openapi.yaml"') &&
    dataRoute.includes("search={emptyProviderSearch}") &&
    dataRoute.includes("property: 'og:title'") &&
    dataRoute.includes("name: 'twitter:card'") &&
    dataRoute.includes("type: 'application/ld+json'") &&
    dataRoute.includes("'@type': 'WebPage'") &&
    dataRoute.includes("dataPolicies") &&
    dataRoute.includes('"data_collection": "deny"') &&
    dataRoute.includes('"zdr": true'),
  "data policy page should publish privacy routing metadata and generated-client contract links",
);
expect(
  labsRoute.includes("href: '/labs'") &&
    labsRoute.includes("createLocaleAlternateLinks('/labs')") &&
    labsRoute.includes("href: '/roadmap'") &&
    labsRoute.includes("href: '/playground'") &&
    labsRoute.includes("href: '/openapi.json'") &&
    labsRoute.includes("href: '/openapi.yaml'") &&
    labsRoute.includes("property: 'og:title'") &&
    labsRoute.includes("name: 'twitter:card'") &&
    labsRoute.includes("type: 'application/ld+json'") &&
    labsRoute.includes("'@type': 'CollectionPage'"),
  "labs collection should publish experiment metadata and generated-client alternate links",
);
expect(
  labsRoute.includes('to="/fusion"') &&
    labsRoute.includes('href={`/labs/simulate-price?locale=${locale}`}') &&
    labsRoute.includes('href="/spawn"') &&
    labsRoute.includes("t('labs.modelFusionDescription')") &&
    labsRoute.includes("t('labs.costSimulatorDescription')") &&
    labsRoute.includes("t('labs.spawnDescription')") &&
    fusionRoute.includes("createFileRoute('/fusion')") &&
    costSimulatorRoute.includes("createFileRoute('/labs_/simulate-price')") &&
    costSimulatorRoute.includes("component: CostSimulator") &&
    spawnRoute.includes("createFileRoute('/spawn')") &&
    spawnRoute.includes("<SpawnPage"),
  "labs collection should describe and link to the implemented Fusion, Cost Simulator, and Spawn tools",
);
expect(
  supportRoute.includes("href:") &&
    supportRoute.includes("/support") &&
    supportRoute.includes("createLocaleAlternateLinks") &&
    supportRoute.includes("/docs") &&
    supportRoute.includes("/status") &&
    supportRoute.includes("/openapi.json") &&
    supportRoute.includes("/openapi.yaml") &&
    supportRoute.includes('href="/openapi.json"') &&
    supportRoute.includes('href="/openapi.yaml"') &&
    supportRoute.includes("property:") &&
    supportRoute.includes("og:title") &&
    supportRoute.includes("name:") &&
    supportRoute.includes("twitter:card") &&
    supportRoute.includes("type:") &&
    supportRoute.includes("application/ld+json") &&
    supportRoute.includes("@type") &&
    supportRoute.includes("ContactPage") &&
    supportRoute.includes("supportChannels") &&
    supportRoute.includes("supportReadinessRows") &&
    supportRoute.includes("supportReceiptQueues") &&
    supportRoute.includes("support.receiptQueueManifestTitle") &&
    supportRoute.includes("support.receiptQueueTicket") &&
    supportRoute.includes("support.billingOpsLedgerReport") &&
    supportRoute.includes("support.billingOpsReceiptsReport") &&
    supportRoute.includes("support.billingOpsAlertsReport") &&
    supportRoute.includes("support.billingOpsTicketManifest") &&
    supportRoute.includes("/api/billing/support-tickets") &&
    supportRoute.includes("/api/billing/support-tickets?format=markdown") &&
    supportRoute.includes("support.billingOpsTicketManifestWarnings") &&
    supportRoute.includes("/api/billing/support-tickets?severity=warning") &&
    supportRoute.includes("support.billingOpsTicketManifestWarningsCsv") &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=csv",
    ) &&
    supportRoute.includes("support.billingOpsTicketManifestWarningsTicket") &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=ticket",
    ) &&
    supportRoute.includes("support.billingOpsTicketManifestRunbook") &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=runbook",
    ) &&
    supportRoute.includes("support.billingOpsTicketManifestNextInput") &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=next-input",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestNextInputMarkdown",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=next-input-markdown",
    ) &&
    supportRoute.includes("support.billingOpsTicketManifestNextInputCsv") &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=next-input-csv",
    ) &&
    supportRoute.includes("support.billingOpsTicketManifestRuntimeBlockers") &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=runtime-blockers",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestRuntimeBlockersMarkdown",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=runtime-blockers-markdown",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestRuntimeBlockersCsv",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=runtime-blockers-csv",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestRuntimeRemediationPlan",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdown",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan-markdown",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestRuntimeRemediationPlanCsv",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan-csv",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestRoutingDiagnostic",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=routing-diagnostic",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestRoutingDiagnosticMarkdown",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=routing-diagnostic-markdown",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestRoutingDiagnosticCsv",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=routing-diagnostic-csv",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestRoutingDiagnosticTicket",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=routing-diagnostic-ticket",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestOperatorChecklist",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=operator-checklist&work_item_status=ready",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestOperatorChecklistMarkdown",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=operator-checklist-markdown&work_item_status=ready",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestOperatorChecklistJsonl",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=operator-checklist-jsonl&work_item_status=ready",
    ) &&
    supportRoute.includes(
      "support.billingOpsTicketManifestOperatorChecklistCsv",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?severity=warning&format=operator-checklist-csv&work_item_status=ready",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?category=receipt&format=markdown",
    ) &&
    supportRoute.includes("supportPaidUsageQueues") &&
    supportRoute.includes("support.paidUsageAllQueues") &&
    supportRoute.includes("supportKeyRiskQueues") &&
    supportRoute.includes("support.keyQueueManifestTitle") &&
    supportRoute.includes("support.keyQueueTicket") &&
    supportRoute.includes("support.keyQueueRecentEvents") &&
    supportRoute.includes("support.keyQueueRecentEventApplyAudit") &&
    supportRoute.includes("support.keyQueueRecentEventManifest") &&
    supportRoute.includes("support.keyQueueRecentEventManifestMarkdown") &&
    supportRoute.includes("support.keyQueueRecentEventManifestCsv") &&
    supportRoute.includes("support.keyQueueRecentEventRunbook") &&
    supportRoute.includes(
      "/api/billing/key-risk-remediation/audit?limit=25&offset=0&key_risk=",
    ) &&
    supportRoute.includes(
      "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=",
    ) &&
    supportRoute.includes("format=next-input-markdown") &&
    supportRoute.includes("format=next-input-csv") &&
    supportRoute.includes("supportRuntimeGuardrailEvidence") &&
    supportRoute.includes("support.runtimeGuardrailEvidenceTitle") &&
    supportRoute.includes("support.runtimeGuardrailTicketDraft") &&
    supportRoute.includes("support-runtime-guardrail-evidence") &&
    supportRoute.includes("review_guardrail_activity") &&
    supportRoute.includes("guardrail_zdr_required") &&
    supportRoute.includes("guardrail_request_limit_exceeded") &&
    supportRoute.includes("guardrail_provider_not_allowed") &&
    supportRoute.includes("budget_exhausted") &&
    supportRoute.includes("rate_limit_exhausted") &&
    supportRoute.includes("missing_monthly_budget") &&
    supportRoute.includes("dashboardHref:") &&
    supportRoute.includes("/dashboard#api-keys") &&
    supportRoute.includes("GET /api/billing/key-risk-remediation") &&
    supportRoute.includes("support.keyQueueRemediationPlan") &&
    supportRoute.includes("support.keyQueueRemediationNextInput") &&
    supportRoute.includes("support.keyQueueOperatorApproval") &&
    supportRoute.includes("operator_approval") &&
    supportRoute.includes("approval_receipt_href") &&
    supportRoute.includes("support.keyQueueReceiptClosure") &&
    supportRoute.includes("remediation_receipt_closure") &&
    supportRoute.includes("support.keyQueueClosureAction") &&
    supportRoute.includes("remediation_closure_action") &&
    supportRoute.includes("format=operator-apply-request-pack") &&
    supportRoute.includes(
      "support.billingOpsTicketManifestOperatorApplyRequestPack",
    ) &&
    supportRoute.includes(
      "support.keyQueueRecentEventOperatorApplyRequestPack",
    ) &&
    i18nSource.includes("operator_apply_request") &&
    i18nSource.includes(
      "support.billingOpsTicketManifestOperatorApplyRequestPack",
    ) &&
    i18nSource.includes("support.keyQueueReceiptClosure") &&
    i18nSource.includes("support.keyQueueReceiptClosureBody") &&
    i18nSource.includes("support.keyQueueClosureAction") &&
    i18nSource.includes("support.keyQueueClosureActionBody") &&
    supportRoute.includes(
      "remediationPlanHref: `/api/billing/key-risk-remediation?key_risk=",
    ) &&
    supportRoute.includes(
      "remediationNextInputHref: `/api/billing/key-risk-remediation?key_risk=",
    ) &&
    supportRoute.includes("keyRiskHref: `/api/billing/guardrails?key_risk=") &&
    supportRoute.includes("ticketHref: `/api/billing/guardrails?key_risk=") &&
    supportRoute.includes("&format=ticket") &&
    billingReadinessSource.includes("support_action=configure_stripe") &&
    billingReadinessSource.includes("support_action=top_up_credits") &&
    billingReadinessSource.includes("support_action=setup_payment_method") &&
    billingReadinessSource.includes("actionHref: '/billing#top-up-credits'") &&
    billingReadinessSource.includes("actionHref: '/billing#auto-top-up-ops'") &&
    supportRoute.includes("severity=warning&support_action=all") &&
    supportRoute.includes(
      "receipt_evidence_status=all&receipt_support_action=all&format=markdown",
    ) &&
    supportRoute.includes("receipt_support_action=reconcile_stripe_receipt") &&
    supportRoute.includes("receipt_support_action=review_ledger_receipt") &&
    supportRoute.includes("receipt_evidence_status=linked") &&
    supportRoute.includes("/activity?status=guardrail&q=") &&
    supportRoute.includes("format=ticket") &&
    supportRoute.includes("format=csv") &&
    supportRoute.includes("review_ledger_receipt"),
  "support page should publish help metadata, escalation paths, and generated-client contract links",
);
expect(
  pricingRoute.includes("href: '/pricing'") &&
    pricingRoute.includes("href: '/api/v1/models'") &&
    pricingRoute.includes("createLocaleAlternateLinks('/pricing')") &&
    pricingRoute.includes("href: '/openapi.json'") &&
    pricingRoute.includes("href: '/openapi.yaml'") &&
    pricingUi.includes('href="/openapi.json"') &&
    pricingUi.includes('href="/openapi.yaml"') &&
    pricingRoute.includes("property: 'og:title'") &&
    pricingRoute.includes("name: 'twitter:card'") &&
    pricingRoute.includes("type: 'application/ld+json'") &&
    pricingRoute.includes("'@type': 'OfferCatalog'") &&
    pricingRoute.includes("CREDIT_TOPUP_PRESETS_USD") &&
    pricingRoute.includes("gatewayModels.map") &&
    pricingRoute.includes("component: PricingPage") &&
    ['/playground', '/examples', '/api-reference'].every(path => pricingUi.includes(`href={href("${path}")}`)) &&
    pricingUi.includes("copy.groups.map") && pricingUi.includes("group.items.map") &&
    pricingUi.includes("<details key={question}>") && pricingUi.includes("<summary>") &&
    pricingUi.includes("BYOK_PLATFORM_FEE_RATE"),
  "pricing page should publish canonical, pricing catalog alternate, conversion links, social metadata, grouped FAQ, BYOK policy, and OfferCatalog data",
);
expect(
  statusRoute.includes("href: '/status'") &&
    statusRoute.includes("href: '/api/status'") &&
    statusRoute.includes("createLocaleAlternateLinks('/status')") &&
    statusRoute.includes("href: '/api/status/rss'") &&
    statusRoute.includes("href: '/api/v1/providers'") &&
    statusRoute.includes("href: '/datasets/providers-daily'") &&
    statusRoute.includes("href: '/openapi.json'") &&
    statusRoute.includes("href: '/openapi.yaml'") &&
    statusRoute.includes(
      'DatasetExportActions endpoint="/datasets/providers-daily"',
    ) &&
    statusRoute.includes("property: 'og:title'") &&
    statusRoute.includes("name: 'twitter:card'") &&
    statusRoute.includes("type: 'application/ld+json'") &&
    statusRoute.includes("'@type': 'WebAPI'") &&
    statusRoute.includes("status-machine-links") &&
    statusRoute.includes("emptyModelSearch") &&
    statusRoute.includes("emptyProviderSearch") &&
    statusRoute.includes('to="/providers"') &&
    statusRoute.includes('to="/datasets"') &&
    statusRoute.includes('to="/pricing"') &&
    statusRoute.includes('href="/api/v1/status/incidents"') &&
    statusRoute.includes('href="/api/v1/providers"') &&
    statusRoute.includes('href="/openapi.json"') &&
    statusRoute.includes('href="/openapi.yaml"') &&
    statusRoute.includes("status.providersJson") &&
    statusRoute.includes("status.incidentsApi") &&
    statusRoute.includes(
      "providerSearchForStatusProvider(provider.provider)",
    ) &&
    statusRoute.includes("provider-discovery-link"),
  "status page should publish canonical, JSON/RSS/incident alternates, conversion links, structured metadata, and stable typed links",
);
expect(
  datasetsRoute.includes("href: '/datasets'") &&
    datasetsRoute.includes("href: dataset.path") &&
    datasetsRoute.includes("createLocaleAlternateLinks('/datasets')") &&
    datasetsRoute.includes("href: '/openapi.json'") &&
    datasetsRoute.includes("href: '/openapi.yaml'") &&
    datasetsRoute.includes("path: '/datasets/app-rankings'") &&
    datasetsRoute.includes("datasets.appRankingsTitle") &&
    datasetsRoute.includes("datasets.appRankingsBody") &&
    datasetsRoute.includes('"top_model_tokens"') &&
    datasetsRoute.includes('"top_provider_tokens"') &&
    datasetsRoute.includes("search={emptyExamplesSearch}") &&
    datasetsRoute.includes("emptyProviderSearch") &&
    datasetsRoute.includes("emptyAppsSearch") &&
    datasetsRoute.includes("emptyRankingSearch") &&
    datasetsRoute.includes("DatasetExportActions") &&
    datasetsRoute.includes("renderDatasetDownloadLinks") &&
    datasetsRoute.includes("dataset-format-links") &&
    datasetsRoute.includes("datasets.formats") &&
    datasetsRoute.includes("showNavigation={false}") &&
    datasetsRoute.includes("id={dataset.path.slice('/datasets/'.length)}") &&
    !datasetsRoute.includes("<a href={dataset.path}>") &&
    datasetsRoute.includes("datasets.errorsTitle") &&
    datasetsRoute.includes("datasets.errorsBody") &&
    datasetsRoute.includes("<code>format</code>") &&
    datasetsRoute.includes("<code>limit</code>") &&
    datasetsRoute.includes("<code>start_date</code>") &&
    datasetsRoute.includes("<code>end_date</code>") &&
    datasetsRoute.includes("<code>invalid_request_error</code>") &&
    datasetsRoute.includes("?format=csv") &&
    datasetsRoute.includes("?format=jsonl") &&
    datasetsRoute.includes("renderDatasetRelatedLink") &&
    datasetsRoute.includes('to="/sdk"') &&
    datasetsRoute.includes('to="/rankings"') &&
    datasetsRoute.includes('to="/providers"') &&
    datasetsRoute.includes('to="/apps"') &&
    datasetsRoute.includes('to="/status"') &&
    datasetsRoute.includes("property: 'og:title'") &&
    datasetsRoute.includes("name: 'twitter:card'") &&
    datasetsRoute.includes("type: 'application/ld+json'") &&
    datasetsRoute.includes("'@type': 'DataCatalog'") &&
    datasetsRoute.includes("'@type': 'Dataset'") &&
    datasetsRoute.includes("'@type': 'DataDownload'") &&
    datasetsRoute.includes("application/x-ndjson"),
  "datasets page should publish canonical, endpoint alternates, consumer links, social metadata, and DataCatalog structured data",
);
expect(
  docsRoute.includes("rel: 'canonical'") &&
    docsRoute.includes("href: '/docs'") &&
    docsRoute.includes("href: '/api-reference'") &&
    docsRoute.includes("createLocaleAlternateLinks('/docs')") &&
    docsRoute.includes("href: '/openapi.json'") &&
    docsRoute.includes("href: '/openapi.yaml'") &&
    docsRoute.includes("href: '/llms.txt'") &&
    docsRoute.includes("href: '/llms-full.txt'") &&
    docsRoute.includes('to="/sdk"') &&
    docsRoute.includes('to="/datasets"') &&
    docsRoute.includes("developerJourney") &&
    docsRoute.includes("docs.journeyLabel") &&
    docsRoute.includes("routingPresets.map") &&
    docsRoute.includes("docs.routingPresets") &&
    docsRoute.includes("docs.presetManagement") &&
    docsRoute.includes("/presets/{slug}/responses") &&
    docsRoute.includes("not stored in the preset") &&
    docsRoute.includes("Lifecycle: active, disabled, archived") &&
    docsRoute.includes("Audit: preset create/version/status changes") &&
    docsRoute.includes("docs.routerMetadata") &&
    docsRoute.includes("docs.routingSimulation") &&
    docsRoute.includes("POST /api/routing/simulate") &&
    docsRoute.includes("better-auth.session_token") &&
    docsRoute.includes('"routing_policy": {') &&
    docsRoute.includes("createRoutingPresetProviderPayload(preset.search)") &&
    docsRoute.includes("to: '/models'") &&
    docsRoute.includes("to: '/playground'") &&
    docsRoute.includes("to: '/api-reference'") &&
    docsRoute.includes("to: '/status'") &&
    docsRoute.includes('href="/openapi.json"') &&
    docsRoute.includes('href="/openapi.yaml"') &&
    docsRoute.includes("shared_credits=true&data_policy=configurable") &&
    docsRoute.includes("property: 'og:title'") &&
    docsRoute.includes("name: 'twitter:card'") &&
    docsRoute.includes("type: 'application/ld+json'") &&
    docsRoute.includes("'@type': 'TechArticle'"),
  "docs page should publish canonical, related API reference, agent-readable alternates, developer journey links, social, and structured metadata",
);
expect(
  apiReferenceRoute.includes("rel: 'canonical'") &&
    apiReferenceRoute.includes("href: '/api-reference'") &&
    apiReferenceRoute.includes("href: '/docs'") &&
    apiReferenceRoute.includes(
      "createLocaleAlternateLinks('/api-reference')",
    ) &&
    apiReferenceRoute.includes("href: '/openapi.json'") &&
    apiReferenceRoute.includes("href: '/openapi.yaml'") &&
    apiReferenceRoute.includes("href: '/llms.txt'") &&
    apiReferenceRoute.includes("href: '/llms-full.txt'") &&
    apiReferenceRoute.includes(
      "links: [{ labelKey: 'common.status', to: '/status' }]",
    ) &&
    apiReferenceRoute.includes(
      "links: [{ labelKey: 'common.datasets', to: '/datasets' }]",
    ) &&
    apiReferenceRoute.includes("'/api/routing/simulate'") &&
    apiReferenceRoute.includes("apiReference.endpointRoutingSimulation") &&
    apiReferenceRoute.includes("apiReference.groupPresets") &&
    apiReferenceRoute.includes("/api/presets?audit=1") &&
    apiReferenceRoute.includes("apiReference.endpointPresetControlPlane") &&
    apiReferenceRoute.includes(
      "apiReference.endpointPresetControlPlaneDetail",
    ) &&
    apiReferenceRoute.includes("/api/presets/{id}") &&
    apiReferenceRoute.includes(
      "apiReference.endpointPresetControlPlanePathUpdate",
    ) &&
    apiReferenceRoute.includes(
      "apiReference.endpointPresetControlPlanePathArchive",
    ) &&
    apiReferenceRoute.includes(
      "apiReference.endpointPresetControlPlaneUpdate",
    ) &&
    apiReferenceRoute.includes(
      "apiReference.endpointPresetControlPlaneArchive",
    ) &&
    apiReferenceRoute.includes('"archived_ids": ["preset_..."]') &&
    apiReferenceRoute.includes('"status": "disabled"') &&
    apiReferenceRoute.includes("/presets/{slug}/chat/completions") &&
    apiReferenceRoute.includes("/presets/{slug}/messages") &&
    apiReferenceRoute.includes("/presets/{slug}/responses") &&
    apiReferenceRoute.includes("apiReference.presetLifecycle") &&
    apiReferenceRoute.includes("active | disabled | archived") &&
    apiReferenceRoute.includes("version.designate") &&
    apiReferenceRoute.includes("auth: 'Better Auth session cookie'") &&
    apiReferenceRoute.includes("apiIntegrationPath") &&
    apiReferenceRoute.includes("apiReference.integrationLabel") &&
    apiReferenceRoute.includes("routingPresets.map") &&
    apiReferenceRoute.includes("apiReference.routingPresets") &&
    apiReferenceRoute.includes("apiReference.routingSimulation") &&
    apiReferenceRoute.includes("/api/routing/filter-reasons") &&
    apiReferenceRoute.includes("apiReference.endpointRoutingFilterReasons") &&
    apiReferenceRoute.includes(
      "/api/billing/investigation?severity=warning&limit=10",
    ) &&
    apiReferenceRoute.includes("apiReference.endpointBillingInvestigation") &&
    i18nSource.includes("resolve_href remediation targets") &&
    i18nSource.includes("resolve_href 修复入口") &&
    i18nSource.includes(
      "paid usage support queues with action_href resolve links",
    ) &&
    i18nSource.includes("带 action_href 修复入口的付费使用支持队列") &&
    apiReferenceRoute.includes("/api/billing/export?format=json&type=topup") &&
    apiReferenceRoute.includes('"object": "billing.export"') &&
    i18nSource.includes("key_support_queues") &&
    apiReferenceRoute.includes('"key_support_queues": [') &&
    apiReferenceRoute.includes('"object": "billing.key_support_queue"') &&
    apiReferenceRoute.includes('"reason": "budget_exhausted"') &&
    apiReferenceRoute.includes('"resolve_href": "/dashboard#api-keys"') &&
    apiReferenceRoute.includes(
      '"markdown_report": "/api/billing/investigation?escalation=all&limit=50&severity=all&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown"',
    ) &&
    apiReferenceRoute.includes('"resolve_href": "/dashboard#api-keys"') &&
    apiReferenceRoute.includes('"receipt_support_queue": {') &&
    apiReferenceRoute.includes(
      '"billing.investigation_receipt_support_queue"',
    ) &&
    apiReferenceRoute.includes(
      '"resolve_href": "/api/billing/receipts?limit=1&offset=0&type=all&ledger_id=ledger_..."',
    ) &&
    apiReferenceRoute.includes(
      '"resolve_href": "/api/billing/receipts?limit=50&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt"',
    ) &&
    apiReferenceRoute.includes('"paid_usage_support_queue": {') &&
    apiReferenceRoute.includes(
      '"billing.investigation_paid_usage_support_queue"',
    ) &&
    apiReferenceRoute.includes('"all_paid_usage_support_queues"') &&
    apiReferenceRoute.includes('"paid_usage_support_queues": [') &&
    apiReferenceRoute.includes('"billing.paid_usage_support_queue"') &&
    apiReferenceRoute.includes('"action": "configure_stripe"') &&
    apiReferenceRoute.includes('"action": "top_up_credits"') &&
    apiReferenceRoute.includes('"action": "setup_payment_method"') &&
    apiReferenceRoute.includes('"action_href": "/billing#top-up-credits"') &&
    apiReferenceRoute.includes('"resolve_href": "/billing#top-up-credits"') &&
    apiReferenceRoute.includes('"action_href": "/billing#auto-top-up-ops"') &&
    apiReferenceRoute.includes('"resolve_href": "/billing#auto-top-up-ops"') &&
    apiReferenceRoute.includes('"paid_usage_stripe_checkout_missing"') &&
    apiReferenceRoute.includes('"paid_usage_stripe_customer_missing"') &&
    apiReferenceRoute.includes('"paid_usage_payment_method_missing"') &&
    apiReferenceRoute.includes('"paid_usage_all_queue":') &&
    apiReferenceRoute.includes('"paid_usage_all_queue_csv":') &&
    apiReferenceRoute.includes('"paid_usage_all_queue_report":') &&
    apiReferenceRoute.includes('"receipt_support_queue_manifest": [') &&
    apiReferenceRoute.includes('"billing.receipt_support_queue"') &&
    apiReferenceRoute.includes(
      '"suggested_next_action": "review_ledger_receipt"',
    ) &&
    apiReferenceRoute.includes("POST /api/routing/simulate") &&
    apiReferenceRoute.includes("apiReference.routingSimulationAuth") &&
    apiReferenceRoute.includes("apiReference.preset") &&
    apiReferenceRoute.includes('"routing_policy": {') &&
    apiReferenceRoute.includes('"allow_fallbacks": false') &&
    apiReferenceRoute.includes("errorTypes.map") &&
    apiReferenceRoute.includes("'billing_error'") &&
    apiReferenceRoute.includes("'permission_error'") &&
    apiReferenceRoute.includes("apiReference.errorTypesBody") &&
    apiReferenceRoute.includes(
      "createRoutingPresetProviderPayload(preset.search)",
    ) &&
    apiReferenceRoute.includes("createPlaygroundSearch") &&
    apiReferenceRoute.includes("defaultApiReferencePlaygroundSearch") &&
    apiReferenceRoute.includes("createPlaygroundSearch") &&
    apiReferenceRoute.includes("providerOnly: 'openai'") &&
    apiReferenceRoute.includes("to: '/models'") &&
    apiReferenceRoute.includes("to: '/playground'") &&
    apiReferenceRoute.includes("to: '/sdk'") &&
    apiReferenceRoute.includes("to: '/status'") &&
    apiReferenceRoute.includes("api-group-links") &&
    apiReferenceRoute.includes('"summary": {') &&
    apiReferenceRoute.includes('"best_latency_p50": null') &&
    apiReferenceRoute.includes('"data_policy": "configurable"') &&
    apiReferenceRoute.includes('"shared_credits": true') &&
    apiReferenceRoute.includes('"zero_data_retention": false') &&
    apiReferenceRoute.includes('"input_per_million_usd": 0.4') &&
    apiReferenceRoute.includes("property: 'og:title'") &&
    apiReferenceRoute.includes("name: 'twitter:card'") &&
    apiReferenceRoute.includes("type: 'application/ld+json'") &&
    apiReferenceRoute.includes("'@type': 'WebAPI'"),
  "api reference should publish canonical, docs relation, OpenAPI and agent-readable alternates, integration path links, social, and structured metadata",
);
expect(
  llmsTxt.includes("https://gateway.example/sdk") &&
    llmsTxt.includes("https://gateway.example/examples") &&
    llmsTxt.includes("https://gateway.example/datasets") &&
    llmsTxt.includes("https://gateway.example/api/routing/simulate") &&
    llmsFullTxt.includes("https://gateway.example/sdk") &&
    llmsFullTxt.includes("https://gateway.example/examples") &&
    llmsFullTxt.includes("https://gateway.example/datasets") &&
    llmsFullTxt.includes("https://gateway.example/api/routing/simulate") &&
    llmsFullTxt.includes("{ error: { message, type, param, code } }") &&
    llmsFullTxt.includes("billing_error") &&
    llmsFullTxt.includes("permission_error") &&
    llmsFullTxt.includes(
      "Better Auth session-protected Dashboard/debug endpoint",
    ) &&
    llmsFullTxt.includes("router.simulation") &&
    llmsFullTxt.includes("routing_policy") &&
    llmsFullTxt.includes("/presets/{slug}/messages") &&
    llmsFullTxt.includes("/presets/{slug}/responses") &&
    llmsFullTxt.includes("/api/presets/{id}") &&
    llmsFullTxt.includes("returns one preset with versions") &&
    llmsFullTxt.includes("/api/presets?audit=1&id={presetId}") &&
    llmsFullTxt.includes("/api/billing/investigation") &&
    llmsFullTxt.includes("read-only support snapshot") &&
    llmsFullTxt.includes("`q`, `status`, `limit`, and `offset`") &&
    llmsFullTxt.includes("`total` plus `has_more`") &&
    llmsFullTxt.includes("returns paginated audit events") &&
    llmsFullTxt.includes("optional `action`, `limit`, and `offset` filters") &&
    llmsFullTxt.includes("PATCH /api/presets") &&
    llmsFullTxt.includes("PATCH /api/presets/{id}") &&
    llmsFullTxt.includes("record the acting session or management key") &&
    llmsFullTxt.includes("DELETE /api/presets") &&
    llmsFullTxt.includes("DELETE /api/presets/{id}") &&
    llmsFullTxt.includes("`bulk.archive` audit events") &&
    llmsFullTxt.includes("not user messages or one-off inputs"),
  "llms docs should include SDK, examples, datasets, and routing simulation in the core discovery map",
);

if (failures.length > 0) {
  console.error("Public discovery contract check failed:");

  for (const failure of failures) {
    console.error(`- ${failure}`);
  }

  process.exit(1);
}

console.log(
  "Public discovery contract check passed: sitemap and robots verified.",
);
