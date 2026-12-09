import { createFileRoute, Link } from '@tanstack/react-router'
import { Banknote, FlaskConical, Sparkles, SquareTerminal } from 'lucide-react'

import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import '#/components/labs/labs.css'

export const Route = createFileRoute('/labs')({
  head: () => ({
    links: [
      { href: '/labs', rel: 'canonical' },
      ...createLocaleAlternateLinks('/labs'),
      { href: '/roadmap', rel: 'related' },
      { href: '/playground', rel: 'related' },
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
      { title: 'WheelRouter Labs' },
      {
        name: 'description',
        content:
          'Explore experimental features and tools.',
      },
      { property: 'og:title', content: 'WheelRouter Labs' },
      {
        property: 'og:description',
        content:
          'Explore Model Fusion, Cost Simulator, and Spawn.',
      },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: '/labs' },
      { name: 'twitter:card', content: 'summary' },
      { name: 'twitter:title', content: 'WheelRouter Labs' },
      {
        name: 'twitter:description',
        content:
          'Explore experimental features and tools.',
      },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'WheelRouter Labs',
          url: '/labs',
          description:
            'Explore experimental features and tools.',
        }),
      },
    ],
  }),
  component: LabsPage,
})

export function LabsPage() {
  const { t, locale } = useI18n()
  return (
    <main className="labs-reference-page">
      <header className="labs-reference-heading">
        <h1><FlaskConical size={32} strokeWidth={1.7} aria-hidden="true" />{t('labs.eyebrow')}</h1>
        <p>{t('labs.experimentsIntro')}</p>
      </header>
      <section aria-labelledby="labs-experiments-title">
        <h2 id="labs-experiments-title">{t('labs.experiments')}</h2>
        <div className="labs-experiment-grid">
          <Link to="/fusion" className="labs-experiment-card">
            <Sparkles aria-hidden="true" />
            <h3>{t('labs.modelFusion')}</h3>
            <p>{t('labs.modelFusionDescription')}</p>
          </Link>
          <a href={`/labs/simulate-price?locale=${locale}`} className="labs-experiment-card" aria-label={t('labs.costSimulator')}>
            <Banknote aria-hidden="true" />
            <h3>{t('labs.costSimulator')}</h3>
            <p>{t('labs.costSimulatorDescription')}</p>
          </a>
          <a href="/spawn" className="labs-experiment-card" aria-label={t('labs.spawnDestination')}>
            <SquareTerminal aria-hidden="true" />
            <h3>Spawn</h3>
            <p>{t('labs.spawnDescription')}</p>
          </a>
        </div>
      </section>
    </main>
  )
}
