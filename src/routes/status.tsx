import { createFileRoute, Link } from '@tanstack/react-router'
import { Bell, Check, CircleCheck } from 'lucide-react'

import { DatasetExportActions } from '#/components/dataset-export-actions'
import { gatewayProviders } from '#/lib/ai/providers'
import { formatTimestamp } from '#/lib/format-datetime'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  buildPublicStatusSummary,
  type PublicProviderIncident,
  type PublicProviderStatus,
  type PublicStatusSeverity,
} from '#/lib/public-status-summary'
import { emptyModelSearch, emptyProviderSearch } from '#/lib/public-route-search'
import { listProviderIncidents, listProviderStatus } from '#/lib/usage'

export const Route = createFileRoute('/status')({
  head: () => ({
    links: [
      {
        href: '/status',
        rel: 'canonical',
      },
      ...createLocaleAlternateLinks('/status'),
      {
        href: '/api/status',
        rel: 'alternate',
        title: 'WheelRouter Status JSON',
        type: 'application/json',
      },
      {
        href: '/api/status/rss',
        rel: 'alternate',
        title: 'WheelRouter Status RSS',
        type: 'application/rss+xml',
      },
      {
        href: '/api/v1/providers',
        rel: 'alternate',
        title: 'WheelRouter Provider Discovery JSON',
        type: 'application/json',
      },
      {
        href: '/datasets/providers-daily',
        rel: 'alternate',
        title: 'WheelRouter Provider Status Dataset',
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
        title: 'WheelRouter Status',
      },
      {
        name: 'description',
        content:
          'Public provider availability, incident history, and machine-readable status feeds.',
      },
      {
        property: 'og:title',
        content: 'WheelRouter Status',
      },
      {
        property: 'og:description',
        content:
          'Provider availability, incident history, JSON/RSS feeds, and no-store status freshness.',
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
          '@type': 'WebPage',
          description:
            'Public provider availability, incident history, and machine-readable JSON/RSS status feeds.',
          isPartOf: {
            '@type': 'WebSite',
            name: 'WheelRouter',
          },
          mainEntity: {
            '@type': 'WebAPI',
            name: 'WheelRouter Status API',
            url: '/api/status',
          },
          name: 'WheelRouter Status',
          url: '/status',
        }),
      },
    ],
  }),
  beforeLoad: async () => {
    const [providers, persistedIncidents] = await Promise.all([
      listProviderStatus(),
      listProviderIncidents(),
    ])

    return {
      persistedIncidents,
      providers,
    }
  },
  component: StatusPage,
})

