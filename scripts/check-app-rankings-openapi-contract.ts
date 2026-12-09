import { existsSync, readFileSync } from 'node:fs'

import { createOpenApiDocument } from '#/lib/openapi-contract.server'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/datasets-api.server.ts')
const appAttribution = read('src/lib/gateway-core/app-attribution.ts')
const usageServer = read('src/lib/usage.server.ts')
const route = read('src/routes/datasets/app-rankings.ts')
const appsRoute = read('src/routes/apps.tsx')
const appDetailRoute = read('src/routes/apps_.$appId.tsx')
const datasetExportActions = read('src/components/dataset-export-actions.tsx')
const packageJson = read('package.json')
const controlledProvider = read(
  'scripts/smoke/personal-first-success-controlled-provider.ts',
)
const runtimeSmoke = read('scripts/smoke/app-rankings-runtime.ts')
const styles = read('src/styles.css')

requireIncludes(openapi, [
  'const appRankingsResponseSchema',
  'required: ["data", "meta"]',
  '"app_id"',
  '"app_name"',
  '"rank"',
  '"top_model"',
  '"top_model_tokens"',
  '"top_provider"',
  '"top_provider_tokens"',
  '"total_requests"',
  '"total_tokens"',
  '"/datasets/app-rankings": {',
  'operationId: "getAppRankings"',
  'summary: "Top apps by token usage"',
  'tags: ["Datasets"]',
  'queryParam(\n          "category"',
  'queryParam("subcategory"',
  'Gateway extension: exact public app URL filter after host, fragment, and root-slash normalization.',
  'Gateway extension: case-insensitive substring filter across public app name, URL, and categories.',
  'queryParam(\n          "sort"',
  '`trending` ranks positive growth computed as current-window tokens minus the average tokens from the previous three equal-length windows.',
  'queryParam(\n          "start_date"',
  'queryParam(\n          "end_date"',
  'Gateway extension: export format. Defaults to json; csv and jsonl return ranked app rows',
  'enum: ["json", "jsonl", "csv"]',
  'queryParam("limit", "Maximum number of apps to return."',
  'queryParam(\n          "offset"',
  'responses: datasetExportResponses(appRankingsResponseSchema)',
  '"get /datasets/app-rankings": [200, 400, 401, 429, 500]',
  '"get /datasets/app-rankings": ["Datasets"]',
  '"get /datasets/app-rankings": "Top apps by token usage"',
])

requireIncludes(server, [
  'handleAppRankingsRequest',
  'createDatasetResponse(\n    request,\n    "app-rankings",\n    ranked,\n    range,\n  )',
  'enforceDatasetRateLimit(\n    authResult,\n    "app-rankings"',
  'listAppRankingsDataset',
  'listAppRouteAttribution',
  'emptyAppRouteAttribution',
  'readAppRankingsOptions',
  'matchesAppRankingQuery(row, options.q)',
  'matchesAppRankingUrl(row, options.appUrl)',
  'appUrl,',
  'q: query',
  'numericAppId',
  'previousThreeWindows(range)',
  'const ranked = sortAppRankingRows(',
  'previousTokensByApp',
  'const routeAttribution = await listAppRouteAttribution(range)',
  'groupBy(appKeyExpression, usageEvent.model)',
  'groupBy(appKeyExpression, usageEvent.provider)',
  'isBetterRouteDimension(',
  'candidateTokens > 0n',
  'candidate < current',
  'current.topModelTokens',
  'current.topProviderTokens',
  'top_model: row.topModel',
  'top_model_tokens: row.topModelTokens.toString()',
  'top_provider: row.topProvider',
  'top_provider_tokens: row.topProviderTokens.toString()',
  'readIntegerQueryParam(url, "limit", 50, 1, 100)',
  'readIntegerQueryParam(url, "offset", 0, 0, 100)',
  'readAppCategoryGroup(options.category)',
  'subcategory must belong to the selected category group.',
  'eq(developerApp.verificationStatus, "verified")',
  'eq(usageEvent.userId, developerApp.userId)',
  '.innerJoin(',
])

