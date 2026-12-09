import { createFileRoute, Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { AppsMarketplace } from '#/components/apps/apps-marketplace'
import appsMarketplaceStyles from '#/components/apps/apps-marketplace.css?url'

import { DatasetExportActions } from '#/components/dataset-export-actions'
import { formatTimestamp } from '#/lib/format-datetime'
import { useI18n } from '#/lib/i18n'
import { formatKnownCostSubtotal } from '#/lib/usage-cost-display'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  createPlaygroundSearch,
  emptyExamplesSearch,
  emptyModelSearch,
  emptyPlaygroundSearch,
  emptyProviderSearch,
} from '#/lib/public-route-search'
import { listAppRankings } from '#/lib/usage'

export const Route = createFileRoute('/apps')({
  head: () => ({
    links: [
      { rel: 'stylesheet', href: appsMarketplaceStyles },
      {
        href: '/apps',
        rel: 'canonical',
      },
      ...createLocaleAlternateLinks('/apps'),
      {
        href: '/datasets/apps-daily',
        rel: 'alternate',
        title: 'WheelRouter Apps Dataset',
        type: 'application/json',
      },
      {
        href: '/openapi.json',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI JSON',
        type: 'application/json',
      },
      {
        href: '/openapi.yaml',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI YAML',
        type: 'application/yaml',
      },
    ],
    meta: [
      {
        title: 'WheelRouter Apps',
      },
      {
        name: 'description',
        content:
          'Discover public apps and agents using WheelRouter, ranked by attributed traffic, categories, weekly growth, tokens, requests, and cost.',
      },
      {
        property: 'og:title',
        content: 'WheelRouter Apps',
      },
      {
        property: 'og:description',
        content:
          'OpenRouter-style app discovery for public AI apps, agents, categories, attribution headers, and daily ranking exports.',
      },
      {
        property: 'og:type',
        content: 'website',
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
          '@type': 'CollectionPage',
          description:
            'Public AI app and agent directory ranked by attributed WheelRouter traffic.',
          isPartOf: {
            '@type': 'WebSite',
            name: 'WheelRouter',
          },
          mainEntity: {
            '@type': 'ItemList',
            name: 'WheelRouter apps',
          },
          name: 'WheelRouter Apps',
          url: '/apps',
        }),
      },
    ],
  }),
  beforeLoad: async () => {
    return {
      rankings: await listAppRankings(),
    }
  },
  validateSearch: (search: Record<string, unknown>) => ({
    category: parseAppCategorySearch(search.category),
    q: parseAppQuerySearch(search.q),
  }),
  component: AppsPage,
})

function AppsPage() {
  const { rankings } = Route.useRouteContext()
  const search = Route.useSearch()
  return <AppsMarketplace localRankings={rankings} initialQuery={search.q} initialCategory={search.category} developerResources={<GatewayAppsResources />} />
}

