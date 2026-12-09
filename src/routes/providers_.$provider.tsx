import { createFileRoute, Link } from '@tanstack/react-router'

import { listGatewayModelEndpointRows } from '#/lib/ai/model-endpoints'
import { gatewayModels, getModelPath } from '#/lib/ai/models'
import { gatewayProviders } from '#/lib/ai/providers'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  createPlaygroundSearch,
  emptyModelSearch,
  emptyProviderSearch,
} from '#/lib/public-route-search'

export const Route = createFileRoute('/providers_/$provider')({
  head: ({ params }) => {
    const canonicalPath = `/providers/${params.provider}`
    const provider = gatewayProviders.find((item) => item.id === params.provider)
    const title = provider ? `${provider.name} — WheelRouter Provider` : 'WheelRouter Provider'
    const description = provider
      ? provider.description
      : 'Provider profile on WheelRouter: models, capabilities, data policy, and regions.'

    return {
      links: [
        { href: canonicalPath, rel: 'canonical' },
        ...createLocaleAlternateLinks(canonicalPath),
      ],
      meta: [
        { title },
        { name: 'description', content: description },
        { property: 'og:title', content: title },
        { property: 'og:description', content: description },
        { property: 'og:type', content: 'profile' },
      ],
    }
  },
  component: ProviderDetailPage,
})

