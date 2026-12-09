import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight, BadgeCheck, Blocks, Bot, KeyRound, Waypoints } from 'lucide-react'

import { companyPageCopy } from '#/lib/company-page-copy'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/works-with-wheelrouter')({
  head: () => ({
    links: [{ href: '/works-with-wheelrouter', rel: 'canonical' }, ...createLocaleAlternateLinks('/works-with-wheelrouter')],
    meta: [
      { title: 'Works with WheelRouter' },
      { name: 'description', content: 'Discover SDK, application, BYOK, and agent integration paths compatible with WheelRouter.' },
      { property: 'og:title', content: 'Works with WheelRouter' },
      { property: 'og:type', content: 'website' },
    ],
  }),
  component: WorksPage,
})

function WorksPage() {
  const { locale } = useI18n()
  const copy = companyPageCopy[locale].works
  const icons = [<Blocks />, <Waypoints />, <KeyRound />, <Bot />]
  return <main className="company-page works-page">
    <section className="works-hero"><h1>{copy.title}<BadgeCheck aria-label={locale.startsWith('zh') ? '已验证兼容' : 'Verified compatibility'} /></h1><p>{copy.subtitle}</p><div><Link to="/api-reference">{copy.submit}<ArrowRight size={17} /></Link><Link to="/docs">{copy.docs}</Link></div></section>
    <section className="works-section"><h2>{copy.featured}</h2><div className="works-card-grid">{copy.cards.map(([title, body, href], index) => <Link key={title} to={href}><span>{icons[index]}</span><div><h3>{title}</h3><p>{body}</p></div><ArrowRight /></Link>)}</div></section>
    <section className="works-note"><BadgeCheck /><div><h2>{copy.noteTitle}</h2><p>{copy.noteBody}</p></div></section>
  </main>
}
