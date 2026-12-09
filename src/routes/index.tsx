import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowRight,
  Boxes,
  Database,
  FileJson,
  Gauge,
  KeyRound,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { DesignVariant } from '#/components/home/HomeDesignPrototype'

import { HomeFeatureArt } from '#/components/home/HomeFeatureArt'
import { homeCopy } from '#/components/home/home-copy'
import homeReferenceCss from '#/components/home/home-reference.css?url'
import { SiteHeader } from '#/components/site-header'
import { SiteFooter } from '#/components/site-footer'
import { gatewayModels, getModelPath } from '#/lib/ai/models'
import { gatewayProviders } from '#/lib/ai/providers'
import { authClient } from '#/lib/auth-client'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import { openRouterDiscoverySnapshot } from '#/lib/openrouter-discovery-catalog.snapshot'
import {
  emptyAppsSearch,
  emptyModelSearch,
  emptyProviderSearch,
  emptyPlaygroundSearch,
} from '#/lib/public-route-search'
import { listAppRankings } from '#/lib/usage'

// Throwaway, development-only homepage exploration; the normal page stays intact.
const HomeDesignPrototype = import.meta.env.DEV
  ? lazy(() => import('#/components/home/HomeDesignPrototype'))
  : null

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>): { variant?: DesignVariant } => ({
    variant: import.meta.env.DEV && (search.variant === 'A' || search.variant === 'B' || search.variant === 'C')
      ? search.variant : undefined,
  }),
  head: () => ({
    links: [
      { rel: 'stylesheet', href: homeReferenceCss },
      {
        href: '/',
        rel: 'canonical',
      },
      ...createLocaleAlternateLinks('/'),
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
      {
        href: '/llms.txt',
        rel: 'alternate',
        title: 'WheelRouter llms.txt',
        type: 'text/plain',
      },
      {
        href: '/sitemap.xml',
        rel: 'sitemap',
        title: 'WheelRouter Sitemap',
        type: 'application/xml',
      },
    ],
    meta: [
      {
        title: 'WheelRouter',
      },
      {
        name: 'description',
        content:
          'OpenRouter-style unified interface for models, provider routing, credits, usage analytics, and developer APIs.',
      },
      {
        property: 'og:title',
        content: 'WheelRouter',
      },
      {
        property: 'og:description',
        content:
          'One OpenAI-compatible API for model discovery, provider routing, billing, usage analytics, and developer operations.',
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
          '@type': 'WebSite',
          description:
            'OpenRouter-style unified interface for models, provider routing, credits, usage analytics, and developer APIs.',
          name: 'WheelRouter',
          potentialAction: {
            '@type': 'SearchAction',
            queryInput: 'required name=search_term_string',
            target: '/models?q={search_term_string}',
          },
          url: '/',
        }),
      },
    ],
  }),
  beforeLoad: async () => ({
    appRankings: await listAppRankings(),
  }),
  component: Home,
})

function Home() {
  const { appRankings } = Route.useRouteContext()
  const { variant } = Route.useSearch()
  const navigate = Route.useNavigate()
  if (variant && HomeDesignPrototype) {
    return <Suspense fallback={<p role="status">WheelRouter…</p>}>
      <HomeDesignPrototype variant={variant} onChange={next => {
        void navigate({ search: previous => ({ ...previous, variant: next }), replace: true, resetScroll: false })
      }} />
    </Suspense>
  }
  return <HomePage appRankings={appRankings} />
}

