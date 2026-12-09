import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowUpRight,
  DatabaseZap,
  EyeOff,
  KeyRound,
  ListChecks,
  Route as RouteIcon,
  ShieldCheck,
} from 'lucide-react'

import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import { emptyProviderSearch } from '#/lib/public-route-search'

export const Route = createFileRoute('/data')({
  head: () => ({
    links: [
      { href: '/data', rel: 'canonical' },
      ...createLocaleAlternateLinks('/data'),
      { href: '/providers', rel: 'related' },
      { href: '/enterprise', rel: 'related' },
      { href: '/docs', rel: 'help' },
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
      { title: 'WheelRouter Data Policy' },
      {
        name: 'description',
        content:
          'Data policy controls for BYOK, zero-data-retention routing, provider data collection, logging, audit, and enterprise governance.',
      },
      { property: 'og:title', content: 'WheelRouter Data Policy' },
      {
        property: 'og:description',
        content:
          'Review data collection, ZDR, BYOK, logging, audit, and enterprise controls before routing traffic.',
      },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: '/data' },
      { name: 'twitter:card', content: 'summary' },
      { name: 'twitter:title', content: 'WheelRouter Data Policy' },
      {
        name: 'twitter:description',
        content:
          'OpenRouter-style data policy surface for privacy-aware model routing and enterprise governance.',
      },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: 'WheelRouter Data Policy',
          url: '/data',
          description:
            'Data policy controls for BYOK, zero-data-retention routing, provider data collection, logging, audit, and enterprise governance.',
          about: [
            'zero data retention',
            'BYOK',
            'provider data collection policy',
            'AI gateway audit controls',
          ],
        }),
      },
    ],
  }),
  component: DataPage,
})

function DataPage() {
  const { t } = useI18n()

  return (
    <main className="models-page data-page">
      <section className="docs-hero data-hero">
        <p className="eyebrow">{t('data.eyebrow')}</p>
        <h1>{t('data.title')}</h1>
        <p className="muted">{t('data.subtitle')}</p>
      </section>

      <section className="data-principle" aria-labelledby="data-principle-title">
        <h2 id="data-principle-title">{t('data.principleTitle')}</h2>
        <p>{t('data.principleBody')}</p>
        <p>{t('data.principleCommitment')}</p>
      </section>

      <header className="data-section-heading">
        <div>
          <h2>{t('data.policiesTitle')}</h2>
          <p>{t('data.policiesSubtitle')}</p>
        </div>
        <Link search={emptyProviderSearch} to="/providers">
          {t('data.exploreProviders')} <ArrowUpRight size={16} />
        </Link>
      </header>

      <section className="data-policy-grid">
        {dataPolicies(t).map((policy) => (
          <article key={policy.title}>
            <div>
              {policy.icon}
              <span className={`status-pill compact ${policy.status}`}>{policy.stage}</span>
            </div>
            <h2>{policy.title}</h2>
            <p>{policy.body}</p>
          </article>
        ))}
      </section>

      <section className="data-routing-panel">
        <article>
          <p className="eyebrow">{t('data.routingEyebrow')}</p>
          <h2>{t('data.routingTitle')}</h2>
          <p>{t('data.routingBody')}</p>
        </article>
        <pre className="code-sample">
          <code>{`{
  "provider": {
    "data_collection": "deny",
    "zdr": true,
    "only": ["openai", "anthropic"],
    "allow_fallbacks": true
  }
}`}</code>
        </pre>
      </section>

      <section className="data-readiness">
        {dataReadinessRows(t).map((row) => (
          <article key={row.title}>
            <span>{row.index}</span>
            <div>
              <h3>{row.title}</h3>
              <p>{row.body}</p>
            </div>
          </article>
        ))}
      </section>

      <nav className="public-resource-links" aria-label={t('data.resourcesLabel')}>
        <Link to="/docs">{t('common.docs')}</Link>
        <Link to="/enterprise">{t('common.enterprise')}</Link>
        <a href="/openapi.json">OpenAPI JSON</a>
        <a href="/openapi.yaml">OpenAPI YAML</a>
      </nav>
    </main>
  )
}

function dataPolicies(t: (key: string) => string) {
  // Data policy claims need to be auditable. Each card maps to an implemented
  // control, a route-level policy, or a clearly planned commercial requirement.
  return [
    {
      body: t('data.byokBody'),
      icon: <KeyRound size={30} />,
      stage: t('data.stageStarted'),
      status: 'ready',
      title: t('data.byok'),
    },
    {
      body: t('data.zdrBody'),
      icon: <EyeOff size={30} />,
      stage: t('data.stageStarted'),
      status: 'ready',
      title: t('data.zdr'),
    },
    {
      body: t('data.routingBodyCard'),
      icon: <RouteIcon size={30} />,
      stage: t('data.stageLive'),
      status: 'ready',
      title: t('data.policyRouting'),
    },
    {
      body: t('data.loggingBody'),
      icon: <DatabaseZap size={30} />,
      stage: t('data.stagePlanned'),
      status: 'slow',
      title: t('data.logging'),
    },
    {
      body: t('data.auditBody'),
      icon: <ListChecks size={30} />,
      stage: t('data.stagePartial'),
      status: 'slow',
      title: t('data.audit'),
    },
    {
      body: t('data.enterpriseBody'),
      icon: <ShieldCheck size={30} />,
      stage: t('data.stagePlanned'),
      status: 'slow',
      title: t('data.enterprise'),
    },
  ] as const
}

function dataReadinessRows(t: (key: string) => string) {
  return [
    {
      body: t('data.readyProviderBody'),
      index: '01',
      title: t('data.readyProvider'),
    },
    {
      body: t('data.readyRequestBody'),
      index: '02',
      title: t('data.readyRequest'),
    },
    {
      body: t('data.readyAccountBody'),
      index: '03',
      title: t('data.readyAccount'),
    },
    {
      body: t('data.readyEnterpriseBody'),
      index: '04',
      title: t('data.readyEnterprise'),
    },
  ] as const
}
