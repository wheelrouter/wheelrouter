import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Box, Check, Cloud, Copy, Monitor, Search, Shield, Star, Terminal, X } from 'lucide-react'
import { useI18n } from '#/lib/i18n'
import { agentDescriptionsZh, cloudDescriptionsZh, spawnCopy } from './spawn-copy'
import { buildSpawnCommand, isSpawnPairSupported, SPAWN_INSTALL_COMMAND, spawnAgents, spawnClouds, type SpawnAgentId, type SpawnCloudId } from './spawn-data'
import './spawn.css'

type Props = { agentId?: SpawnAgentId; cloudId?: SpawnCloudId; onSelect: (agent?: SpawnAgentId, cloud?: SpawnCloudId) => void }
type Agent = (typeof spawnAgents)[number]
type CloudChoice = (typeof spawnClouds)[number]

export function SpawnPage({ agentId, cloudId, onSelect }: Props) {
  const { locale } = useI18n()
  const zh = locale === 'zh-CN'
  const copy = spawnCopy[zh ? 'zh-CN' : 'en']
  const [agentQuery, setAgentQuery] = useState('')
  const [cloudQuery, setCloudQuery] = useState('')
  const [lastAgent, setLastAgent] = useState(agentId)
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const commandSection = useRef<HTMLElement | null>(null)
  const agent = spawnAgents.find(item => item.id === agentId)
  const cloud = agent && cloudId && isSpawnPairSupported(agent.id, cloudId) ? spawnClouds.find(item => item.id === cloudId) : undefined
  const step = !agent ? 1 : cloud ? 3 : 2
  const command = agent && cloud ? buildSpawnCommand(agent.id, cloud.id) : ''
  const local = (path: string) => `${path}?locale=${locale}`
  const agentDescription = (item: Agent) => zh ? agentDescriptionsZh[item.id] : item.description
  const cloudDescription = (item: CloudChoice) => zh ? cloudDescriptionsZh[item.id] : item.description
  useEffect(() => { if (agentId) setLastAgent(agentId); setCopyStatus('idle') }, [agentId, cloudId])
  useEffect(() => { if (cloud) commandSection.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }) }, [cloud])
  const visibleAgents = spawnAgents.filter(item => `${item.name} ${item.creator} ${item.description} ${agentDescription(item)}`.toLowerCase().includes(agentQuery.trim().toLowerCase()))
  const visibleClouds = spawnClouds.filter(item => `${item.name} ${item.description} ${cloudDescription(item)}`.toLowerCase().includes(cloudQuery.trim().toLowerCase()))
  async function copyCommand() {
    try { await navigator.clipboard.writeText(command); setCopyStatus('copied') } catch { setCopyStatus('failed') }
  }
  function chooseAgent(id: SpawnAgentId) { setLastAgent(id); setCloudQuery(''); onSelect(id) }
  return <main className="spawn-page" lang={locale} data-spawn-page="true">
    <header className="spawn-hero"><div className="spawn-wordmark"><h1><span className="sr-only">Spawn</span><SpawnWordmark /></h1><small>{copy.beta}</small></div>{step === 1 && <p><span>{copy.any}</span> {copy.agent}, <span>{copy.onAny}</span> {copy.cloud}</p>}</header>
    <div className="spawn-flow">
      {agent && <div className={`spawn-selected${cloud ? ' spawn-selected-pair' : ''}`}>
        <button data-slot="spawn-button" type="button" className="spawn-selected-card" aria-label={`${copy.changeAgent}: ${agent.name}`} onClick={() => onSelect()}><Logo src={agent.icon} /><strong>{agent.name}</strong><span>{cloud ? copy.agentLabel : zh ? agentDescription(agent) : agent.detail}</span></button>
        {cloud && <><span>{copy.on}</span><button data-slot="spawn-button" type="button" className="spawn-selected-card" aria-label={`${copy.changeCloud}: ${cloud.name}`} onClick={() => onSelect(agent.id)}><Logo src={cloud.icon} local={cloud.id === 'local'} /><strong>{cloud.name}</strong><span>{copy.cloudLabel}</span></button></>}
      </div>}
      {step === 1 && <section aria-labelledby="spawn-agent-title"><StepTitle id="spawn-agent-title" number={1}>{copy.pickAgent}</StepTitle><SearchBox value={agentQuery} onChange={setAgentQuery} placeholder={copy.searchAgents} clear={copy.clear} />
        <div className="spawn-agent-grid">{visibleAgents.map(item => <button data-slot="spawn-button" type="button" key={item.id} className="spawn-agent-card" aria-pressed={item.id === lastAgent} onClick={() => chooseAgent(item.id)}>
          {item.id === lastAgent && <Check className="spawn-choice-check" size={14} />}<Logo src={item.icon} /><h3>{item.name}</h3><p>{agentDescription(item)}</p><footer title={`${copy.stars} ${item.starsUpdated}`}>{item.creator} · <Star size={9} fill="currentColor" /> {item.stars >= 1000 ? `${Math.round(item.stars / 1000)}k` : item.stars}</footer>
        </button>)}</div>{visibleAgents.length === 0 && <p className="spawn-empty" role="status">{copy.noAgents}</p>}<p className="spawn-missing">{copy.missingAgent} <a href="https://github.com/OpenRouterTeam/spawn/issues" target="_blank" rel="noopener noreferrer">{copy.request}</a></p>
      </section>}
      {step === 2 && agent && <section aria-labelledby="spawn-cloud-title"><StepTitle id="spawn-cloud-title" number={2}>{copy.pickCloud}</StepTitle><SearchBox value={cloudQuery} onChange={setCloudQuery} placeholder={copy.searchClouds} clear={copy.clear} />
        {[true, false].map(recommended => { const group = visibleClouds.filter(item => agent.featuredClouds.some(id => id === item.id) === recommended); return group.length ? <div className="spawn-cloud-group" key={String(recommended)}><h3>{recommended ? copy.recommended : copy.more}</h3><div className="spawn-cloud-grid">{group.map(item => { const supported = isSpawnPairSupported(agent.id, item.id); return <button data-slot="spawn-button" type="button" className="spawn-cloud-card" key={item.id} aria-label={`${copy.pickCloud}: ${item.name}`} disabled={!supported} onClick={() => onSelect(agent.id, item.id)}><Logo src={item.icon} local={item.id === 'local'} /><span><strong>{item.name}</strong><small>{supported ? cloudDescription(item) : copy.unsupported}</small></span></button> })}</div></div> : null })}
        {visibleClouds.length === 0 && <p className="spawn-empty" role="status">{copy.noClouds}</p>}<p className="spawn-missing">{copy.missingCloud} <a href="https://github.com/OpenRouterTeam/spawn/issues" target="_blank" rel="noopener noreferrer">{copy.request}</a></p>
      </section>}
      {step === 3 && agent && cloud && <section className="spawn-command-step" ref={commandSection} aria-labelledby="spawn-command-title"><StepTitle id="spawn-command-title" number={3}>Spawn</StepTitle><CodeBlock text={command} /><button data-slot="spawn-button" type="button" className="spawn-copy-primary" aria-label={copy.copyCommand} onClick={() => void copyCommand()}>{copyStatus === 'copied' ? <Check size={15} /> : <Copy size={15} />}{copyStatus === 'copied' ? copy.copied : copy.copy}</button><span className="spawn-copy-status" role="status">{copyStatus === 'failed' ? copy.copyFailed : ''}</span><div className="spawn-official-note"><p>{copy.official} {copy.attribution}</p><a href={`https://openrouter.ai/spawn/${agent.id}/${cloud.id}`} target="_blank" rel="noopener noreferrer">{copy.officialLink}</a> · <a href={local('/docs/client-sdks/overview')}>{copy.gatewayDocs}</a></div></section>}
    </div>
    <section className="spawn-explainer" aria-labelledby="spawn-under-hood"><header className="spawn-section-heading"><h2 id="spawn-under-hood">{copy.underHood}</h2><p>{copy.underIntro}</p></header><div className="spawn-how-grid"><ol className="spawn-stages">{copy.stages.map(([title, body], index) => <li key={title}><span>{index + 1}</span><div><strong>{title}</strong><p>{body}</p></div></li>)}</ol><div className="spawn-how-code"><CopyBlock text={'spawn                 # Interactive picker\nspawn claude gcp      # Launch directly\nspawn ls              # List created spawns\nspawn matrix          # Supported agents & clouds'} label="CLI" locale={zh ? 'zh-CN' : 'en'} /><CopyBlock text={'# Works without the CLI too\nbash <(curl -fsSL https://openrouter.ai/labs/spawn/gcp/claude.sh)'} label="Shell" locale={zh ? 'zh-CN' : 'en'} /></div></div></section>
    <section className="spawn-explainer" aria-labelledby="spawn-why"><header className="spawn-section-heading"><h2 id="spawn-why">{copy.why}</h2><p>{copy.whyIntro}</p></header><div className="spawn-benefits">{copy.benefits.map(([title, body], index) => { const Icon = [Terminal, Cloud, Shield, Box][index]; return <article key={title}><Icon size={24} /><h3>{title}</h3><p>{body}</p></article> })}</div></section>
    <section className="spawn-install" aria-labelledby="spawn-install-title"><header className="spawn-section-heading"><h2 id="spawn-install-title">{copy.install}</h2></header><CopyBlock text={SPAWN_INSTALL_COMMAND} label={copy.install} locale={zh ? 'zh-CN' : 'en'} /><a href="https://github.com/OpenRouterTeam/spawn" target="_blank" rel="noopener noreferrer">{copy.repository}<ArrowUpRight size={13} /></a></section>
  </main>
}

