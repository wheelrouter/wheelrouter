import { useMemo, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, Search, ExternalLink } from 'lucide-react'
import { useI18n } from '#/lib/i18n'
import snapshot from './openrouter-apps.snapshot.json'

type App = { id: string; title: string; description: string; url: string; profileUrl: string; iconUrl: string; categories: string[] }
type Ranking = { id: string; tokens: string; requests: number }
type LocalRanking = {
  appId: string | null; appTitle: string; appUrl: string; categories: string[]; totalTokens: number;
  requests: number; currentWindowRequests: number; previousWindowRequests: number;
}
const publicApps: Record<string, App> = snapshot.apps
const categories = ['coding', 'productivity', 'creative', 'entertainment'] as const
const categoryMatches: Record<string, string[]> = {
  coding: ['coding', 'cli-agent', 'ide-extension', 'code-assistant', 'app-builder'],
  productivity: ['productivity', 'personal-agent', 'research', 'general-chat'],
  creative: ['creative', 'image-gen', 'writing'],
  entertainment: ['entertainment', 'roleplay', 'companion', 'game'],
}
const categoryNames: Record<string, [string, string]> = {
  'personal-agent': ['Personal Agents', '个人智能体'], 'cli-agent': ['CLI Agents', '命令行智能体'],
  'ide-extension': ['IDE Extensions', 'IDE 扩展'], 'general-chat': ['General Chat', '通用聊天'],
  'app-builder': ['App Builders', '应用构建'], 'image-gen': ['Image Generation', '图像生成'],
  'roleplay': ['Roleplay', '角色扮演'], 'coding': ['Coding', '编程'], 'productivity': ['Productivity', '效率'],
}
const labels = {
  en: {
    title: 'App & Agent Rankings', popular: 'Most Popular', trending: 'Trending', fastest: 'Fastest growing this week',
    intro: 'Largest public apps and agents', opting: 'opting into', tracking: 'usage tracking on OpenRouter.',
    localIntro: 'Public apps and agents opting into usage tracking on WheelRouter.',
    more: 'View more', all: 'View all', global: 'Global Ranking', app: 'App', tokens: 'Tokens', today: 'Today', week: 'This week', month: 'This month',
    coding: 'Top Coding Agents', productivity: 'Top Productivity', creative: 'Top Creative', entertainment: 'Top Entertainment',
    source: 'Data source', publicSource: 'OpenRouter public rankings', localSource: 'WheelRouter usage', snapshot: 'Public snapshot',
    search: 'Search apps, agents, domains…', allCategories: 'All categories', clear: 'Clear filters', noResults: 'No apps match these filters.',
    noLocal: 'No public app usage yet.', localHelp: 'Verified public apps will appear after receiving attributed requests.',
    register: 'Register an app', resources: 'Gateway data & developer resources', previous: 'Previous page', next: 'Next page',
    of: 'of', growth: 'Growth in requests this week', new: 'New', sourceHelp: 'Imported public rankings from OpenRouter; these are not WheelRouter usage statistics.',
  },
  zh: {
    title: '应用与智能体排行榜', popular: '最受欢迎', trending: '上升趋势', fastest: '本周增长最快',
    intro: '主动', opting: '参与', tracking: 'OpenRouter 用量统计的公开应用与智能体。',
    localIntro: '主动参与 WheelRouter 用量统计的公开应用与智能体。',
    more: '查看更多', all: '查看全部', global: '全球排行', app: '应用', tokens: 'Token 数', today: '今天', week: '本周', month: '本月',
    coding: '热门编程智能体', productivity: '热门效率工具', creative: '热门创意应用', entertainment: '热门娱乐应用',
    source: '数据来源', publicSource: 'OpenRouter 公开排行', localSource: 'WheelRouter 用量', snapshot: '公开快照',
    search: '搜索应用、智能体、域名…', allCategories: '所有类别', clear: '清除筛选', noResults: '没有符合筛选条件的应用。',
    noLocal: '暂无公开应用用量。', localHelp: '经过验证的公开应用收到带归属信息的请求后会显示在这里。',
    register: '注册应用', resources: '网关数据与开发者资源', previous: '上一页', next: '下一页',
    of: '/', growth: '本周请求增长', new: '新增', sourceHelp: '数据导入自 OpenRouter 公开排行榜，不代表 WheelRouter 的用量。',
  },
}
export function compactAppTokens(value: string | number) {
  const number = Number(value)
  for (const [scale, suffix] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) {
    if (number >= scale) return `${Number((number / scale).toPrecision(3))}${suffix}`
  }
  return Number.isFinite(number) ? number.toLocaleString('en-US') : '—'
}