function GatewayAppsResources() {
  const { t, locale } = useI18n()
  const { rankings } = Route.useRouteContext()
  const search = Route.useSearch()
  const [categoryFilter, setCategoryFilter] = useState(search.category ?? 'all')
  const [query, setQuery] = useState(search.q ?? '')
  const categoryOptions = useMemo(() => buildCategoryOptions(rankings), [rankings])
  const visibleRankings = useMemo(
    () =>
      rankings.filter((app) => {
        const normalizedQuery = query.trim().toLowerCase()
        const matchesQuery =
          normalizedQuery.length === 0 ||
          [app.appTitle, app.appUrl, ...app.categories]
            .join(' ')
            .toLowerCase()
            .includes(normalizedQuery)
        const matchesCategory = categoryFilter === 'all' || app.categories.includes(categoryFilter)

        return matchesQuery && matchesCategory
      }),
    [categoryFilter, query, rankings],
  )
  const popularApps = visibleRankings.slice(0, 4)
  const trendingApps = buildTrendingApps(visibleRankings)
  const categoryGroups = buildCategoryGroups(visibleRankings)
  const hasActiveFilters = categoryFilter !== 'all' || query.trim().length > 0
  const appRankingsExportQuery = useMemo(
    () => ({
      subcategory: categoryFilter === 'all' ? undefined : categoryFilter,
      q: query.trim() || undefined,
    }),
    [categoryFilter, query],
  )
  // Global-ranking pagination (client-side).
  const RANKING_PAGE_SIZE = 10
  const [rankingPage, setRankingPage] = useState(0)
  const rankingPageCount = Math.max(1, Math.ceil(visibleRankings.length / RANKING_PAGE_SIZE))
  const effectiveRankingPage = Math.min(rankingPage, rankingPageCount - 1)
  const pagedRankings = visibleRankings.slice(
    effectiveRankingPage * RANKING_PAGE_SIZE,
    effectiveRankingPage * RANKING_PAGE_SIZE + RANKING_PAGE_SIZE,
  )

  function updateQuery(nextQuery: string) {
    setQuery(nextQuery)
    setRankingPage(0)
    syncAppSearch({ category: categoryFilter, q: nextQuery })
  }

  function updateCategoryFilter(nextCategory: string) {
    setCategoryFilter(nextCategory)
    setRankingPage(0)
    syncAppSearch({ category: nextCategory, q: query })
  }

  function clearAppFilters() {
    setCategoryFilter('all')
    setQuery('')
    setRankingPage(0)
    syncAppSearch({ category: 'all', q: '' })
  }

  return (
    <div className="content-page">
      <header className="page-hero compact">
        <p className="eyebrow">{t('apps.eyebrow')}</p>
        <h1>{t('apps.title')}</h1>
        <p className="muted">{t('apps.subtitle')}</p>
        <div className="hero-actions hero-compact-actions">
          <Link className="button-link secondary" hash="apps" to="/dashboard">
            {locale.startsWith('zh') ? '在控制台注册应用' : 'Register an app in the dashboard'}
          </Link>
          <Link className="button-link secondary" search={emptyModelSearch} to="/models">
            {t('common.models')}
          </Link>
          <Link className="button-link secondary" search={emptyPlaygroundSearch} to="/playground">
            {t('common.playground')}
          </Link>
          <Link className="button-link secondary" search={emptyExamplesSearch} to="/examples">
            {t('common.examples')}
          </Link>
          <Link className="button-link secondary" to="/pricing">
            {t('common.pricing')}
          </Link>
          <Link className="button-link secondary" to="/api-reference">
            {t('common.apiReference')}
          </Link>
        </div>
      </header>

      <section className="catalog-list apps-ranking-section apps-developer-resources">
        <div>
          <p className="eyebrow">{t('common.apiReference')}</p>
          <h2>{locale.startsWith('zh') ? '开发者资源' : 'Developer resources'}</h2>
          <p className="muted">
            {locale.startsWith('zh')
              ? '导出当前 app ranking 数据集，或直接查看 OpenAPI contract。'
              : 'Export the current app rankings dataset, or inspect the OpenAPI contract directly.'}
          </p>
        </div>
        <div className="home-actions hero-compact-actions">
          <DatasetExportActions
            endpoint="/datasets/app-rankings"
            jsonl
            limit={20}
            query={appRankingsExportQuery}
          />
          <a className="button-link secondary" href="/openapi.json">
            OpenAPI JSON
          </a>
          <a className="button-link secondary" href="/openapi.yaml">
            OpenAPI YAML
          </a>
        </div>
        <dl className="apps-dataset-parameters" aria-label="App rankings dataset query parameters">
          {appRankingsDatasetParameters.map((parameter) => (
            <div key={parameter.name}>
              <dt>
                <code>{parameter.name}</code>
              </dt>
              <dd>{locale.startsWith('zh') ? parameter.zh : parameter.en}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="catalog-toolbar apps-toolbar" aria-label={t('apps.filters')}>
        <label>
          {t('apps.search')}
          <input
            aria-describedby="apps-filter-summary"
            onChange={(event) => updateQuery(event.currentTarget.value)}
            placeholder={t('apps.searchPlaceholder')}
            type="search"
            value={query}
          />
          <span className="catalog-search-hints" aria-label={t('apps.searchExamples')}>
            {appSearchExamples.map((example) => (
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
          {t('apps.categoryFilter')}
          <select
            aria-describedby="apps-filter-summary"
            onChange={(event) => updateCategoryFilter(event.target.value)}
            value={categoryFilter}
          >
            <option value="all">{t('apps.allCategories')}</option>
            {categoryOptions.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section
        className="catalog-filter-summary"
        id="apps-filter-summary"
        aria-live="polite"
        aria-atomic="true"
      >
        <p>
          {t('apps.filterSummary')
            .replace('{visible}', visibleRankings.length.toString())
            .replace('{total}', rankings.length.toString())}
        </p>
        {hasActiveFilters ? (
          <button onClick={clearAppFilters} type="button">
            {t('apps.clearFilters')}
          </button>
        ) : (
          <span>{t('apps.noActiveFilters')}</span>
        )}
      </section>

      <section className="catalog-list apps-ranking-section">
        <div>
          <p className="eyebrow">{t('apps.mostPopular')}</p>
          <h2>{t('apps.mostPopularTitle')}</h2>
        </div>
        {popularApps.length === 0 ? (
          renderAppRankingEmpty()
        ) : (
          <div className="app-highlight-grid">
            {popularApps.map((app, index) => (
              <article className="app-highlight-card" key={`${app.appUrl}-${index}`}>
                <p className="eyebrow">#{index + 1}</p>
                <h3>{renderAppTitle(app)}</h3>
                {app.categories.length > 0 ? renderCategoryChips(app.categories) : (
                  <p className="muted">{app.appUrl}</p>
                )}
                <strong>{app.totalTokens.toLocaleString()} tokens</strong>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="catalog-list apps-ranking-section">
        <div>
          <p className="eyebrow">{t('apps.trending')}</p>
          <h2>{t('apps.trendingTitle')}</h2>
        </div>
        {trendingApps.length === 0 ? (
          renderAppRankingEmpty()
        ) : (
          trendingApps.map((app, index) => (
            <article className="catalog-row ranking-row compact-ranking-row" key={`trending-${app.appUrl}`}>
              <div>
                <p className="eyebrow">#{index + 1}</p>
                <h2>{renderAppTitle(app)}</h2>
                <p className="muted">{app.appUrl}</p>
                {renderAppRankingActions(app)}
                {renderAppRouteAttributionEvidence(app)}
              </div>
              <dl>
                <div>
                  <dt>{t('apps.trendDelta')}</dt>
                  <dd>+{app.trendingDelta.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{t('apps.growth')}</dt>
                  <dd>
                    {app.previousWindowRequests > 0
                      ? `+${Math.round(((app.currentWindowRequests - app.previousWindowRequests) / app.previousWindowRequests) * 100)}%`
                      : t('apps.growthNew')}
                  </dd>
                </div>
                <div>
                  <dt>{t('apps.last7d')}</dt>
                  <dd>{app.currentWindowRequests.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{t('apps.previous7d')}</dt>
                  <dd>{app.previousWindowRequests.toLocaleString()}</dd>
                </div>
              </dl>
            </article>
          ))
        )}
      </section>

      <div className="apps-category-groups">
      {categoryGroups.map((group) => (
        <section className="catalog-list apps-ranking-section apps-category-card" key={group.category}>
          <div className="apps-category-head">
            <h2>
              {t('apps.topCategory')}{' '}
              <button
                className="app-category-link heading"
                onClick={() => updateCategoryFilter(group.category)}
                type="button"
              >
                {group.category}
              </button>
            </h2>
            <button
              className="apps-category-viewall"
              onClick={() => updateCategoryFilter(group.category)}
              type="button"
            >
              {locale.startsWith('zh') ? '查看全部' : 'View all'} →
            </button>
          </div>
          {group.apps.map((app, index) => (
            <article className="catalog-row ranking-row compact-ranking-row" key={`${group.category}-${app.appUrl}`}>
              <div>
                <p className="eyebrow">#{index + 1}</p>
                <h2>{renderAppTitle(app)}</h2>
                <p className="muted">{app.appUrl}</p>
                {renderAppRankingActions(app)}
                {renderAppRouteAttributionEvidence(app)}
              </div>
              <dl>
                <div>
                  <dt>{t('rankings.tokens')}</dt>
                  <dd>{app.totalTokens.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{t('rankings.requests')}</dt>
                  <dd>{app.requests.toLocaleString()}</dd>
                </div>
              </dl>
            </article>
          ))}
        </section>
      ))}
      </div>

      <section className="catalog-list apps-ranking-section">
        <div>
          <p className="eyebrow">{t('common.rankings')}</p>
          <h2>{t('apps.globalRanking')}</h2>
        </div>
        {visibleRankings.length === 0 ? (
          renderAppRankingEmpty()
        ) : (
          <div className="apps-global-grid">
            {pagedRankings.map((app, index) => (
              <article className="catalog-row ranking-row" key={`${app.appUrl}-${index}`}>
                <div>
                  <p className="eyebrow">#{effectiveRankingPage * RANKING_PAGE_SIZE + index + 1}</p>
                  <h2>{renderAppTitle(app)}</h2>
                  <a href={app.appUrl} rel="noreferrer" target="_blank">
                    {app.appUrl}
                  </a>
                  {app.categories.length > 0 ? (
                    renderCategoryChips(app.categories)
                  ) : null}
                  {renderAppRankingActions(app)}
                  {renderAppRouteAttributionEvidence(app)}
                </div>
                <dl>
                  <div>
                    <dt>{t('rankings.requests')}</dt>
                    <dd>{app.requests.toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt>{t('rankings.tokens')}</dt>
                    <dd>{app.totalTokens.toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt>{t('rankings.cost')}</dt>
                    <dd>{formatKnownCostSubtotal(app.totalCostMicroUsd, app.unknownCostRequests, formatUsdFromMicro, t)}</dd>
                  </div>
                  <div>
                    <dt>{t('rankings.lastUsed')}</dt>
                    <dd>{formatTimestamp(app.lastUsedAt)}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        )}
        {rankingPageCount > 1 ? (
          <div className="ranking-pager">
            <button
              type="button"
              disabled={effectiveRankingPage === 0}
              onClick={() => setRankingPage((current) => Math.max(0, current - 1))}
            >
              {t('common.previous')}
            </button>
            <span className="ranking-pager-status">
              {t('apps.pageStatus')
                .replace('{page}', (effectiveRankingPage + 1).toString())
                .replace('{total}', rankingPageCount.toString())}
            </span>
            <button
              type="button"
              disabled={effectiveRankingPage >= rankingPageCount - 1}
              onClick={() => setRankingPage((current) => Math.min(rankingPageCount - 1, current + 1))}
            >
              {t('common.next')}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  )

  function renderAppTitle(app: (typeof rankings)[number]) {
    return app.appId ? (
      <Link to="/apps/$appId" params={{ appId: app.appId }}>
        {app.appTitle}
      </Link>
    ) : (
      <a className="app-external-title-link" href={app.appUrl} rel="noreferrer" target="_blank">
        {app.appTitle}
      </a>
    )
  }

  function renderAppRankingActions(app: (typeof rankings)[number]) {
    const primaryCategory = app.categories[0]
    const discoveryQuery = buildAppRankingDiscoveryQuery(app)
    const topModelRoute = parseAppRankingModelRoute(app.topModel)
    const topModelPlaygroundSearch = app.topModel
      ? createPlaygroundSearch({
          model: app.topModel,
        })
      : null
    const actionLabels = buildAppRankingActionLabels({
      appTitle: app.appTitle,
      locale,
      topModel: app.topModel,
      topProvider: app.topProvider,
    })
    return (
      <div className="app-ranking-actions" aria-label={`${app.appTitle} ranking actions`}>
        {app.appId ? (
          <Link
            className="model-detail-link secondary"
            to="/apps/$appId"
            params={{ appId: app.appId }}
          >
            {locale.startsWith('zh') ? 'App 详情' : 'App profile'}
          </Link>
        ) : null}
        <a className="model-detail-link secondary" href={app.appUrl} rel="noreferrer" target="_blank">
          {locale.startsWith('zh') ? '访问 App' : 'Visit app'}
        </a>
        {primaryCategory ? (
          <button
            className="model-detail-link secondary"
            onClick={() => updateCategoryFilter(primaryCategory)}
            type="button"
          >
            {locale.startsWith('zh') ? '同类 App' : primaryCategory}
          </button>
        ) : null}
        {topModelRoute ? (
          <Link
            aria-label={actionLabels.topModel}
            className="model-detail-link secondary"
            data-app-ranking-top-model="true"
            params={topModelRoute}
            to="/model/$author/$slug"
          >
            {locale.startsWith('zh') ? 'Top 模型' : 'Top model'}
          </Link>
        ) : (
          <Link
            aria-label={actionLabels.modelSearch}
            className="model-detail-link secondary"
            data-app-ranking-model-attribution="unknown"
            data-app-ranking-model-search="true"
            search={{
              ...emptyModelSearch,
              q: discoveryQuery,
            }}
            to="/models"
          >
            {actionLabels.modelUnknown}{' '}
            {locale.startsWith('zh') ? '浏览模型' : 'Browse models'}
          </Link>
        )}
        {app.topProvider ? (
          <Link
            aria-label={actionLabels.topProvider}
            className="model-detail-link secondary"
            data-app-ranking-top-provider="true"
            params={{ provider: app.topProvider }}
            to="/providers/$provider"
          >
            {locale.startsWith('zh') ? 'Top Provider' : 'Top provider'}
          </Link>
        ) : (
          <Link
            aria-label={actionLabels.providerSearch}
            className="model-detail-link secondary"
            data-app-ranking-provider-attribution="unknown"
            data-app-ranking-provider-search="true"
            search={{
              ...emptyProviderSearch,
              q: discoveryQuery,
            }}
            to="/providers"
          >
            {actionLabels.providerUnknown}{' '}
            {locale.startsWith('zh') ? '浏览 Provider' : 'Browse providers'}
          </Link>
        )}
        {topModelPlaygroundSearch ? (
          <Link
            className="model-detail-link secondary"
            data-app-ranking-top-model-playground="true"
            search={topModelPlaygroundSearch}
            to="/playground"
          >
            {t('apps.tryTopModel')}
          </Link>
        ) : null}
        {app.appId ? (
          <Link
            className="model-detail-link secondary"
            data-app-ranking-dataset-row="true"
            hash="dataset-export"
            params={{ appId: app.appId }}
            to="/apps/$appId"
          >
            {locale.startsWith('zh') ? '导出数据' : 'Dataset export'}
          </Link>
        ) : null}
      </div>
    )
  }

  function renderAppRouteAttributionEvidence(app: (typeof rankings)[number]) {
    const modelTokens = Number(app.topModelTokens)
    const providerTokens = Number(app.topProviderTokens)
    const hasModelEvidence = Boolean(app.topModel) && modelTokens > 0
    const hasProviderEvidence = Boolean(app.topProvider) && providerTokens > 0

    if (!hasModelEvidence && !hasProviderEvidence) {
      return null
    }

    return (
      <p className="app-route-attribution-evidence">
        {t('apps.topDimensionsByTokens')}{' '}
        {hasModelEvidence ? (
          <span data-app-ranking-top-model-tokens="true">
            {app.topModel} · {formatCompactTokens(modelTokens)}
          </span>
        ) : null}
        {hasModelEvidence && hasProviderEvidence ? <span aria-hidden="true"> / </span> : null}
        {hasProviderEvidence ? (
          <span data-app-ranking-top-provider-tokens="true">
            {app.topProvider} · {formatCompactTokens(providerTokens)}
          </span>
        ) : null}
      </p>
    )
  }

  function renderAppRankingEmpty() {
    return (
      <article className="catalog-empty">
        <p className="eyebrow">{t('apps.noRankingsEyebrow')}</p>
        <h2>{t('apps.noRankings')}</h2>
        <p className="muted">{t('apps.noRankingsSubtitle')}</p>
        <div className="home-actions">
          <button className="button-link" onClick={clearAppFilters} type="button">
            {t('apps.clearFilters')}
          </button>
          <Link className="button-link secondary" search={emptyPlaygroundSearch} to="/playground">
            {t('common.playground')}
          </Link>
          <Link className="button-link secondary" to="/docs">
            {t('common.docs')}
          </Link>
        </div>
      </article>
    )
  }

  function renderCategoryChips(categories: Array<string>) {
    return (
      <div className="app-category-list">
        {categories.map((category) => (
          <button
            className="app-category-link"
            key={category}
            onClick={() => updateCategoryFilter(category)}
            type="button"
          >
            {category}
          </button>
        ))}
      </div>
    )
  }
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

function buildAppRankingDiscoveryQuery(app: {
  appTitle: string
  appUrl: string
  categories: Array<string>
}) {
  const fallback = app.categories[0] ?? app.appTitle
  const normalizedTitle = app.appTitle.replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim()
  return (normalizedTitle || fallback || app.appUrl).slice(0, 80)
}

function parseAppRankingModelRoute(modelId: string | null | undefined) {
  if (!modelId) return null

  const [author, ...slugParts] = modelId.split('/')
  const slug = slugParts.join('/')
  if (!author || !slug || slug.includes('/')) return null

  return { author, slug }
}

export function buildAppRankingActionLabels(input: {
  appTitle: string
  locale: string
  topModel: string | null | undefined
  topProvider: string | null | undefined
}) {
  const chinese = input.locale.startsWith('zh')

  return {
    modelSearch: chinese
      ? `${input.appTitle}：模型归因未知，浏览模型`
      : `${input.appTitle}: model attribution unknown, browse models`,
    modelUnknown: chinese ? '模型归因未知。' : 'Model attribution unknown.',
    providerSearch: chinese
      ? `${input.appTitle}：Provider 归因未知，浏览 Provider`
      : `${input.appTitle}: provider attribution unknown, browse providers`,
    providerUnknown: chinese ? 'Provider 归因未知。' : 'Provider attribution unknown.',
    topModel: chinese
      ? `${input.appTitle}的 Top 模型：${input.topModel ?? '未知'}`
      : `${input.appTitle} top model: ${input.topModel ?? 'unknown'}`,
    topProvider: chinese
      ? `${input.appTitle}的 Top Provider：${input.topProvider ?? '未知'}`
      : `${input.appTitle} top provider: ${input.topProvider ?? 'unknown'}`,
  }
}

const appSearchExamples = ['coding', 'productivity', 'research', 'agents']

const appRankingsDatasetParameters = [
  {
    en: 'Filter by marketplace category such as coding, creative, productivity, or entertainment.',
    name: 'category',
    zh: '按 marketplace 大类过滤，例如 coding、creative、productivity、entertainment。',
  },
  {
    en: 'Filter by subcategory such as cli-agent, ide-extension, image-gen, or general-chat.',
    name: 'subcategory',
    zh: '按子类过滤，例如 cli-agent、ide-extension、image-gen、general-chat。',
  },
  {
    en: 'Use popular for current token volume or trending for positive growth over the previous three equal windows.',
    name: 'sort',
    zh: 'popular 按当前 Token 总量排序；trending 按当前窗口相对前三个等长窗口平均值的正增长排序。',
  },
  {
    en: 'Choose a UTC date window with start_date and end_date in YYYY-MM-DD format.',
    name: 'start_date / end_date',
    zh: '用 YYYY-MM-DD 格式选择 UTC 日期窗口。',
  },
  {
    en: 'Page through ranked apps with limit 1-100 and offset 0-100.',
    name: 'limit / offset',
    zh: '用 limit 1-100 与 offset 0-100 分页浏览榜单。',
  },
  {
    en: 'Export as json, csv, or jsonl with dataset metadata response headers.',
    name: 'format',
    zh: '支持 json、csv、jsonl，并通过响应头返回 dataset metadata。',
  },
]

function buildCategoryOptions(apps: Array<{ categories: Array<string> }>) {
  return Array.from(new Set(apps.flatMap((app) => app.categories))).sort((left, right) =>
    left.localeCompare(right),
  )
}

function parseAppQuerySearch(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0
    ? value.slice(0, 120)
    : undefined
}

function parseAppCategorySearch(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0
    ? value.slice(0, 80)
    : undefined
}

function syncAppSearch(filters: { category: string; q: string }) {
  if (typeof window === 'undefined') {
    return
  }

  const url = new URL(window.location.href)
  const normalized = {
    category: filters.category === 'all' ? undefined : filters.category,
    q: filters.q.trim() || undefined,
  }

  // Keep public app discovery shareable without reloading while users search
  // domains, agents, and categories from the OpenRouter-style directory.
  for (const [key, value] of Object.entries(normalized)) {
    if (value) {
      url.searchParams.set(key, value)
    } else {
      url.searchParams.delete(key)
    }
  }

  window.history.replaceState(window.history.state, '', url)
}

function buildTrendingApps<
  T extends {
    currentWindowRequests: number
    previousWindowRequests: number
    requests: number
  },
>(apps: Array<T>) {
  return apps
    .map((app) => ({
      ...app,
      trendingDelta: Math.max(0, app.currentWindowRequests - app.previousWindowRequests),
    }))
    .filter((app) => app.currentWindowRequests > 0)
    .sort((left, right) => {
      // Growth is primary; total recent usage is the tie-breaker so brand-new
      // tiny apps do not jump above established apps with the same delta.
      return (
        right.trendingDelta - left.trendingDelta ||
        right.currentWindowRequests - left.currentWindowRequests ||
        right.requests - left.requests
      )
    })
    .slice(0, 5)
}

function buildCategoryGroups<T extends { categories: Array<string> }>(apps: Array<T>) {
  const grouped = new Map<string, Array<T>>()

  for (const app of apps) {
    for (const category of app.categories) {
      const current = grouped.get(category) ?? []
      current.push(app)
      grouped.set(category, current)
    }
  }

  // Keep the discovery page compact: show the largest categories first and only
  // the top few apps in each section, mirroring OpenRouter's curated slices.
  return Array.from(grouped.entries())
    .map(([category, categoryApps]) => ({
      apps: categoryApps.slice(0, 5),
      category,
      size: categoryApps.length,
    }))
    .sort((left, right) => right.size - left.size || left.category.localeCompare(right.category))
    .slice(0, 4)
}
