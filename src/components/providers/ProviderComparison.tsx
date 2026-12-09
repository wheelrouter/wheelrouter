import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { ArrowUpRight, ChevronDown, Search, X } from 'lucide-react'
import { useI18n } from '#/lib/i18n'
import { providerDirectoryCopy } from './provider-directory-copy'
import { compactProviderTokens, localProviderEntries, publicProviderSnapshot, providerRetention, type ProviderEntry, type ProviderLocalStatus } from './provider-directory-data'

export function ProviderComparison({ status, source = 'openrouter', initialSelected = [] }: { status: ProviderLocalStatus[]; source?: 'openrouter' | 'gateway'; initialSelected?: string[] }) {
  const { locale } = useI18n()
  const zh = locale.startsWith('zh')
  const text = providerDirectoryCopy[zh ? 'zh' : 'en']
  const providers: ProviderEntry[] = useMemo(() => source === 'openrouter' ? publicProviderSnapshot.providers : localProviderEntries(status), [source, status])
  const [selected, setSelected] = useState(() => [...new Set(initialSelected)].filter((id) => providers.some((provider) => provider.id === id)).slice(0, 4))
  const [picker, setPicker] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(false)
  const pickerRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (picker === null) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setPicker(null); return }
      if (event.key !== 'Tab') return
      const focusable = Array.from(pickerRef.current?.querySelectorAll<HTMLElement>('input,button:not(:disabled)') ?? [])
      const first = focusable[0], last = focusable.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', handleKey)
    pickerRef.current?.querySelector('input')?.focus()
    return () => { document.removeEventListener('keydown', handleKey); previous?.focus() }
  }, [picker])
  const entries = selected.flatMap((id) => providers.find((provider) => provider.id === id) ?? [])
  const normalizedQuery = query.trim().toLowerCase()
  const pickerProviders = providers.filter((provider) => `${provider.name} ${provider.id}`.toLowerCase().includes(normalizedQuery))
  const displayNames = new Intl.DisplayNames([zh ? 'zh-CN' : 'en'], { type: 'region' })
  function update(next: string[]) {
    setSelected(next)
    const url = new URL(window.location.href)
    if (next.length) url.searchParams.set('providers', next.join(',')); else url.searchParams.delete('providers')
    window.history.replaceState(window.history.state, '', url)
  }
  function choose(id: string) {
    const next = [...selected]
    next[picker ?? next.length] = id
    update(next)
    setPicker(null); setQuery('')
  }
  function open(index: number) { setPicker(index); setQuery('') }
  function pickerOptions() {
    return Array.from(
      pickerRef.current?.querySelectorAll<HTMLButtonElement>(
        '[data-provider-picker-option="true"]:not(:disabled)',
      ) ?? [],
    )
  }
  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const options = pickerOptions()
    const target = event.key === 'ArrowDown' ? options[0] : options.at(-1)
    if (!target) return
    event.preventDefault()
    target.focus()
  }
  function handleOptionKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const options = pickerOptions()
    const current = options.indexOf(event.currentTarget)
    if (current < 0 || options.length === 0) return
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? options.length - 1
        : event.key === 'ArrowDown'
          ? (current + 1) % options.length
          : (current - 1 + options.length) % options.length
    event.preventDefault()
    options[next]?.focus()
  }
  const profile = (provider: ProviderEntry) => source === 'openrouter' ? `https://openrouter.ai/provider/${encodeURIComponent(provider.id)}` : `/providers/${encodeURIComponent(provider.id)}`
  const boolean = (value: boolean | null) => value === null ? '—' : value ? text.yes : text.no
  const policy = (url: string | null, title: string) => url ? <a href={url} target="_blank" rel="noreferrer">{title}<ArrowUpRight size={12}/></a> : '—'
  type Row = { label: string; value: (provider: ProviderEntry) => ReactNode; score?: (provider: ProviderEntry) => number | null }
  const sections: { title: string; rows: Row[] }[] = [
    { title: zh ? '概览' : 'Overview', rows: [
      { label: text.models, value: (p) => p.modelCount ?? '—', score: (p) => p.modelCount },
      { label: zh ? '免费模型' : 'Free models', value: (p) => p.freeModelCount ?? '—', score: (p) => p.freeModelCount },
      { label: zh ? '模态' : 'Modalities', value: (p) => p.modalities.length ? p.modalities.join(', ') : '—' },
      { label: zh ? '24 小时 Token' : 'Tokens (24h)', value: (p) => compactProviderTokens(p.dailyTokens), score: (p) => p.dailyTokens },
      { label: zh ? '30 天 Token' : 'Tokens (30d)', value: (p) => compactProviderTokens(p.monthlyTokens), score: (p) => p.monthlyTokens },
      { label: text.headquarters, value: (p) => p.headquarters ? displayNames.of(p.headquarters) ?? p.headquarters : '—' },
    ] },
    { title: zh ? '隐私与数据处理' : 'Privacy and data handling', rows: [
      { label: text.trains, value: (p) => boolean(p.trains), score: (p) => p.trains === null ? null : Number(!p.trains) },
      { label: zh ? '提示词保留' : 'Prompt retention', value: (p) => providerRetention(p) === 'limited' ? `${p.retentionDays} ${text.days}` : providerRetention(p) === 'unknown' ? '—' : providerRetention(p) === 'zero' ? text.zero : text.retains },
      { label: text.moderationColumn, value: (p) => boolean(p.moderation) },
    ] },
    { title: zh ? '接入与文档' : 'Access and documents', rows: [
      { label: text.byokColumn, value: (p) => boolean(p.byok), score: (p) => p.byok === null ? null : Number(p.byok) },
      { label: text.termsColumn, value: (p) => policy(p.termsUrl, text.terms) },
      { label: text.privacyColumn, value: (p) => policy(p.privacyUrl, text.privacy) },
    ] },
  ]
  return <main className="provider-comparison-page">
    <nav aria-label={zh ? '面包屑' : 'Breadcrumb'}><a href="/dashboard#workspaces">{zh ? '首页' : 'Home'}</a><span>›</span><a href="/providers">{text.title}</a><span>›</span><span>{text.compare}</span></nav>
    <h1>{entries.length > 1 ? `${entries.map((p) => p.name).join(' vs ')}${zh ? '：服务商比较' : ': provider comparison'}` : text.compareTitle}</h1>
    <p className="provider-comparison-description">{zh ? '并排比较服务商的模型目录、吞吐量、数据处理与保留政策、BYOK 支持、服务条款和隐私政策。' : 'Compare model providers on OpenRouter side by side — catalog size and throughput, data handling and retention policies, BYOK support, and their terms of service and privacy policies.'}</p>
    <div className="provider-comparison-controls"><label><input type="checkbox" role="switch" checked={highlight} onChange={(event) => setHighlight(event.target.checked)}/>{zh ? '突出显示最佳项' : 'Highlight best'}</label>{selected.length < 4 ? <button data-slot="provider-directory-button" onClick={() => open(selected.length)}>{zh ? '添加服务商' : 'Add provider'}<ChevronDown size={15}/></button> : null}</div>
    <div aria-label={text.compareTitle} className="provider-comparison-scroll" role="region" tabIndex={0}><table><caption className="sr-only">{text.compareTitle}</caption><thead><tr><th scope="col" aria-label={zh ? '比较指标' : 'Comparison metric'}/>{Array.from({ length: Math.max(2, entries.length) }, (_, index) => <th scope="col" key={index}>{entries[index] ? <div className="provider-comparison-column"><strong>{entries[index].name}</strong><button data-slot="provider-directory-button" onClick={() => open(index)}>{zh ? '更换服务商' : 'Change provider'}<ChevronDown size={13}/></button><a href={profile(entries[index])} {...(source === 'openrouter' ? { target: '_blank', rel: 'noreferrer' } : {})}>{text.details}<ArrowUpRight size={12}/></a><button data-slot="provider-directory-button" className="provider-comparison-remove" aria-label={`${zh ? '移除' : 'Remove'} ${entries[index].name}`} onClick={() => update(selected.filter((_, i) => i !== index))}><X size={14}/></button></div> : <button data-slot="provider-directory-button" className="provider-comparison-add" onClick={() => open(index === 1 && !entries.length ? 0 : index)}>{zh ? `添加第${index + 1}个服务商进行比较` : `Add ${index === 0 ? 'first' : 'second'} provider to compare`}<ChevronDown size={15}/></button>}</th>)}</tr></thead>
      {sections.map((section) => <tbody key={section.title}><tr className="provider-comparison-section"><th colSpan={Math.max(2, entries.length) + 1}>{section.title}</th></tr>{section.rows.map((row) => {
        const scores = row.score ? entries.flatMap((p) => row.score!(p) ?? []) : []
        const best = scores.length ? Math.max(...scores) : null
        return <tr key={row.label}><th scope="row">{row.label}</th>{Array.from({ length: Math.max(2, entries.length) }, (_, index) => <td key={index} className={highlight && entries.length > 1 && entries[index] && row.score && best !== null && row.score(entries[index]) === best ? 'is-best' : ''}>{entries[index] ? row.value(entries[index]) : '—'}</td>)}</tr>
      })}</tbody>)}
    </table></div>
    <p className="provider-directory-attribution">{source === 'openrouter' ? <><a href={publicProviderSnapshot.sourceUrl} target="_blank" rel="noreferrer">{text.publicSource}</a> · {publicProviderSnapshot.fetchedAtUtc.slice(0, 10)}. {text.publicNote}</> : text.localNote}</p>
    {picker !== null ? <div className="provider-picker-overlay" onClick={() => setPicker(null)}><section ref={pickerRef} className="provider-picker" role="dialog" aria-modal="true" aria-label={text.selectProvider} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === 'Escape') setPicker(null) }}><header><label><Search size={16}/><input type="search" autoComplete="off" name="provider-comparison-search" placeholder={text.search} aria-label={text.search} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={handleSearchKeyDown}/></label><button data-slot="provider-directory-button" aria-label={zh ? '关闭' : 'Close'} onClick={() => setPicker(null)}><X size={16}/></button></header><div>{pickerProviders.length ? pickerProviders.map((p) => <button data-provider-picker-option="true" data-slot="provider-directory-button" key={p.id} aria-label={`${p.name} ${p.modelCount ?? '—'} ${text.models}`} disabled={selected.includes(p.id)} onClick={() => choose(p.id)} onKeyDown={handleOptionKeyDown}><span>{p.name}</span><small>{p.modelCount ?? '—'} {text.models}</small></button>) : <p className="provider-picker-empty" role="status">{text.noResults}</p>}</div></section></div> : null}
  </main>
}
