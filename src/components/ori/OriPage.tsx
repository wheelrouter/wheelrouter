import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, Check, Code2, Copy, Gauge, GraduationCap, Hash, Mail, Monitor, Plug, RotateCcw, SquareTerminal } from 'lucide-react'

import { useI18n } from '#/lib/i18n'
import { oriCopy, type OriCopy } from './ori-copy'
import './ori.css'

const harnesses = ['claude', 'codex', 'hermes', 'opencode', 'pi', 'grok', 'prime-agent'] as const
const sectionIds = ['harness', 'code', 'eval', 'intern', 'desktop', 'availability'] as const
const icons = [Plug, Code2, Gauge, GraduationCap, Monitor, Mail]

export function OriPage() {
  const { locale } = useI18n()
  const copy = oriCopy[locale.startsWith('zh') ? 'zh-CN' : 'en']
  const [active, setActive] = useState<string>('harness')
  const [harness, setHarness] = useState(0)
  const [replay, setReplay] = useState(0)
  const [origin, setOrigin] = useState('https://your-gateway.example')
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    setOrigin(window.location.origin)
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible[0]) setActive(visible[0].target.id)
    }, { rootMargin: '-100px 0px -55% 0px' })
    for (const id of sectionIds) {
      const section = document.getElementById(id)
      if (section) observer.observe(section)
    }
    return () => observer.disconnect()
  }, [])

  const local = (path: string) => `${path}?locale=${locale}`
  const snippet = [
    `curl '${origin}/v1/chat/completions'`,
    '  -H "Authorization: Bearer $AI_GATEWAY_API_KEY"',
    "  -H 'Content-Type: application/json'",
    `  -d '{"model":"openai/gpt-4.1-mini","messages":[{"role":"user","content":"Hello"}]}'`,
  ].join(' \\\n')

  return <main className="ori-page" lang={locale}>
    <section className="ori-hero" aria-labelledby="ori-title">
      <OriOrb />
      <div className="ori-hero-content">
        <p className="ori-eyebrow">{copy.eyebrow}</p>
        <h1 id="ori-title">{copy.title}<br /><span>{copy.titleEnd}</span></h1>
        <p className="ori-hero-intro">{copy.intro}</p>
        <div className="ori-choice-panel ori-corners">
          <h2>{copy.choose}</h2>
          <div>
            <a href="#harness"><SquareTerminal />{copy.terminal}</a>
            <a href="#intern"><Hash />{copy.slack}</a>
            <a href="#desktop"><Monitor />{copy.desktop}</a>
          </div>
        </div>
      </div>
      <a className="ori-scroll" href="#harness" aria-label={copy.scroll}><ArrowDown size={20} /></a>
    </section>

    <div className="ori-products">
      <nav className="ori-product-nav" aria-label={copy.nav}>
        {sectionIds.map((id, index) => {
          const Icon = icons[index]
          return <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined} onClick={() => setActive(id)}><Icon size={15} />{copy[id]}</a>
        })}
      </nav>
      <div className="ori-product-content">
        <ProductSection id="harness" eyebrow="ORI <HARNESS> · CLI" title={copy.harnessTitle} body={copy.harnessBody}>
          <div className="ori-actions"><CopyCommand text={`ori ${harnesses[harness]}`} copy={copy} /><ExternalLink href="https://openrouter.ai/ori/harness">{copy.officialHarness}</ExternalLink></div>
          <div className="ori-harness-tabs" role="tablist" aria-label={copy.harness}>
            {harnesses.map((name, index) => <button key={name} id={`ori-tab-${name}`} ref={(element) => { tabRefs.current[index] = element }} role="tab" aria-selected={index === harness} aria-controls="ori-terminal-panel" tabIndex={index === harness ? 0 : -1} onClick={() => setHarness(index)} onKeyDown={(event) => {
              const next = event.key === 'ArrowRight' ? (index + 1) % harnesses.length : event.key === 'ArrowLeft' ? (index + harnesses.length - 1) % harnesses.length : event.key === 'Home' ? 0 : event.key === 'End' ? harnesses.length - 1 : null
              if (next !== null) { event.preventDefault(); setHarness(next); tabRefs.current[next]?.focus() }
            }}>{name}</button>)}
          </div>
          <div className="ori-terminal ori-corners" id="ori-terminal-panel" role="tabpanel" aria-labelledby={`ori-tab-${harnesses[harness]}`} tabIndex={0}>
            <div className="ori-window-bar"><i /><i /><i /><span>ori {harnesses[harness]} · zsh</span><small>{copy.preview}</small></div>
            <div className="ori-terminal-body"><pre>$ ori {harnesses[harness]}</pre><div className="ori-terminal-note"><strong>{copy.officialCommand}</strong><p>{copy.installFirst}</p></div><span className="ori-cursor">&gt; ▍</span></div>
          </div>
        </ProductSection>
        <ProductSection id="code" eyebrow="AI GATEWAY · API" title={copy.codeTitle} body={copy.codeBody}>
          <div className="ori-actions"><a className="ori-button ori-primary" href={local('/docs')}>{copy.apiDocs}<ArrowRight size={16} /></a><ExternalLink href="https://openrouter.ai/ori#code">{copy.officialCode}</ExternalLink></div>
          <div className="ori-api-example ori-corners"><div className="ori-window-bar"><i /><i /><i /><span>WheelRouter · curl</span></div><CopyCommand text={snippet} copy={copy} multiline /><p>{copy.keyHint}</p></div>
        </ProductSection>
        <ProductSection id="eval" eyebrow="ORI EVAL · CLI" title={copy.evalTitle} body={copy.evalBody}>
          <div className="ori-actions"><ExternalLink href="https://openrouter.ai/ori/eval">{copy.officialEval}</ExternalLink><a className="ori-button" href={local('/chat')}>{copy.compare}<ArrowRight size={16} /></a></div>
          <div className="ori-eval-preview ori-corners"><p>{copy.evalPrompt}</p>{[copy.quality, copy.latency, copy.cost].map((label, i) => <div key={label}><span>{['✶', '◇', '◆'][i]} {label}</span><div className="ori-eval-track" /><small>{copy.measure}</small></div>)}<footer>{copy.preview} · {copy.official}</footer></div>
        </ProductSection>
        <ProductSection id="intern" eyebrow="ORI INTERN" badge={copy.waitlist} title={copy.internTitle} body={copy.internBody}>
          <div className="ori-actions"><ExternalLink href="https://openrouter.ai/ori#waitlist" primary>{copy.waitlist}</ExternalLink><span className="ori-status-note">{copy.unavailable}</span></div>
          <div className="ori-slack-preview ori-corners"><div className="ori-window-bar"><Hash size={15} /><strong>team-updates</strong><small>Slack · {copy.preview}</small></div><div className="ori-message"><span className="ori-avatar">Y</span><div><strong>You <small>9:41</small></strong><p>{copy.slackPrompt}</p></div></div><div className="ori-message"><span className="ori-avatar ori-avatar-purple">✦</span><div><strong>ori <small>APP · {copy.preview}</small></strong><p>{copy.slackReply}</p></div></div><footer>{copy.skills}<code>{copy.skillsValue}</code></footer></div>
        </ProductSection>
        <ProductSection id="desktop" eyebrow="ORI DESKTOP" badge={copy.waitlist} title={copy.desktopTitle} body={copy.desktopBody}>
          <div className="ori-actions"><ExternalLink href="https://openrouter.ai/ori#desktop" primary>{copy.officialDesktop}</ExternalLink><button className="ori-button ori-replay" onClick={() => setReplay((value) => value + 1)}><RotateCcw size={14} />{copy.replay}</button></div>
          <div className="ori-desktop-preview" key={replay}><div className="ori-window-bar"><strong>Ori</strong><span>File　Edit　View　Window</span><small>{copy.preview}</small></div><div className="ori-desktop-window"><div className="ori-window-bar"><i /><i /><i /><span>Ori</span></div><div className="ori-desktop-grid"><aside><small>{copy.sessions}</small>{[copy.sessionOne, copy.sessionTwo, copy.sessionThree].map((text) => <p key={text}>• {text}</p>)}</aside><div><h3>{copy.workOn}</h3><p>{copy.workHint}</p><a className="ori-button" href={local('/chat')}>{copy.openChat}<ArrowRight size={14} /></a><div className="ori-task-preview">◇ {copy.sessionOne}<small>{copy.preview}</small></div></div></div></div></div>
        </ProductSection>
        <ProductSection id="availability" eyebrow={copy.availability.toUpperCase()} title={copy.availabilityTitle} body={copy.availabilityBody}>
          <div className="ori-availability-panel ori-corners"><ExternalLink href="https://openrouter.ai/ori#waitlist" primary>{copy.officialSite}</ExternalLink><a className="ori-button" href={local('/docs')}>{copy.gatewayDocs}<ArrowRight size={16} /></a></div>
        </ProductSection>
      </div>
    </div>
  </main>
}

