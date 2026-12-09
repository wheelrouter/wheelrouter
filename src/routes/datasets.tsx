import { createFileRoute, Link } from '@tanstack/react-router'

import { DatasetExportActions } from '#/components/dataset-export-actions'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  emptyAppsSearch,
  emptyExamplesSearch,
  emptyProviderSearch,
  emptyRankingSearch,
} from '#/lib/public-route-search'

export const Route = createFileRoute('/datasets')({
  head: () => ({
    links: [
      { rel: 'canonical', href: '/datasets' },
      ...createLocaleAlternateLinks('/datasets'),
      ...datasetCards.map((dataset) => ({
        rel: 'alternate',
        type: 'application/json',
        href: dataset.path,
        title: dataset.label,
      })),
      {
        rel: 'alternate',
        type: 'application/json',
        href: '/openapi.json',
        title: 'Dataset API contract',
      },
      {
        rel: 'alternate',
        type: 'application/yaml',
        href: '/openapi.yaml',
        title: 'Dataset API contract YAML',
      },
    ],
    meta: [
      { title: 'WheelRouter Public Datasets' },
      {
        name: 'description',
        content:
          'Authenticated OpenRouter-style datasets for model rankings, provider performance, public app discovery, and app ranking attribution.',
      },
      { property: 'og:title', content: 'WheelRouter Public Datasets' },
      {
        property: 'og:description',
        content:
          'Download model, provider, and app ranking datasets in JSON, CSV, or JSONL with quota and citation headers.',
      },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: '/datasets' },
      { name: 'twitter:card', content: 'summary' },
      { name: 'twitter:title', content: 'WheelRouter Public Datasets' },
      {
        name: 'twitter:description',
        content:
          'Machine-readable rankings and ecosystem datasets for OpenAI-compatible routing.',
      },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'DataCatalog',
          name: 'WheelRouter Public Datasets',
          url: '/datasets',
          description:
            'Authenticated OpenRouter-style datasets for model rankings, provider performance, public app discovery, and app ranking attribution.',
          dataset: datasetCards.map((dataset) => ({
            '@type': 'Dataset',
            name: dataset.label,
            description: dataset.description,
            url: dataset.path,
            distribution: [
              {
                '@type': 'DataDownload',
                encodingFormat: 'application/json',
                contentUrl: dataset.path,
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'text/csv',
                contentUrl: `${dataset.path}?format=csv`,
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'application/x-ndjson',
                contentUrl: `${dataset.path}?format=jsonl`,
              },
            ],
          })),
        }),
      },
    ],
  }),
  component: DatasetsPage,
})

const datasetCards = [
  {
    description:
      'Daily ranked model usage, token, request, latency, and estimated cost rows.',
    label: 'Model rankings daily',
    path: '/datasets/rankings-daily',
    titleKey: 'datasets.rankingsTitle',
    bodyKey: 'datasets.rankingsBody',
    relatedLabelKey: 'common.rankings',
    relatedTo: '/rankings',
    sample: `[
  {
    "date": "2026-05-27",
    "model_permaslug": "openai/gpt-4.1-mini",
    "total_tokens": "128000"
  },
  {
    "date": "2026-05-27",
    "model_permaslug": "other",
    "total_tokens": "0"
  }
]`,
  },
  {
    description:
      'Daily provider traffic, error, token, and latency aggregates for routing decisions.',
    label: 'Providers daily',
    path: '/datasets/providers-daily',
    titleKey: 'datasets.providersTitle',
    bodyKey: 'datasets.providersBody',
    relatedLabelKey: 'common.providers',
    relatedTo: '/providers',
    sample: `{
  "date": "2026-05-27",
  "provider": "openai",
  "requests": "42",
  "errors": "0",
  "total_tokens": "128000",
  "avg_latency_ms": "842"
}`,
  },
  {
    description:
      'Ranked public apps with token-weighted top model/provider attribution and filterable marketplace metadata.',
    label: 'App rankings',
    path: '/datasets/app-rankings',
    titleKey: 'datasets.appRankingsTitle',
    bodyKey: 'datasets.appRankingsBody',
    relatedLabelKey: 'common.apps',
    relatedTo: '/apps',
    sample: `{
  "rank": 1,
  "app_name": "Your App",
  "app_url": "https://your-app.example/",
  "top_model": "openai/gpt-4.1-mini",
  "top_model_tokens": "128000",
  "top_provider": "openai",
  "top_provider_tokens": "128000"
}`,
  },
  {
    description:
      'Daily public app attribution rows for OpenRouter-style ecosystem discovery.',
    label: 'Apps daily',
    path: '/datasets/apps-daily',
    titleKey: 'datasets.appsTitle',
    bodyKey: 'datasets.appsBody',
    relatedLabelKey: 'common.apps',
    relatedTo: '/apps',
    sample: `{
  "date": "2026-05-27",
  "app_url": "https://your-app.example/",
  "app_title": "Your App",
  "requests": "42",
  "total_tokens": "128000"
}`,
  },
] as const