requireIncludes(appAttribution, [
  'export const APP_CATEGORY_GROUPS',
  "coding: [",
  "creative: ['creative-writing', 'video-gen', 'image-gen']",
  "productivity: ['writing-assistant', 'general-chat', 'personal-agent']",
  "entertainment: ['roleplay', 'game']",
  'appSubcategoryBelongsToGroup',
])

requireIncludes(usageServer, [
  'listPublicAppRouteAttribution',
  'emptyPublicAppRouteAttribution',
  'const routeAttribution = await listPublicAppRouteAttribution(window)',
  'groupBy(appKeyExpression, usageEvent.model)',
  'groupBy(appKeyExpression, usageEvent.provider)',
  'isBetterPublicRouteDimension(',
  'candidateTokens > 0n',
  'candidate < current',
  'current.topModelTokens',
  'current.topProviderTokens',
  'topModel: attribution.topModel',
  'topModelTokens: attribution.topModelTokens.toString()',
  'topProvider: attribution.topProvider',
  'topProviderTokens: attribution.topProviderTokens.toString()',
  'eq(developerApp.verificationStatus, "verified")',
  'eq(usageEvent.userId, developerApp.userId)',
  '.innerJoin(',
])

requireIncludes(route, [
  'createFileRoute("/datasets/app-rankings")',
  'handleAppRankingsRequest',
])

requireIncludes(appsRoute, [
  "import { DatasetExportActions } from '#/components/dataset-export-actions'",
  'createPlaygroundSearch',
  'emptyProviderSearch',
  'endpoint="/datasets/app-rankings"',
  'jsonl',
  'limit={20}',
  'query={appRankingsExportQuery}',
  'const appRankingsExportQuery = useMemo',
  'subcategory: categoryFilter ===',
  'Export the current app rankings dataset',
  'appRankingsDatasetParameters',
  'category',
  'subcategory',
  'start_date / end_date',
  'limit / offset',
  'format',
  'apps-dataset-parameters',
  'renderAppRankingActions',
  'const primaryCategory = app.categories[0]',
  'data-app-ranking-dataset-row="true"',
  'hash="dataset-export"',
  'to="/apps/$appId"',
  'const topModelRoute = parseAppRankingModelRoute(app.topModel)',
  'const topModelPlaygroundSearch = app.topModel',
  'model: app.topModel',
  'parseAppRankingModelRoute',
  'data-app-ranking-top-model="true"',
  'data-app-ranking-top-provider="true"',
  'data-app-ranking-top-model-playground="true"',
  'to="/model/$author/$slug"',
  'to="/providers/$provider"',
  'to="/playground"',
  'search={topModelPlaygroundSearch}',
  "t('apps.tryTopModel')",
  "t('apps.topDimensionsByTokens')",
  'buildAppRankingDiscoveryQuery',
  'data-app-ranking-model-search="true"',
  'data-app-ranking-provider-search="true"',
  '...emptyModelSearch,\n              q: discoveryQuery',
  '...emptyProviderSearch,\n              q: discoveryQuery',
  'to="/models"',
  'to="/providers"',
  'href={app.appUrl}',
  'updateCategoryFilter(primaryCategory)',
  'renderAppRouteAttributionEvidence',
  'Number(app.topModelTokens)',
  'Number(app.topProviderTokens)',
  'data-app-ranking-top-model-tokens="true"',
  'data-app-ranking-top-provider-tokens="true"',
  'formatCompactTokens',
  'app-ranking-actions',
])

requireIncludes(appDetailRoute, [
  'href="#dataset-export"',
  'data-app-detail-dataset-exports="true"',
  'id="dataset-export"',
  'endpoint="/datasets/app-rankings"',
  'query={appRankingsExportQuery}',
])