function ProductSection({ id, eyebrow, badge, title, body, children }: { id: string; eyebrow: string; badge?: string; title: string; body: string; children: ReactNode }) {
  return <section id={id} className="ori-product-section" aria-labelledby={`${id}-title`}><div className="ori-section-eyebrow"><span>{eyebrow}</span>{badge && <small>{badge}</small>}</div><h2 id={`${id}-title`}>{title}</h2><p className="ori-section-description">{body}</p>{children}</section>
}

function ExternalLink({ href, primary, children }: { href: string; primary?: boolean; children: ReactNode }) {
  return <a className={`ori-button${primary ? ' ori-primary' : ''}`} href={href} target="_blank" rel="noopener noreferrer">{children}<ArrowRight size={16} /></a>
}

export function CopyCommand({ text, copy, multiline = false }: { text: string; copy: OriCopy; multiline?: boolean }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => setStatus('idle'), [text])
  return <div className={`ori-copy-wrap${multiline ? ' ori-copy-multiline' : ''}`}><div className="ori-copy-command"><pre><span aria-hidden="true">$ </span>{text}</pre><button aria-label={copy.copy} title={copy.copy} onClick={async () => { try { await navigator.clipboard.writeText(text); setStatus('copied') } catch { setStatus('failed') } }}>{status === 'copied' ? <Check size={15} /> : <Copy size={15} />}</button></div><span className="ori-copy-status" role="status">{status === 'copied' ? copy.copied : status === 'failed' ? copy.copyFailed : ''}</span></div>
}

function OriOrb() {
  return <svg className="ori-orb" viewBox="0 0 680 680" aria-hidden="true" focusable="false"><g>{Array.from({ length: 1450 }, (_, i) => {
    const z = 1 - 2 * (i + .5) / 1450
    const radius = Math.sqrt(1 - z * z) * 304
    const theta = i * 2.399963229728653
    const purple = i % 11 === 0
    return <text key={i} x={340 + radius * Math.cos(theta)} y={342 + radius * Math.sin(theta)} fill={purple ? '#8427ff' : '#4d5358'} opacity={purple ? .2 + (z + 1) * .16 : .09 + Math.abs(z) * .17} fontSize={purple ? 12 : 10} textAnchor="middle">{purple ? '◆' : ['+', '·', '✶', '+'][i % 4]}</text>
  })}</g><ellipse cx="340" cy="340" rx="327" ry="185" fill="none" stroke="#ad81e8" strokeWidth=".6" opacity=".15" transform="rotate(-32 340 340)" /></svg>
}
