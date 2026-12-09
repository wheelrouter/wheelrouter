import { createFileRoute, Link } from '@tanstack/react-router'
import type { CSSProperties } from 'react'

import { DatasetExportActions } from '#/components/dataset-export-actions'
import { findGatewayModel, getModelPath } from '#/lib/ai/models'
import { getPublicDeveloperApp } from '#/lib/apps'
import { useI18n } from '#/lib/i18n'
import { formatKnownCostSubtotal } from '#/lib/usage-cost-display'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  createPlaygroundSearch,
  emptyAppsSearch,
  emptyModelSearch,
  emptyPlaygroundSearch,
  emptyProviderSearch,
} from '#/lib/public-route-search'
import { listAppRankings } from '#/lib/usage'

export const Route = createFileRoute('/apps_/$appId')({
  head: ({ params }) => {
    const canonicalPath = `/apps/${params.appId}`
    const description =
      'Public WheelRouter app profile with attribution headers, 30-day aggregate traffic, top models, and daily app ranking dataset links.'

    return {
      links: [
        {
          href: canonicalPath,
          rel: 'canonical',
        },
        ...createLocaleAlternateLinks(canonicalPath),
        {
          href: '/datasets/apps-daily',
          rel: 'alternate',
          title: 'WheelRouter Apps Dataset',
          type: 'application/json',
        },
      ],
      meta: [
        {
          title: 'WheelRouter App Profile',
        },
        {
          name: 'description',
          content: description,
        },
        {
          property: 'og:title',
          content: 'WheelRouter App Profile',
        },
        {
          property: 'og:description',
          content: description,
        },
        {
          property: 'og:type',
          content: 'profile',
        },
        {
          name: 'twitter:card',
          content: 'summary',
        },
      ],
      scripts: [
        {
          type: 'application/ld+json',
          children: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            applicationCategory: 'AI application',
            description,
            identifier: params.appId,
            isPartOf: {
              '@type': 'WebSite',
              name: 'WheelRouter',
            },
            name: 'WheelRouter App Profile',
            url: canonicalPath,
          }),
        },
      ],
    }
  },
  loader: async ({ params }) => {
    return {
      app: await getPublicDeveloperApp({ data: params.appId }),
      rankings: await listAppRankings(),
    }
  },
  component: AppDetailPage,
})