function DatasetsPage() {
  const { t } = useI18n()

  return (
    <main className="docs-page datasets-page">
      <section className="docs-hero">
        <p className="eyebrow">{t('datasets.eyebrow')}</p>
        <h1>{t('datasets.title')}</h1>
        <p className="muted">{t('datasets.subtitle')}</p>
        <div className="home-actions">
          <Link className="button-link" to="/api-reference">
            {t('common.apiReference')}
          </Link>
          <Link className="button-link secondary" to="/docs">
            {t('common.docs')}
          </Link>
          <Link className="button-link secondary" search={emptyExamplesSearch} to="/examples">
            {t('common.examples')}
          </Link>
          <Link className="button-link secondary" to="/sdk">
            {t('common.sdk')}
          </Link>
          <Link className="button-link secondary" search={emptyRankingSearch} to="/rankings">
            {t('common.rankings')}
          </Link>
          <Link className="button-link secondary" search={emptyProviderSearch} to="/providers">
            {t('common.providers')}
          </Link>
          <Link className="button-link secondary" search={emptyAppsSearch} to="/apps">
            {t('common.apps')}
          </Link>
          <Link className="button-link secondary" to="/status">
            {t('common.status')}
          </Link>
          <a className="button-link secondary" href="/openapi.json">
            OpenAPI
          </a>
        </div>
      </section>

      <section className="docs-quickstart">
        <article>
          <span>1</span>
          <h2>{t('datasets.authTitle')}</h2>
          <p>{t('datasets.authBody')}</p>
        </article>
        <article>
          <span>2</span>
          <h2>{t('datasets.windowTitle')}</h2>
          <p>{t('datasets.windowBody')}</p>
        </article>
        <article>
          <span>3</span>
          <h2>{t('datasets.quotaTitle')}</h2>
          <p>{t('datasets.quotaBody')}</p>
        </article>
      </section>

      <section className="docs-grid">
        {datasetCards.map((dataset) => (
          <article
            className="api-reference-endpoint"
            id={dataset.path.slice('/datasets/'.length)}
            key={dataset.path}
          >
            <div className="endpoint-heading">
              <span>GET</span>
              <code>{dataset.path}</code>
            </div>
            <h2>{t(dataset.titleKey)}</h2>
            <p className="muted">{t(dataset.bodyKey)}</p>
            <pre className="code-sample">
              <code>{dataset.sample}</code>
            </pre>
            {renderDatasetDownloadLinks(dataset, t)}
            {renderDatasetRelatedLink(dataset, t)}
          </article>
        ))}

        <article className="docs-wide">
          <h2>{t('datasets.headersTitle')}</h2>
          <ul>
            <li>`x-dataset-ratelimit-limit` / `x-dataset-ratelimit-remaining`</li>
            <li>`x-dataset-ratelimit-reset`</li>
            <li>`x-dataset-daily-limit` / `x-dataset-daily-remaining`</li>
          </ul>
        </article>

        <article className="docs-wide">
          <h2>{t('datasets.errorsTitle')}</h2>
          <p>{t('datasets.errorsBody')}</p>
          <ul>
            <li>
              <code>format</code> - <code>invalid_request_error</code>
            </li>
            <li>
              <code>limit</code> - <code>invalid_request_error</code>
            </li>
            <li>
              <code>start_date</code> / <code>end_date</code> -{' '}
              <code>invalid_request_error</code>
            </li>
          </ul>
        </article>
      </section>
    </main>
  )
}

type DatasetCard = (typeof datasetCards)[number]

function renderDatasetDownloadLinks(dataset: DatasetCard, t: (key: string) => string) {
  return (
    <div className="dataset-format-links" aria-label={t('datasets.formats')}>
      <DatasetExportActions
        endpoint={dataset.path}
        jsonl
        limit={20}
        showNavigation={false}
      />
    </div>
  )
}

function renderDatasetRelatedLink(dataset: DatasetCard, t: (key: string) => string) {
  if (dataset.relatedTo === '/rankings') {
    return (
      <Link className="button-link secondary" search={emptyRankingSearch} to="/rankings">
        {t(dataset.relatedLabelKey)}
      </Link>
    )
  }

  if (dataset.relatedTo === '/providers') {
    return (
      <Link className="button-link secondary" search={emptyProviderSearch} to="/providers">
        {t(dataset.relatedLabelKey)}
      </Link>
    )
  }

  return (
    <Link className="button-link secondary" search={emptyAppsSearch} to="/apps">
      {t(dataset.relatedLabelKey)}
    </Link>
  )
}
