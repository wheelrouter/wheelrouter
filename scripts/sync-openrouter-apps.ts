import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// Refresh only data published in the anonymous Apps page. No dashboard session,
// API key, screenshot transcription, or local gateway usage is involved.
const sourceUrl = 'https://openrouter.ai/apps'
const outputPath = fileURLToPath(new URL('../src/components/apps/openrouter-apps.snapshot.json', import.meta.url))
const args = process.argv.slice(2)
if (args.some((arg) => arg !== '--check')) throw new Error('Usage: tsx scripts/sync-openrouter-apps.ts [--check]')
const checkOnly = args.includes('--check')

type App = { id: string; title: string; description: string; url: string; profileUrl: string; iconUrl: string; categories: string[] }
type Ranking = { id: string; tokens: string; requests: number }

function object(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Invalid public Apps field: ${path}`)
  return value as Record<string, unknown>
}
function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`Invalid public Apps array: ${path}`)
  return value
}
function text(value: unknown, path: string, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) throw new Error(`Invalid public Apps text: ${path}`)
  return value
}
function nonnegativeInteger(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid public Apps count: ${path}`)
  return value
}
function publicUrl(value: unknown, path: string): string {
  const input = text(value, path).trim()
  // Published favicon metadata sometimes uses a bare domain, e.g. factory.ai.
  const normalized = /^[\w.-]+\.[a-z]{2,}(?:[/?#:]|$)/i.test(input) ? `https://${input}` : input
  let url: URL
  try { url = new URL(normalized) } catch { throw new Error(`Invalid public Apps URL: ${path}`) }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error(`Invalid public Apps URL: ${path}`)
  return url.href
}
function extractPublishedData(html: string): Record<string, unknown> {
  for (const match of html.matchAll(/self\.__next_f\.push\((.*?)\)<\/script>/gs)) {
    let frame: unknown
    try { frame = JSON.parse(match[1]) } catch { continue }
    if (!Array.isArray(frame) || typeof frame[1] !== 'string' || !frame[1].includes('"popular":')) continue
    for (const line of frame[1].split('\n')) {
      if (!line.includes('"popular":')) continue
      let value: unknown
      try { value = JSON.parse(line.slice(line.indexOf(':') + 1)) } catch { continue }
      if (!Array.isArray(value) || !value[3] || typeof value[3] !== 'object') continue
      const props = object(value[3], 'MarketplaceView props')
      if (!props.data || typeof props.data !== 'object') continue
      const data = object(props.data, 'MarketplaceView data')
      if (data.popular && data.trending && data.leaderboards && data.globalRankingMap) return data
    }
  }
  throw new Error('OpenRouter public Apps data was not found; refusing to replace the snapshot.')
}

const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(30_000), headers: { Accept: 'text/html' } })
if (!response.ok) throw new Error(`OpenRouter Apps HTTP ${response.status}`)
if (!response.headers.get('content-type')?.includes('text/html')) throw new Error('OpenRouter Apps did not return HTML')
const data = extractPublishedData(await response.text())
const apps: Record<string, App> = {}
function ranking(value: unknown): Ranking {
  const row = object(value, 'ranking')
  const app = object(row.app, 'ranking.app')
  const id = String(nonnegativeInteger(app.id, 'app.id'))
  const title = text(app.title, 'app.title')
  const originUrl = publicUrl(app.origin_url, 'app.origin_url')
  const slug = app.slug == null ? null : text(app.slug, 'app.slug')
  const categories = array(app.categories ?? [], 'app.categories').map((item) => text(item, 'app.category'))
  const tokens = text(row.total_tokens, 'ranking.total_tokens')
  if (!/^\d+$/.test(tokens) || !Number.isSafeInteger(Number(tokens))) throw new Error('Invalid public Apps token total')
  apps[id] = {
    id, title,
    description: app.description == null ? '' : text(app.description, 'app.description', true),
    url: app.main_url ? publicUrl(app.main_url, 'app.main_url') : originUrl,
    profileUrl: slug ? `${sourceUrl}/${encodeURIComponent(slug)}` : `${sourceUrl}/url/${encodeURIComponent(originUrl)}`,
    iconUrl: `https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(app.favicon_url ? publicUrl(app.favicon_url, 'app.favicon_url') : originUrl)}&size=128`,
    categories,
  }
  return { id, tokens, requests: nonnegativeInteger(row.total_requests, 'ranking.total_requests') }
}
const popular = array(data.popular, 'popular').map(ranking)
const trending = array(data.trending, 'trending').map((value) => {
  const entry = object(value, 'trending entry')
  if (typeof entry.growthPercent !== 'number' || !Number.isFinite(entry.growthPercent)) throw new Error('Invalid public Apps growth percentage')
  return { ...ranking(entry.appAnalytics), growthPercent: entry.growthPercent }
})
const publishedLeaderboards = object(data.leaderboards, 'leaderboards')
const leaderboards = Object.fromEntries(['coding', 'creative', 'productivity', 'entertainment'].map((category) => [category, array(publishedLeaderboards[category], `leaderboards.${category}`).map(ranking)]))
const publishedRankings = object(data.globalRankingMap, 'globalRankingMap')
const rankings = Object.fromEntries(['day', 'week', 'month'].map((period) => [period, array(publishedRankings[period], `globalRankingMap.${period}`).map(ranking)]))
if (!popular.length || !trending.length || Object.values(rankings).some((rows) => !rows.length)) throw new Error('Public Apps rankings are empty; refusing to replace the snapshot.')
const fetchedAtUtc = new Date().toISOString()
const snapshot = { sourceUrl, fetchedAtUtc, observedAt: fetchedAtUtc, popular, trending, leaderboards, rankings, apps }
if (!checkOnly) await writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
process.stdout.write(`${JSON.stringify({ status: 'passed', sourceUrl, fetchedAtUtc, apps: Object.keys(apps).length, popular: popular.length, trending: trending.length, periods: Object.fromEntries(Object.entries(rankings).map(([period, rows]) => [period, rows.length])), wrote: !checkOnly, outputPath })}\n`)
