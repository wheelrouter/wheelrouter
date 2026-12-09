import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowUpRight, BookOpen, Boxes, ChartNoAxesColumnIncreasing, Newspaper, Route as RouteIcon } from 'lucide-react'
import { useState } from 'react'

import { companyPageCopy } from '#/lib/company-page-copy'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/blog')({
  head: () => ({
    links: [{ href: '/blog', rel: 'canonical' }, ...createLocaleAlternateLinks('/blog')],
    meta: [
      { title: 'WheelRouter Blog' },
      { name: 'description', content: 'Product updates, routing tutorials, model insights, and operational guidance from WheelRouter.' },
      { property: 'og:title', content: 'WheelRouter Blog' },
      { property: 'og:type', content: 'website' },
    ],
    scripts: [{ type: 'application/ld+json', children: JSON.stringify({ '@context': 'https://schema.org', '@type': 'Blog', name: 'WheelRouter Blog', url: '/blog' }) }],
  }),
  component: BlogPage,
})

function BlogPage() {
  const { locale } = useI18n()
  const copy = companyPageCopy[locale].blog
  const [category, setCategory] = useState<string>(copy.categories[0])
  const posts = copy.posts.filter(post => category === copy.categories[0] || post[0] === category)
  const featured = posts[0]
  const remaining = posts.slice(1)

  return <main className="company-page blog-page">
    <header className="blog-header"><h1>{copy.title}</h1><p>{copy.subtitle}</p></header>
    <div className="blog-filters" role="group" aria-label={locale.startsWith('zh') ? '博客分类' : 'Blog categories'}>
      {copy.categories.map(item => <button aria-pressed={category === item} key={item} onClick={() => setCategory(item)} type="button">{item}</button>)}
    </div>
    {featured ? <section className="blog-layout">
      <Link className="blog-feature" to={featured[3]}>
        <BlogArt index={postIndex(copy.posts, featured[1])} />
        <span>{featured[0]}</span><h2>{featured[1]}</h2><p>{featured[2]}</p><strong>{copy.readMore}<ArrowUpRight size={18} /></strong>
      </Link>
      <div className="blog-side-list">
        {remaining.map(post => <Link key={post[1]} to={post[3]}><BlogArt index={postIndex(copy.posts, post[1])} compact /><div><span>{post[0]}</span><h3>{post[1]}</h3><p>{post[2]}</p></div></Link>)}
      </div>
    </section> : <p className="blog-empty">{locale.startsWith('zh') ? '该分类暂无文章。' : 'No posts in this category yet.'}</p>}
  </main>
}

function postIndex(posts: ReadonlyArray<readonly [string, string, string, string]>, title: string) {
  return posts.findIndex(post => post[1] === title)
}

function BlogArt({ index, compact = false }: { index: number, compact?: boolean }) {
  const icons = [<ChartNoAxesColumnIncreasing />, <Newspaper />, <RouteIcon />, <Boxes />, <BookOpen />]
  return <div className={`blog-art blog-art-${index}${compact ? ' compact' : ''}`} aria-hidden="true">{icons[index] ?? <BookOpen />}</div>
}