export function AppsMarketplace({ localRankings, developerResources, initialQuery = '', initialCategory = 'all' }: {
  localRankings: LocalRanking[]; developerResources: ReactNode; initialQuery?: string; initialCategory?: string;
}) {
  const { locale } = useI18n()
  const text = labels[locale.startsWith('zh') ? 'zh' : 'en']
  const [source, setSource] = useState<'openrouter' | 'gateway'>('openrouter')
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day')
  const [query, setQuery] = useState(initialQuery)
  const [category, setCategory] = useState(initialCategory)
  const [page, setPage] = useState(0)
  const local = useMemo(() => {
    const apps: Record<string, App> = {}
    const rows = localRankings.map((row) => {
      const id = row.appId ?? row.appUrl
      apps[id] = { id, title: row.appTitle, description: row.appUrl, url: row.appUrl,
        profileUrl: row.appId ? `/apps/${encodeURIComponent(row.appId)}` : row.appUrl, iconUrl: '', categories: row.categories }
      return { id, tokens: String(row.totalTokens), requests: row.requests }
    }).sort((left, right) => Number(right.tokens) - Number(left.tokens))
    return { apps, rows }
  }, [localRankings])
  const apps = source === 'openrouter' ? publicApps : local.apps
  const rankings = source === 'openrouter' ? snapshot.rankings[period].slice(0, 60) : local.rows
  const popular = source === 'openrouter' ? snapshot.popular : local.rows.slice(0, 4)
  const trending = source === 'openrouter' ? snapshot.trending : localRankings
    .filter((row) => row.currentWindowRequests > row.previousWindowRequests)
    .map((row) => ({ id: row.appId ?? row.appUrl, tokens: String(row.totalTokens), requests: row.requests,
      growthPercent: row.previousWindowRequests ? Math.round((row.currentWindowRequests / row.previousWindowRequests - 1) * 100) : null }))
    .sort((left, right) => (right.growthPercent ?? Infinity) - (left.growthPercent ?? Infinity)).slice(0, 8)
  const filtered = rankings.filter((row) => {
    const app = apps[row.id]
    return app && (!query.trim() || `${app.title} ${app.url} ${app.categories.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
      && (category === 'all' || app.categories.some((item) => (categoryMatches[category] ?? [category]).includes(item)))
  })
  const pageCount = Math.max(1, Math.ceil(filtered.length / 20))
  const currentPage = Math.min(page, pageCount - 1)
  const visible = filtered.slice(currentPage * 20, currentPage * 20 + 20)

  function changeFilter(nextCategory: string, nextQuery = query) {
    setCategory(nextCategory); setQuery(nextQuery); setPage(0)
    const url = new URL(window.location.href)
    if (nextCategory === 'all') url.searchParams.delete('category'); else url.searchParams.set('category', nextCategory)
    if (nextQuery.trim()) url.searchParams.set('q', nextQuery.trim()); else url.searchParams.delete('q')
    window.history.replaceState(window.history.state, '', url)
  }
  function showCategory(next: string) {
    changeFilter(next)
    document.getElementById('global-ranking')?.scrollIntoView({ behavior: 'smooth' })
  }
  function icon(app: App) {
    return <span className="marketplace-icon" aria-hidden="true"><span>{app.title.slice(0, 1)}</span>{app.iconUrl
      ? <img src={app.iconUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true }} />
      : null}</span>
  }
  function appLink(app: App, children: ReactNode, className?: string) {
    return <a href={app.profileUrl} className={className} {...(source === 'openrouter' ? { target: '_blank', rel: 'noreferrer', title: `${app.title} · OpenRouter` } : {})}>{children}</a>
  }
  function empty() {
    return <div className="marketplace-empty"><p>{source === 'gateway' && !local.rows.length ? text.noLocal : text.noResults}</p>
      {source === 'gateway' && !local.rows.length ? <><span>{text.localHelp}</span><a href="/dashboard#apps">{text.register}</a></> : <button data-slot="apps-marketplace-button" onClick={() => changeFilter('all', '')}>{text.clear}</button>}
    </div>
  }
  function rows(items: Ranking[]) {
    return <table className="marketplace-table"><thead><tr><th>{text.app}</th><th>{text.tokens}</th></tr></thead><tbody>{items.map((row) => {
      const app = apps[row.id]; if (!app) return null
      return <tr key={row.id}><td>{appLink(app, <>{icon(app)}<span>{app.title}</span></>)}</td><td>{compactAppTokens(row.tokens)}</td></tr>
    })}</tbody></table>
  }
  return <main className="apps-marketplace">
    <header className="marketplace-heading"><h1>{text.title}</h1><label className="marketplace-source-control"><select aria-label={text.source} title={source === 'openrouter' ? text.sourceHelp : text.localSource} value={source} onChange={(event) => { setSource(event.target.value as typeof source); setPage(0) }}><option value="openrouter">{text.publicSource}</option><option value="gateway">{text.localSource}</option></select>{source === 'openrouter' ? <span>{text.snapshot} · {snapshot.observedAt.slice(0, 10)}</span> : null}</label></header>
    <section className="marketplace-popular" aria-labelledby="popular-apps">
      <h2 id="popular-apps">{text.popular}</h2>
      <p className="marketplace-description">{source === 'openrouter' ? <>{text.intro} <a href="https://openrouter.ai/docs/app-attribution" target="_blank" rel="noreferrer">{text.opting}</a> {text.tracking}</> : text.localIntro} <a href="#global-ranking" onClick={() => changeFilter('all', '')}>{text.more} →</a></p>
      {popular.length ? <div className="marketplace-popular-grid">{popular.map((row) => {
        const app = apps[row.id]
        return <div key={row.id}>{appLink(app, <><div className="popular-icon">{icon(app)}</div><div className="popular-copy"><h3>{app.title}</h3><p>{app.description}</p><span>{compactAppTokens(row.tokens)} tokens</span></div></>, 'marketplace-popular-card')}</div>
      })}</div> : empty()}
    </section>
    <section className="marketplace-trending" aria-labelledby="trending-apps">
      <div className="marketplace-section-heading"><h2 id="trending-apps">{text.trending}</h2><span>{text.fastest}</span></div>
      {trending.length ? <div className="marketplace-trending-scroll" tabIndex={0} aria-label={text.trending}>{trending.map((row) => {
        const app = apps[row.id]
        return <div key={row.id}>{appLink(app, <>{icon(app)}<h3>{app.title}</h3><div className="trending-stats"><span>{compactAppTokens(row.tokens)}</span><span className="marketplace-growth" title={source === 'gateway' ? text.growth : undefined}>{row.growthPercent === null ? text.new : row.growthPercent > 999 ? '>999%' : `+${row.growthPercent}%`}</span></div></>, 'marketplace-trending-card')}</div>
      })}</div> : empty()}
    </section>
    <div className="marketplace-category-grid">{categories.map((key) => {
      const items = source === 'openrouter' ? snapshot.leaderboards[key] : local.rows.filter((row) => apps[row.id].categories.some((item) => categoryMatches[key].includes(item))).slice(0, 5)
      return <section className="marketplace-category-board" key={key}><div className="marketplace-section-heading"><h2>{text[key]}</h2><button data-slot="apps-marketplace-button" onClick={() => showCategory(key)}>{text.all}</button></div>{items.length ? rows(items) : empty()}</section>
    })}</div>
    <section className="marketplace-global" id="global-ranking" aria-labelledby="global-apps">
      <div className="marketplace-section-heading"><h2 id="global-apps">{text.global}</h2>{source === 'openrouter' ? <select aria-label={locale.startsWith('zh') ? '排行时间范围' : 'Ranking period'} value={period} onChange={(event) => { setPeriod(event.target.value as typeof period); setPage(0) }}><option value="day">{text.today}</option><option value="week">{text.week}</option><option value="month">{text.month}</option></select> : null}</div>
      <div className="marketplace-filters"><label><Search size={17} aria-hidden="true"/><input type="search" aria-label={text.search} placeholder={text.search} value={query} onChange={(event) => changeFilter(category, event.target.value)}/></label><select aria-label={text.allCategories} value={category} onChange={(event) => changeFilter(event.target.value)}><option value="all">{text.allCategories}</option>{categories.map((key) => <option key={key} value={key}>{text[key]}</option>)}{category !== 'all' && !categories.some((key) => key === category) ? <option value={category}>{category}</option> : null}</select>{query || category !== 'all' ? <button data-slot="apps-marketplace-button" onClick={() => changeFilter('all', '')}>{text.clear}</button> : null}</div>
      {visible.length ? <><ol className="marketplace-global-list">{visible.map((row, index) => {
        const app = apps[row.id]
        return <li key={row.id}>{appLink(app, <><span className="global-app-rank">{currentPage * 20 + index + 1}.</span>{icon(app)}<div className="global-app-copy"><h3>{app.title}</h3><p>{app.description}</p><div className="global-app-categories">{app.categories.map((item) => <span key={item}>{categoryNames[item]?.[locale.startsWith('zh') ? 1 : 0] ?? item.replaceAll('-', ' ')}</span>)}</div></div><div className="global-app-tokens">{compactAppTokens(row.tokens)} <span>tokens</span><ChevronRight size={14} aria-hidden="true"/></div></>, 'marketplace-global-row')}</li>
      })}</ol><div className="marketplace-pagination"><button data-slot="apps-marketplace-button" aria-label={text.previous} disabled={!currentPage} onClick={() => setPage(currentPage - 1)}><ArrowLeft size={17}/></button><span>{currentPage * 20 + 1}–{Math.min((currentPage + 1) * 20, filtered.length)} {text.of} {filtered.length}</span><button data-slot="apps-marketplace-button" aria-label={text.next} disabled={currentPage === pageCount - 1} onClick={() => setPage(currentPage + 1)}><ArrowRight size={17}/></button></div></> : empty()}
    </section>
    <footer className="marketplace-source">{source === 'openrouter' ? <p><a href={snapshot.sourceUrl} target="_blank" rel="noreferrer">{text.snapshot} · {snapshot.observedAt.slice(0, 10)} <ExternalLink size={12}/></a><span>{text.sourceHelp}</span></p> : null}<a href="/dashboard#apps">{text.register}</a></footer>
    <details className="marketplace-resources"><summary>{text.resources}</summary>{developerResources}</details>
  </main>
}