function AppDetailPage() {
  const { t } = useI18n()
  const { app, rankings } = Route.useLoaderData() as {
    app: Awaited<ReturnType<typeof getPublicDeveloperApp>>
    rankings: Awaited<ReturnType<typeof listAppRankings>>
  }

  if (!app) {
    return (
      <main className="content-page">
        <section className="page-hero compact">
          <p className="eyebrow">{t('apps.notFoundEyebrow')}</p>
          <h1>{t('apps.notFoundTitle')}</h1>
          <div className="hero-actions">
            <Link className="button-link secondary" search={emptyAppsSearch} to="/apps">
              {t('common.apps')}
            </Link>
          </div>
        </section>
      </main>
    )
  }

  const rankingIndex = rankings.findIndex((candidate) =>
    candidate.appId ? candidate.appId === app.id : candidate.appUrl === app.appUrl,
  )
  const ranking = rankingIndex >= 0 ? rankings[rankingIndex] : null
  const totalRankingTokens = rankings.reduce((sum, candidate) => sum + candidate.totalTokens, 0)
  const tokenShare =
    ranking && totalRankingTokens > 0 ? (ranking.totalTokens / totalRankingTokens) * 100 : 0
  const growthPercent = ranking
    ? calculateGrowthPercent(ranking.currentWindowRequests, ranking.previousWindowRequests)
    : null
  const primaryCategory = app.categories[0]
  const appRankingSearch = primaryCategory
    ? { ...emptyAppsSearch, category: primaryCategory }
    : emptyAppsSearch
  const appRankingsDatasetHref = primaryCategory
    ? `/datasets/app-rankings?subcategory=${encodeURIComponent(primaryCategory)}&app_url=${encodeURIComponent(app.appUrl)}&limit=20`
    : `/datasets/app-rankings?app_url=${encodeURIComponent(app.appUrl)}&limit=20`
  const appRankingsExportQuery = {
    subcategory: primaryCategory,
    app_url: app.appUrl,
  }

  return (
    <main className="content-page">
      <section className="model-detail-hero">
        <div>
          <p className="eyebrow">{app.verificationStatus}</p>
          <h1>{app.appTitle ?? app.name}</h1>
          <p className="muted">{app.description ?? t('apps.detailFallback')}</p>
          {app.categories.length > 0 ? (
            <p className="muted">{app.categories.join(' · ')}</p>
          ) : null}
          <a href={app.appUrl} rel="noreferrer" target="_blank">
            {app.appUrl}
          </a>
        </div>
        <div className="home-actions">
          <Link className="button-link secondary" search={emptyAppsSearch} to="/apps">
            {t('common.apps')}
          </Link>
          <Link className="button-link secondary" to="/datasets">
            {t('common.datasets')}
          </Link>
          <Link className="button-link secondary" search={emptyModelSearch} to="/models">
            {t('common.models')}
          </Link>
          <Link className="button-link secondary" search={emptyPlaygroundSearch} to="/playground">
            {t('common.playground')}
          </Link>
          <Link className="button-link secondary" to="/api-reference">
            {t('common.apiReference')}
          </Link>
          <Link className="button-link secondary" to="/docs">
            {t('common.docs')}
          </Link>
        </div>
      </section>

      <section className="model-detail-grid">
        <article className="app-ranking-context" data-app-ranking-context="true">
          <p className="eyebrow">{t('apps.rankingContext')}</p>
          <dl>
            <div>
              <dt>{t('apps.rank')}</dt>
              <dd>
                {ranking
                  ? `#${rankingIndex + 1} / ${rankings.length}`
                  : t('apps.unranked')}
              </dd>
            </div>
            <div>
              <dt>{t('apps.current7dRequests')}</dt>
              <dd>{(ranking?.currentWindowRequests ?? 0).toLocaleString()}</dd>
            </div>
            <div>
              <dt>{t('apps.previous7dRequests')}</dt>
              <dd>{(ranking?.previousWindowRequests ?? 0).toLocaleString()}</dd>
            </div>
            <div>
              <dt>{t('apps.weeklyGrowth')}</dt>
              <dd>{growthPercent === null ? t('apps.growthNew') : `${growthPercent}%`}</dd>
            </div>
            <div>
              <dt>{t('apps.tokenShare')}</dt>
              <dd>{tokenShare.toFixed(1)}%</dd>
            </div>
          </dl>
          <div className="app-ranking-share" aria-hidden="true" style={shareBarStyle(tokenShare)} />
          {renderAppRankingRouteEvidence(ranking)}
          <div className="app-profile-actions">
            <Link className="model-detail-link" search={appRankingSearch} to="/apps">
              {t('apps.openRanking')}
            </Link>
            <a className="model-detail-link secondary" href="#dataset-export">
              {t('apps.datasetLink')}
            </a>
          </div>
          <div
            className="app-detail-dataset-actions"
            data-app-detail-dataset-exports="true"
            id="dataset-export"
          >
            <DatasetExportActions
              endpoint="/datasets/app-rankings"
              jsonl
              limit={20}
              query={appRankingsExportQuery}
            />
          </div>
          <p className="app-ranking-dataset-note">
            {primaryCategory
              ? `Scoped ranking export: ${appRankingsDatasetHref}`
              : 'Ranking export: /datasets/app-rankings?limit=20'}
          </p>
        </article>

        <article>
          <p className="eyebrow">{t('apps.stats30d')}</p>
          <dl>
            <div>
              <dt>{t('rankings.requests')}</dt>
              <dd>{app.stats30d.requests.toLocaleString()}</dd>
            </div>
            <div>
              <dt>{t('rankings.tokens')}</dt>
              <dd>{app.stats30d.totalTokens.toLocaleString()}</dd>
            </div>
            <div>
              <dt>{t('rankings.cost')}</dt>
              <dd>{formatKnownCostSubtotal(app.stats30d.totalCostMicroUsd, app.stats30d.unknownCostRequests, formatUsdFromMicro, t)}</dd>
            </div>
            <div>
              <dt>{t('rankings.avgLatency')}</dt>
              <dd>
                {app.stats30d.avgLatencyMs === null
                  ? t('activity.latencyUnavailable')
                  : `${app.stats30d.avgLatencyMs}ms`}
              </dd>
            </div>
          </dl>
        </article>

        <article>
          <p className="eyebrow">{t('apps.attribution')}</p>
          <pre className="code-sample">
            <code>{`HTTP-Referer: ${app.appUrl}
X-OpenRouter-Title: ${app.appTitle ?? app.name}`}</code>
          </pre>
          <div className="app-profile-actions">
            <Link className="model-detail-link" to="/docs">
              {t('apps.attributionDocs')}
            </Link>
            <Link className="model-detail-link" to="/datasets">
              {t('apps.datasetLink')}
            </Link>
          </div>
        </article>

        <article>
          <p className="eyebrow">{t('apps.topModels')}</p>
          {app.topModels.length === 0 ? (
            <p className="muted">{t('apps.noModelTraffic')}</p>
          ) : (
            <dl>
              {app.topModels.map((model) => {
                const catalogModel = findGatewayModel(model.model)

                return (
                  <div key={`${model.provider}-${model.model}`}>
                    <dt>
                      <Link
                        className="provider-discovery-link inline"
                        search={providerSearchForAppModel(model.provider)}
                        to="/providers"
                      >
                        {model.provider}
                      </Link>
                    </dt>
                    <dd>
                      {catalogModel ? (
                        <>
                          <Link className="model-detail-link" to={getModelPath(catalogModel)}>
                            {model.model}
                          </Link>{' '}
                          <Link
                            className="model-detail-link"
                            search={playgroundSearchForAppModel(catalogModel.id, model.provider)}
                            to="/playground"
                          >
                            {t('common.playground')}
                          </Link>
                          <a
                            className="model-detail-link secondary"
                            href={endpointAppModelHref(catalogModel.id)}
                          >
                            {t('apps.endpointJson')}
                          </a>
                        </>
                      ) : (
                        model.model
                      )}{' '}
                      · {model.requests.toLocaleString()} {t('rankings.requests')}
                    </dd>
                  </div>
                )
              })}
            </dl>
          )}
        </article>
      </section>
    </main>
  )

  function renderAppRankingRouteEvidence(
    rankingRow: Awaited<ReturnType<typeof listAppRankings>>[number] | null,
  ) {
    if (!rankingRow) {
      return null
    }

    const modelTokens = Number(rankingRow.topModelTokens)
    const providerTokens = Number(rankingRow.topProviderTokens)
    const topModelRoute = parseAppRankingModelRoute(rankingRow.topModel)
    const hasModelEvidence = Boolean(rankingRow.topModel) && modelTokens > 0
    const hasProviderEvidence = Boolean(rankingRow.topProvider) && providerTokens > 0
    const playgroundSearch =
      hasModelEvidence && rankingRow.topModel
        ? createPlaygroundSearch({
            model: rankingRow.topModel,
          })
        : null

    if (!hasModelEvidence && !hasProviderEvidence) {
      return null
    }

    return (
      <div className="app-route-attribution-evidence" data-app-detail-top-dimensions-evidence="true">
        <p>
          {t('apps.topDimensionsByTokens')}{' '}
          {hasModelEvidence ? (
            topModelRoute ? (
              <Link
                data-app-detail-top-model="true"
                params={topModelRoute}
                to="/model/$author/$slug"
              >
                {rankingRow.topModel} · {formatCompactTokens(modelTokens)}
              </Link>
            ) : (
              <span data-app-detail-top-model="true">
                {rankingRow.topModel} · {formatCompactTokens(modelTokens)}
              </span>
            )
          ) : null}
          {hasModelEvidence && hasProviderEvidence ? <span aria-hidden="true"> / </span> : null}
          {hasProviderEvidence ? (
            <Link
              data-app-detail-top-provider="true"
              params={{ provider: rankingRow.topProvider ?? '' }}
              to="/providers/$provider"
            >
              {rankingRow.topProvider} · {formatCompactTokens(providerTokens)}
            </Link>
          ) : null}
        </p>
        {playgroundSearch ? (
          <Link
            className="model-detail-link secondary"
            data-app-detail-top-model-playground="true"
            search={playgroundSearch}
            to="/playground"
          >
            {t('apps.tryTopModel')}
          </Link>
        ) : null}
      </div>
    )
  }
}