export function HomePage({ appRankings = [] }: { appRankings?: Awaited<ReturnType<typeof listAppRankings>> }) {
  const { data: session, isPending } = authClient.useSession()
  const [authReady, setAuthReady] = useState(false)
  const { t, locale } = useI18n()
  const copy = homeCopy[locale === 'zh-CN' ? 'zh-CN' : 'en']
  const featuredAgents = appRankings.slice(0, 3)
  const featuredModels = gatewayModels.slice(0, 4)
  const homeStats = buildHomeStats(copy.stats)
  const user = authReady && !isPending ? session?.user : null

  useEffect(() => {
    setAuthReady(true)
  }, [])

  return (
    <main className="home-page home-reference-page">
      <SiteHeader compactMobile />

      <section className="home-hero">
        <h1>{copy.title.map(line => <span key={line}>{line}</span>)}</h1>
        <p className="muted">
          {copy.subtitle}
        </p>

        <div className="home-actions">
          <Link className="button-link home-primary" to={user ? '/dashboard' : '/register'} hash={user ? 'workspace-activity' : undefined}>
            {t('home.getApiKey')}
          </Link>
          <Link className="button-link secondary home-secondary" search={emptyModelSearch} to="/models">
            {copy.discover}
            <Boxes size={18} />
          </Link>
        </div>
      </section>

      <section className="home-stats" aria-label={t('home.metricsLabel')}>
        {homeStats.map((stat) => (
          <article key={stat.label}>
            <strong>{stat.value}</strong>
            <span>{stat.label}</span>
          </article>
        ))}
      </section>

      <aside aria-label={copy.evidence.label} className="home-catalog-evidence">
        <p>{copy.evidence.summary} {copy.evidence.snapshot}: {openRouterDiscoverySnapshot.fetchedAt.slice(0, 10)}.</p>
        <p>{copy.evidence.credentials}</p>
        <Link search={emptyModelSearch} to="/models">{copy.evidence.models}</Link>
        {' · '}
        <Link search={emptyProviderSearch} to="/providers">{copy.evidence.providers}</Link>
      </aside>

      <section className="home-feature-grid">
        {(['models', 'routing', 'usage', 'keys'] as const).map((kind, index) => {
          const destination = getHomeFeatureDestination(kind)
          return (
            <Link
              className="home-feature-card"
              data-home-feature={kind}
              hash={destination.hash}
              key={kind}
              search={kind === 'models' ? emptyModelSearch : undefined}
              to={destination.to}
            >
              <HomeFeatureArt kind={kind} />
              <h2>{copy.features[index][0]}</h2>
              <p>{copy.features[index][1]}</p>
              <span className="home-feature-link">{copy.features[index][2]} <ArrowRight size={13} /></span>
            </Link>
          )
        })}
      </section>

      {featuredAgents.length > 0 && (
        <section className="home-section home-agent-section">
          <div className="home-section-header">
            <div>
              <p className="eyebrow">{t('home.featuredAgentsEyebrow')}</p>
              <h2>{t('home.featuredAgentsTitle')}</h2>
            </div>
            <Link className="home-section-link" search={emptyAppsSearch} to="/apps">
              {t('home.viewApps')} <ArrowRight size={16} />
            </Link>
          </div>

          <div className="home-agent-grid">
            {featuredAgents.map((agent) => (
              <Link
                className="home-agent-card"
                key={agent.appId ?? `${agent.appTitle}-${agent.appUrl}`}
                to={agent.appId ? '/apps/$appId' : '/apps'}
                params={agent.appId ? { appId: agent.appId } : undefined}
              >
                <span>{agent.appTitle.slice(0, 1).toUpperCase()}</span>
                <div>
                  <h3>{agent.appTitle}</h3>
                  <p>{agent.categories.join(' · ') || agent.appUrl}</p>
                </div>
                <strong>{formatCompactTokens(agent.totalTokens)}</strong>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="home-section home-trust-section">
        <div className="home-section-header">
          <div>
            <p className="eyebrow">{t('home.trustEyebrow')}</p>
            <h2>{t('home.trustTitle')}</h2>
          </div>
          <Link className="home-section-link" to="/status">
            {t('common.status')} <ArrowRight size={16} />
          </Link>
          <Link className="home-section-link" search={emptyProviderSearch} to="/providers">
            {t('common.providers')} <ArrowRight size={16} />
          </Link>
          <Link className="home-section-link" to="/api-reference">
            {t('common.apiReference')} <ArrowRight size={16} />
          </Link>
        </div>

        <Link className="home-section-link" search={emptyPlaygroundSearch} to="/playground">
          {t('common.playground')} <ArrowRight size={16} />
        </Link>
        <div className="home-trust-grid">
          {buildTrustLinks(t).map((item) => (
            <Link
              className="home-trust-card"
              key={item.title}
              search={item.search}
              to={item.to}
            >
              <span>{item.icon}</span>
              <div>
                <strong>{item.title}</strong>
                <p>{item.body}</p>
              </div>
              <ArrowRight size={16} />
            </Link>
          ))}
        </div>
      </section>

      <section className="home-section">
        <div className="home-section-header">
          <div>
            <p className="eyebrow">{t('home.featuredModelsEyebrow')}</p>
            <h2>{t('home.featuredModelsTitle')}</h2>
          </div>
          <Link className="home-section-link" search={emptyModelSearch} to="/models">
            {t('home.viewModels')} <ArrowRight size={16} />
          </Link>
        </div>

        <div className="home-model-grid">
          {featuredModels.map((model) => (
            <Link className="home-model-card" key={model.id} to={getModelPath(model)}>
              <p className="eyebrow">{model.provider}</p>
              <h3>{model.name}</h3>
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
          ))}
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}

function buildTrustLinks(t: (key: string) => string) {
  // These cards expose verifiable product surfaces instead of marketing claims:
  // live status, documented pricing, machine-readable contracts, and datasets.
  return [
    {
      body: t('home.trustStatusBody'),
      icon: <Gauge size={20} />,
      search: undefined,
      title: t('home.trustStatus'),
      to: '/status',
    },
    {
      body: t('home.trustPricingBody'),
      icon: <KeyRound size={20} />,
      search: undefined,
      title: t('home.trustPricing'),
      to: '/pricing',
    },
    {
      body: t('home.trustApiBody'),
      icon: <FileJson size={20} />,
      search: undefined,
      title: t('home.trustApi'),
      to: '/api-reference',
    },
    {
      body: t('home.trustDatasetsBody'),
      icon: <Database size={20} />,
      search: undefined,
      title: t('home.trustDatasets'),
      to: '/datasets',
    },
  ] as const
}

export function buildHomeStats(labels: {
  sdk: string
  providers: string
  models: string
  byok: string
}) {
  // Match the public /models catalog's exact-ID union, not the account-scoped
  // callable inventory. The provider count describes the routing registry and
  // does not imply that deployment credentials are configured.
  const catalogModelCount = new Set([
    ...openRouterDiscoverySnapshot.models.map(model => model.id),
    ...gatewayModels.map(model => model.id),
  ]).size
  return [
    {
      label: labels.sdk,
      value: 'OpenAI',
    },
    {
      label: labels.providers,
      value: gatewayProviders.length.toString(),
    },
    {
      label: labels.models,
      value: catalogModelCount.toString(),
    },
    {
      label: labels.byok,
      value: 'BYOK',
    },
  ] as const
}

export function getHomeFeatureDestination(
  kind: 'models' | 'routing' | 'usage' | 'keys',
) {
  if (kind === 'models') return { hash: undefined, to: '/models' } as const
  if (kind === 'routing') return { hash: undefined, to: '/docs' } as const
  if (kind === 'usage') return { hash: 'workspace-activity', to: '/dashboard' } as const
  return { hash: 'api-keys', to: '/dashboard' } as const
}

function formatCompactTokens(totalTokens: number) {
  if (totalTokens >= 1_000_000_000_000) {
    return `${(totalTokens / 1_000_000_000_000).toFixed(2)}T`
  }

  if (totalTokens >= 1_000_000_000) {
    return `${(totalTokens / 1_000_000_000).toFixed(2)}B`
  }

  if (totalTokens >= 1_000_000) {
    return `${(totalTokens / 1_000_000).toFixed(2)}M`
  }

  return totalTokens > 0 ? totalTokens.toLocaleString() : 'New'
}
