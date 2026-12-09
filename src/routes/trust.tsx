import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowUpRight, FileCheck2, LockKeyhole, Search, ShieldCheck } from 'lucide-react'
import { useState } from 'react'

import { companyPageCopy } from '#/lib/company-page-copy'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/trust')({
  head: () => ({
    links: [{ href: '/trust', rel: 'canonical' }, ...createLocaleAlternateLinks('/trust')],
    meta: [
      { title: 'WheelRouter Trust Center' },
      { name: 'description', content: 'Review WheelRouter security, privacy, billing integrity, service operations, and policy evidence.' },
      { property: 'og:title', content: 'WheelRouter Trust Center' },
      { property: 'og:type', content: 'website' },
    ],
  }),
  component: TrustPage,
})

function TrustPage() {
  const { locale } = useI18n()
  const copy = companyPageCopy[locale].trust
  const [query, setQuery] = useState('')
  const cards = copy.cards.filter(([title, body]) => `${title} ${body}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  return <main className="company-page trust-page">
    <section className="trust-review-banner"><div><LockKeyhole /><span><strong>{copy.title}</strong><small>{copy.subtitle}</small></span></div><Link to="/support">{copy.access}<ArrowUpRight size={17} /></Link></section>
    <label className="trust-search"><Search /><span className="sr-only">{copy.search}</span><input onChange={event => setQuery(event.currentTarget.value)} placeholder={copy.search} type="search" value={query} /><kbd>⌘ K</kbd></label>
    <section className="trust-overview"><header><ShieldCheck /><h1>{copy.overview}</h1></header><p>{copy.evidenceBody}</p></section>
    <section className="trust-card-grid">{cards.map(([title, body, href]) => <Link key={title} to={href}><FileCheck2 /><div><h2>{title}</h2><p>{body}</p></div><ArrowUpRight /></Link>)}</section>
    <section className="trust-evidence"><ShieldCheck /><div><h2>{copy.evidenceTitle}</h2><p>{copy.evidenceBody}</p></div></section>
  </main>
}