function Logo({ src, local }: { src?: string | null; local?: boolean }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [src])
  return <span className="spawn-logo" aria-hidden="true">{src && !failed ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : local ? <Monitor size={27} /> : <Box size={27} />}</span>
}
function StepTitle({ id, number, children }: { id: string; number: number; children: string }) { return <h2 className="spawn-step-title" id={id}><span aria-hidden="true">{number}</span>{children}</h2> }
function SearchBox({ value, onChange, placeholder, clear }: { value: string; onChange: (value: string) => void; placeholder: string; clear: string }) { return <div className="spawn-search"><Search size={14} /><input value={value} onChange={event => onChange(event.target.value)} aria-label={placeholder} placeholder={placeholder} type="search" />{value && <button data-slot="spawn-button" type="button" aria-label={clear} onClick={() => onChange('')}><X size={14} /></button>}</div> }
function CodeBlock({ text, copyControl }: { text: string; copyControl?: ReactNode }) { return <div className="spawn-code"><header><span>SHELL</span>{copyControl}</header><pre><code>{text.split('\n').map((line, index) => <span className={`spawn-code-line${line.startsWith('#') ? ' spawn-code-comment' : ''}`} key={index}>{line.startsWith('#') ? line : <><span className="spawn-code-keyword">{line.match(/^\S+/)?.[0]}</span>{line.replace(/^\S+/, '')}</>}</span>)}</code></pre></div> }
function CopyBlock({ text, label, locale }: { text: string; label: string; locale: 'en' | 'zh-CN' }) {
  const copy = spawnCopy[locale]
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  return <div><CodeBlock text={text} copyControl={<button data-slot="spawn-button" type="button" aria-label={`${copy.copy}: ${label}`} onClick={async () => { try { await navigator.clipboard.writeText(text); setStatus('copied') } catch { setStatus('failed') } }}>{status === 'copied' ? <Check size={13} /> : <Copy size={13} />}{status === 'copied' && copy.copied}</button>} />{status === 'failed' && <span className="spawn-copy-status" role="status">{copy.copyFailed}</span>}</div>
}
function SpawnWordmark() {
  const letters = ['11111/10000/10000/11111/00001/00001/11111', '11110/10001/10001/11110/10000/10000/10000', '01110/10001/10001/11111/10001/10001/10001', '10001/10001/10001/10101/10101/10101/01010', '10001/11001/11001/10101/10011/10011/10001']
  const pixels = letters.flatMap((letter, letterIndex) => letter.split('/').flatMap((line, y) => [...line.matchAll(/1+/g)].map(run => ({ x: (letterIndex * 6 + run.index) * 12, y: y * 12, width: run[0].length * 12 - .8 }))))
  return <svg viewBox="-1 -1 354 91" aria-hidden="true"><g transform="translate(3 5)" fill="none" stroke="currentColor" strokeWidth=".8">{pixels.map(pixel => <rect key={`${pixel.x}-${pixel.y}`} x={pixel.x} y={pixel.y} width={pixel.width} height="10.5" />)}</g><g fill="currentColor">{pixels.map(pixel => <rect key={`${pixel.x}-${pixel.y}`} x={pixel.x} y={pixel.y} width={pixel.width} height="10.5" />)}</g></svg>
}