function ProviderDetailPage() {
  const { t } = useI18n()
  const { provider: providerId } = Route.useParams()
  const provider = gatewayProviders.find((item) => item.id === providerId)

  if (!provider) {
    return (
      <main className="content-page">
        <section className="model-detail-hero">
          <div>
            <p className="eyebrow">{t('providerDetail.notFoundEyebrow')}</p>
            <h1>{t('providerDetail.notFoundTitle')}</h1>
            <div className="home-actions hero-compact-actions">
              <Link className="button-link secondary" search={emptyProviderSearch} to="/providers">
                {t('common.providers')}
              </Link>
            </div>
          </div>
        </section>
      </main>
    )
  }

  const models = gatewayModels.filter((model) => model.provider === provider.id)
  const endpointRows = models.flatMap((model) =>
    listGatewayModelEndpointRows(model, { provider: provider.id }).map((endpoint) => ({
      endpoint,
      model,
    })),
  )
  const endpointSummary = summarizeProviderEndpoints(endpointRows.map((row) => row.endpoint))
  const featureFlags: Array<{ key: string; on: boolean }> = [
    { key: 'streaming', on: provider.features.streaming },
    { key: 'tools', on: provider.features.tools },
    { key: 'structuredOutputs', on: provider.features.structuredOutputs },
    { key: 'byok', on: provider.features.byok },
    { key: 'zeroDataRetention', on: provider.features.zeroDataRetention },
    { key: 'implicitCaching', on: provider.features.implicitCaching },
  ]
  const activeFeatures = featureFlags.filter((flag) => flag.on)

  return (
    <main className="content-page">
      <section className="model-detail-hero">
        <div>
          <p className="eyebrow">{t('common.providers')}</p>
          <h1>{provider.name}</h1>
          <p className="muted">{provider.description}</p>
          <div className="home-actions hero-compact-actions">
            <Link className="button-link secondary" search={emptyProviderSearch} to="/providers">
              {t('common.providers')}
            </Link>
            <Link className="button-link secondary" search={emptyModelSearch} to="/models">
              {t('common.models')}
            </Link>
          </div>
        </div>
        <dl className="provider-detail-meta">
          <div>
            <dt>{t('providerDetail.models')}</dt>
            <dd>{models.length}</dd>
          </div>
          <div>
            <dt>{t('providerDetail.dataPolicy')}</dt>
            <dd>{t(`providerDetail.dataPolicy.${provider.dataPolicy}`)}</dd>
          </div>
          <div>
            <dt>{t('providerDetail.regions')}</dt>
            <dd>{provider.regions.length > 0 ? provider.regions.join(', ') : '—'}</dd>
          </div>
          <div>
            <dt>{t('providerDetail.endpoints')}</dt>
            <dd>{endpointSummary.total}</dd>
          </div>
          <div>
            <dt>{t('providerDetail.bestLatency')}</dt>
            <dd>{formatLatencySeconds(endpointSummary.bestLatencyP50)}</dd>
          </div>
        </dl>
      </section>

      <section className="provider-detail-endpoint-summary" data-provider-detail-endpoints="true">
        <article>
          <span>{t('providerDetail.availableEndpoints')}</span>
          <strong>
            {endpointSummary.configured}/{endpointSummary.total}
          </strong>
          <p>
            <span data-provider-observed-available="true">
              {endpointSummary.observedAvailable}{' '}
              {t('providerDetail.observedAvailable')}
            </span>
            {' · '}
            <span data-provider-observed-unavailable="true">
              {endpointSummary.observedUnavailable}{' '}
              {t('providerDetail.observedUnavailable')}
            </span>
            {' · '}
            <span data-provider-sample-insufficient="true">
              {endpointSummary.sampleInsufficient}{' '}
              {t('providerDetail.sampleInsufficient')}
            </span>
          </p>
        </article>
        <article>
          <span>{t('providerDetail.lowestInput')}</span>
          <strong>{formatUsdPerMillion(endpointSummary.lowestInput)}</strong>
          <p>{t('providerDetail.lowestInputBody')}</p>
        </article>
        <article>
          <span>{t('providerDetail.lowestOutput')}</span>
          <strong>{formatUsdPerMillion(endpointSummary.lowestOutput)}</strong>
          <p>{t('providerDetail.lowestOutputBody')}</p>
        </article>
        <article>
          <span>{t('providerDetail.routingPolicies')}</span>
          <strong>{endpointSummary.sharedCredits}/{endpointSummary.byok}/{endpointSummary.zdr}</strong>
          <p>{t('providerDetail.routingPoliciesBody')}</p>
        </article>
      </section>

      <section className="provider-detail-section">
        <h2>{t('providerDetail.capabilities')}</h2>
        <div className="provider-detail-features">
          {activeFeatures.length === 0 ? (
            <span className="muted">—</span>
          ) : (
            activeFeatures.map((flag) => (
              <span className="provider-feature-badge" key={flag.key}>
                {t(`providerDetail.feature.${flag.key}`)}
              </span>
            ))
          )}
        </div>
      </section>

      <section className="provider-detail-section">
        <div className="provider-detail-heading-row">
          <h2>{t('providerDetail.endpointMatrix')}</h2>
          <a className="model-detail-link secondary" href="/api/v1/providers">
            {t('providerDetail.providersApi')}
          </a>
        </div>
        {endpointRows.length === 0 ? (
          <p className="muted">{t('providerDetail.noEndpoints')}</p>
        ) : (
          <div className="provider-endpoint-table" data-provider-endpoint-matrix="true">
            {endpointRows.map(({ endpoint, model }) => (
              <article key={endpoint.id}>
                <div>
                  <Link className="model-detail-link" to={getModelPath(model)}>
                    {model.name}
                  </Link>
                  <code>{endpoint.upstream_model}</code>
                </div>
                <dl>
                  <div>
                    <dt>{t('modelDetail.price')}</dt>
                    <dd>
                      {formatUsdPerMillion(endpoint.pricing.input_per_million_usd)} /{' '}
                      {formatUsdPerMillion(endpoint.pricing.output_per_million_usd)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('modelDetail.latency')}</dt>
                    <dd>{formatLatencySeconds(endpoint.latency_last_30m.p50)}</dd>
                  </div>
                  <div>
                    <dt>{t('modelDetail.privacy')}</dt>
                    <dd>{endpoint.zero_data_retention ? t('modelDetail.zdrReady') : t('modelDetail.standardRetention')}</dd>
                  </div>
                  <div>
                    <dt>{t('modelDetail.billing')}</dt>
                    <dd>{endpoint.shared_credits ? t('modelDetail.sharedCredits') : t('modelDetail.directBilling')}</dd>
                  </div>
                </dl>
                <div className="provider-endpoint-actions">
                  <Link
                    className="model-detail-link"
                    search={createPlaygroundSearch({
                      model: model.id,
                      providerOnly: provider.id,
                    })}
                    to="/playground"
                  >
                    {t('common.playground')}
                  </Link>
                  <a className="model-detail-link secondary" href={`/api/v1/models/${model.id}/endpoints?provider=${provider.id}`}>
                    {t('modelDetail.endpointJson')}
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="catalog-list">
        <h2>{t('providerDetail.modelsTitle')}</h2>
        {models.length === 0 ? (
          <p className="muted">{t('providerDetail.noModels')}</p>
        ) : (
          models.map((model) => (
            <Link className="catalog-row ranking-row" key={model.id} to={getModelPath(model)}>
              <div>
                <h2>{model.name}</h2>
                <code>{model.id}</code>
              </div>
              <dl>
                <div>
                  <dt>{t('models.input')}</dt>
                  <dd>${model.pricing.inputPerMillionUsd}/M</dd>
                </div>
                <div>
                  <dt>{t('models.output')}</dt>
                  <dd>${model.pricing.outputPerMillionUsd}/M</dd>
                </div>
                <div>
                  <dt>{t('models.context')}</dt>
                  <dd>{model.capabilities.contextWindow.toLocaleString()}</dd>
                </div>
              </dl>
            </Link>
          ))
        )}
      </section>
    </main>
  )
}

type ProviderEndpointRow = ReturnType<typeof listGatewayModelEndpointRows>[number]

export function summarizeProviderEndpoints(endpoints: Array<ProviderEndpointRow>) {
  const configured = endpoints.filter((endpoint) => endpoint.status === 0)
  const observedAvailable = configured.filter(
    (endpoint) => endpoint.telemetry_status === 'observed',
  )
  const observedUnavailable = endpoints.filter(
    (endpoint) =>
      endpoint.status !== 0 && endpoint.telemetry_status === 'observed',
  )
  const sampleInsufficient = endpoints.filter(
    (endpoint) => endpoint.telemetry_status === 'sample_insufficient',
  )

  return {
    bestLatencyP50: minOrNull(
      observedAvailable.map((endpoint) => endpoint.latency_last_30m.p50),
    ),
    byok: endpoints.filter((endpoint) => endpoint.byok).length,
    configured: configured.length,
    lowestInput: minOrNull(endpoints.map((endpoint) => endpoint.pricing.input_per_million_usd)),
    lowestOutput: minOrNull(endpoints.map((endpoint) => endpoint.pricing.output_per_million_usd)),
    observedAvailable: observedAvailable.length,
    observedUnavailable: observedUnavailable.length,
    sampleInsufficient: sampleInsufficient.length,
    sharedCredits: endpoints.filter((endpoint) => endpoint.shared_credits).length,
    total: endpoints.length,
    zdr: endpoints.filter((endpoint) => endpoint.zero_data_retention).length,
  }
}

function minOrNull(values: Array<number | null | undefined>) {
  const finiteValues = values.filter(
    (value): value is number =>
      typeof value === 'number' && Number.isFinite(value),
  )
  return finiteValues.length > 0 ? Math.min(...finiteValues) : null
}

function formatLatencySeconds(value: number | null) {
  return value === null ? '—' : `${value.toFixed(2)}s`
}

function formatUsdPerMillion(value: number | null) {
  return value === null ? '—' : `$${value}/M`
}
