import { ArrowRight, Check, Columns2, Copy, ExternalLink, FlaskConical, KeyRound, MessageSquare, Plus, Star, Terminal, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ChatModelIcon } from '#/components/chat/ChatModelIcon'
import { useModelPickerPins } from '#/components/chat/use-model-picker-pins'
import type { OpenRouterAliasFact } from '#/lib/openrouter-model-detail'
import { modelAliasCopy } from './model-alias-copy'
import './model-alias-detail.css'

export type ModelAliasDetailProps = {
  kind?: 'alias' | 'router'
  id: string
  name: string
  description: string
  alias: OpenRouterAliasFact | null
  locale: 'en' | 'zh-CN'
  isCallable: boolean
}
type SnippetId = 'typescript' | 'python' | 'fetch' | 'curl'
const languages: Array<{ id: SnippetId; label: string }> = [
  { id: 'typescript', label: 'TypeScript (OpenAI)' }, { id: 'python', label: 'Python (OpenAI)' }, { id: 'fetch', label: 'TypeScript (fetch)' }, { id: 'curl', label: 'cURL' },
]
const shellQuote = (value: string) => `'${value.replaceAll("'", `'"'"'`)}'`

export function buildAliasSnippets(id: string, origin: string) {
  const model = JSON.stringify(id)
  const base = JSON.stringify(`${origin}/api/v1`)
  const body = { model: id, messages: [{ role: 'user', content: 'Hello from WheelRouter' }] }
  const curl = (stream: boolean) => [
    `curl${stream ? ' -N' : ''} ${shellQuote(`${origin}/api/v1/chat/completions`)} \\`,
    '  -H "Authorization: Bearer $AI_GATEWAY_API_KEY" \\',
    "  -H 'Content-Type: application/json' \\",
    `  -d ${shellQuote(JSON.stringify(stream ? { ...body, stream: true } : body, null, 2))}`,
  ].join('\n')
  return {
    typescript: `import OpenAI from 'openai'\n\nconst client = new OpenAI({\n  apiKey: process.env.AI_GATEWAY_API_KEY,\n  baseURL: ${base},\n})\n\nconst response = await client.chat.completions.create({\n  model: ${model},\n  messages: [{ role: 'user', content: 'Hello from WheelRouter' }],\n})\n\nconsole.log(response.choices[0]?.message.content)`,
    python: `import os\nfrom openai import OpenAI\n\nclient = OpenAI(\n    api_key=os.environ["AI_GATEWAY_API_KEY"],\n    base_url=${base},\n)\n\nresponse = client.chat.completions.create(\n    model=${model},\n    messages=[{"role": "user", "content": "Hello from WheelRouter"}],\n)\n\nprint(response.choices[0].message.content)`,
    fetch: `const response = await fetch(${JSON.stringify(`${origin}/api/v1/chat/completions`)}, {\n  method: 'POST',\n  headers: {\n    Authorization: \`Bearer \${process.env.AI_GATEWAY_API_KEY}\`,\n    'Content-Type': 'application/json',\n  },\n  body: JSON.stringify(${JSON.stringify(body, null, 2)}),\n})\n\nif (!response.ok) throw new Error(\`Request failed: \${response.status}\`)\nconsole.log(await response.json())`,
    curl: curl(false), stream: curl(true),
  }
}