function providerSearchForAppModel(provider: string) {
  // Public app profiles should remain a discovery surface: provider traffic
  // points back to the provider catalog without leaking private app usage data.
  return {
    ...emptyProviderSearch,
    q: provider,
  }
}

function playgroundSearchForAppModel(model: string, provider: string) {
  // App profiles expose aggregate top-model signals. Pass only model/provider
  // routing intent so public app discovery never shares prompts or keys.
  return createPlaygroundSearch({
    model,
    providerOnly: provider,
  })
}

function endpointAppModelHref(model: string) {
  // App profile model traffic is aggregate public data. This link lets users
  // inspect endpoint metadata without exposing the app's private prompts,
  // API keys, or raw request content.
  return `/api/v1/models/${model}/endpoints`
}

function formatUsdFromMicro(microUsd: number) {
  return `$${(microUsd / 1_000_000).toFixed(4)}`
}

function formatCompactTokens(tokens: number) {
  return `${new Intl.NumberFormat('en', {
    compactDisplay: 'short',
    maximumFractionDigits: 1,
    notation: 'compact',
  }).format(tokens)} tokens`
}

function calculateGrowthPercent(current: number, previous: number) {
  if (previous <= 0) {
    return current > 0 ? null : 0
  }

  return Math.round(((current - previous) / previous) * 100)
}

function shareBarStyle(share: number) {
  return { '--share': `${Math.max(4, Math.min(100, share))}%` } as CSSProperties & {
    '--share': string
  }
}

function parseAppRankingModelRoute(modelId: string | null | undefined) {
  if (!modelId) return null

  const [author, ...slugParts] = modelId.split('/')
  const slug = slugParts.join('/')
  if (!author || !slug || slug.includes('/')) return null

  return { author, slug }
}
