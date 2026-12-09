import { writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const sourceUrl = 'https://openrouter.ai/providers'
const outputUrl = new URL('../src/components/providers/openrouter-providers.snapshot.json', import.meta.url)
const args = process.argv.slice(2)
if (args.some((arg) => arg !== '--check')) throw new Error('Usage: tsx scripts/sync-openrouter-providers.ts [--check]')
const checkOnly = args.includes('--check')

function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Invalid provider object: ${field}`)
  return value as Record<string, unknown>
}
function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Invalid provider text: ${field}`)
  return value
}
function count(value: unknown, field: string): number | null {
  if (value == null) return null
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid provider count: ${field}`)
  return value
}
function flag(value: unknown, field: string): boolean | null {
  if (value == null) return null
  if (typeof value !== 'boolean') throw new Error(`Invalid provider flag: ${field}`)
  return value
}
function url(value: unknown, field: string): string | null {
  if (value == null || value === '') return null
  const parsed = new URL(text(value, field), sourceUrl)
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error(`Invalid provider URL: ${field}`)
  return parsed.href
}
function findProviders(value: unknown): unknown[] | null {
  if (Array.isArray(value)) {
    for (const child of value) { const found = findProviders(child); if (found) return found }
  } else if (value && typeof value === 'object') {
    const entry = object(value, 'flight')
    if (Array.isArray(entry.providers) && entry.providers.length && entry.providers.every((item) => item && typeof item === 'object' && 'policy' in item && 'slug' in item)) return entry.providers
    for (const child of Object.values(entry)) { const found = findProviders(child); if (found) return found }
  }
  return null
}
const response = await fetch(sourceUrl, { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(30_000) })
if (!response.ok) throw new Error(`OpenRouter providers HTTP ${response.status}`)
const html = await response.text()
let rows: unknown[] | null = null
for (const match of html.matchAll(/self\.__next_f\.push\((.*?)\)<\/script>/gs)) {
  let frame: unknown
  try { frame = JSON.parse(match[1]) } catch { continue }
  if (!Array.isArray(frame) || typeof frame[1] !== 'string' || !frame[1].includes('"headquarters":')) continue
  for (const line of frame[1].split('\n')) {
    let value: unknown
    try { value = JSON.parse(line.slice(line.indexOf(':') + 1)) } catch { continue }
    rows = findProviders(value)
    if (rows) break
  }
  if (rows) break
}
if (!rows?.length) throw new Error('Public providers were not found; refusing to replace the snapshot.')
const providers = rows.map((value) => {
  const row = object(value, 'provider')
  const policy = object(row.policy, 'policy')
  const icon = row.icon ? object(row.icon, 'icon') : null
  return {
    id: text(row.slug, 'slug'), name: text(row.displayName || row.name, 'name'),
    iconUrl: icon ? url(icon.url, 'icon.url') : null,
    headquarters: row.headquarters == null ? null : text(row.headquarters, 'headquarters'),
    modelCount: count(row.modelCount, 'modelCount'), freeModelCount: count(row.freeModelCount, 'freeModelCount'),
    modalities: [...new Set([row.inputs, row.outputs].flatMap((value) => value ? Object.entries(object(value, 'modalities')).filter(([key, total]) => (count(total, `modalities.${key}`) ?? 0) > 0).map(([key]) => key) : []))],
    trains: flag(policy.training, 'training'), retainsPrompts: flag(policy.retainsPrompts, 'retainsPrompts'),
    retentionDays: count(policy.retentionDays, 'retentionDays'), byok: flag(policy.byokEnabled, 'byokEnabled'),
    moderation: flag(policy.moderationRequired, 'moderationRequired'),
    termsUrl: url(policy.termsOfServiceURL, 'termsOfServiceURL'), privacyUrl: url(policy.privacyPolicyURL, 'privacyPolicyURL'),
    dailyTokens: count(row.dailyTokens, 'dailyTokens'), monthlyTokens: count(row.monthlyTokens, 'monthlyTokens'),
  }
})
if (new Set(providers.map((provider) => provider.id)).size !== providers.length) throw new Error('Duplicate public provider IDs')
const fetchedAtUtc = new Date().toISOString()
if (!checkOnly) {
  await mkdir(new URL('../src/components/providers/', import.meta.url), { recursive: true })
  await writeFile(outputUrl, `${JSON.stringify({ sourceUrl, fetchedAtUtc, providers }, null, 2)}\n`)
}
process.stdout.write(`${JSON.stringify({ status: 'passed', sourceUrl, fetchedAtUtc, count: providers.length, wrote: !checkOnly, outputPath: fileURLToPath(outputUrl) })}\n`)
