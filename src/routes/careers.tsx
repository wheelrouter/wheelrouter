import { createFileRoute } from '@tanstack/react-router'
import { ArrowRight, CheckCircle2 } from 'lucide-react'

import { companyPageCopy } from '#/lib/company-page-copy'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/careers')({
  head: () => ({
    links: [{ href: '/careers', rel: 'canonical' }, ...createLocaleAlternateLinks('/careers')],
    meta: [
      { title: 'Careers at WheelRouter' },
      { name: 'description', content: 'Learn about working on practical, transparent AI infrastructure at WheelRouter.' },
      { property: 'og:title', content: 'Careers at WheelRouter' },
      { property: 'og:type', content: 'website' },
    ],
  }),
  component: CareersPage,
})

function CareersPage() {
  const { locale } = useI18n()
  const copy = companyPageCopy[locale].careers
  return <main className="company-page careers-page">
    <section className="careers-hero">
      <p className="company-eyebrow">{copy.eyebrow}</p><h1>{copy.title}</h1><p>{copy.subtitle}</p>
      <a className="company-primary-link" href="#positions">{copy.button}<ArrowRight size={18} /></a>
    </section>
    <section className="careers-why">
      <header><h2>{copy.whyTitle}</h2><p>{copy.whyBody}</p></header>
      <div className="company-card-grid three-column">{copy.values.map(([title, body]) => <article key={title}><CheckCircle2 /><h3>{title}</h3><p>{body}</p></article>)}</div>
    </section>
    <section className="careers-positions" id="positions"><h2>{copy.positionsTitle}</h2><div><h3>{copy.emptyTitle}</h3><p>{copy.emptyBody}</p><a href="https://github.com/wheelrouter/wheelrouter" rel="noreferrer" target="_blank">{copy.follow}<ArrowRight size={16} /></a></div></section>
  </main>
}
