import { createFileRoute, Link } from '@tanstack/react-router'
import {
  Activity,
  BarChart3,
  Database,
  LineChart,
  Network,
  ShieldCheck,
} from 'lucide-react'

import { gatewayModels } from '#/lib/ai/models'
import { gatewayProviders } from '#/lib/ai/providers'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  emptyModelSearch,
  emptyProviderSearch,
  emptyRankingSearch,
} from '#/lib/public-route-search'

export const Route = createFileRoute('/state-of-ai')({
  head: () => ({
    links: [
      { href: '/state-of-ai', rel: 'canonical' },
      ...createLocaleAlternateLinks('/state-of-ai'),
      { href: '/rankings', rel: 'related' },
      { href: '/models', rel: 'related' },
      { href: '/providers', rel: 'related' },
      { href: '/data', rel: 'related' },
      { href: '/datasets/rankings-daily', rel: 'alternate', type: 'application/json' },
    ],
    meta: [
      { title: 'WheelRouter State of AI' },
      {
        name: 'description',
        content:
          'A transparent State of AI snapshot for the local WheelRouter catalog, providers, ranking signals, data policy, and developer readiness.',
      },
      { property: 'og:title', content: 'WheelRouter State of AI' },
      {
        property: 'og:description',
        content:
          'Track the current model catalog, provider coverage, ranking signals, data policy, and developer surfaces without inflated OpenRouter-style claims.',
      },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: '/state-of-ai' },
      { name: 'twitter:card', content: 'summary' },
      { name: 'twitter:title', content: 'WheelRouter State of AI' },
      {
        name: 'twitter:description',
        content:
          'Honest local WheelRouter readiness metrics sourced from the product catalog and public data surfaces.',
      },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Report',
          name: 'WheelRouter State of AI',
          url: '/state-of-ai',
          description:
            'A transparent State of AI snapshot for the local WheelRouter catalog, providers, ranking signals, data policy, and developer readiness.',
          about: [
            'AI model catalog',
            'AI provider coverage',
            'AI model rankings',
            'AI gateway data policy',
          ],
        }),
      },
    ],
  }),
  component: StateOfAiPage,
})

function StateOfAiPage() {
  const { t } = useI18n()
  const modelCount = gatewayModels.length
  const providerCount = gatewayProviders.length
  const freeModelCount = gatewayModels.filter(
    (model) =>
      model.pricing.inputPerMillionUsd === 0 && model.pricing.outputPerMillionUsd === 0,
  ).length
  const imageInputCount = gatewayModels.filter((model) =>
    hasValue(model.capabilities.input, 'image'),
  ).length
  const toolReadyCount = gatewayModels.filter((model) =>
    hasValue(model.supportedParameters, 'tools'),
  ).length
  const streamingProviderCount = gatewayProviders.filter(
    (provider) => provider.features.streaming,
  ).length
  const byokProviderCount = gatewayProviders.filter((provider) => provider.features.byok).length
  const maxContextWindow = Math.max(
    ...gatewayModels.map((model) => model.capabilities.contextWindow),
  )

  return (
    <main className="models-page state-ai-page">
      <section className="docs-hero state-ai-hero">
        <p className="eyebrow">{t('stateAi.eyebrow')}</p>
        <h1>{t('stateAi.title')}</h1>
        <p className="muted">{t('stateAi.subtitle')}</p>
        <div className="home-actions">
          <Link className="button-link" search={emptyRankingSearch} to="/rankings">
            {t('stateAi.openRankings')}
          </Link>
          <Link className="button-link secondary" search={emptyModelSearch} to="/models">
            {t('stateAi.openModels')}
          </Link>
          <Link className="button-link secondary" search={emptyProviderSearch} to="/providers">
            {t('stateAi.openProviders')}
          </Link>
          <Link className="button-link secondary" to="/data">
            {t('stateAi.openData')}
          </Link>
        </div>
      </section>

      <section className="state-ai-metrics" data-state-ai-metrics="true">
        {[
          {
            body: t('stateAi.modelsBody'),
            icon: <Network size={28} />,
            label: t('stateAi.models'),
            value: modelCount.toString(),
          },
          {
            body: t('stateAi.providersBody'),
            icon: <Activity size={28} />,
            label: t('stateAi.providers'),
            value: providerCount.toString(),
          },
          {
            body: t('stateAi.freeModelsBody'),
            icon: <ShieldCheck size={28} />,
            label: t('stateAi.freeModels'),
            value: freeModelCount.toString(),
          },
          {
            body: t('stateAi.imageInputBody'),
            icon: <Database size={28} />,
            label: t('stateAi.imageInput'),
            value: imageInputCount.toString(),
          },
        ].map((metric) => (
          <article key={metric.label}>
            <div>
              {metric.icon}
              <strong>{metric.value}</strong>
            </div>
            <h2>{metric.label}</h2>
            <p>{metric.body}</p>
          </article>
        ))}
      </section>

      <section className="state-ai-grid" data-state-ai-signals="true">
        {[
          {
            body: t('stateAi.signalRankingsBody')
              .replace('{models}', modelCount.toString())
              .replace('{providers}', providerCount.toString()),
            icon: <BarChart3 size={30} />,
            stage: t('stateAi.stageLive'),
            title: t('stateAi.signalRankings'),
          },
          {
            body: t('stateAi.signalProvidersBody')
              .replace('{streaming}', streamingProviderCount.toString())
              .replace('{byok}', byokProviderCount.toString()),
            icon: <Activity size={30} />,
            stage: t('stateAi.stageLive'),
            title: t('stateAi.signalProviders'),
          },
          {
            body: t('stateAi.signalDataBody'),
            icon: <ShieldCheck size={30} />,
            stage: t('stateAi.stagePartial'),
            title: t('stateAi.signalData'),
          },
          {
            body: t('stateAi.signalDocsBody')
              .replace('{tools}', toolReadyCount.toString())
              .replace('{context}', formatContextWindow(maxContextWindow)),
            icon: <LineChart size={30} />,
            stage: t('stateAi.stageLive'),
            title: t('stateAi.signalDocs'),
          },
        ].map((signal) => (
          <article key={signal.title}>
            <div>
              {signal.icon}
              <span className="status-pill compact ready">{signal.stage}</span>
            </div>
            <h2>{signal.title}</h2>
            <p>{signal.body}</p>
          </article>
        ))}
      </section>

      <section className="state-ai-sources" data-state-ai-sources="true">
        <article>
          <p className="eyebrow">{t('stateAi.sourcesEyebrow')}</p>
          <h2>{t('stateAi.sourcesTitle')}</h2>
          <p>{t('stateAi.sourcesBody')}</p>
        </article>
        <div>
          <Link search={emptyRankingSearch} to="/rankings">
            {t('stateAi.openRankings')}
          </Link>
          <Link search={emptyModelSearch} to="/models">
            {t('stateAi.openModels')}
          </Link>
          <Link search={emptyProviderSearch} to="/providers">
            {t('stateAi.openProviders')}
          </Link>
          <Link hash="rankings-daily" to="/datasets">
            {t('common.datasets')}
          </Link>
          <Link to="/status">{t('stateAi.openStatus')}</Link>
        </div>
      </section>
    </main>
  )
}

function formatContextWindow(tokens: number) {
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(1)}M`
  }

  return `${Math.round(tokens / 1_000)}K`
}

function hasValue(values: ReadonlyArray<string>, value: string) {
  return values.includes(value)
}
