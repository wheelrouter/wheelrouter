import { createFileRoute } from '@tanstack/react-router'
import { Download } from 'lucide-react'
import { useState } from 'react'

import { companyPageCopy } from '#/lib/company-page-copy'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

const assets = [
  { href: '/brand/wheelrouter-wordmark-light.svg', kind: 'wordmark', tone: 'light' },
  { href: '/brand/wheelrouter-wordmark-dark.svg', kind: 'wordmark', tone: 'dark' },
  { href: '/brand/wheelrouter-mark-orange.svg', kind: 'mark', tone: 'light' },
  { href: '/brand/wheelrouter-mark-white.svg', kind: 'mark', tone: 'dark' },
] as const

export const Route = createFileRoute('/brand')({
  head: () => ({
    links: [{ href: '/brand', rel: 'canonical' }, ...createLocaleAlternateLinks('/brand')],
    meta: [
      { title: 'WheelRouter Brand Assets' },
      { name: 'description', content: 'Download official WheelRouter wordmarks and symbols and review trademark usage guidance.' },
      { property: 'og:title', content: 'WheelRouter Brand Assets' },
      { property: 'og:type', content: 'website' },
    ],
  }),
  component: BrandPage,
})

function BrandPage() {
  const { locale } = useI18n()
  const copy = companyPageCopy[locale].brand
  const [solid, setSolid] = useState(false)

  return <main className="company-page brand-page">
    <header className="brand-header">
      <h1>{copy.title}</h1>
      <p>{copy.subtitle}</p>
    </header>

    <div className="brand-toolbar">
      <div className="brand-surface-control" role="group" aria-label={locale.startsWith('zh') ? '预览背景' : 'Preview background'}>
        <button aria-pressed={!solid} onClick={() => setSolid(false)} type="button">{copy.transparent}</button>
        <button aria-pressed={solid} onClick={() => setSolid(true)} type="button">{copy.solid}</button>
      </div>
      <p>{solid ? copy.solidHint : copy.transparentHint}</p>
      <button className="brand-download-all" onClick={() => downloadAssets(assets.map(asset => asset.href))} type="button"><Download size={18} />{copy.downloadAll}</button>
    </div>

    <BrandAssetSection copy={copy} kind="wordmark" solid={solid} />
    <BrandAssetSection copy={copy} kind="mark" solid={solid} />

    <section className="brand-usage-panel">
      <h2>{copy.usageTitle}</h2>
      <p>{copy.usageBody}</p>
    </section>
  </main>
}

type BrandCopy = (typeof companyPageCopy)[keyof typeof companyPageCopy]['brand']

function BrandAssetSection({ copy, kind, solid }: { copy: BrandCopy, kind: 'wordmark' | 'mark', solid: boolean }) {
  const entries = assets.filter(asset => asset.kind === kind)
  return <section className="brand-asset-section">
    <header><h2>{kind === 'wordmark' ? copy.horizontal : copy.mark}</h2><p>{kind === 'wordmark' ? copy.horizontalBody : copy.markBody}</p></header>
    <div className="brand-asset-grid">
      {entries.map(asset => <article key={asset.href} className={`brand-asset-card ${kind} ${asset.tone}${solid ? ' solid-preview' : ''}`}>
        <div className="brand-preview"><img alt="" src={`${asset.href}?v=velocity-1`} /></div>
        <div className="brand-asset-meta"><span>{asset.tone === 'light' ? copy.lightBackground : copy.darkBackground}</span><a download href={asset.href}><Download size={17} />SVG</a></div>
      </article>)}
    </div>
  </section>
}

function downloadAssets(urls: ReadonlyArray<string>) {
  urls.forEach((url, index) => window.setTimeout(() => {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = url.split('/').at(-1) ?? 'wheelrouter-brand.svg'
    anchor.click()
  }, index * 150))
}
