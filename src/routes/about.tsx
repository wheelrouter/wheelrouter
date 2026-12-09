import { createFileRoute, Link } from '@tanstack/react-router'
import { Boxes, Gauge, Network, Wrench } from 'lucide-react'

import { gatewayModels } from '#/lib/ai/models'
import { gatewayProviders } from '#/lib/ai/providers'
import { companyPageCopy } from '#/lib/company-page-copy'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import { emptyModelSearch } from '#/lib/public-route-search'

export const Route = createFileRoute('/about')({
  head: () => ({
    links: [{ href: '/about', rel: 'canonical' }, ...createLocaleAlternateLinks('/about')],
    meta: [
      { title: 'About WheelRouter' },
      { name: 'description', content: 'Learn how WheelRouter unifies model discovery, provider routing, billing, and operational controls.' },
      { property: 'og:title', content: 'About WheelRouter' },
      { property: 'og:type', content: 'website' },
    ],
    scripts: [{ type: 'application/ld+json', children: JSON.stringify({ '@context': 'https://schema.org', '@type': 'AboutPage', name: 'About WheelRouter', url: '/about' }) }],
  }),
  component: AboutPage,
})

function AboutPage() {
  const { locale } = useI18n()
  const copy = companyPageCopy[locale].about
  const toolReady = gatewayModels.filter(model => (model.supportedParameters as ReadonlyArray<string>).includes('tools')).length
  const maxContext = Math.max(...gatewayModels.map(model => model.capabilities.contextWindow))
  const metrics = [gatewayModels.length.toString(), gatewayProviders.length.toString(), toolReady.toString(), formatContext(maxContext)]
  const icons = [<Boxes />, <Network />, <Wrench />, <Gauge />]

  return <main className="company-page about-page">
    <section className="company-hero about-hero">
      <p className="company-eyebrow">{copy.eyebrow}</p>
      <h1>{copy.title}</h1>
      <p>{copy.subtitle}</p>
      <div className="about-metrics" aria-label={locale.startsWith('zh') ? '平台指标' : 'Platform metrics'}>
        {copy.metrics.map((label, index) => <article key={label}>
          {icons[index]}
          <strong>{metrics[index]}</strong>
          <span>{label}</span>
        </article>)}
      </div>
    </section>

    <section className="company-section">
      <h2>{copy.sectionTitle}</h2>
      <div className="company-card-grid three-column">
        {copy.cards.map(([title, body], index) => <article key={title}>
          <span className="company-card-index">0{index + 1}</span>
          <h3>{title}</h3>
          <p>{body}</p>
        </article>)}
      </div>
      <Link className="company-primary-link" search={emptyModelSearch} to="/models">{copy.cta}</Link>
    </section>
  </main>
}

function formatContext(value: number) {
  return value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}M` : `${Math.round(value / 1000)}K`
}
