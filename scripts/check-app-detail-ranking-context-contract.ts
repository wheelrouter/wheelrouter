import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const appDetail = read('src/routes/apps_.$appId.tsx')
const appsServer = read('src/lib/apps.server.ts')
const i18n = read('src/lib/i18n.tsx')
const runtimeSmoke = read('scripts/smoke/app-rankings-runtime.ts')
const styles = read('src/styles.css')

requireIncludes(appDetail, [
  "import { DatasetExportActions } from '#/components/dataset-export-actions'",
  'createPlaygroundSearch',
  "import { listAppRankings } from '#/lib/usage'",
  'rankings: await listAppRankings()',
  'rankingIndex',
  'candidate.appId ? candidate.appId === app.id : candidate.appUrl === app.appUrl',
  'totalRankingTokens',
  'const primaryCategory = app.categories[0]',
  'const appRankingSearch = primaryCategory',
  'const appRankingsDatasetHref = primaryCategory',
  'const appRankingsExportQuery = {',
  'subcategory: primaryCategory',
  'app_url: app.appUrl',
  'subcategory=${encodeURIComponent(primaryCategory)}&app_url=${encodeURIComponent(app.appUrl)}',
  'calculateGrowthPercent',
  'data-app-ranking-context="true"',
  "t('apps.rankingContext')",
  "t('apps.current7dRequests')",
  "t('apps.previous7dRequests')",
  "t('apps.weeklyGrowth')",
  "t('apps.tokenShare')",
  'renderAppRankingRouteEvidence',
  'Number(rankingRow.topModelTokens)',
  'Number(rankingRow.topProviderTokens)',
  'parseAppRankingModelRoute(rankingRow.topModel)',
  'const playgroundSearch =',
  'model: rankingRow.topModel',
  "t('apps.topDimensionsByTokens')",
  "t('apps.tryTopModel')",
  'data-app-detail-top-dimensions-evidence="true"',
  'data-app-detail-top-model="true"',
  'data-app-detail-top-provider="true"',
  'data-app-detail-top-model-playground="true"',
  'to="/model/$author/$slug"',
  'to="/providers/$provider"',
  'to="/playground"',
  'search={playgroundSearch}',
  'formatCompactTokens',
  'shareBarStyle(tokenShare)',
  'search={appRankingSearch}',
  'data-app-detail-dataset-exports="true"',
  'endpoint="/datasets/app-rankings"',
  'jsonl',
  'limit={20}',
  'query={appRankingsExportQuery}',
  'Scoped ranking export',
  '/datasets/app-rankings?limit=20',
])
requireMatches(appDetail, [
  /href\s*(?::|=)\s*["']\/datasets\/apps-daily["']/,
])

requireIncludes(appsServer, [
  'getPublicDeveloperAppProfile',
  'eq(developerApp.isPublic, true)',
  "eq(developerApp.verificationStatus, 'verified')",
  '...serializePublicDeveloperApp(app)',
  'function serializePublicDeveloperApp',
])

requireIncludes(runtimeSmoke, [
  'getPublicDeveloperAppProfile(publicApp.id)',
  'getPublicDeveloperAppProfile(privateApp.id)',
  'getPublicDeveloperAppProfile(unverifiedApp.id)',
  '!("verificationToken" in publicProfile)',
  'app_public_profile_enforces_visibility_verification_and_redaction',
])

requireIncludes(i18n, [
  '"apps.rankingContext"',
  '"apps.rank"',
  '"apps.unranked"',
  '"apps.current7dRequests"',
  '"apps.previous7dRequests"',
  '"apps.weeklyGrowth"',
  '"apps.tokenShare"',
  '"apps.topDimensionsByTokens"',
  '"apps.tryTopModel"',
  '"apps.openRanking"',
])

requireIncludes(styles, [
  '.app-ranking-context',
  '.app-ranking-dataset-note',
  '.app-detail-dataset-actions',
  '.app-detail-dataset-actions code',
  '.app-ranking-share',
  '.app-ranking-share::after',
  '.app-route-attribution-evidence',
  '.app-route-attribution-evidence p',
])

if (failures.length > 0) {
  console.error('App detail ranking-context contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('App detail ranking-context contract passed.')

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

function requireMatches(contents: string, patterns: Array<RegExp>) {
  for (const pattern of patterns) {
    if (!pattern.test(contents)) {
      failures.push(`missing source pattern ${pattern}`)
    }
  }
}