function StatusPage() {
  const { persistedIncidents, providers } = Route.useRouteContext()
  const { t } = useI18n()
  const summary = buildPublicStatusSummary(providers, persistedIncidents)
  const providerProfiles = new Map(gatewayProviders.map((provider) => [provider.id, provider]))
  const incidents = buildRecentIncidents(
    providers,
    providerProfiles,
    persistedIncidents,
    t,
  )

  return (
    <main className="status-reference-page">
      <nav className="status-page-nav" aria-label={t('status.machineReadable')}><a href="#system-status">{t('common.status')}</a><a href="#incidents">{t('status.incidents')}</a><a className="status-subscribe" href="/api/status/rss"><Bell size={17} />{t('status.rssFeed')}</a></nav>
      <section className={`status-reference-hero ${summary.systemStatus}`}>
        <span><CircleCheck /></span>
        <h1>{t(`status.system.${summary.systemStatus}`)}</h1>
        <p>{t(`status.system.${summary.systemStatus}.body`)}</p>
      </section>

      <section className="status-system-window" id="system-status">
        <header><h2>{t('status.system')}</h2><span>{summary.totalProviders} {t('status.providersTracked').toLocaleLowerCase()}</span></header>
        {providers.length === 0 ? <div className="status-reference-empty"><h3>{t('status.emptyTitle')}</h3><p>{t('status.emptyBody')}</p></div> : <div className="status-service-list">
          {providers.map(provider => <article key={provider.provider}>
            <div className="status-service-heading"><div><Link className="provider-discovery-link inline" search={providerSearchForStatusProvider(provider.provider)} to="/providers"><strong>{providerProfiles.get(provider.provider)?.name ?? provider.provider}</strong></Link><small>{provider.requests.toLocaleString()} {t('rankings.requests').toLocaleLowerCase()} · {(provider.errorRate * 100).toFixed(1)}% {t('rankings.errorRate').toLocaleLowerCase()}</small></div><span className={`status-pill compact ${provider.status}`}><Check size={14}/>{t(`status.${provider.status}`)}</span></div>
            <StatusSampleBars status={provider.status} />
          </article>)}
        </div>}
      </section>

      <section className="status-incident-panel status-reference-incidents" id="incidents">
        <div>
          <p className="eyebrow">{t('status.incidents')}</p>
          <h2>{t('status.incidentsTitle')}</h2>
        </div>
        <div className="status-incident-list">
          {incidents.map((incident) => (
            <article key={`${incident.provider}-${incident.title}`}>
              <span className={`status-pill compact ${incident.severity}`}>
                {t(`status.${incident.severity}`)}
              </span>
              <div>
                <strong>{incident.title}</strong>
                <p>{incident.body}</p>
                {incident.startedAt ? (
                  <small className="status-incident-meta">
                    {formatIncidentTimeline(incident, t)}
                  </small>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="status-monitoring-panel status-reference-monitoring" aria-label={t('status.monitoringLabel')}>
        <div><p className="eyebrow">{t('status.monitoringEyebrow')}</p><h2>{t('status.monitoringTitle')}</h2><p className="muted">{t('status.monitoringBody')}</p></div>
        <div className="status-monitoring-grid">{statusMonitoringChecks(t).map(check => <article key={check.title}><strong>{check.title}</strong><p>{check.body}</p><code>{check.endpoint}</code></article>)}</div>
        <p className="muted">{t('status.machineReadableBody')}</p>
        <div className="status-machine-links" aria-label={t('status.machineReadable')}><a href="/api/status">{t('status.jsonFeed')}</a><a href="/api/status/rss">{t('status.rssFeed')}</a><a href="/api/v1/providers">{t('status.providersJson')}</a><a href="/api/v1/status/incidents">{t('status.incidentsApi')}</a><a href="/openapi.json">OpenAPI JSON</a><a href="/openapi.yaml">OpenAPI YAML</a></div>
        <div className="status-machine-links">
          <Link search={emptyProviderSearch} to="/providers">{t('common.providers')}</Link>
          <Link search={emptyModelSearch} to="/models">{t('common.models')}</Link>
          <Link to="/datasets">{t('common.datasets')}</Link>
          <Link to="/pricing">{t('common.pricing')}</Link>
        </div>
        <DatasetExportActions endpoint="/datasets/providers-daily" limit={20} />
      </section>
    </main>
  )
}

function providerSearchForStatusProvider(provider: string) {
  return {
    ...emptyProviderSearch,
    q: provider,
  }
}

function StatusSampleBars({ status }: { status: PublicProviderStatus['status'] }) {
  return <div className="status-sample-bars" aria-hidden="true">{Array.from({ length: 36 }, (_, index) => <i className={index < 35 ? 'unknown' : status} key={index} />)}</div>
}

function statusMonitoringChecks(t: (key: string) => string) {
  // Keep public operations docs close to the live page. External monitors
  // should be able to discover the canonical JSON/RSS/API endpoints without
  // reverse-engineering browser markup.
  return [
    {
      body: t('status.monitoringJsonBody'),
      endpoint: 'GET /api/status',
      title: t('status.monitoringJson'),
    },
    {
      body: t('status.monitoringRssBody'),
      endpoint: 'GET /api/status/rss',
      title: t('status.monitoringRss'),
    },
    {
      body: t('status.monitoringIncidentsBody'),
      endpoint: 'GET /api/v1/status/incidents',
      title: t('status.monitoringIncidents'),
    },
  ] as const
}

function buildRecentIncidents(
  providers: Array<PublicProviderStatus>,
  providerProfiles: Map<string, (typeof gatewayProviders)[number]>,
  persistedIncidents: Array<PublicProviderIncident>,
  t: (key: string) => string,
) {
  // Persisted incidents are the source of truth once an operator records one;
  // derived events keep the public page useful before the incident workflow lands.
  if (persistedIncidents.length > 0) {
    return persistedIncidents.map((incident) => ({
      body: incident.body,
      provider: incident.provider,
      resolvedAt: incident.resolvedAt,
      severity: incident.severity,
      startedAt: incident.startedAt,
      title: incident.title,
    }))
  }

  const activeIncidents = providers
    .filter((provider) => provider.status === 'degraded' || provider.status === 'slow')
    .map((provider) => {
      const providerName = providerProfiles.get(provider.provider)?.name ?? provider.provider

      return {
        body:
          provider.status === 'degraded'
            ? `${providerName} ${t('status.incident.degradedBody')}`
            : `${providerName} ${t('status.incident.slowBody')}`,
        provider: provider.provider,
        resolvedAt: null,
        severity: provider.status as PublicStatusSeverity,
        startedAt: null,
        title: `${providerName} ${t(`status.${provider.status}`)}`,
      }
    })

  if (activeIncidents.length > 0) {
    return activeIncidents
  }

  // Until a dedicated incident table exists, derive the public incident feed from
  // traffic health. This keeps status honest without inventing outage history.
  return [
    {
      body: t('status.incident.noneBody'),
      provider: 'gateway',
      resolvedAt: null,
      severity: 'healthy' as PublicStatusSeverity,
      startedAt: null,
      title: t('status.incident.noneTitle'),
    },
  ]
}

function formatIncidentTimeline(
  incident: {
    resolvedAt: string | null
    startedAt: string | null
  },
  t: (key: string) => string,
) {
  const startedAt = incident.startedAt
    ? formatTimestamp(incident.startedAt)
    : t('status.unknown')

  if (!incident.resolvedAt) {
    return `${t('status.incident.started')} ${startedAt} · ${t('status.incident.active')}`
  }

  return `${t('status.incident.started')} ${startedAt} · ${t(
    'status.incident.resolved',
  )} ${formatTimestamp(incident.resolvedAt)}`
}
