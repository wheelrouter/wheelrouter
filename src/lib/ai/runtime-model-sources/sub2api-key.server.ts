import { createHash } from 'node:crypto'

import { gatewayModels, type GatewayModel } from '#/lib/ai/models'
import { resolveSub2ApiProvider } from '#/lib/sub2api-config'

type Environment = Readonly<Record<string, string | undefined>>
type Sub2ApiCatalogModel = GatewayModel & { catalogObservedAt: string }

const cache = new Map<string, { expiresAt: number; models: Sub2ApiCatalogModel[] }>()
const MAX_CATALOG_BYTES = 2 * 1024 * 1024

export function resetSub2ApiKeyCatalogCache() {
  cache.clear()
}

/**
 * Lists only locally implemented text-Chat models that the configured
 * Sub2API user key itself advertises. Provider-type dropdown options do not
 * become callable unless that provider has a configured key and model row.
 */
export async function listSub2ApiKeyCallableModels(
  env: Environment = process.env,
  transport: typeof fetch = fetch,
): Promise<Sub2ApiCatalogModel[]> {
  if (env.LOCAL_SUB2API_CATALOG_ENABLED !== 'true') return []
  if (env.NODE_ENV !== 'development' ||
    env.SUB2API_ENABLED?.trim().toLowerCase() !== 'true' ||
    env.SUB2API_MANAGED_ENABLED === 'true' ||
    env.OPENAI_API_KEY?.trim()) {
    throw new Error('sub2api_catalog_configuration_invalid')
  }

  const requestedProviders = (env.SUB2API_PROVIDERS ?? 'openai')
    .split(',').map(provider => provider.trim().toLowerCase()).filter(Boolean)
  if (!requestedProviders.length || requestedProviders.some(provider =>
    !['openai', 'anthropic', 'gemini'].includes(provider))) {
    throw new Error('sub2api_catalog_configuration_invalid')
  }

  const models = new Map<string, Sub2ApiCatalogModel>()
  for (const provider of requestedProviders) {
    const config = resolveSub2ApiProvider(provider, env)
    if (!config.enabled || !config.configured || !config.baseUrl || !config.apiKey) continue
    const keyFingerprint = createHash('sha256').update(config.apiKey).digest('hex')
    const cacheKey = `${provider}:${keyFingerprint}`
    const cached = cache.get(cacheKey)
    let rows: Sub2ApiCatalogModel[]
    if (cached && cached.expiresAt > Date.now()) {
      rows = cached.models
    } else {
      try {
        const response = await transport(`${config.baseUrl}/models`, {
          headers: { accept: 'application/json', authorization: `Bearer ${config.apiKey}` },
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        })
        if (!response.ok || !response.body) {
          await response.body?.cancel()
          cache.delete(cacheKey)
          continue
        }
        const payload = await readBoundedJson(response)
        rows = buildSub2ApiCallableModels(payload, provider, new Date().toISOString())
        cache.set(cacheKey, { expiresAt: Date.now() + 60_000, models: rows })
      } catch {
        // Never serve an expired inventory or substitute the public directory.
        cache.delete(cacheKey)
        continue
      }
    }
    for (const model of rows) models.set(model.id, model)
  }
  return Array.from(models.values())
}

export function buildSub2ApiCallableModels(
  payload: unknown,
  provider: string,
  observedAt: string,
): Sub2ApiCatalogModel[] {
  if (!payload || typeof payload !== 'object' || !('data' in payload) ||
    !Array.isArray(payload.data) || payload.data.length > 2_000 ||
    !Number.isFinite(Date.parse(observedAt))) {
    throw new Error('sub2api_catalog_invalid')
  }
  const ids = new Set<string>()
  for (const row of payload.data) {
    if (!row || typeof row !== 'object' || !('id' in row) ||
      typeof row.id !== 'string' || !/^[a-zA-Z0-9._:-]{1,256}$/.test(row.id)) {
      throw new Error('sub2api_catalog_invalid')
    }
    ids.add(row.id)
  }
  return gatewayModels.flatMap(model => {
    if (model.provider !== provider || !ids.has(model.upstreamModel) ||
      !model.capabilities.output.includes('text')) return []
    const { fallbacks: _fallbacks, ...callable } = model
    return [{
      ...callable,
      capabilities: { ...callable.capabilities, input: ['text'], output: ['text'] },
      categories: callable.categories.filter(category => category !== 'multimodal'),
      catalogObservedAt: observedAt,
    }]
  })
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const declaredLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > MAX_CATALOG_BYTES) {
    await response.body?.cancel()
    throw new Error('sub2api_catalog_invalid')
  }
  const reader = response.body!.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > MAX_CATALOG_BYTES) {
        await reader.cancel()
        throw new Error('sub2api_catalog_invalid')
      }
      chunks.push(chunk.value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
}