export function ModelAliasDetail({ kind = 'alias', id, name, description, alias, locale, isCallable }: ModelAliasDetailProps) {
  const copy = modelAliasCopy[locale]
  const [language, setLanguage] = useState<SnippetId>('typescript')
  const [origin, setOrigin] = useState('https://your-gateway.example')
  const [playground, setPlayground] = useState(false)
  const [copied, setCopied] = useState<{ item: string; failed: boolean } | null>(null)
  const tabs = useRef<Array<HTMLButtonElement | null>>([])
  const playgroundTrigger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const pins = useModelPickerPins('agw.pinned-models')
  const target = kind === 'alias' && alias?.id === id ? alias.target : null
  const [vendor, ...slug] = id.split('/')
  const snippets = buildAliasSnippets(id, origin)
  const local = (path: string) => `${path}${path.includes('?') ? '&' : '?'}locale=${locale}`
  const modelHref = (modelId: string) => local(`/models/${modelId.split('/').map(encodeURIComponent).join('/')}`)
  const playgroundHref = local(`/playground?model=${encodeURIComponent(id)}`)
  const copyText = async (item: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied({ item, failed: false }) }
    catch { setCopied({ item, failed: true }) }
  }
  useEffect(() => { setOrigin(window.location.origin) }, [])
  useEffect(() => { setCopied(null); setPlayground(false) }, [id])
  useEffect(() => {
    if (!playground) return
    closeButton.current?.focus()
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setPlayground(false); playgroundTrigger.current?.focus() } }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [playground])
  const close = () => { setPlayground(false); playgroundTrigger.current?.focus() }
  function codeBlock(item: string, text: string) {
    return <div className="model-alias-code"><button type="button" aria-label={`${copy.copy}: ${item}`} onClick={() => void copyText(item, text)}>{copied?.item === item && !copied.failed ? <Check size={14} /> : <Copy size={14} />}{copied?.item === item && !copied.failed ? copy.copied : copy.copy}</button><pre><code>{text}</code></pre></div>
  }
  return <div className={`model-alias-layout${playground ? ' model-alias-playground-open' : ''}`}>
    <main className="model-alias-detail" lang={locale} data-model-detail-id={id} data-model-detail-type={kind}>
      <header className="model-alias-hero">
        <div className="model-alias-heading"><span className="model-alias-logo" aria-hidden="true"><ChatModelIcon model={{ id }} size={19} /></span><h1>{name}</h1>{kind === 'alias' && <><button className="model-alias-badge" type="button" onClick={() => void copyText('latest', id)}>{copied?.item === 'latest' && !copied.failed ? copy.copied.toUpperCase() : 'LATEST'}</button>{target ? <a className="model-alias-target" href={modelHref(target.id)} title={copy.targetLabel}><ArrowRight size={14} />{target.name.replace(/^[^:]+:\s*/, '')}</a> : <span className="model-alias-target model-alias-unknown">{copy.targetUnknown}</span>}</>}</div>
        <div className="model-alias-actions"><a href={local(`/compare?models=${encodeURIComponent(id)}`)}><Columns2 size={16} />{copy.compare}</a><button ref={playgroundTrigger} type="button" aria-expanded={playground} aria-controls="model-alias-playground" onClick={() => setPlayground(!playground)}><FlaskConical size={16} />{copy.playground}</button></div>
        <div className="model-alias-slug"><span><a href={local(`/models?q=${encodeURIComponent(vendor)}`)}>{vendor}</a>/{slug.join('/')}</span><button type="button" aria-label={copy.copyId} onClick={() => void copyText('model-id', id)}>{copied?.item === 'model-id' && !copied.failed ? <Check size={14} /> : <Copy size={14} />}</button><button className="model-alias-pin" type="button" aria-label={pins.ids.includes(id) ? copy.unpin : copy.pin} aria-pressed={pins.ids.includes(id)} onClick={() => pins.toggle(id)}><Star size={15} fill={pins.ids.includes(id) ? 'currentColor' : 'none'} /></button></div>
        <p className="model-alias-description">{description || (kind === 'alias' ? copy.aliasAnswer : copy.routerParameters)}</p>
      </header>
      <div className="model-alias-content">
        <section className="model-alias-quickstart" aria-labelledby="alias-quick-start"><h2 id="alias-quick-start"><Terminal size={17} />{copy.quickStart}</h2><p className="model-alias-intro">{copy.intro}</p>
          <div className="model-alias-steps">
            <section className="model-alias-step"><span className="model-alias-step-number">1</span><h3>{copy.keyTitle}</h3><p>{copy.keyBody}</p><a className="model-alias-primary" href={local('/dashboard') + '#api-keys'}><Plus size={16} />{copy.createKey}<ExternalLink size={13} /></a>{codeBlock('environment', 'export AI_GATEWAY_API_KEY=sk-agw_...')}</section>
            <section className="model-alias-step"><span className="model-alias-step-number">2</span><h3>{copy.requestTitle}</h3><p>{copy.requestBody} <code>{id}</code></p><p>{copy.apiNote}</p>{!isCallable && <p className="model-alias-eligibility">{copy.notCallable}</p>}<p>{copy.sdkNote} <a href={local('/docs/client-sdks/overview')}>{copy.sdkDocs}</a></p>
              <div className="model-alias-languages" role="tablist" aria-label={copy.requestTitle}>{languages.map((item, index) => <button type="button" key={item.id} ref={element => { tabs.current[index] = element }} id={`alias-tab-${item.id}`} role="tab" aria-selected={language === item.id} aria-controls="alias-request-code" tabIndex={language === item.id ? 0 : -1} onClick={() => setLanguage(item.id)} onKeyDown={event => {
                const next = event.key === 'ArrowRight' ? (index + 1) % languages.length : event.key === 'ArrowLeft' ? (index + languages.length - 1) % languages.length : event.key === 'Home' ? 0 : event.key === 'End' ? languages.length - 1 : null
                if (next !== null) { event.preventDefault(); setLanguage(languages[next].id); tabs.current[next]?.focus() }
              }}>{item.label}</button>)}</div><div id="alias-request-code" role="tabpanel" aria-labelledby={`alias-tab-${language}`} tabIndex={0}>{codeBlock(language, snippets[language])}</div>
            </section>
            <section className="model-alias-step"><span className="model-alias-step-number">3</span><h3>{copy.streamingTitle}</h3><p>{copy.streamingBody}</p>{codeBlock('stream', snippets.stream)}</section>
          </div>
          <section className="model-alias-endpoint"><h3>{copy.endpoint}</h3><p>{copy.endpointBody}</p><code><strong>POST</strong> {origin}/api/v1/chat/completions</code><dl><div><dt>Authorization</dt><dd>Bearer $AI_GATEWAY_API_KEY</dd></div><div><dt>Content-Type</dt><dd>application/json</dd></div><div><dt>Model</dt><dd>{id}</dd></div></dl><h3>{copy.parameters}</h3><p>{kind === 'alias' ? copy.parameterBody : copy.routerParameters}</p><a href={local('/api-reference')}>{copy.apiDocs}<ArrowRight size={14} /></a></section>
          <section className="model-alias-faq"><h2>{copy.faq}</h2><details><summary>{kind === 'alias' ? copy.aliasQuestion : copy.routerQuestion}</summary><p>{kind === 'alias' ? copy.aliasAnswer : description || copy.routerParameters}</p></details><details><summary>{copy.pricingQuestion}</summary><p>{kind === 'alias' ? copy.pricingAnswer : copy.routerPricing}</p>{target && <a href={modelHref(target.id)}>{target.name}<ArrowRight size={14} /></a>}</details></section>
        </section>
        <aside className="model-alias-top-models"><h2>{copy.topModels} {name.replace(/^[^:]+:\s*/, '')}</h2><p>{copy.noStats}</p><small>{kind === 'alias' ? copy.noStatsBody : copy.routerStatsBody}</small></aside>
      </div>
      <span className="model-alias-copy-feedback" role="status">{copied ? copied.failed ? copy.copyFailed : copy.copied : ''}</span>
    </main>
    {playground && <aside id="model-alias-playground" className="model-alias-playground" aria-label={copy.playground}><header><strong>{copy.playground}</strong><a href="#alias-quick-start" onClick={close}><Terminal size={15} /><span>{copy.quickStart}</span></a><button type="button" ref={closeButton} aria-label={copy.close} onClick={close}><X size={17} /></button></header><div><FlaskConical size={27} /><h2>{copy.playgroundTitle}</h2><code>{id}</code><p>{copy.playgroundBody}</p><p>{isCallable ? copy.callable : copy.notCallable}</p><a className="model-alias-primary" href={playgroundHref}><KeyRound size={15} />{copy.openPlayground}</a><a className="model-alias-chat" href={local(`/chat?models=${encodeURIComponent(id)}`)}><MessageSquare size={15} />{copy.openChat}<ArrowRight size={14} /></a></div></aside>}
  </div>
}
