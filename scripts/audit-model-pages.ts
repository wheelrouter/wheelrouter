import { createHash } from 'node:crypto'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { gatewayModels } from '../src/lib/ai/models'
import { openRouterDiscoverySnapshot } from '../src/lib/openrouter-discovery-catalog.snapshot'

type Kind = 'local' | 'reference'
type Check = {
  checkedAt: string; requestedUrl: string; finalUrl: string; status: number | null;
  attempts: number; milliseconds: number; bytes: number; sha256: string | null;
  title: string; h1: string[]; description: string; canonical: string; canonicals?: string[];
  idMatched: boolean; titleMatched: boolean; structure: string;
  titleMatchReassessedAt?: string;
  contentType: string; verdict: 'pass' | 'review' | 'fail' | 'not_attempted'; issues: string[];
}
type Row = {
  id: string; names: string[]; source: string[]; type: string; input: string[]; output: string[];
  localUrl: string; referenceUrl: string; local?: Check; reference?: Check;
}
const args = new Set(process.argv.slice(2))
const base = new URL(process.env.MODEL_PAGE_AUDIT_LOCAL_ORIGIN || 'http://127.0.0.1:3000')
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || base.username || base.password || base.search || base.hash || base.pathname !== '/') {
  throw new Error('The local audit origin must be a credential-free loopback root URL.')
}
const output = resolve('preview.local/model-page-audit', args.has('--local-only') ? 'local-only' : '')
const byId = new Map<string, Row>()
const routerIds = new Set(['openrouter/auto', 'openrouter/auto-beta', 'openrouter/bodybuilder', 'openrouter/free', 'openrouter/fusion', 'openrouter/pareto-code'])
function typeFor(id: string, input: string[], output: string[]) {
  if (id.startsWith('~')) return 'alias'
  if (routerIds.has(id)) return 'router'
  if (output.includes('embeddings')) return 'embedding'
  if (output.includes('image')) return 'image-output'
  if (output.includes('audio')) return 'audio-output'
  if (output.includes('video')) return 'video-output'
  if (input.includes('audio')) return 'audio-input'
  if (input.includes('image') || input.includes('video')) return 'multimodal-text'
  return 'text'
}
function add(id: string, name: string, input: string[], output: string[], source: string) {
  const previous = byId.get(id)
  if (previous) { previous.names = [...new Set([...previous.names, name])]; previous.source.push(source); return }
  const path = id.split('/').map(encodeURIComponent).join('/')
  byId.set(id, { id, names: [name], input, output, source: [source], type: typeFor(id, input, output), localUrl: new URL(`/models/${path}?locale=en`, base).href, referenceUrl: `https://openrouter.ai/${path}` })
}
for (const m of openRouterDiscoverySnapshot.models) add(m.id, m.name, m.architecture.inputModalities, m.architecture.outputModalities, 'snapshot')
for (const m of gatewayModels) add(m.id, m.name, m.capabilities.input, m.capabilities.output, 'gateway')
const rows = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id))
const countBy = (values: string[]) => Object.fromEntries([...new Set(values)].sort().map(v => [v, values.filter(item => item === v).length]))
const inventory = { total: rows.length, snapshotRows: openRouterDiscoverySnapshot.models.length, gatewayRows: gatewayModels.length, snapshotObservedAt: openRouterDiscoverySnapshot.fetchedAt, types: countBy(rows.map(r => r.type)) }
console.log(JSON.stringify({ inventory }))
if (args.has('--list-only')) process.exit(0)
await mkdir(output, { recursive: true })
if (args.has('--resume') || args.has('--rerun-local') || args.has('--report-only')) {
  const previous = JSON.parse(await readFile(resolve(output, 'results.json'), 'utf8')) as Row[]
  for (const old of previous) {
    const row = byId.get(old.id)
    if (row && row.localUrl === old.localUrl) {
      row.local = old.local; row.reference = old.reference
      if (row.reference?.issues.includes('title_identity_mismatch') && titleMatches(row, row.reference.title)) {
        row.reference.titleMatched = true
        row.reference.titleMatchReassessedAt = new Date().toISOString()
        row.reference.issues = row.reference.issues.filter(issue => issue !== 'title_identity_mismatch')
        row.reference.verdict = row.reference.issues.length ? (row.reference.status === 200 ? 'review' : 'fail') : 'pass'
      }
    }
  }
}
await writeFile(resolve(output, 'manifest.json'), JSON.stringify({ ...inventory, createdAt: new Date().toISOString(), rows: rows.map(({ local: _local, reference: _reference, ...row }) => row) }, null, 2))
const sleep = (ms: number) => new Promise<void>(done => setTimeout(done, ms))
let remotePauseUntil = 0
let remoteRateLimits = 0
let remoteStopped = false
const MAX_BODY_BYTES = 8 * 1024 * 1024
function decode(text: string) {
  return text.replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#([0-9]+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
}
function plain(html: string) { return decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim() }
function normalize(text: string) { return text.toLowerCase().replace(/[^a-z0-9]/g, '') }
function titleMatches(row: Row, title: string) {
  const normalized = normalize(title)
  return row.names.some(name => [name, name.replace(/^[^:]+:\s*/, '')].some(n => normalize(n).length >= 2 && normalized.includes(normalize(n)))) || normalized.includes(normalize(row.id.split('/').slice(1).join('/')))
}
function attribute(tag: string, name: string) {
  return decode(tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? '')
}
function inspect(html: string, row: Row, kind: Kind, result: Check) {
  result.title = plain(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
  result.h1 = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(match => plain(match[1]))
  const meta = [...html.matchAll(/<meta\b[^>]*>/gi)].map(match => match[0])
  result.description = attribute(meta.find(tag => attribute(tag, 'name') === 'description') ?? '', 'content')
  result.canonicals = [...html.matchAll(/<link\b[^>]*>/gi)].map(match => match[0]).filter(tag => attribute(tag, 'rel') === 'canonical').map(tag => attribute(tag, 'href'))
  result.canonical = result.canonicals[0] ?? ''
  const readable = plain(html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, ''))
  const detailMain = [...html.matchAll(/<main\b[^>]*>/gi)].map(match => match[0]).find(tag => attribute(tag, 'data-model-detail-id'))
  const detailType = attribute(detailMain ?? '', 'data-model-detail-type')
  result.idMatched = detailMain ? attribute(detailMain, 'data-model-detail-id') === row.id : decode(html).includes(row.id) || decode(html).includes(encodeURIComponent(row.id))
  result.titleMatched = titleMatches(row, result.title)
  result.structure = detailType === 'alias' || detailType === 'router' ? `${detailType}-quickstart` : /discovery-model-detail/.test(html) ? 'discovery-detail' : /model-detail-hero/.test(html) ? 'gateway-detail' : result.h1.some(h => /loading callable model facts/i.test(h)) ? 'session-loading' : result.h1.length ? 'html-article' : 'no-h1'
  if (result.status !== 200) result.issues.push(`http_${result.status}`)
  if (!/text\/html/i.test(result.contentType)) result.issues.push('not_html')
  if (!result.title) result.issues.push('missing_title')
  if (!result.h1.length) result.issues.push('missing_h1')
  if (!result.titleMatched) result.issues.push('title_identity_mismatch')
  if (kind === 'local' && !result.h1.some(heading => row.names.some(name => [name, name.replace(/^[^:]+:\s*/, '')].some(n => normalize(n).length > 2 && normalize(heading).includes(normalize(n)))))) result.issues.push('h1_identity_mismatch')
  if (!result.idMatched) result.issues.push('model_id_not_found_in_html')
  if (readable.length < 100) result.issues.push('blank_or_too_short')
  if ([result.title, ...result.h1].some(t => /(?:model|page)\s+not\s+found|unknown model|404\s*(?:not found)?|loading callable model facts|just a moment|access denied/i.test(t))) result.issues.push('not_found_unknown_or_challenge')
  if (kind === 'local' && !['discovery-detail', 'gateway-detail', 'alias-quickstart', 'router-quickstart'].includes(result.structure)) result.issues.push('missing_local_detail_structure')
  if (kind === 'local') {
    if ((row.type === 'alias' || row.type === 'router') && result.structure !== `${row.type}-quickstart`) result.issues.push('wrong_alias_or_router_template')
    if (result.canonicals.length !== 1) result.issues.push(`canonical_count_${result.canonicals.length}`)
    if (!result.canonicals.every(url => decodeURIComponent(new URL(url, base).pathname) === decodeURIComponent(new URL(row.localUrl).pathname))) result.issues.push('canonical_identity_mismatch')
  }
  result.verdict = result.issues.length ? (result.status === 200 && kind === 'reference' ? 'review' : 'fail') : 'pass'
}
function blankCheck(row: Row, kind: Kind): Check {
  return { checkedAt: new Date().toISOString(), requestedUrl: kind === 'local' ? row.localUrl : row.referenceUrl, finalUrl: '', status: null, attempts: 0, milliseconds: 0, bytes: 0, sha256: null, title: '', h1: [], description: '', canonical: '', idMatched: false, titleMatched: false, structure: 'unread', contentType: '', verdict: 'not_attempted', issues: [] }
}
async function audit(row: Row, kind: Kind) {
  const result = blankCheck(row, kind)
  const started = Date.now()
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (kind === 'reference') {
      if (remoteStopped) { result.issues = ['reference_rate_limit_audit_stopped']; break }
      while (Date.now() < remotePauseUntil) await sleep(Math.min(remotePauseUntil - Date.now(), 1000))
    }
    result.attempts = attempt
    result.checkedAt = new Date().toISOString()
    try {
      const signal = AbortSignal.timeout(kind === 'local' ? 15_000 : 25_000)
      let url = result.requestedUrl
      let response: Response | undefined
      for (let redirect = 0; redirect <= 4; redirect++) {
        response = await fetch(url, { redirect: 'manual', signal, headers: { accept: 'text/html', 'accept-encoding': 'identity', 'user-agent': 'AI-Gateway-Public-Page-Audit/1.0' } })
        if (![301, 302, 303, 307, 308].includes(response.status)) break
        const destination = new URL(response.headers.get('location') || '', url)
        if (kind === 'local' ? destination.origin !== base.origin : !['openrouter.ai', 'www.openrouter.ai'].includes(destination.hostname)) throw new Error('redirect_outside_audit_scope')
        await response.body?.cancel()
        url = destination.href
      }
      if (!response) throw new Error('no_response')
      result.finalUrl = url
      result.status = response.status
      result.contentType = response.headers.get('content-type') ?? ''
      if (kind === 'reference' && response.status === 429) {
        remoteRateLimits++
        const retry = response.headers.get('retry-after')
        const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : retry ? Math.max(0, (Date.parse(retry) - Date.now()) / 1000) : 15
        const waitMs = Number.isFinite(seconds) ? Math.max(15_000, seconds * 1000) : 15_000
        remotePauseUntil = Math.max(remotePauseUntil, Date.now() + Math.min(waitMs, 60_000))
        if (waitMs > 60_000 || remoteRateLimits >= 6) remoteStopped = true
        console.log(JSON.stringify({ event: 'reference_429', id: row.id, backoffMs: Math.min(waitMs, 60_000), stopped: remoteStopped }))
      }
      const reader = response.body?.getReader()
      const chunks: Uint8Array[] = []
      let bytes = 0
      if (reader) while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        bytes += chunk.value.byteLength
        if (bytes > MAX_BODY_BYTES) { await reader.cancel(); throw new Error('html_body_exceeds_8MiB') }
        chunks.push(chunk.value)
      }
      const body = Buffer.concat(chunks)
      result.bytes = bytes
      result.sha256 = createHash('sha256').update(body).digest('hex')
      result.issues = []
      inspect(body.toString('utf8'), row, kind, result)
      if (attempt < 2 && (response.status === 429 || response.status >= 500)) { await sleep(750); continue }
      break
    } catch (error) {
      result.verdict = 'fail'
      result.issues = [error instanceof Error ? `${error.name}:${error.message}` : 'request_failed']
      if (attempt < 2) { await sleep(750); continue }
    }
  }
  result.milliseconds = Date.now() - started
  return result
}
async function run(kind: Kind, concurrency: number) {
  let index = 0
  let completed = 0
  const jobs = rows.filter(row => args.has('--rerun-local') && kind === 'local' ? true : !args.has('--resume') || !row[kind] || row[kind]?.verdict === 'not_attempted')
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (index < jobs.length) {
      const row = jobs[index++]
      row[kind] = await audit(row, kind)
      await appendFile(resolve(output, 'attempts.jsonl'), JSON.stringify({ id: row.id, kind, ...row[kind] }) + '\n')
      completed++
      if (completed % 25 === 0 || completed === jobs.length) console.log(JSON.stringify({ kind, completed, total: jobs.length, failed: jobs.filter(r => r[kind]?.verdict === 'fail').length, review: jobs.filter(r => r[kind]?.verdict === 'review').length }))
    }
  }))
}
await Promise.all([
  args.has('--reference-only') || args.has('--report-only') ? Promise.resolve() : run('local', 3),
  args.has('--local-only') || args.has('--rerun-local') || args.has('--report-only') ? Promise.resolve() : run('reference', 2),
])
const summary = { inventory, completedAt: new Date().toISOString(), local: countBy(rows.map(row => row.local?.verdict || 'not_attempted')), reference: countBy(rows.map(row => row.reference?.verdict || 'not_attempted')), remoteRateLimits, remoteStopped, retries: { local: rows.reduce((sum, row) => sum + Math.max(0, (row.local?.attempts || 1) - 1), 0), reference: rows.reduce((sum, row) => sum + Math.max(0, (row.reference?.attempts || 1) - 1), 0) }, limitations: ['HTTP/SSR structure inspection only; not per-page browser visual verification.', 'No inference, authentication cookies, provider keys or session credentials used.', 'Identity found in HTML may include metadata or serialized data; title and H1 recorded separately.', 'Snapshot inventory is frozen at script startup; concurrent template changes may require --rerun-local.', ...(rows.some(row => row.reference && !row.reference.canonicals) ? ['This reference run recorded the first canonical only; complete canonical arrays were collected for the final local run.'] : [])] }
await writeFile(resolve(output, 'results.json'), JSON.stringify(rows, null, 2))
await writeFile(resolve(output, 'results.jsonl'), rows.map(row => JSON.stringify(row)).join('\n') + '\n')
await writeFile(resolve(output, 'summary.json'), JSON.stringify(summary, null, 2))
const columns = ['id', 'type', 'source', 'input', 'output', 'local_url', 'local_status', 'local_verdict', 'local_title', 'local_h1', 'local_structure', 'local_canonicals', 'local_issues', 'reference_url', 'reference_final_url', 'reference_status', 'reference_verdict', 'reference_title', 'reference_h1', 'reference_description', 'reference_canonical', 'reference_all_canonicals_observed', 'reference_issues']
const csv = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"'
await writeFile(resolve(output, 'results.csv'), [columns, ...rows.map(r => [r.id, r.type, r.source.join('|'), r.input.join('|'), r.output.join('|'), r.localUrl, r.local?.status, r.local?.verdict, r.local?.title, r.local?.h1.join('|'), r.local?.structure, r.local?.canonicals?.join('|'), r.local?.issues.join('|'), r.referenceUrl, r.reference?.finalUrl, r.reference?.status, r.reference?.verdict, r.reference?.title, r.reference?.h1.join('|'), r.reference?.description, r.reference?.canonical, r.reference?.canonicals?.join('|'), r.reference?.issues.join('|')])].map(values => values.map(csv).join(',')).join('\n') + '\n')
console.log(JSON.stringify({ output, summary }))
if (rows.some(r => r.local?.verdict !== 'pass' || (!args.has('--local-only') && r.reference?.verdict !== 'pass'))) process.exitCode = 1