requireIncludes(datasetExportActions, [
  'type DatasetExportActionsProps',
  "'/datasets/app-rankings'",
  'query?: Record<string, string | number | undefined>',
  'buildDatasetExportQuery',
  'data-dataset-export-json={item.format',
  'data-dataset-export-csv={item.format',
  'data-dataset-export-jsonl={item.format',
  "format: 'csv'",
  "format: 'jsonl'",
  'type="password"',
  'Authorization: `Bearer ${apiKey.trim()}`',
  'requestDatasetExport',
  'response.blob()',
  'URL.createObjectURL',
  'role="alert"',
])

requireIncludes(packageJson, [
  '"smoke:app-rankings-runtime": "tsx scripts/smoke/personal-first-success-controlled-provider.ts --app-rankings-runtime"',
])

requireIncludes(controlledProvider, [
  'process.argv.includes("--app-rankings-runtime")',
  '"scripts/smoke/app-rankings-runtime.ts"',
  '"app-rankings-runtime"',
])

requireIncludes(runtimeSmoke, [
  '"HTTP-Referer": app.appUrl',
  '"X-OpenRouter-Categories": app.categoryList.join(",")',
  '"X-OpenRouter-Title": app.appTitle',
  'app_rankings_headers_persist_server_usage_facts',
  'app_rankings_page_requires_verified_owner_matched_apps',
  'app_rankings_dataset_requires_valid_bearer_key',
  'app_rankings_jsonl_matches_independent_route_aggregates',
  'app_rankings_category_group_matches_subcategory_result',
  'app_rankings_rejects_conflicting_category_pair',
  'app_rankings_csv_matches_filtered_jsonl_and_metadata',
  'app_rankings_downloads_expose_stable_file_metadata',
  'app_rankings_public_dataset_excludes_unverified_and_header_only_attribution',
  'app_rankings_runtime_rows_are_removed',
])

requireIncludes(styles, [
  '.apps-dataset-parameters',
  'grid-template-columns: repeat(3, minmax(0, 1fr));',
  '.apps-dataset-parameters code',
  '.dataset-export-key',
  '.dataset-export-error',
  '.app-ranking-actions',
  '.app-ranking-actions button.model-detail-link',
  '.app-route-attribution-evidence',
  '.app-route-attribution-evidence span',
])

const appRankingsOperation = createOpenApiDocument('http://localhost:3000').paths[
  '/datasets/app-rankings'
]?.get
const appRankingsSuccess = appRankingsOperation?.responses?.['200'] as
  | { content?: Record<string, unknown>; headers?: Record<string, unknown> }
  | undefined
const appRankingsMediaTypes = Object.keys(appRankingsSuccess?.content ?? {})

for (const mediaType of ['application/json', 'application/x-ndjson', 'text/csv']) {
  if (!appRankingsMediaTypes.includes(mediaType)) {
    failures.push(`generated App Rankings OpenAPI is missing ${mediaType}`)
  }
}

if (!appRankingsSuccess?.headers?.['x-dataset-source']) {
  failures.push('generated App Rankings OpenAPI is missing dataset metadata headers')
}

const appRankingParameters = (appRankingsOperation?.parameters ?? []) as Array<{
  in?: string
  name?: string
  schema?: { format?: string; maxLength?: number }
}>
const qParameter = appRankingParameters.find((parameter) => parameter.name === 'q')
const appUrlParameter = appRankingParameters.find((parameter) => parameter.name === 'app_url')

if (qParameter?.in !== 'query' || qParameter.schema?.maxLength !== 200) {
  failures.push('generated App Rankings OpenAPI has an invalid q parameter contract')
}
if (
  appUrlParameter?.in !== 'query' ||
  appUrlParameter.schema?.format !== 'uri' ||
  appUrlParameter.schema?.maxLength !== 2048
) {
  failures.push('generated App Rankings OpenAPI has an invalid app_url parameter contract')
}

if (failures.length > 0) {
  console.error('App rankings OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('App rankings OpenAPI contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!contents.includes(needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`)
    }
  }
}
